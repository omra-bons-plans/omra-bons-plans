#!/usr/bin/env node
/**
 * Parseur Alsirate Voyage — https://www.alsiratevoyage.com
 * Offres INLINE sur les pages mensuelles (/omra-decembre/, /omra-janvier/,
 * /omra-debut-ramadan/, /omra-milieu-ramadan/, /omra-fin-ramadan/, /omra-ramadan/…).
 *
 * Deux gabarits de cartes (un seul par page, détecté automatiquement) :
 *
 *  A) « image-box » (page /omra-ramadan/) :
 *     <h3 class="elementor-image-box-title"><a href="URL">Du 5 au 14 Février 2027</a></h3>
 *     <p class="elementor-image-box-description">à partir de 1 549 €</p>
 *     (+ overlay <span class="elementor-icon-list-text">Départ: Paris CDG</span>)
 *
 *  B) « heading + bouton » (autres pages) : une carte = 1 date (span .elementor-icon-list-text
 *     « DU 10 AU 19 Décembre 2026 »), 1 prix (h2/h4 « 1399€ » ou « 1 549 € »), 1 bouton
 *     (« Voir le programme » ou « Réservez votre omra ») dont le href = page détail.
 *     Ordre : prix < date < bouton (décembre/janvier) ou date < … < prix < bouton (ramadan*).
 *     → on associe à chaque bouton la dernière date et le dernier prix qui le précèdent.
 *
 * Le prix est le prix MINIMUM (mention « à partir de »).
 * Signature : parse(html, url, agency) → tableau d'objets offre.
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
const CITIES = '(Paris|Lyon|Marseille|Bruxelles|Genève|Geneve|Toulouse|Nice|Bordeaux)';

function cleanText(s) {
  return (s || '')
    .replace(/&nbsp;/g, ' ').replace(/&rsquo;/g, "'").replace(/&#0*39;|&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
function monthToNum(m) { return MONTH_NUM[(m || '').toLowerCase()] || null; }
function pad(n) { return String(n).padStart(2, '0'); }
function priceNear(html, keyword) {
  const i = html.indexOf(keyword);
  if (i < 0) return null;
  const w = html.slice(i, i + 160).replace(/<[^>]+>/g, ' ');
  const m = w.match(/(\d[\d\s\u00a0]{1,8})\s*€/);
  return m ? parseInt(m[1].replace(/[\s\u00a0]/g, '')) : null;
}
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
 *  - à cheval    : « DU 23 DEC AU 02 Janvier 2027 », « Du 22 Fév au 03 Mars 2027 », « DU 22 FÉVRIER AU 3 MARS »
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

/** « Paris CDG » → « Paris », « Bruxelles » → « Bruxelles », sinon « Paris ». */
function cityFrom(s) {
  const t = cleanText(s);
  const cm = t.match(CITIES);
  return cm ? cap(cm[1].toLowerCase().replace('geneve', 'Genève')) : 'Paris';
}

function buildOffer(agency, d, price_eur, offer_url, departure_city, is_complet) {
  const identifiant = offer_url;
  const hash = crypto.createHash('md5')
    .update(agency.name + '|' + identifiant + '|' + d.date_start + '|' + (price_eur || 0))
    .digest('hex').slice(0, 12);
  return {
    agency_name: agency.name,
    agency_url: agency.url,
    offer_title: d.title,
    offer_url,
    price_eur,
    month_departure: d.month_departure,
    departure_city: departure_city || 'Paris',
    duration_nights: durationFromDates(d.date_start, d.date_end),
    hotel_makkah: null,
    hotel_medinah: null,
    date_start: d.date_start,
    date_end: d.date_end,
    is_complet,
    source_hash: 'scrape_' + hash,
    formula_type: 'essentiel',
  };
}

/**
 * @param {string} html   HTML brut de la page listing.
 * @param {string} url    URL de la page listing.
 * @param {{name:string,url:string}} agency
 * @returns {Array<object>} une offre par date de départ.
 */
