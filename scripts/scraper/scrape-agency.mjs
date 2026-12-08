#!/usr/bin/env node
/**
 * Scraper d'offres Omra — multi-agences (config par site).
 * Une ligne par DATE de départ ; prix = minimum (chambre Quadruple).
 * Chaque agence a son parseur (parseOffers) : structures différentes.
 */
import puppeteer from 'puppeteer';
import crypto from 'crypto';
import parseAlsirate from './parsers/alsirate.js';
import parseHajjomra from './parsers/hajjomra.js';
import parseHaramain from './parsers/haramain.js';
import parseSabile from './parsers/sabile.js';
import parseAlmaqam from './parsers/almaqam.js';
import parseAlhayat from './parsers/alhayat.js';
import parseLabbayk from './parsers/labbayk.js';
import parseOmragate from './parsers/omragate.js';
import parseOmraSounnah from './parsers/omrasounnah.js';

const MONTHS = '(janvier|fevrier|février|mars|avril|mai|juin|juillet|aout|août|septembre|octobre|novembre|decembre|décembre|ramadan)';
const CITIES = '(Paris|Lyon|Marseille|Bruxelles|Genève|Toulouse|Nice|Bordeaux)';

const MONTH_NUM = { janvier: 1, fevrier: 2, février: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, août: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, décembre: 12 };

function cleanText(s) {
  return (s || '').replace(/\s+/g, ' ').replace(/&nbsp;/g, ' ').replace(/&rsquo;/g, "'").trim();
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
function monthToNum(m) { return MONTH_NUM[(m || '').toLowerCase()] || null; }
function pad(n) { return String(n).padStart(2, '0'); }
function durationFromDates(a, b) {
  if (!a || !b) return null;
  const d1 = new Date(a), d2 = new Date(b);
  return Math.max(1, Math.round((d2 - d1) / 86400000));
}

function cleanHotelName(s) {
  return cleanText(s)
    .replace(/\(ou similaire[^)]*\)/gi, '')
    .replace(/pendant\s+\d+\s*nuits/gi, '')
    .replace(/–.*$/, '')
    .trim();
}

/** Cherche le premier prix (nombre + €) à proximité d'un mot-clé, en ignorant les balises HTML. */
function priceNear(html, keyword) {
  const i = html.indexOf(keyword);
  if (i < 0) return null;
  const win = html.slice(i, i + 160).replace(/<[^>]+>/g, ' ');
  const m = win.match(/(\d[\d\s\u00a0]{1,8})\s*€/);
  return m ? parseInt(m[1].replace(/[\s\u00a0]/g, '')) : null;
}

