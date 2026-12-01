#!/usr/bin/env node
/**
 * Parseur Labbayk Voyages — https://www.labbayk.fr
 * SPA React (TanStack Router) : le HTML n'est rendu que côté client,
 * il faut donc Puppeteer (page.goto → attendre le rendu → page.content())
 * avant d'appeler ce parseur.
 *
 * Structure exploitée (1 offre = 1 page détail `/voyage/<uuid>`) :
 *   - JSON-LD Product : name (titre), description (« Formule Essentielle /
 *     Formule Confort »), offers.price (entier = prix MINIMUM chambre quadruple),
 *     offers.availability (SoldOut → is_complet, InStock → dispo).
 *   - Blocs « Départ / Retour / Durée » : `<p>Départ</p><p>VALEUR</p>`.
 *     DÉPART = « 12 novembre » (sans année) ; RETOUR = « 20 novembre 2026 »
 *     (avec année). L'année de départ se déduit de celle du retour (si le mois
 *     de départ est APRÈS celui du retour, c'est un départ l'année précédente :
 *     ex. « départ 23 décembre / retour 1 janvier 2027 » → départ 2026).
 *   - Hôtels : deux `<h4 class="...heading-uppercase...">` dans l'ordre
 *     Makkah puis Médine (« Voco Makkah (ou similaire) »,
 *     « Hôtel Assafaa Médine (ou similaire) »).
 *   - Ville de départ : toujours Paris (agence parisienne, vols Paris ↔ Jeddah).
 *
 * Signature : parse(html, url, agency) → tableau d'objets offre (1 élément).
 */
import crypto from 'crypto';

const MONTHS = '(janvier|fevrier|février|mars|avril|mai|juin|juillet|aout|août|septembre|octobre|novembre|decembre|décembre|ramadan)';

const MONTH_NUM = { janvier: 1, fevrier: 2, février: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, août: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, décembre: 12 };
const MONTH_LABEL = { janvier: 'Janvier', fevrier: 'Février', février: 'Février', mars: 'Mars', avril: 'Avril', mai: 'Mai', juin: 'Juin', juillet: 'Juillet', aout: 'Août', août: 'Août', septembre: 'Septembre', octobre: 'Octobre', novembre: 'Novembre', decembre: 'Décembre', décembre: 'Décembre', ramadan: 'Ramadan' };