export default function parse(html, url, agency) {
  const offers = [];
  const base = url || (agency && agency.url) || 'https://www.alsiratevoyage.com/';

  // Ville de départ par défaut : depuis le titre / l'URL de la page (ex. /omra-ramadan-depart-bruxelles/),
  // sinon « Paris » (les cartes sans overlay « Départ: … » partent de Paris).
  const pageTitle = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  const cityTitle = pageTitle.match(/départ\s+(?:de\s+)?(Paris|Lyon|Marseille|Bruxelles|Genève|Geneve|Toulouse|Nice|Bordeaux)/i);
  const cityUrl = (url || '').match(/(paris|lyon|marseille|bruxelles|geneve|genève|toulouse|nice|bordeaux)/i);
  const defaultCity = cityTitle ? cap(cityTitle[1].toLowerCase()) : (cityUrl ? cap(cityUrl[1].toLowerCase().replace('geneve', 'Genève')) : 'Paris');

  if (/elementor-image-box-title/i.test(html)) {
    /* ---- Gabarit A : image-box (page /omra-ramadan/) ---- */
    const segs = html.split(/<h3\s+class="elementor-image-box-title"/i);
    for (let i = 1; i < segs.length; i++) {
      const seg = segs[i];
      const linkM = seg.match(/<a\s+href="([^"]+)"[^>]*>([^<]+)<\/a>/i);
      const descM = seg.match(/elementor-image-box-description">([\s\S]*?)<\/p>/i);
      if (!linkM || !descM) continue;
      const d = parseDateStr(cleanText(linkM[2]));
      const pm = descM[1].match(/(\d[\d\s\u00a0]*)\s*€/);
      if (!d || !pm) continue;
      const price_eur = parseInt(pm[1].replace(/[\s\u00a0]/g, ''), 10);
      const offer_url = absUrl(linkM[1], base);
      const depM = seg.match(/Départ\s*:\s*([^<]+)/i);
      offers.push(buildOffer(agency, d, price_eur, offer_url, depM ? cityFrom(depM[1]) : defaultCity));
    }
    return offers;
  }

  /* ---- Gabarit B : heading + bouton ---- */
  // dates (span .elementor-icon-list-text commençant par « du X … »)
  const dateSpans = [];
  {
    const re = /<span class="elementor-icon-list-text">([\s\S]*?)<\/span>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      const t = cleanText(m[1]);
      if (/^du\s+(1er|\d{1,2})\s/i.test(t)) dateSpans.push({ pos: m.index, text: t });
    }
  }
  // prix (heading h2/h4 : « 1399€ », « 1 549 € »)
  const prices = [];
  {
    const re = /<h[24][^>]*>\s*(\d[\d\s\u00a0]*)\s*€\s*<\/h[24]>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      prices.push({ pos: m.index, price: parseInt(m[1].replace(/[\s\u00a0]/g, ''), 10) });
    }
  }
  // ville de départ (span « Départ: Paris CDG »)
  const depSpans = [];
  {
    const re = /<span class="elementor-icon-list-text">\s*Départ\s*:\s*([^<]+)\s*<\/span>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      depSpans.push({ pos: m.index, city: cityFrom(m[1]) });
    }
  }
  // boutons détail (« Voir le programme » / « Réservez votre omra »)
  const buttons = [];
  {
    const re = /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      if (/Voir le programme|Réservez votre omra/.test(m[2])) {
        buttons.push({ pos: m.index, url: absUrl(m[1], base) });
      }
    }
  }
  if (!buttons.length) return [];

  const lastBefore = (arr, pos) => {
    let res = null;
    for (const x of arr) { if (x.pos < pos) res = x; else break; }
    return res;
  };

  for (const b of buttons) {
    const date = lastBefore(dateSpans, b.pos);
    const price = lastBefore(prices, b.pos);
    const dep = lastBefore(depSpans, b.pos);
    if (!date || !price) continue;
    const d = parseDateStr(date.text);
    if (!d) continue;
    offers.push(buildOffer(agency, d, price.price, b.url, dep ? dep.city : defaultCity));
  }
  return offers;
}
