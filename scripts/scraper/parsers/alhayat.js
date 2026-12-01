#!/usr/bin/env node
/**
 * Parseur Al Hayat Voyages — https://www.alhayat-voyages.com
 * Thème WordPress « tour » : chaque page /tour/<slug>/ = UNE offre.
 * Les données structurées sont dans un script JSON-LD unique de type « @graph »
 * (Rank Math). Le nœud @type « Product » / « TouristTrip » porte :
 *   name, startDate (YYYY-MM-DD), endDate, offers.price, offers.availability, url.
 *
 * ⚠ Le prix JSON-LD (offers.price) est souvent un « à partir de » figé / obsolète
 *   (ex. 1190€) qui ne correspond PAS au prix réel de la chambre quadruple.
 *   Le prix retenu est donc le prix MINIMUM des chambres, lu dans le corps de page :
 *   « Chambre Quadruple … 1299€ / Personne » (avec éventuellement un prix promo barré).
 *   On prend le minimum de tous les « X€ / Personne » (= chambre Quadruple, la moins chère).
 *
 * Signature : parse(html, url, agency) → tableau d'objets offre (1 élément).
 */
import crypto from 'node:crypto';

const MONTHS = '(?:janvier|février|fevrier|fev|fév|mars|avril|avr|mai|juin|juillet|juil|aout|août|septembre|sept|octobre|oct|novembre|nov|décembre|decembre|déc|dec|janv)';
const MONTH_NUM = {
  janvier: 1, février: 2, fevrier: 2, fev: 2, fév: 2, mars: 3, avril: 4, avr: 4, mai: 5,
  juin: 6, juillet: 7, juil: 7, aout: 8, août: 8, septembre: 9, sept: 9, octobre: 10, oct: 10,
  novembre: 11, nov: 11, décembre: 12, decembre: 12, déc: 12, dec: 12, janv: 1,
};
const MONTH_FULL = [null, 'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const CITIES = '(Paris|Lyon|Marseille|Bruxelles|Genève|Geneve|Toulouse|Nice|Bordeaux|Casablanca|Tunis)';

function cleanText(s) {
  return (s || '')
    .replace(/&nbsp;/g, ' ').replace(/\u00a0/g, ' ')
    .replace(/&rsquo;|&#0*39;|&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
function monthToNum(m) { return MONTH_NUM[(m || '').toLowerCase()] || null; }
function pad(n) { return String(n).padStart(2, '0'); }
function priceNear(html, keyword) {
  const i = html.indexOf(keyword);
  if (i < 0) return null;
  const w = html.slice(i, i + 200).replace(/<[^>]+>/g, ' ');
  const m = w.match(/(\d[\d\s\u00a0]{1,8})\s*€/);
  return m ? parseInt(m[1].replace(/[\s\u00a0]/g, '')) : null;
}
function durationFromDates(a, b) {
  if (!a || !b) return null;
  const d1 = new Date(a), d2 = new Date(b);
  const n = Math.round((d2 - d1) / 86400000);
  return n > 0 ? n : null;
}

/** Récupère tous les blocs JSON-LD de la page. */
function extractJsonLd(html) {
  const blocks = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    try { blocks.push(JSON.parse(m[1])); } catch (e) { /* bloc malformé : ignorer */ }
  }
  return blocks;
}

/** Trouve le nœud Product/TouristTrip dans un @graph. */
function findProduct(blocks) {
  for (const b of blocks) {
    const list = b['@graph'] || (Array.isArray(b) ? b : [b]);
    for (const item of list) {
      if (item && typeof item === 'object') {
        const t = item['@type'];
        if (t && (String(t).includes('Product') || String(t).includes('TouristTrip'))) return item;
      }
    }
    if (b && b['@type'] && String(b['@type']).includes('Product')) return b;
  }
  return null;
}

/** « 2026-12-06 » → « 2026-12-06 », sinon null. */
function parseISO(s) {
  if (!s) return null;
  const m = String(s).match(/(20\d{2})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** Fallback dates depuis le bandeau « DU 06/12/2026 AU 13/12/2026 ». */
function parseDateRangeHeader(html) {
  const m = html.match(/DU\s+(\d{2})\/(\d{2})\/(\d{4})\s+AU\s+(\d{2})\/(\d{2})\/(\d{4})/i);
  if (!m) return null;
  return {
    date_start: `${m[3]}-${m[2]}-${m[1]}`,
    date_end: `${m[6]}-${m[5]}-${m[4]}`,
  };
}

/**
 * Prix MINIMUM chambre quadruple = minimum des « X€ / Personne » du corps.
 * Gère les promos « 1990€ 1749€ / Personne » (on prend le dernier avant « / Personne »).
 */
function minRoomPrice(html) {
  const prices = [];
  const re = /(\d[\d\s\u00a0]{1,8})\s*€\s*\/\s*[Pp]ers(?:onne)?/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const p = parseInt(m[1].replace(/[\s\u00a0]/g, ''), 10);
    if (!isNaN(p) && p > 0) prices.push(p);
  }
  return prices.length ? Math.min(...prices) : null;
}

/** Hôtel après un titre <h6>Médine…</h6> / <h6>La Mecque…</h6>. */
function hotelFor(html, headingRe) {
  const hm = headingRe.exec(html);
  if (!hm) return null;
  const seg = html.slice(hm.index, hm.index + 1200);
  const m = seg.match(/H[oô]tel\s*(?:<\/strong>)?\s*:\s*(?:<em>|<i>)?([^<]+)/i);
  if (!m) return null;
  return cleanText(m[1])
    .replace(/\((?:ou similaire|ou équivalent|ou equivalent)\)/gi, '')
    .replace(/[\s\u00a0]*[–—-]\s*$/, '')
    .replace(/\s+\*\s*$/, '')
    .trim() || null;
}

/** Ville de départ depuis « Ville de départ … Paris CDG », sinon « Paris ». */
function extractCity(html) {
  const t = cleanText(html);
  const i = t.indexOf('Ville de départ');
  if (i < 0) return 'Paris';
  const cm = t.slice(i, i + 200).match(new RegExp(CITIES, 'i'));
  return cm ? cap(cm[1].toLowerCase().replace('geneve', 'Genève')) : 'Paris';
}

/**
 * @param {string} html   HTML brut d'une page /tour/<slug>/.
 * @param {string} url    URL de la page.
 * @param {{name:string,url:string}} agency
 * @returns {Array<object>} une offre (1 page = 1 offre).
 */
export default function parse(html, url, agency) {
  const base = url || (agency && agency.url) || 'https://www.alhayat-voyages.com/';

  const blocks = extractJsonLd(html);
  const product = findProduct(blocks);

  // Titre : nom JSON-LD, sinon <title> sans le suffixe du site.
  const pageTitle = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  const name = (product && product.name)
    ? cleanText(product.name)
    : cleanText(pageTitle.replace(/\s*[-–—]\s*Al Hayat Voyages.*$/i, ''));

  // Dates : JSON-LD d'abord, sinon bandeau « DU … AU … ».
  let date_start = parseISO(product && product.startDate);
  let date_end = parseISO(product && product.endDate);
  if (!date_start || !date_end) {
    const fb = parseDateRangeHeader(html);
    if (fb) { date_start = date_start || fb.date_start; date_end = date_end || fb.date_end; }
  }

  // Prix : minimum des chambres (quadruple), sinon JSON-LD.
  let price_eur = minRoomPrice(html);
  if (!price_eur && product && product.offers && product.offers.price) {
    const raw = parseInt(String(product.offers.price).replace(/[^\d]/g, ''), 10);
    if (!isNaN(raw) && raw > 0) price_eur = raw;
  }
  if (!price_eur) price_eur = priceNear(html, 'Chambre Quadruple');

  // URL de l'offre (canonique JSON-LD sinon URL passée), normalisée.
  let offer_url = (product && product.url) ? product.url : base;
  try { offer_url = new URL(offer_url, base).href.split('#')[0].split('?')[0]; } catch (e) { /* garde tel quel */ }

  const availability = (product && product.offers) ? product.offers.availability : null;
  const is_complet = availability && /SoldOut|OutOfStock|PreOrder/i.test(String(availability)) ? true : undefined;

  const departure_city = extractCity(html);
  const hotel_medinah = hotelFor(html, /<h6>\s*M[ée]dine\b/i);
  const hotel_makkah = hotelFor(html, /<h6>\s*La[\s\u00a0]+Mecque\b/i) || hotelFor(html, /<h6>\s*Makkah\b/i);

  // Mois de départ dérivé de la date de début.
  let month_departure = null;
  if (date_start) {
    const [y, mo] = date_start.split('-');
    month_departure = `${MONTH_FULL[+mo]} ${y}`;
  }

  // Pas de vraie donnée → pas d'offre.
  if (!name && !price_eur && !date_start) return [];

  const airlineM = html.match(/Compagnie a[ée]rienne<\/span>\s*<p>\s*([^<]+?)\s*<\/p>/i);
  const airline = airlineM ? airlineM[1].replace(/\s+/g, ' ').trim() : null;

  const identifiant = offer_url;
  const hash = crypto.createHash('md5')
    .update(agency.name + '|' + identifiant + '|' + (date_start || '') + '|' + (price_eur || 0))
    .digest('hex').slice(0, 12);

  const offer = {
    agency_name: agency.name,
    agency_url: agency.url,
    offer_title: name,
    offer_url,
    price_eur,
    month_departure,
    departure_city,
    duration_nights: durationFromDates(date_start, date_end),
    hotel_makkah,
    hotel_medinah,
    airline,
    date_start,
    date_end,
    source_hash: 'scrape_' + hash,
    formula_type: 'essentiel',
  };
  if (is_complet) offer.is_complet = true;

  return [offer];
}