function extractJsonLd(html) {
  const blocks = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) { try { blocks.push(JSON.parse(m[1])); } catch (e) {} }
  return blocks;
}
function findType(blocks, type) {
  for (const b of blocks) {
    const list = b['@graph'] || (Array.isArray(b) ? b : [b]);
    for (const item of list) if (item && item['@type'] === type) return item;
    if (b['@type'] === type) return b;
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

/* ============================================================
 * PARSEURS PAR AGENCE
 * ============================================================ */

// --- Omra Pour Tous : page = plusieurs « Départ le JJ/MM/AAAA » × 4 chambres ---
function parseOmraPourTous(html, url, agency) {
  const blocks = extractJsonLd(html);
  const product = findType(blocks, 'Product');
  const faq = findType(blocks, 'FAQPage');
  const title = product ? cleanText(product.name) : cleanText((html.match(/<title>([^<]*)<\/title>/) || [])[1] || '');
  const tm = title.match(new RegExp(MONTHS + '\\s+(\\d{4})', 'i'));
  const cm = title.match(new RegExp(CITIES, 'i'));
  const month = tm ? cap(tm[1]) + ' ' + tm[2] : null;
  const city = cm ? cm[1] : null;
  const pageMin = extractMinPriceFromFaq(faq) || (product?.offers?.price ? parseInt(product.offers.price) : null);
  const availability = product?.offers?.availability || null;
  const productId = product?.productID || null;
  const duration = (html.match(/(?:&nbsp;|\s)(\d+)\s*nuits/i) || html.match(/(\d+)\s*nuits/i))?.[1] || null;
  const airlineM = html.match(/compagnies identifiables sur cette page sont\s*([^.<]+)/i);
  const airline = airlineM ? cleanText(airlineM[1]) : null;

  const dateMatches = [...html.matchAll(/Départ\s+le\s+(\d{2})\/(\d{2})\/(\d{4})/gi)];
  const tarifPositions = [...html.matchAll(/class="tarifs-sejour"/g)].map(m => m.index);
  const out = [];

  for (let i = 0; i < dateMatches.length; i++) {
    const dm = dateMatches[i];
    const date = `${dm[3]}-${dm[2]}-${dm[1]}`;
    const datePos = dm.index;
    const nextDatePos = i + 1 < dateMatches.length ? dateMatches[i + 1].index : html.length;
    const tarifPos = tarifPositions.find(t => t > datePos && t < nextDatePos);
    if (tarifPos == null) continue;

    const segment = html.slice(datePos, nextDatePos);
    const prices = [...segment.matchAll(/tarif-prix[^>]*>([\d\s\u00a0]+)\s*€/g)].map(m => parseInt(m[1].replace(/[\s\u00a0]/g, ''))).filter(Boolean);
    const makkah = (segment.match(/hôtel\s+(?:5\*|4\*|3\*)?\s*à\s+Makkah\s*:\s*([^<(]+)/i) || [])[1];
    const medinah = (segment.match(/hôtel\s+(?:5\*|4\*|3\*)?\s*à\s+Médine\s*:\s*([^<(]+)/i) || [])[1];

    const hash = crypto.createHash('md5').update(agency.name + '|' + (productId || url) + '|' + date + '|' + (prices[0] || 0) + '|' + cleanHotelName(makkah)).digest('hex').slice(0, 12);
    out.push({
      agency_name: agency.name, agency_url: agency.url,
      offer_title: title, offer_url: url,
      price_eur: prices.length ? Math.min(...prices) : pageMin,
      month_departure: month, departure_city: city,
      duration_nights: duration ? parseInt(duration) : null,
      hotel_makkah: cleanHotelName(makkah), hotel_medinah: cleanHotelName(medinah),
      date_start: date, date_end: null,
      airline,
      availability, source_hash: 'scrape_' + hash, formula_type: 'essentiel',
    });
  }
  return out;
}

// --- Pelerinhajj : 1 offre = 1 page, « du JJ au JJ Mois AAAA » dans le titre ---
function parsePelerinhajj(html, url, agency) {
  const title = cleanText((html.match(/<title>([^<]*)<\/title>/) || [])[1] || '');
  let date_start = null, date_end = null, month = null;
  // « du 03 au 12 Décembre 2026 » (même mois)
  let dr = title.match(/du\s+(\d{1,2})\s+au\s+(\d{1,2})\s+([a-zA-ZÀ-ÿûéèê]+)\s+(\d{4})/i);
  if (dr) {
    const mn = monthToNum(dr[3]);
    month = cap(dr[3]) + ' ' + dr[4];
    if (mn) {
      date_start = `${dr[4]}-${pad(mn)}-${pad(dr[1])}`;
      date_end = `${dr[4]}-${pad(mn)}-${pad(dr[2])}`;
    }
  } else {
    // « du 23 décembre au 01 janvier 2027 » (à cheval sur 2 mois)
    dr = title.match(/du\s+(\d{1,2})\s+([a-zA-ZÀ-ÿûéèê]+)\s+au\s+(\d{1,2})\s+([a-zA-ZÀ-ÿûéèê]+)\s+(\d{4})/i);
    if (dr) {
      const mn1 = monthToNum(dr[2]);
      const mn2 = monthToNum(dr[4]);
      if (mn1 && mn2) {
        const year = parseInt(dr[5]);
        // si le mois de fin est AVANT le mois de début (déc → janv), le départ est l'année d'avant
        const startYear = mn2 < mn1 ? year - 1 : year;
        month = cap(dr[2]) + ' ' + startYear;
        date_start = `${startYear}-${pad(mn1)}-${pad(dr[1])}`;
        date_end = `${year}-${pad(mn2)}-${pad(dr[3])}`;
      }
    }
  }
  const price_eur = priceNear(html, 'À partir de') || priceNear(html, 'Quadruple');
  const cityM = html.match(/départ de\s*(Paris|Lyon|Marseille|Bruxelles)/i) || url.match(/(paris|lyon|marseille|bruxelles)/i);
  const city = cityM ? cap(cityM[1]) : null;
  const hotels = [...html.matchAll(/[Hh]ôtel\s+([A-Z][A-Za-zÀ-ÿ\s]+?)\s+(\d)\s*[★*]/g)].map(m => m[1].trim());
  // Compagnie : « aller-retour (X) » ou « VOL CONFIRMÉ - X » (souvent en majuscules).
  const airlineM = html.match(/aller-retour\s*\(([^)]+)\)/i)
    || html.match(/VOL\s*CONFIRM[ÉE]?\s*[-–—:]\s*([A-ZÀ-ÿ&;]+(?:\s+[A-ZÀ-ÿ&;]+)*)/i);
  let airline = null;
  if (airlineM) {
    airline = cleanText(airlineM[1])
      .replace(/&#8211;|&#x2013;|&ndash;/g, '–')
      .replace(/[–—]\s*(retour|aller|direct|sans escale|vol)\b.*$/i, '')
      .replace(/\s+(airlines?|airways)$/i, '')
      .replace(/\b\w+/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
      .trim();
  }

  const hash = crypto.createHash('md5').update(agency.name + '|' + url + '|' + (date_start || '') + '|' + (price_eur || 0)).digest('hex').slice(0, 12);
  return [{
    agency_name: agency.name, agency_url: agency.url,
    offer_title: title, offer_url: url,
    price_eur,
    month_departure: month, departure_city: city,
    duration_nights: durationFromDates(date_start, date_end),
    hotel_makkah: hotels[0] || null, hotel_medinah: hotels[1] || null,
    airline,
    date_start, date_end,
    source_hash: 'scrape_' + hash, formula_type: 'essentiel',
  }];
}

// --- Tawaf : 1 offre = 1 page, « À partir de X € », date dans le titre/URL ---
function parseTawaf(html, url, agency) {
  const title = cleanText((html.match(/<title>([^<]*)<\/title>/) || [])[1] || '');
  const yearM = title.match(/(20\d{2})/);
  const year = yearM ? yearM[1] : null;
  const dm = title.match(new RegExp(`dès le\\s+(\\d{1,2})\\s+${MONTHS}`, 'i'))
    || title.match(new RegExp(`du\\s+(\\d{1,2})\\s+au\\s+\\d{1,2}\\s+${MONTHS}`, 'i'))
    || title.match(new RegExp(`(\\d{1,2})\\s+${MONTHS}\\s+(?:20\\d{2})`, 'i'))
    || url.match(new RegExp(`(\\d{1,2})-${MONTHS}`, 'i'));
  let date_start = null, month = null;
  if (dm && year) {
    const mn = monthToNum(dm[2]);
    const mnStr = dm[2].toLowerCase().replace(/fevrier/g, 'février').replace(/aout/g, 'août').replace(/decembre/g, 'décembre');
    month = cap(mnStr) + ' ' + year;
    if (mn) date_start = `${year}-${pad(mn)}-${pad(dm[1])}`;
  } else if (year) {
    // « du 9 février au 11 mars » (à cheval sur 2 mois)
    const cross = title.match(new RegExp(`du\\s+(\\d{1,2})\\s+${MONTHS}\\s+au\\s+(\\d{1,2})\\s+${MONTHS}`, 'i'));
    if (cross) {
      const mn1 = monthToNum(cross[2]);
      const mn2 = monthToNum(cross[4]);
      if (mn1 && mn2) {
        const startYear = mn2 < mn1 ? year - 1 : year;
        date_start = `${startYear}-${pad(mn1)}-${pad(cross[1])}`;
        month = cap(cross[2].toLowerCase().replace(/fevrier/g, 'février').replace(/decembre/g, 'décembre')) + ' ' + year;
      }
    }
  }

  // page générique (pas une vraie offre) → ignorer
  if (!date_start) return [];

  const price_eur = priceNear(html, 'À partir de');
  const cityM = html.match(/départ de\s*(Paris|Lyon|Marseille|Bruxelles|Toulouse|Nice|Bordeaux)/i);
  const departure_city = cityM ? cap(cityM[1]) : 'Paris';
  // compagnie : « avec la Saudia Airlines, du 19 au 26 … »
  const airlineM = html.match(/avec (?:la|les)\s+([A-Za-zÀ-ÿ]+(?:\s+[A-Za-zÀ-ÿ]+)*)/i);
  const airline = airlineM ? cleanText(airlineM[1]).replace(/\s+(airlines?|airways)$/i, '') : null;
  // retour + durée : « du 19 au 26 Décembre 2026 », « 7 nuits »
  const rangeM = html.match(/du\s+(\d{1,2})\s+au\s+(\d{1,2})\s+([A-Za-zÀ-ÿûéèê]+)\s+(\d{4})/i);
  let date_end = null;
  if (rangeM) {
    const rmn = monthToNum(rangeM[3]);
    if (rmn && date_start) date_end = `${rangeM[4]}-${pad(rmn)}-${pad(rangeM[2])}`;
  }
  const nightsM = html.match(/(\d+)\s*nuit/i);
  const duration_nights = nightsM ? parseInt(nightsM[1]) : null;
  // hôtels : « Hôtel à La Mecque ★★★★★ Conrad » / « Hôtel à Médine Bosphorus »
  const makkahM = html.match(/Hôtel à La Mecque[^A-Za-zÀ-ÿ]*([A-Za-zÀ-ÿ]+)/i);
  const medinahM = html.match(/Hôtel à Médine\s*[★*]*\s*([A-Za-zÀ-ÿ]+)/i);
  const hash = crypto.createHash('md5').update(agency.name + '|' + url + '|' + (date_start || '') + '|' + (price_eur || 0)).digest('hex').slice(0, 12);
  return [{
    agency_name: agency.name, agency_url: agency.url,
    offer_title: title, offer_url: url,
    price_eur,
    month_departure: month, departure_city,
    duration_nights,
    hotel_makkah: makkahM ? makkahM[1] : null,
    hotel_medinah: medinahM ? medinahM[1] : null,
    airline,
    date_start, date_end,
    source_hash: 'scrape_' + hash, formula_type: 'essentiel',
  }];
}

// --- Omra Discount : offres INLINE sur les pages mensuelles (cartes <article class="odsc">) ---
// --- Omra Discount : data-hotels="slug1|slug2" → {makkah, medinah} ---
function parseDataHotels(raw) {
  if (!raw) return { makkah: null, medinah: null };
  const slugs = raw.split('|').map((s) => s.trim()).filter(Boolean);
  if (!slugs.length) return { makkah: null, medinah: null };
  const name = (s) => s.split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  const isMedinah = (s) => /madinah|medina|medine/i.test(s);
  const makkah = slugs.filter((s) => !isMedinah(s)).map(name).join(' / ') || null;
  const medinah = slugs.filter((s) => isMedinah(s)).map(name).join(' / ') || null;
  return { makkah, medinah };
}

/** Calcule la date de retour à partir de la date de départ + nombre de nuits. */
function computeDateEnd(date_start, duration_nights) {
  if (!date_start || !duration_nights) return null;
  const d = new Date(date_start + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + duration_nights);
  return d.toISOString().split('T')[0];
}

function parseOmraDiscount(html, url, agency) {
  const offers = [];
  const cards = html.split(/<article\s+class="odsc/);
  for (let i = 1; i < cards.length; i++) {
    const card = cards[i];
    const priceM = card.match(/data-prix="(\d+)"/);
    const dureeM = card.match(/data-duree="(\d+)"/);
    const titleM = card.match(/odsc-title"><a href="([^"]+)">([^<]+)<\/a>/);
    if (!priceM || !titleM) continue;
    const price_eur = parseInt(priceM[1]);
    const title = cleanText(titleM[2]);
    const offer_url = new URL(titleM[1], agency.url).href.split('?')[0];
    const is_complet = /^\s*is-complet/.test(card);
    const duration_nights = dureeM ? parseInt(dureeM[1]) : null;

    let date_start = null, date_end = null, month = null;
    const dr = title.match(new RegExp(`du\\s+(\\d{1,2})\\s+au\\s+(\\d{1,2})\\s+${MONTHS}\\s+(\\d{4})`, 'i'));
    if (dr) {
      const mn = monthToNum(dr[3]);
      month = cap(dr[3].toLowerCase().replace(/decembre/g, 'décembre').replace(/fevrier/g, 'février').replace(/aout/g, 'août')) + ' ' + dr[4];
      if (mn) {
        date_start = `${dr[4]}-${pad(mn)}-${pad(dr[1])}`;
        date_end = `${dr[4]}-${pad(mn)}-${pad(dr[2])}`;
      }
    } else {
      const cross = title.match(new RegExp(`du\\s+(\\d{1,2})\\s+${MONTHS}\\s+au\\s+(\\d{1,2})\\s+${MONTHS}\\s+(\\d{4})`, 'i'));
      if (cross) {
        const mn1 = monthToNum(cross[2]);
        const mn2 = monthToNum(cross[4]);
        if (mn1 && mn2) {
          const y = parseInt(cross[5]);
          const startYear = mn2 < mn1 ? y - 1 : y;
          date_start = `${startYear}-${pad(mn1)}-${pad(cross[1])}`;
          date_end = `${y}-${pad(mn2)}-${pad(cross[3])}`;
          month = cap(cross[2].toLowerCase().replace(/decembre/g, 'décembre').replace(/fevrier/g, 'février')) + ' ' + startYear;
        }
      }
    }
    if (!date_start) continue;

    // identité complète de l'offre : 2 cartes même date+prix mais hôtels/compagnie différents = 2 offres
    const hotelsRaw = (card.match(/data-hotels="([^"]*)"/) || [])[1] || '';
    const airline = (card.match(/data-airline="([^"]*)"/) || [])[1] || '';
    const hotels = parseDataHotels(hotelsRaw);
    const hash = crypto.createHash('md5').update(agency.name + '|' + offer_url + '|' + date_start + '|' + price_eur + '|' + hotelsRaw + '|' + airline).digest('hex').slice(0, 12);
    offers.push({
      agency_name: agency.name, agency_url: agency.url,
      offer_title: title, offer_url,
      price_eur,
      month_departure: month, departure_city: 'Paris',
      duration_nights,
      hotel_makkah: hotels.makkah, hotel_medinah: hotels.medinah,
      airline: airline ? cap(airline) : null,
      date_start, date_end, is_complet,
      source_hash: 'scrape_' + hash, formula_type: 'essentiel',
    });
  }
  return offers;
}
// --- Medin Voyages : offres INLINE (Elementor), « Départ DD Mois AAAA » + « Chambre quadruple X€/pers » ---
function parseMedinVoyages(html, url, agency) {
  const offers = [];
  const blocks = html.split(/Départ\s+(\d{2}\s+[A-Za-zéû]+\s+\d{4})/);
  for (let i = 1; i + 1 < blocks.length; i += 2) {
    const dateStr = blocks[i];
    const content = blocks[i + 1];
    const dm = dateStr.match(/(\d{2})\s+([A-Za-zéû]+)\s+(\d{4})/);
    if (!dm) continue;
    const mn = monthToNum(dm[2]);
    if (!mn) continue;
    const date_start = `${dm[3]}-${pad(mn)}-${dm[1]}`;
    // 1er « X€/pers » = prix quadruple (minimum)
    const priceM = content.match(/(\d[\d\s\u00a0]*)\s*€\s*\/\s*pers/);
    if (!priceM) continue;
    const price_eur = parseInt(priceM[1].replace(/[\s\u00a0]/g, ''));
    const nightsM = content.match(/(\d+)\s*nuits/);
    const duration_nights = nightsM ? parseInt(nightsM[1]) : null;
    const is_complet = /complet/i.test(content);
    const airlineM = html.match(/Vols\s+([A-ZÀ-ÿ]+(?:\s+[A-ZÀ-ÿ]+)?)\s*</i);
    const airline = airlineM ? cleanText(airlineM[1]) : null;
    const mnStr = dm[2].toLowerCase().replace(/decembre/g, 'décembre').replace(/fevrier/g, 'février').replace(/aout/g, 'août');
    const month = cap(mnStr) + ' ' + dm[3];
    const hash = crypto.createHash('md5').update(agency.name + '|' + url + '|' + date_start + '|' + price_eur).digest('hex').slice(0, 12);
    offers.push({
      agency_name: agency.name, agency_url: agency.url,
      offer_title: `Omra ${dm[2]} ${dm[3]}`, offer_url: url,
      price_eur,
      month_departure: month, departure_city: 'Paris',
      duration_nights,
      hotel_makkah: null, hotel_medinah: null,
      airline,
      date_start, date_end: null, is_complet,
      source_hash: 'scrape_' + hash, formula_type: 'essentiel',
    });
  }
  return offers;
}

const AGENCIES = [
  {
    name: 'Omra Pour Tous',
    url: 'https://omrapourtous.com/',
    listingPages: [
      'https://omrapourtous.com/omra-2026-omra-2027/',
      'https://omrapourtous.com/omra-ramadan/',
      'https://omrapourtous.com/omra-ramadan-2027/',
    ],
    offerUrlPattern: /\/tour\//,
    parseOffers: parseOmraPourTous,
  },
  {
    name: 'Pelerinhajj',
    url: 'https://pelerinhajj.com/',
    listingPages: [
      'https://pelerinhajj.com/omra-2026/',
      'https://pelerinhajj.com/omra-decembre/',
      'https://pelerinhajj.com/omra-janvier/',
      'https://pelerinhajj.com/omra-ramadan/',
      'https://pelerinhajj.com/omra-mars/',
      'https://pelerinhajj.com/omra-avril/',
      'https://pelerinhajj.com/omra-mai/',
      'https://pelerinhajj.com/omra-juin/',
      'https://pelerinhajj.com/omra-juillet/',
      'https://pelerinhajj.com/omra-aout/',
      'https://pelerinhajj.com/omra-septembre/',
      'https://pelerinhajj.com/omra-octobre/',
      'https://pelerinhajj.com/omra-novembre/',
      'https://pelerinhajj.com/omra-bruxelles/',
      'https://pelerinhajj.com/omra-lyon/',
      'https://pelerinhajj.com/omra-marseille/',
      'https://pelerinhajj.com/omra-pas-chere/',
    ],
    offerUrlPattern: /\/omra-du-/,
    parseOffers: parsePelerinhajj,
  },
  {
    name: 'TAWAF',
    url: 'https://www.tawaf.fr/',
    listingPages: [
      'https://www.tawaf.fr/omra-2026-2027',
      'https://www.tawaf.fr/omra-decembre',
      'https://www.tawaf.fr/omra-janvier',
      'https://www.tawaf.fr/omra-fevrier',
      'https://www.tawaf.fr/omra-mars',
      'https://www.tawaf.fr/omra-avril',
      'https://www.tawaf.fr/omra-mai',
      'https://www.tawaf.fr/omra-juin',
      'https://www.tawaf.fr/omra-juillet',
      'https://www.tawaf.fr/omra-aout',
      'https://www.tawaf.fr/omra-septembre',
      'https://www.tawaf.fr/omra-octobre',
      'https://www.tawaf.fr/omra-novembre',
      'https://www.tawaf.fr/omra-ramadan',
    ],
    offerUrlPattern: /\/omra-[a-zéû]+-\d{2,}/,
    parseOffers: parseTawaf,
  },
  {
    name: 'Omra Discount',
    url: 'https://www.omradiscount.fr/',
    inline: true,
    listingPages: [
      'https://www.omradiscount.fr/omra-decembre',
      'https://www.omradiscount.fr/omra-janvier',
      'https://www.omradiscount.fr/omra-fevrier',
      'https://www.omradiscount.fr/omra-mars',
      'https://www.omradiscount.fr/omra-avril',
      'https://www.omradiscount.fr/omra-mai',
      'https://www.omradiscount.fr/omra-juin',
      'https://www.omradiscount.fr/omra-juillet',
      'https://www.omradiscount.fr/omra-aout',
      'https://www.omradiscount.fr/omra-septembre',
      'https://www.omradiscount.fr/omra-octobre',
      'https://www.omradiscount.fr/omra-novembre',
      'https://www.omradiscount.fr/omra-ramadan',
    ],
    parseOffers: parseOmraDiscount,
  },
  {
    name: 'Medin Voyages',
    url: 'https://medinvoyages.com/',
    inline: true,
    listingPages: [
      'https://medinvoyages.com/omras/omra-decembre/',
      'https://medinvoyages.com/omras/omra-janvier/',
      'https://medinvoyages.com/omras/omra-novembre/',
      'https://medinvoyages.com/omras/omra-octobre/',
      'https://medinvoyages.com/omras/omra-ramadan/',
      'https://medinvoyages.com/omras/omra-septembre-2026/',
    ],
    parseOffers: parseMedinVoyages,
  },
  {
    name: 'Alsirate Voyage',
    url: 'https://www.alsiratevoyage.com/',
    listingPages: [
      'https://www.alsiratevoyage.com/omra-decembre/',
      'https://www.alsiratevoyage.com/omra-janvier/',
      'https://www.alsiratevoyage.com/omra-debut-ramadan/',
      'https://www.alsiratevoyage.com/omra-milieu-ramadan/',
      'https://www.alsiratevoyage.com/omra-fin-ramadan/',
      'https://www.alsiratevoyage.com/omra-ramadan-mois-complet/',
      'https://www.alsiratevoyage.com/omra-ramadan-depart-bruxelles/',
      'https://www.alsiratevoyage.com/omra-ramadan/',
    ],
    // Mode DÉTAIL : les pages listing n'ont ni compagnie ni hôtels.
    // Les fiches détail contiennent une année (/omra-ramadan-2027-…-du-10-au-19-fevrier/)
    // → on exige \d{4} pour écarter les listings courts (/omra-decembre/, /omra-ramadan/…).
    offerUrlPattern: /\/omra-[a-z0-9-]+-\d{4}-/,
    parseOffers: parseAlsirate,
  },
  {
    name: 'MERIDIANIS',
    url: 'https://www.hajjomra.com/',
    // Mode DÉTAIL : les pages /page/omra n'ont ni compagnie ni hôtels.
    // On suit les liens /tour/<slug> (1 offre par page) ; /tour/ramadan est une
    // page listing (menu) → exclue du pattern.
    listingPages: ['https://www.hajjomra.com/page/omra'],
    offerUrlPattern: /\/tour\/(?!ramadan(?:$|[\/?#]))[a-z0-9-]+/,
    parseOffers: parseHajjomra,
  },
  {
    name: 'Haramain Voyages',
    url: 'https://www.haramainvoyages.com/',
    listingPages: [
      'https://www.haramainvoyages.com/',
      'https://www.haramainvoyages.com/omra',
      'https://www.haramainvoyages.com/nos-omra-ramadan/',
    ],
    offerUrlPattern: /\/tour\/omra-/,
    parseOffers: parseHaramain,
  },
  {
    name: 'Sabile Voyages',
    url: 'https://sabilevoyages.com/',
    listingPages: [
      'https://sabilevoyages.com/omra-decembre/',
      'https://sabilevoyages.com/omra-janvier/',
      'https://sabilevoyages.com/omra-ramadan-2027/',
      'https://sabilevoyages.com/omra-avril/',
      'https://sabilevoyages.com/omra-juillet/',
      'https://sabilevoyages.com/omra-aout/',
      'https://sabilevoyages.com/omra-octobre/',
      'https://sabilevoyages.com/omra-novembre/',
      'https://sabilevoyages.com/omra-paris/',
      'https://sabilevoyages.com/omra-lyon/',
      'https://sabilevoyages.com/omra-casablanca/',
    ],
    offerUrlPattern: /\/tour\/[a-z0-9-]+/,
    parseOffers: parseSabile,
  },
  {
    name: 'Al Maqam Voyages',
    url: 'https://almaqamvoyages.com/',
    inline: true,
    listingPages: [
      'https://almaqamvoyages.com/omra-decembre/',
      'https://almaqamvoyages.com/omra-janvier/',
      'https://almaqamvoyages.com/omra-novembre/',
      'https://almaqamvoyages.com/omra-avril/',
      'https://almaqamvoyages.com/omra-juillet/',
      'https://almaqamvoyages.com/omra-aout/',
      'https://almaqamvoyages.com/omra-septembre/',
      'https://almaqamvoyages.com/omra-octobre/',
      'https://almaqamvoyages.com/omra-ramadan/',
    ],
    parseOffers: parseAlmaqam,
  },
  {
    name: 'Omra Gate',
    url: 'https://omragate.fr/',
    listingPages: ['https://omragate.fr/departs'],
    offerUrlPattern: /\/departs\/[a-zéû]+-\d{4}/,
    parseOffers: parseOmragate,
  },
  {
    name: 'Labbayk Voyages',
    url: 'https://www.labbayk.fr/',
    // SPA React : les liens /voyage/ n'apparaissent qu'après hydratation (~2,6 s).
    waitMs: 3500,
    listingPages: ['https://www.labbayk.fr/explore'],
    offerUrlPattern: /\/voyage\//,
    parseOffers: parseLabbayk,
  },
  {
    name: 'Al Hayat Voyages',
    url: 'https://www.alhayat-voyages.com/',
    listingPages: [
      'https://www.alhayat-voyages.com/omra/',
      'https://www.alhayat-voyages.com/',
    ],
    offerUrlPattern: /\/tour\//,
    parseOffers: parseAlhayat,
  },
  {
    name: 'Omra Sounnah',
    url: 'https://www.omrasounnah.com/',
    inline: true,
    listingPages: ['https://www.omrasounnah.com/omra/'],
    parseOffers: parseOmraSounnah,
  },
];

/* ============================================================
 * ORCHESTRATION
 * ============================================================ */
async function scrapeAgency(page, agency) {
  // mode INLINE : les offres sont directement sur les pages de listing (pas de page détail)
  if (agency.inline) {
    const offers = [];
    for (const listingUrl of agency.listingPages) {
      try {
        await page.goto(listingUrl, { waitUntil: 'networkidle2', timeout: 45000 });
        await new Promise(r => setTimeout(r, agency.waitMs || 1500));
        const html = await page.content();
        const result = agency.parseOffers(html, listingUrl, agency);
        offers.push(...result);
        console.error(`[${agency.name}] ${listingUrl}: ${result.length} offres`);
      } catch (e) {
        console.error(`  listing échec ${listingUrl}: ${e.message.slice(0, 70)}`);
      }
    }
    return offers;
  }

  const offerUrls = new Set();
  for (const listingUrl of agency.listingPages) {
    try {
      // networkidle2 + waitMs : nécessaire pour les SPA (liens rendus côté client).
      await page.goto(listingUrl, { waitUntil: 'networkidle2', timeout: 45000 });
      await new Promise(r => setTimeout(r, agency.waitMs || 2500));
      const links = await page.$$eval('a[href]', els => els.map(e => e.href));
      for (const l of links) if (agency.offerUrlPattern.test(l)) offerUrls.add(l.split('#')[0].split('?')[0]);
    } catch (e) {
      console.error(`  listing échec ${listingUrl}: ${e.message.slice(0, 70)}`);
    }
  }
  console.error(`[${agency.name}] ${offerUrls.size} pages d'offres`);

  const offers = [];
  let i = 0;
  for (const url of offerUrls) {
    i++;
    let html = '';
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 35000 });
      await new Promise(r => setTimeout(r, 1000));
      html = await page.content();
    } catch (e) {
      console.error(`  [${i}/${offerUrls.size}] ERREUR ${url}`);
      continue;
    }
    const result = agency.parseOffers(html, url, agency);
    for (const o of result) {
      offers.push(o);
      console.error(`  [${i}/${offerUrls.size}] ${url.split('/').slice(-2)[0]}: ${o.date_start || '?'} → ${o.price_eur || '?'}€`);
    }
  }
  return offers;
}

async function main() {
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36');

  const todayISO = new Date().toISOString().split('T')[0];
  const MONTH_FR = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
  const all = [];
  for (const agency of AGENCIES) {
    try {
      const offers = (await scrapeAgency(page, agency))
        .filter(o => o.date_start && o.date_start >= todayISO)
        .map(o => {
          let r = o.date_end ? o : { ...o, date_end: computeDateEnd(o.date_start, o.duration_nights) };
          if (!r.month_departure && r.date_start) {
            const [y, m] = r.date_start.split('-').map(Number);
            if (y && m) r = { ...r, month_departure: `${MONTH_FR[m - 1]} ${y}` };
          }
          // Ramadan 2027 : les départs pendant le mois de Ramadan
          // (8 février → 9 mars 2027) sont étiquetés « Ramadan 2027 »,
          // et non « Février/Mars 2027 », pour le filtre du comparateur.
          if (r.date_start >= '2027-02-08' && r.date_start <= '2027-03-09') {
            r = { ...r, month_departure: 'Ramadan 2027' };
          }
          return r;
        });
      all.push(...offers);
    } catch (e) {
      console.error(`FATAL agence ${agency.name}: ${e.message.slice(0, 120)}`);
    }
  }
  await browser.close();
  console.log(JSON.stringify(all, null, 2));
}

main().catch(e => { console.error('FATAL', e); process.exit(1); });
