#!/usr/bin/env node
/**
 * Scraper d'offres Omra — v2.
 * Une ligne par DATE de départ ; prix = minimum (chambre Quadruple).
 * Chaque page d'agence contient plusieurs « Départ le JJ/MM/AAAA »,
 * chacun avec 4 types de chambre (Quadruple/Triple/Double/Individuelle).
 */
import puppeteer from 'puppeteer';
import crypto from 'crypto';

const AGENCY = {
  name: 'Omra Pour Tous',
  url: 'https://omrapourtous.com/',
  listingPages: [
    'https://omrapourtous.com/omra-2026-omra-2027/',
    'https://omrapourtous.com/omra-ramadan/',
    'https://omrapourtous.com/omra-ramadan-2027/',
  ],
  offerUrlPattern: /\/tour\//,
};

const MONTHS = '(janvier|fevrier|février|mars|avril|mai|juin|juillet|aout|août|septembre|octobre|novembre|decembre|décembre|ramadan)';
const CITIES = '(Paris|Lyon|Marseille|Bruxelles|Genève|Toulouse|Nice|Bordeaux)';

function cleanText(s) {
  return (s || '').replace(/\s+/g, ' ').replace(/&nbsp;/g, ' ').trim();
}

function parseTitle(title) {
  const t = cleanText(title);
  const monthMatch = t.match(new RegExp(MONTHS + '\\s+(\\d{4})', 'i'));
  const cityMatch = t.match(new RegExp(CITIES, 'i'));
  return {
    month: monthMatch ? monthMatch[1].replace(/fevrier/i, 'Février').replace(/aout/i, 'Août').replace(/decembre/i, 'Décembre') + ' ' + monthMatch[2] : null,
    city: cityMatch ? cityMatch[1] : null,
  };
}

function extractJsonLd(html) {
  const blocks = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    try { blocks.push(JSON.parse(m[1])); } catch (e) { /* ignore */ }
  }
  return blocks;
}

function findProduct(blocks) {
  for (const b of blocks) {
    const list = b['@graph'] || (Array.isArray(b) ? b : [b]);
    for (const item of list) if (item && item['@type'] === 'Product') return item;
    if (b['@type'] === 'Product') return b;
  }
  return null;
}

function findFaq(blocks) {
  for (const b of blocks) {
    const list = b['@graph'] || (Array.isArray(b) ? b : [b]);
    for (const item of list) if (item && item['@type'] === 'FAQPage') return item;
    if (b['@type'] === 'FAQPage') return b;
  }
  return null;
}

function extractMinPriceFromFaq(faq) {
  if (!faq || !faq.mainEntity) return null;
  const qs = Array.isArray(faq.mainEntity) ? faq.mainEntity : [faq.mainEntity];
  for (const q of qs) {
    const txt = (q.acceptedAnswer && q.acceptedAnswer.text) || '';
    const m = txt.match(/(\d[\d\s\u00a0]*(?:\.\d+)?)\s*€/);
    if (m) return parseInt(m[1].replace(/[\s\u00a0]/g, ''));
  }
  return null;
}

function cleanHotelName(s) {
  return cleanText(s)
    .replace(/\(ou similaire[^)]*\)/gi, '')
    .replace(/pendant\s+\d+\s*nuits/gi, '')
    .replace(/–.*$/, '')
    .trim();
}

