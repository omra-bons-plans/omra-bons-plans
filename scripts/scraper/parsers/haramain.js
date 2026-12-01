#!/usr/bin/env node
/**
 * Parseur Haramain Voyages — https://www.haramainvoyages.com
 * Thème WordPress « tour » (TourMaster), 1 page /tour/... = 1 offre.
 *
 * Structure exploitée :
 *   - JSON-LD Product : name, offers.price (prix minimum = chambre quadruple),
 *     offers.availability (InStock / SoldOut / OutOfStock).
 *   - « Départ le DD/MM/YY »  (année sur 2 chiffres !)
 *   - « Retour le DD/MM/YY »  (année sur 2 chiffres !)
 *   - « en chambre quadruple » → <div class="theprice">X€</div>
 *   - « Hôtel Makkah : X » / « Hôtel Médine : Y »
 *   - « Départ de Paris CDG ... » → ville de départ (défaut « Paris »).
 *
 * Signature : parse(html, url, agency) → tableau d'objets offre.
 */
import crypto from 'crypto';

const MONTHS = '(janvier|fevrier|février|mars|avril|mai|juin|juillet|aout|août|septembre|octobre|novembre|decembre|décembre|ramadan)';
const CITIES = '(Paris|Lyon|Marseille|Bruxelles|Genève|Geneve|Toulouse|Nice|Bordeaux)';

const MONTH_NUM = { janvier: 1, fevrier: 2, février: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, août: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, décembre: 12 };
const FRENCH_MONTH = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

function cleanText(s) {
  return (s || '')
    .replace(/&#8211;/g, '–').replace(/&#8217;/g, "'").replace(/&#039;/g, "'")
    .replace(/&nbsp;/g, ' ').replace(/&rsquo;/g, "'").replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
function monthToNum(m) { return MONTH_NUM[(m || '').toLowerCase()] || null; }
function pad(n) { return String(n).padStart(2, '0'); }

/** Année sur 2 chiffres → 4 chiffres (25 → 2025, 26 → 2026 ; 70-99 → 19xx). */
function year2k(yy) {
  const y = parseInt(yy, 10);
  if (String(yy).length <= 2) return (y >= 70 ? 1900 : 2000) + y;
  return y;
}

function durationFromDates(a, b) {
  if (!a || !b) return null;
  const d1 = new Date(a), d2 = new Date(b);
  const n = Math.round((d2 - d1) / 86400000);
  return n > 0 ? n : null;
}

function cleanHotelName(s) {
  return cleanText(s)
    .replace(/\(ou similaire[^)]*\)/gi, '')
    .replace(/pendant\s+\d+\s*nuits/gi, '')
    .replace(/\s*\d\s*[★*]+$/, '') // retire la note « 5* » finale
    .replace(/[—–-]\s*$/, '')
    .trim();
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
    if (Array.isArray(b)) {
      for (const item of b) if (item && item['@type'] === 'Product') return item;
    } else if (b && b['@graph']) {
      for (const item of b['@graph']) if (item && item['@type'] === 'Product') return item;
    } else if (b && b['@type'] === 'Product') {
      return b;
    }
  }
  return null;
}

