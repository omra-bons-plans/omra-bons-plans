#!/usr/bin/env node
/**
 * Parseur Alsirate Voyage — https://www.alsiratevoyage.com
 * Fiche DÉTAIL : une offre par page (ex. /omra-ramadan-2027-depart-paris-cdg-du-10-au-19-fevrier/).
 *
 * Extraits :
 *  - airline     : <h3 class="elementor-image-box-title">Saudia Airlines</h3> (ou « Royal Jordanian »),
 *                  identifié comme le titre image-box SANS « : » (les titres « Départ : … »,
 *                  « Retour : … », « Médine : … », « La Mecque : … », « bagage … » sont ignorés).
 *  - hotel_makkah  : « Hôtel à la Mecque : X » / « Hotel Makkah: X »
 *  - hotel_medinah : « Hôtel Médine : X » / « Hôtel Medine: X »
 *  - date_start/end: « du X au Y Mois AAAA » (via parseDateStr).
 *  - price_eur   : « à partir de X € ».
 *
 * Signature : parse(html, url, agency) → tableau d'objets offre (1 élément).
 * Hash md5 stable : md5(agency.name|offer_url|date_start|price_eur).slice(0,12).
 */
import crypto from 'node:crypto';

// Mois pleins + abréviations utilisées par le site (DEC, JANV, FÉV/Fév…).
const MONTHS = '(?:janvier|février|fevrier|fev|fév|mars|avril|avr|mai|juin|juillet|juil|aout|août|septembre|sept|octobre|oct|novembre|nov|décembre|decembre|déc|dec|janv)';
const MONTH_NUM = {
  janvier: 1, février: 2, fevrier: 2, fev: 2, fév: 2, mars: 3, avril: 4, avr: 4, mai: 5,
  juin: 6, juillet: 7, juil: 7, aout: 8, août: 8, septembre: 9, sept: 9, octobre: 10, oct: 10,
  novembre: 11, nov: 11, décembre: 12, decembre: 12, déc: 12, dec: 12, janv: 1,
};
const MONTH_FULL = [null, 'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

function cleanText(s) {
  return (s || '')
    .replace(/&nbsp;/g, ' ').replace(/&rsquo;/g, "'").replace(/&#0*39;|&apos;/g, "'").replace(/&amp;/g, '&')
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

/** Infère l'année quand le texte ne la donne pas (fenêtre déc 2026 → Ramadan 2027). */
function inferYear(mn) {
  const now = new Date();
  const cm = now.getMonth() + 1;
  return mn < cm ? now.getFullYear() + 1 : now.getFullYear();
}

function absUrl(u, base) {
  try { return new URL(u, base).href.split('#')[0].split('?')[0]; }
  catch (e) { return u; }
}

/** « 1er » → 1. */
function dayN(d) { return (d || '').toLowerCase() === '1er' ? 1 : parseInt(d, 10); }

/**
 * Parse une chaîne de date nettoyée :
 *  - même mois   : « DU 10 AU 19 Décembre 2026 », « Du 1er au 13 mars 2027 »
 *  - à cheval    : « DU 23 DEC AU 02 Janvier 2027 », « Du 22 Fév au 03 Mars 2027 »
 * Renvoie { date_start, date_end, month_departure, title } ou null.
 */
function parseDateStr(s) {
  if (!s) return null;
  const D = '(1er|\\d{1,2})';
  // à cheval sur 2 mois : « DU 23 DEC AU 02 Janvier 2027 »
  let m = s.match(new RegExp('^du\\s+' + D + '\\s+(' + MONTHS + ')(?![a-zà-ÿ])\\s+au\\s+' + D + '\\s+(' + MONTHS + ')(?![a-zà-ÿ])\\s*(20\\d{2})?\\s*$', 'i'));
  if (m) {
    const d1 = dayN(m[1]), mn1 = monthToNum(m[2]);
    const d2 = dayN(m[3]), mn2 = monthToNum(m[4]);
    const yr = m[5] ? parseInt(m[5], 10) : null;
    if (mn1 && mn2) {
      let startY, endY;
      if (yr) { startY = mn2 < mn1 ? yr - 1 : yr; endY = yr; }
      else { startY = inferYear(mn1); endY = mn2 < mn1 ? startY + 1 : startY; }
      return {
        date_start: `${startY}-${pad(mn1)}-${pad(d1)}`,
        date_end: `${endY}-${pad(mn2)}-${pad(d2)}`,
        month_departure: `${MONTH_FULL[mn1]} ${startY}`,
        title: `Omra du ${d1} ${MONTH_FULL[mn1]} au ${d2} ${MONTH_FULL[mn2]} ${endY}`,
      };
    }
  }
  // même mois : « DU 10 AU 19 Décembre 2026 »
  m = s.match(new RegExp('^du\\s+' + D + '\\s+au\\s+' + D + '\\s+(' + MONTHS + ')(?![a-zà-ÿ])\\s*(20\\d{2})?\\s*$', 'i'));
  if (m) {
    const d1 = dayN(m[1]), d2 = dayN(m[2]), mn = monthToNum(m[3]);
    const yr = m[4] ? parseInt(m[4], 10) : inferYear(mn);
    if (mn) {
      return {
        date_start: `${yr}-${pad(mn)}-${pad(d1)}`,
        date_end: `${yr}-${pad(mn)}-${pad(d2)}`,
        month_departure: `${MONTH_FULL[mn]} ${yr}`,
        title: `Omra du ${d1} au ${d2} ${MONTH_FULL[mn]} ${yr}`,
      };
    }
  }
  return null;
}

/** Nettoie un nom d'hôtel : retire « ou équivalent / ou similaire » et la ponctuation finale. */
function cleanHotel(s) {
  return cleanText(s)
    .replace(/\s*(?:ou\s+équivalents?|ou\s+similaires?)\b.*$/i, '')
    .replace(/[.\s]+$/, '')
    .trim();
}

/**
 * Compagnie aérienne : premier <h3 class="elementor-image-box-title"> sans « : »
 * (« Départ : … », « Retour: … », « Médine : … », « La Mecque : … », « bagage … » sont ignorés).
 * Fallback : meta description « … avec Royal Jordanian. … ».
 */
function extractAirline(html) {
  const re = /<h3\s+class="elementor-image-box-title"[^>]*>([^<]+)<\/h3>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const t = cleanText(m[1]);
    if (!t || t.includes(':')) continue;
    return t;
  }
  const dm = html.match(/<meta[^>]+(?:property|name)="(?:og:)?description"[^>]+content="([^"]*)"/i)
    || html.match(/<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="(?:og:)?description"/i);
  if (dm) {
    const am = dm[1].match(/avec\s+(?:la\s+|les\s+)?([A-ZÀ-ÿ][A-Za-zÀ-ÿ]*(?:\s+[A-Za-zÀ-ÿ]+)*)/i);
    if (am) return cleanText(am[1]);
  }
  return null;
}

/** Hôtel (makkah / medinah) : « Hôtel … Mecque/Makkah : X » ou « Hôtel … Médine/Medine : X ». */
function extractHotel(html, kind) {
  const patterns = kind === 'makkah'
    ? [
        /[Hh](?:ôtel|otel)\s+(?:à\s+)?(?:la\s+)?Mecque\s*:\s*([^<(\r\n]+)/i,
        /[Hh](?:ôtel|otel)\s+Makkah\s*:\s*([^<(\r\n]+)/i,
      ]
    : [
        /[Hh](?:ôtel|otel)\s+(?:à\s+)?(?:la\s+)?Médine\s*:\s*([^<(\r\n]+)/i,
        /[Hh](?:ôtel|otel)\s+Medine\s*:\s*([^<(\r\n]+)/i,
      ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m) return cleanHotel(m[1]);
  }
  return null;
}

/**
 * « du X au Y Mois AAAA » (ou à cheval sur 2 mois) → parseDateStr.
 * Priorité : date AVEC année dans le texte de la page (titre/meta peuvent être périmés
 * sans année) ; sinon déduite de l'URL canonique (…-du-<jj>-au-<jj>-<mois>/ + année).
 */
function extractDate(html, url) {
  const text = cleanText(html);
  // même mois avec année : du 10 au 19 février 2027
  let m = text.match(/du\s+(1er|\d{1,2})\s+au\s+(1er|\d{1,2})\s+([a-zà-ÿûéèê]+)\s+(20\d{2})/i);
  if (m) return parseDateStr(`du ${m[1]} au ${m[2]} ${m[3]} ${m[4]}`);
  // à cheval avec année : du 23 décembre au 01 janvier 2027
  m = text.match(/du\s+(1er|\d{1,2})\s+([a-zà-ÿûéèê]+)\s+au\s+(1er|\d{1,2})\s+([a-zà-ÿûéèê]+)\s+(20\d{2})/i);
  if (m) return parseDateStr(`du ${m[1]} ${m[2]} au ${m[3]} ${m[4]} ${m[5]}`);
  // URL canonique : …/omra-<…>-<annee>-…-du-<jj>-au-<jj>-<mois>/
  const y = (url || '').match(/(20\d{2})/);
  const du = (url || '').match(/-du-(\d{1,2})-au-(\d{1,2})-([a-zéû]+)/i);
  if (y && du) {
    const endMonth = du[3];
    const sm = (url || '').match(/omra-([a-zéû]+)-20\d{2}/i);
    const startMonth = sm && monthToNum(sm[1]) ? sm[1] : null;
    if (startMonth && monthToNum(startMonth) !== monthToNum(endMonth)) {
      const d = parseDateStr(`du ${du[1]} ${startMonth} au ${du[2]} ${endMonth} ${y[1]}`);
      if (d) return d;
    }
    return parseDateStr(`du ${du[1]} au ${du[2]} ${endMonth} ${y[1]}`);
  }
  return null;
}

/** « à partir de » → premier « X € » qui suit. */
function extractPrice(html) {
  const re = /[Pp]artir\s+de/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const win = html.slice(m.index, m.index + 800).replace(/<[^>]+>/g, ' ');
    const pm = win.match(/(\d[\d\s\u00a0]{1,8})\s*€/);
    if (pm) return parseInt(pm[1].replace(/[\s\u00a0]/g, ''), 10);
  }
  return null;
}

/** Ville de départ : URL « …-depart-<ville>-… » sinon « Départ: <ville> » / « de <ville> (CDG) » dans la page. */
function extractCity(html, url) {
  const norm = (c) => cap(c.toLowerCase().replace('geneve', 'Genève'));
  // 1. URL : …-depart-paris-cdg-…
  let m = (url || '').match(/depart[-]?(paris|lyon|marseille|bruxelles|geneve|genève|toulouse|nice|bordeaux)/i);
  if (m) return norm(m[1]);
  // 2. page : « Départ: Paris » / « Départ : Paris CDG »
  m = (html || '').match(/(?:départ|depart)\s*:\s*(?:de\s+)?(paris|lyon|marseille|bruxelles|geneve|genève|toulouse|nice|bordeaux)/i);
  if (m) return norm(m[1]);
  // 3. page : « de Paris (CDG) » / « à Paris (CDG) »
  m = (html || '').match(/\b(?:de|à)\s+(paris|lyon|marseille|bruxelles|geneve|genève|toulouse|nice|bordeaux)\s*\(?\s*cdg/i);
  if (m) return norm(m[1]);
  // 4. page : « départ de Paris » / « Départ de Paris » (titre/H1)
  m = (html || '').match(/(?:départ|depart)\s+(?:de\s+)?(paris|lyon|marseille|bruxelles|geneve|genève|toulouse|nice|bordeaux)/i);
  if (m) return norm(m[1]);
  // 5. URL : simple ville
  m = (url || '').match(/(paris|lyon|marseille|bruxelles|geneve|genève|toulouse|nice|bordeaux)/i);
  if (m) return norm(m[1]);
  return 'Paris';
}

/**
 * @param {string} html   HTML brut de la fiche détail.
 * @param {string} url    URL de la fiche détail.
 * @param {{name:string,url:string}} agency
 * @returns {Array<object>} une offre (1 élément).
 */
export default function parse(html, url, agency) {
  const d = extractDate(html, url);
  if (!d) return [];
  const offer_url = absUrl(url, (agency && agency.url) || 'https://www.alsiratevoyage.com/');
  const price_eur = extractPrice(html);
  const title = cleanText((html.match(/<title>([^<]*)<\/title>/) || [])[1] || '')
    || cleanText((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '');
  const identifiant = offer_url;
  const hash = crypto.createHash('md5')
    .update(agency.name + '|' + identifiant + '|' + d.date_start + '|' + (price_eur || 0))
    .digest('hex').slice(0, 12);
  return [{
    agency_name: agency.name,
    agency_url: agency.url,
    offer_title: title,
    offer_url,
    price_eur,
    month_departure: d.month_departure,
    departure_city: extractCity(html, url),
    duration_nights: durationFromDates(d.date_start, d.date_end),
    hotel_makkah: extractHotel(html, 'makkah'),
    hotel_medinah: extractHotel(html, 'medinah'),
    airline: extractAirline(html),
    date_start: d.date_start,
    date_end: d.date_end,
    source_hash: 'scrape_' + hash,
    formula_type: 'essentiel',
  }];
}
