#!/usr/bin/env node
/**
 * Scraper d'offres Omra — v1 (omrapourtous.com mappé).
 * Visite les pages listing, collecte les URL d'offres, puis extrait
 * titre / prix / dates / hôtels via JSON-LD (Product + FAQ) et le HTML.
 * Sortie : JSON normalisé sur stdout.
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
  // lien d'une offre = /tour/...
  offerUrlPattern: /\/tour\//,
};

const MONTHS = '(janvier|fevrier|février|mars|avril|mai|juin|juillet|aout|août|septembre|octobre|novembre|decembre|décembre|ramadan)';
const CITIES = '(Paris|Lyon|Marseille|Bruxelles|Genève|Genève|Toulouse|Nice|Bordeaux)';

function cleanText(s) {
  return (s || '').replace(/\s+/g, ' ').trim();
}

function parseTitle(title) {
  const t = cleanText(title);
  const monthMatch = t.match(new RegExp(MONTHS + '\\s+(\\d{4})', 'i'));
  const cityMatch = t.match(new RegExp(CITIES, 'i'));
  const starsMatch = t.match(/(\d)\s*\*?/);
  return {
    month: monthMatch ? monthMatch[1].replace(/fevrier/i, 'Février').replace(/aout/i, 'Août').replace(/decembre/i, 'Décembre') + ' ' + monthMatch[2] : null,
    city: cityMatch ? cityMatch[1] : null,
    stars: starsMatch ? parseInt(starsMatch[1]) : null,
  };
}

function extractJsonLd(html) {
  const blocks = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    try {
      const d = JSON.parse(m[1]);
      blocks.push(d);
    } catch (e) { /* ignore */ }
  }
  return blocks;
}

function findProduct(blocks) {
  for (const b of blocks) {
    const list = b['@graph'] || (Array.isArray(b) ? b : [b]);
    for (const item of list) {
      if (item && item['@type'] === 'Product') return item;
    }
    if (b['@type'] === 'Product') return b;
  }
  return null;
}

function findFaq(blocks) {
  for (const b of blocks) {
    const list = b['@graph'] || (Array.isArray(b) ? b : [b]);
    for (const item of list) {
      if (item && item['@type'] === 'FAQPage') return item;
    }
    if (b['@type'] === 'FAQPage') return b;
  }
  return null;
}

function extractMinPrice(faq) {
  if (!faq || !faq.mainEntity) return null;
  const qs = Array.isArray(faq.mainEntity) ? faq.mainEntity : [faq.mainEntity];
  for (const q of qs) {
    const txt = (q.acceptedAnswer && q.acceptedAnswer.text) || '';
    const m = txt.match(/(\d[\d\s\u00a0]*(?:\.\d+)?)\s*€/);
    if (m) return parseInt(m[1].replace(/[\s\u00a0]/g, ''));
  }
  return null;
}

function extractDates(html) {
  const dates = [];
  const re = /Départ\s+le\s+(\d{2})\/(\d{2})\/(\d{4})/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    dates.push(`${m[3]}-${m[2]}-${m[1]}`);
  }
  dates.sort();
  return dates.length ? { start: dates[0], end: dates[dates.length - 1], count: dates.length } : null;
}

function extractDuration(html) {
  // total : soit "N nuits" isolé, soit somme Makkah+Médine (calculée plus bas)
  const m = html.match(/(?:durée|séjour)\s*[^<]*?(\d+)\s*nuits/i) || html.match(/>(\d+)\s*nuits</i);
  return m ? parseInt(m[1]) : null;
}

function extractHotelsAndNights(html) {
  const out = { makkah: null, medinah: null, makkah_nights: null, medina_nights: null };
  const re = /hôtel\s+(?:5\*|4\*|3\*)?\s*à\s+(Makkah|Médine|Medine)\s*:\s*(.+?)\s*pendant\s+(\d+)\s*nuits/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const place = m[1].toLowerCase().startsWith('mak') ? 'makkah' : 'medinah';
    let name = m[2]
      .replace(/&nbsp;/g, ' ')
      .replace(/\(ou similaire[^)]*\)/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    const nights = parseInt(m[3]);
    if (place === 'makkah') { out.makkah = name; out.makkah_nights = nights; }
    else { out.medinah = name; out.medina_nights = nights; }
  }
  return out;
}

async function scrapeOffer(page, url, agency) {
  let html = '';
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await new Promise(r => setTimeout(r, 1500)); // laisser le JS se charger
    html = await page.content();
  } catch (e) {
    return { url, error: 'fetch_failed: ' + e.message.slice(0, 80) };
  }

  const blocks = extractJsonLd(html);
  const product = findProduct(blocks);
  const faq = findFaq(blocks);

  const title = product ? cleanText(product.name) : cleanText((html.match(/<title>([^<]*)<\/title>/) || [])[1] || '');
  const parsed = parseTitle(title);
  const priceMin = extractMinPrice(faq) || (product?.offers?.price ? parseInt(product.offers.price) : null);
  const availability = product?.offers?.availability || null;
  const dates = extractDates(html);
  const h = extractHotelsAndNights(html);
  const duration = extractDuration(html) || ((h.makkah_nights && h.medina_nights) ? h.makkah_nights + h.medina_nights : null);
  const productId = product?.productID || null;

  // source_hash stable : agence + identifiant produit/URL
  const hash = crypto.createHash('md5').update(agency.name + '|' + (productId || url)).digest('hex').slice(0, 12);

  return {
    agency_name: agency.name,
    agency_url: agency.url,
    offer_title: title,
    offer_url: url,
    price_eur: priceMin,
    month_departure: parsed.month,
    departure_city: parsed.city,
    duration_nights: duration,
    makkah_nights: h.makkah_nights,
    medina_nights: h.medina_nights,
    hotel_makkah: h.makkah,
    hotel_medinah: h.medinah,
    date_start: dates?.start || null,
    date_end: dates?.end || null,
    dates_count: dates?.count || 0,
    availability: availability,
    product_id: productId,
    source_hash: 'scrape_' + hash,
    formula_type: 'essentiel',
  };
}

async function main() {
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36');

  // 1. collecter les URL d'offres depuis les pages listing
  const offerUrls = new Set();
  for (const listingUrl of AGENCY.listingPages) {
    try {
      await page.goto(listingUrl, { waitUntil: 'domcontentloaded', timeout: 40000 });
      await new Promise(r => setTimeout(r, 1500));
      const links = await page.$$eval('a[href]', els => els.map(e => e.href));
      for (const l of links) {
        if (AGENCY.offerUrlPattern.test(l)) offerUrls.add(l.split('#')[0].split('?')[0]);
      }
    } catch (e) {
      console.error(`listing échec ${listingUrl}: ${e.message.slice(0, 80)}`);
    }
  }
  console.error(`[${AGENCY.name}] ${offerUrls.size} offres trouvées`);

  // 2. scraper chaque offre
  const offers = [];
  let i = 0;
  for (const url of offerUrls) {
    i++;
    const offer = await scrapeOffer(page, url, AGENCY);
    offers.push(offer);
    if (offer.error) {
      console.error(`  [${i}/${offerUrls.size}] ERREUR ${url}`);
    } else {
      console.error(`  [${i}/${offerUrls.size}] ${offer.price_eur || '?'}€ ${offer.month_departure || '?'} ${offer.departure_city || '?'} — ${offer.offer_title.slice(0, 50)}`);
    }
  }

  await browser.close();

  // 3. sortie JSON
  console.log(JSON.stringify(offers, null, 2));
}

main().catch(e => { console.error('FATAL', e); process.exit(1); });