/** Prix de l'offre (minimum = chambre quadruple), JSON-LD en priorité. */
function extractPrice(html, product) {
  if (product && product.offers) {
    const offers = Array.isArray(product.offers) ? product.offers : [product.offers];
    for (const o of offers) {
      const p = parseInt(o && o.price, 10);
      if (Number.isFinite(p) && p > 0) return p;
    }
  }
  // fallback : 1er « theprice » après « chambre quadruple »
  const idx = html.toLowerCase().indexOf('chambre quadruple');
  if (idx >= 0) {
    const seg = html.slice(idx);
    const m = seg.match(/class=["']theprice["'][^>]*>\s*(\d[\d\s\u00a0]*)\s*€/i);
    if (m) return parseInt(m[1].replace(/[\s\u00a0]/g, ''), 10);
  }
  // dernier recours : minimum de tous les « theprice »
  const all = [...html.matchAll(/class=["']theprice["'][^>]*>\s*(\d[\d\s\u00a0]*)\s*€/gi)]
    .map(m => parseInt(m[1].replace(/[\s\u00a0]/g, ''), 10)).filter(Number.isFinite);
  return all.length ? Math.min(...all) : null;
}

/** « Départ le DD/MM/YY » (année sur 2 chiffres) → date "YYYY-MM-DD". */
function extractDate(html, label) {
  const re = new RegExp(label + '\\s+le\\s*[^0-9]{0,30}?(\\d{1,2})\\/(\\d{1,2})\\/(\\d{2,4})', 'i');
  const m = html.match(re);
  if (!m) return null;
  const y = year2k(m[3]);
  return `${y}-${pad(parseInt(m[2], 10))}-${pad(parseInt(m[1], 10))}`;
}

function extractHotels(html) {
  let makkah = null, medinah = null;
  const mk = html.match(/Hôtel\s*(?:à\s*)?(?:Makkah|La\s*Mecque)\s*:\s*([^<]+)/i);
  const md = html.match(/Hôtel\s*(?:à\s*)?(?:Médine|Medine)\s*:\s*([^<]+)/i);
  if (mk) makkah = cleanHotelName(mk[1]);
  if (md) medinah = cleanHotelName(md[1]);
  return { makkah, medinah };
}

/**
 * @param {string} html   HTML brut de la page /tour/...
 * @param {string} url    URL de la page
 * @param {{name:string,url:string}} agency  Agence (doit avoir .name)
 * @returns {Array<object>} une offre par date de départ trouvée
 */
export default function parse(html, url, agency) {
  const product = findProduct(extractJsonLd(html));
  const title = cleanText((product && product.name) || (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '');
  const price_eur = extractPrice(html, product);
  const availability = (product && product.offers && !Array.isArray(product.offers) && product.offers.availability) || '';
  const is_complet = /SoldOut|OutOfStock|Discontinued/i.test(availability);
  const { makkah, medinah } = extractHotels(html);
  const cityM = html.match(new RegExp('Départ\\s+de\\s*' + CITIES, 'i'));
  const departure_city = cityM ? cap(cityM[1]) : 'Paris';

  // Toutes les dates de départ présentes sur la page (1 par offre).
  const dateMatches = [...html.matchAll(/Départ\s+le\s*[^0-9]{0,30}?(\d{1,2})\/(\d{1,2})\/(\d{2,4})/gi)];
  if (!dateMatches.length) return [];

  const out = [];
  const airlineM = html.match(/title="vol-\d+"[\s\S]*?gdlr-core-icon-list-content"[^>]*>\s*([^<]+?)\s*<\/span>/i);
  const airline = airlineM ? airlineM[1].replace(/\s+/g, ' ').trim() : null;
  for (const dm of dateMatches) {
    const y = year2k(dm[3]);
    const date_start = `${y}-${pad(parseInt(dm[2], 10))}-${pad(parseInt(dm[1], 10))}`;

    // Retour : premier « Retour le » qui suit ce départ (sinon le premier de la page).
    const retourMatches = [...html.matchAll(/Retour\s+le\s*[^0-9]{0,30}?(\d{1,2})\/(\d{1,2})\/(\d{2,4})/gi)];
    let date_end = null;
    const rm = retourMatches.find(r => r.index > dm.index) || retourMatches[0];
    if (rm) {
      const ry = year2k(rm[3]);
      let d = `${ry}-${pad(parseInt(rm[2], 10))}-${pad(parseInt(rm[1], 10))}`;
      if (d <= date_start) d = `${ry + 1}-${pad(parseInt(rm[2], 10))}-${pad(parseInt(rm[1], 10))}`;
      date_end = d;
    }

    const month = FRENCH_MONTH[parseInt(dm[2], 10) - 1];
    const month_departure = month ? `${cap(month)} ${y}` : null;

    const hash = crypto.createHash('md5')
      .update(agency.name + '|' + url + '|' + date_start + '|' + (price_eur || 0))
      .digest('hex').slice(0, 12);

    out.push({
      agency_name: agency.name,
      agency_url: agency.url,
      offer_title: title,
      offer_url: url,
      price_eur,
      month_departure,
      departure_city,
      duration_nights: durationFromDates(date_start, date_end),
      hotel_makkah: makkah,
      hotel_medinah: medinah,
      airline,
      date_start,
      date_end,
      is_complet,
      source_hash: 'scrape_' + hash,
      formula_type: 'essentiel',
    });
  }
  return out;
}