function cleanText(s) {
  return (s || '')
    .replace(/&nbsp;/g, ' ').replace(/&rsquo;/g, "'").replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
function monthToNum(m) { return MONTH_NUM[(m || '').toLowerCase()] || null; }
function pad(n) { return String(n).padStart(2, '0'); }

function durationFromDates(a, b) {
  if (!a || !b) return null;
  const d1 = new Date(a), d2 = new Date(b);
  const n = Math.round((d2 - d1) / 86400000);
  return n > 0 ? n : null;
}

/** Prix (nombre + €) à proximité d'un mot-clé, en ignorant les balises HTML. */
function priceNear(html, keyword) {
  const i = html.toLowerCase().indexOf(keyword.toLowerCase());
  if (i < 0) return null;
  const win = html.slice(i, i + 160).replace(/<[^>]+>/g, ' ');
  const m = win.match(/(\d[\d\s\u00a0]{1,8})\s*€/);
  return m ? parseInt(m[1].replace(/[\s\u00a0]/g, '')) : null;
}

/** Nettoie un nom d'hôtel : retire « (ou similaire) », « ou similaire », préfixe « Hôtel ». */
function cleanHotelName(s) {
  return cleanText(s)
    .replace(/\s*\(ou similaire\)/gi, '')
    .replace(/\s+ou\s+similaire\s*$/gi, '')
    .replace(/^Hôtel\s+/i, '')
    .replace(/\s*[★*]+\s*$/, '')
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

/** Valeur d'un libellé « <p>Libellé</p><p class="...">valeur</p> » (ex. Départ/Retour/Durée). */
function labelValue(html, label) {
  const re = new RegExp('>' + label + '</p>\\s*<p[^>]*>([^<]+)</p>', 'i');
  const m = html.match(re);
  return m ? cleanText(m[1]) : null;
}

/** Parse « 12 juin » ou « 20 juin 2026 » → { day, month, monthName, year|null }. */
function parseDateText(txt) {
  if (!txt) return null;
  const m = txt.match(new RegExp('(\\d{1,2})\\s+' + MONTHS + '(?:\\s+(\\d{4}))?', 'i'));
  if (!m) return null;
  const mn = monthToNum(m[2]);
  if (!mn) return null;
  return { day: parseInt(m[1], 10), month: mn, monthName: m[2].toLowerCase(), year: m[3] ? parseInt(m[3], 10) : null };
}

/**
 * @param {string} html   HTML rendu (via Puppeteer) de la page /voyage/<uuid>
 * @param {string} url    URL de la page
 * @param {{name:string,url:string}} agency  Agence (doit avoir .name)
 * @returns {Array<object>} une offre (cette page = un départ précis)
 */
export default function parse(html, url, agency) {
  const product = findProduct(extractJsonLd(html));
  const title = cleanText((product && product.name) || (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '');
  const price_eur = (product && product.offers && parseInt(product.offers.price, 10)) || priceNear(html, 'À partir de') || null;
  const availability = (product && product.offers && product.offers.availability) || '';
  const is_complet = /SoldOut|OutOfStock|Discontinued/i.test(availability);
  const description = (product && product.description) || '';

  const departTxt = labelValue(html, 'Départ');
  const retourTxt = labelValue(html, 'Retour');
  const dureeTxt = labelValue(html, 'Durée');

  const depart = parseDateText(departTxt);
  const retour = parseDateText(retourTxt);
  if (!depart || !retour || !retour.year) return []; // page sans dates réelles (ex. listing) → ignorer

  // Année de départ : présente ? sinon déduite du retour.
  // Départ en décembre + retour en janvier ⇒ année de départ = année du retour − 1.
  let startYear = depart.year;
  if (!startYear) {
    startYear = retour.year;
    if (depart.month > retour.month) startYear = retour.year - 1;
  }

  const date_start = `${startYear}-${pad(depart.month)}-${pad(depart.day)}`;
  const date_end = `${retour.year}-${pad(retour.month)}-${pad(retour.day)}`;
  const month_departure = (MONTH_LABEL[depart.monthName] || cap(depart.monthName)) + ' ' + startYear;

  const duration_nights = (dureeTxt && parseInt((dureeTxt.match(/\d+/) || [])[0], 10)) || durationFromDates(date_start, date_end);

  // Hôtels : 2 <h4 class="...heading-uppercase..."> → [Makkah, Médine].
  const h4s = [...html.matchAll(/<h4[^>]*heading-uppercase[^>]*>([^<]*)<\/h4>/gi)].map(m => cleanHotelName(m[1]));
  const hotel_makkah = h4s[0] || null;
  const hotel_medinah = h4s[1] || null;

  // Formule : « Formule Essentielle » (défaut) ou « Formule Confort ».
  const formula_type = /confort/i.test(description) ? 'confort' : 'essentiel';

  // Identifiant unique : l'uuid du voyage (distingue 2 offres même date+prix).
  const airlineM = html.match(/Vol\s+([A-Za-zÀ-ÿ]+(?:\s+[A-Za-zÀ-ÿ]+)*?)\s+aller-retour/i);
  const airline = airlineM ? airlineM[1].replace(/\s+/g, ' ').trim() : null;

  const uuid = (url.match(/\/voyage\/([a-f0-9-]+)/i) || [])[1] || url;
  const hash = crypto.createHash('md5')
    .update(agency.name + '|' + uuid + '|' + date_start + '|' + (price_eur || 0))
    .digest('hex').slice(0, 12);

  return [{
    agency_name: agency.name,
    agency_url: agency.url,
    offer_title: title,
    offer_url: url,
    price_eur,
    month_departure,
    departure_city: 'Paris',
    duration_nights,
    hotel_makkah,
    hotel_medinah,
    airline,
    date_start,
    date_end,
    is_complet,
    source_hash: 'scrape_' + hash,
    formula_type,
  }];
}
