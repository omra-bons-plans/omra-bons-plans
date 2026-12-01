/**
 * Parseur Omra Gate (https://omragate.fr).
 *
 * 1 page = 1 départ, sur :
 *   - /departs/<mois>-<annee>-<jour>   (ex. /departs/decembre-2026-19, /departs/janvier-2027-15)
 *   - /departs/<mois>-<annee>          (ex. /departs/octobre-2026 = « 22 octobre »)
 *   - /departs/ramadan-<annee>-<jour>-<mois> (ex. /departs/ramadan-2027-02-fevrier)
 * Toutes sont listées depuis /departs.
 *
 * Structure (Next.js, rendu serveur) :
 *   - JSON-LD @graph avec un nœud @type ["TouristTrip","Product"] :
 *       name       = nom du programme (« Omra Vacances Scolaires », « Omra Janvier 2027 »…)
 *       offers[]   = 4 chambres (Triple/Quadruple/Double/Single), chacune avec
 *                    price, availability (InStock/SoldOut), validFrom, validThrough.
 *   - <h1> « Omra 19 Décembre 2026 » (titre affiché avec la date de départ).
 *   - juste sous le h1 : « 10 jours / 9 nuits · … » puis « Départ Paris CDG du 19 au 29 décembre ».
 *   - <title> contient « … Départ complet … » quand le départ est complet.
 *
 * Champs :
 *   price_eur      = prix « Chambre Quadruple » (le minimum), sinon min des offres.
 *   date_start/end = validFrom / validThrough de l'offre.
 *   is_complet     = vrai si toutes les offres SoldOut OU « complet » dans le <title>.
 *   departure_city = « Départ Paris … » (défaut Paris).
 *   duration_nights= « X jours / Y nuits » sinon somme « A nuits à Médine + B nuits à La Mecque ».
 *
 * Signature : export default function parse(html, url, agency) -> offre[]
 */
import crypto from 'node:crypto';

const MONTHS = '(janvier|fevrier|février|mars|avril|mai|juin|juillet|aout|août|septembre|octobre|novembre|decembre|décembre)';
const CITIES = '(Paris|Lyon|Marseille|Bruxelles|Genève|Toulouse|Nice|Bordeaux|Casablanca)';
const MONTH_NUM = { janvier: 1, fevrier: 2, février: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, août: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, décembre: 12 };
const NUM_MONTH = { 1: 'Janvier', 2: 'Février', 3: 'Mars', 4: 'Avril', 5: 'Mai', 6: 'Juin', 7: 'Juillet', 8: 'Août', 9: 'Septembre', 10: 'Octobre', 11: 'Novembre', 12: 'Décembre' };

function cleanText(s) {
  return (s || '').replace(/\s+/g, ' ').replace(/&nbsp;/g, ' ').replace(/&rsquo;/g, "'").replace(/&amp;/g, '&').trim();
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
function pad(n) { return String(n).padStart(2, '0'); }
function monthToNum(m) { return MONTH_NUM[(m || '').toLowerCase()] || null; }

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

/** Renvoie le nœud dont @type contient 'Product' (tableau ou string), dans @graph ou à plat. */
function findProduct(blocks) {
  const isProduct = (item) => {
    if (!item) return false;
    const t = item['@type'];
    if (Array.isArray(t)) return t.includes('Product');
    return t === 'Product';
  };
  for (const b of blocks) {
    const list = b['@graph'] || (Array.isArray(b) ? b : [b]);
    for (const item of list) if (isProduct(item)) return item;
  }
  return null;
}

/** Durée en nuits depuis la ligne sous le h1 (« 10 jours / 9 nuits · … » ou « 9 jours · 4 nuits à Médine · 5 nuits à La Mecque »). */
function durationNights(seg) {
  const m1 = seg.match(/(\d+)\s*jours\s*\/\s*(\d+)\s*nuits/i);
  if (m1) return parseInt(m1[2], 10);
  if (/(\d+)\s*jours/i.test(seg)) {
    const med = seg.match(/(\d+)\s*nuits\s*à\s*M[ée]dine/i);
    const mak = seg.match(/(\d+)\s*nuits\s*à\s*La\s*Mecque/i);
    const a = med ? parseInt(med[1], 10) : 0;
    const b = mak ? parseInt(mak[1], 10) : 0;
    if (a + b > 0) return a + b;
  }
  return null;
}

export default function parse(html, url, agency) {
  const product = findProduct(extractJsonLd(html));
  if (!product) return [];

  const offers = Array.isArray(product.offers)
    ? product.offers
    : (product.offers ? [product.offers] : []);
  const quad = offers.find(o => /quadruple/i.test(o.name || '')) || null;
  const anyOffer = quad || offers[0] || {};

  let price_eur = null;
  if (quad && quad.price != null) price_eur = parseInt(quad.price, 10);
  else if (offers.length) {
    const nums = offers.map(o => parseInt(o.price, 10)).filter(n => Number.isFinite(n));
    if (nums.length) price_eur = Math.min(...nums);
  }

  const date_start = anyOffer.validFrom || null;
  const date_end = anyOffer.validThrough || null;

  // pas une page de départ exploitable (ex. /departs, sans JSON-LD ni dates)
  if (!date_start || price_eur == null) return [];

  const titleTag = cleanText((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  const h1Raw = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1];
  const offer_title = h1Raw ? cleanText(h1Raw.replace(/<[^>]+>/g, ' ')) : titleTag;

  // segment rendu juste après le h1 : durée + « Départ Paris CDG du … » (évite le JSON-LD et le RSC)
  const h1Idx = html.search(/<h1[^>]*>/i);
  const seg = h1Idx >= 0 ? cleanText(html.slice(h1Idx, h1Idx + 900).replace(/<[^>]+>/g, ' ')) : '';

  const cityM = seg.match(new RegExp('Départ\\s+' + CITIES, 'i'));
  const departure_city = cityM ? cap(cityM[1].toLowerCase()) : 'Paris';

  const duration_nights = durationNights(seg);

  const is_complet = /complet/i.test(titleTag)
    || (offers.length > 0 && offers.every(o => /SoldOut/.test(o.availability || '')));

  let month_departure = null;
  const dm = date_start.match(/^(\d{4})-(\d{2})-/);
  if (dm) month_departure = (NUM_MONTH[parseInt(dm[2], 10)] || '') + ' ' + dm[1];

  let offer_url = product.url || url;
  try { offer_url = new URL(offer_url, agency.url).href.split('#')[0].split('?')[0]; } catch (e) { /* garde tel quel */ }

  // identifiant_unique = URL de la page (1 page = 1 départ)
  const airlineM = html.match(/vols\s+([^,]+),/i);
  const airline = airlineM ? airlineM[1].replace(/\s+/g, ' ').trim() : null;
  const hash = crypto.createHash('md5')
    .update(agency.name + '|' + offer_url + '|' + date_start + '|' + price_eur)
    .digest('hex').slice(0, 12);

  return [{
    agency_name: agency.name,
    agency_url: agency.url,
    offer_title,
    offer_url,
    price_eur,
    month_departure,
    departure_city,
    duration_nights,
    hotel_makkah: null,
    hotel_medinah: null,
    airline,
    date_start,
    date_end,
    is_complet,
    source_hash: 'scrape_' + hash,
    formula_type: 'essentiel',
  }];
}