/** Extrait une entrée PAR date de départ : { date, price_eur (min), hotels }. */
function extractDatesWithPrices(html) {
  const out = [];
  const dateMatches = [...html.matchAll(/Départ\s+le\s+(\d{2})\/(\d{2})\/(\d{4})/gi)];
  const tarifPositions = [...html.matchAll(/class="tarifs-sejour"/g)].map(m => m.index);

  for (let i = 0; i < dateMatches.length; i++) {
    const dm = dateMatches[i];
    const date = `${dm[3]}-${dm[2]}-${dm[1]}`;
    const datePos = dm.index;
    const nextDatePos = i + 1 < dateMatches.length ? dateMatches[i + 1].index : html.length;

    const tarifPos = tarifPositions.find(t => t > datePos && t < nextDatePos);
    if (tarifPos == null) continue;

    // le segment contient les hôtels (avant tarifs-sejour) ET les prix (dedans)
    const segment = html.slice(datePos, nextDatePos);
    const prices = [...segment.matchAll(/tarif-prix[^>]*>([\d\s\u00a0]+)\s*€/g)]
      .map(m => parseInt(m[1].replace(/[\s\u00a0]/g, '')))
      .filter(Boolean);

    const makkah = (segment.match(/hôtel\s+(?:5\*|4\*|3\*)?\s*à\s+Makkah\s*:\s*([^<(]+)/i) || [])[1];
    const medinah = (segment.match(/hôtel\s+(?:5\*|4\*|3\*)?\s*à\s+Médine\s*:\s*([^<(]+)/i) || [])[1];

    out.push({
      date,
      price_eur: prices.length ? Math.min(...prices) : null,
      room_types: prices.length,
      hotel_makkah: cleanHotelName(makkah),
      hotel_medinah: cleanHotelName(medinah),
    });
  }
  return out;
}

function extractDuration(html) {
  const m = html.match(/(?:&nbsp;|\s)(\d+)\s*nuits/i) || html.match(/(\d+)\s*nuits/i);
  return m ? parseInt(m[1]) : null;
}

async function scrapeOffer(page, url, agency) {
  let html = '';
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await new Promise(r => setTimeout(r, 1500));
    html = await page.content();
  } catch (e) {
    return [{ url, error: 'fetch_failed: ' + e.message.slice(0, 80) }];
  }

  const blocks = extractJsonLd(html);
  const product = findProduct(blocks);
  const faq = findFaq(blocks);

  const title = product ? cleanText(product.name) : cleanText((html.match(/<title>([^<]*)<\/title>/) || [])[1] || '');
  const parsed = parseTitle(title);
  const pageMin = extractMinPriceFromFaq(faq) || (product?.offers?.price ? parseInt(product.offers.price) : null);
  const availability = product?.offers?.availability || null;
  const productId = product?.productID || null;
  const duration = extractDuration(html);
  const dates = extractDatesWithPrices(html);

  // une offre par date de départ
  return dates.map((d) => {
    // hash STABLE (identique d'une semaine à l'autre) : agence + url + date + prix + hôtel
    const hash = crypto.createHash('md5').update(agency.name + '|' + (productId || url) + '|' + d.date + '|' + (d.price_eur || 0) + '|' + (d.hotel_makkah || '')).digest('hex').slice(0, 12);
    return {
      agency_name: agency.name,
      agency_url: agency.url,
      offer_title: title,
      offer_url: url,
      price_eur: d.price_eur || pageMin,
      month_departure: parsed.month,
      departure_city: parsed.city,
      duration_nights: duration,
      hotel_makkah: d.hotel_makkah,
      hotel_medinah: d.hotel_medinah,
      date_start: d.date,
      date_end: null,
      room_types: d.room_types,
      availability,
      product_id: productId,
      source_hash: 'scrape_' + hash,
      formula_type: 'essentiel',
    };
  });
}

async function main() {
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36');

  const offerUrls = new Set();
  for (const listingUrl of AGENCY.listingPages) {
    try {
      await page.goto(listingUrl, { waitUntil: 'domcontentloaded', timeout: 40000 });
      await new Promise(r => setTimeout(r, 1500));
      const links = await page.$$eval('a[href]', els => els.map(e => e.href));
      for (const l of links) if (AGENCY.offerUrlPattern.test(l)) offerUrls.add(l.split('#')[0].split('?')[0]);
    } catch (e) {
      console.error(`listing échec ${listingUrl}: ${e.message.slice(0, 80)}`);
    }
  }
  console.error(`[${AGENCY.name}] ${offerUrls.size} pages d'offres`);

  const offers = [];
  let i = 0;
  for (const url of offerUrls) {
    i++;
    const result = await scrapeOffer(page, url, AGENCY);
    for (const o of result) {
      if (o.error) {
        console.error(`  [${i}/${offerUrls.size}] ERREUR ${url}`);
      } else {
        offers.push(o);
        console.error(`  [${i}/${offerUrls.size}] ${url.split('/').slice(-2)[0]}: ${o.date_start || '?'} → ${o.price_eur}€`);
      }
    }
  }

  await browser.close();
  console.log(JSON.stringify(offers, null, 2));
}

main().catch(e => { console.error('FATAL', e); process.exit(1); });
