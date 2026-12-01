#!/usr/bin/env node
/**
 * Parseur Omra Sounnah — https://www.omrasounnah.com
 *
 * Offres INLINE sur les pages de listing (accueil /, /omra/, /omra-ramadan/…).
 * Chaque carte (section Elementor) contient, dans l'ordre :
 *
 *   <h2 class="elementor-heading-title …">OMRA DECEMBRE 2026 PRESTIGE</h2>
 *   <a href="…data.omrasounnah.com/enregistrement/…?idSejour=NNN">1390€ /Pers</a>  ← bouton prix
 *   <ul class="elementor-icon-list-items">
 *     « du 02 au 12 Déc. » · « Départ de Paris »
 *     · « 4 nuits à Makkah hôtel Tilal » · « 4 nuits à Médine hôtel View al madinah »
 *     · « 11 jours / 10 nuits »
 *   </ul>
 *   <a href="/omrasounnah-omra-NNN-slug">Plus d'infos</a>   ← page détail (domaine principal)
 *   <a href="…idSejour=NNN">Réserver</a>  OU  <a class="… complet …">COMPLET</a>
 *
 * Points clés :
 *   - idSejour = identifiant unique de séjour (lien d'enregistrement sur le
 *     sous-domaine data.omrasounnah.com) ; UNE offre = UN idSejour = UNE date.
 *   - Le prix du bouton est le prix MINIMUM (chambre quadruple, « à partir de »).
 *   - L'année n'est pas dans la date (« du 02 au 12 Déc. ») : elle vient du titre
 *     (« … 2026 … »), sinon de la saison « OMRA 2026-2027 » (h1), sinon déduite
 *     du mois de fin (mois >= 9 → année de début de saison, sinon année de fin).
 *   - Offre « COMPLET » = bouton final dont le texte est « COMPLET » (au lieu de
 *     « Réserver ») → is_complet: true.
 *   - Les offres historiques 2023 (sans idSejour, bouton « Plus d'infos » seul)
 *     sont ignorées.
 *
 * Signature : export default function parse(html, url, agency) -> offre[]
 */
import crypto from 'node:crypto';

// Mois pleins + abréviations (avec/sans accent), clé normalisée = minuscule sans point.
const MONTHS = '(janvier|fevrier|février|janv|jan|fevr|févr|fev|fév|mars|mar|avril|avr|mai|juin|juillet|juil|aout|août|septembre|sept|octobre|oct|novembre|nov|decembre|décembre|déc|dec)';
const MONTH_NUM = {
  janvier: 1, janv: 1, jan: 1,
  février: 2, fevrier: 2, févr: 2, fevr: 2, fév: 2, fev: 2,
  mars: 3, mar: 3,
  avril: 4, avr: 4,
  mai: 5,
  juin: 6,
  juillet: 7, juil: 7,
  août: 8, aout: 8,
  septembre: 9, sept: 9,
  octobre: 10, oct: 10,
  novembre: 11, nov: 11,
  décembre: 12, decembre: 12, déc: 12, dec: 12,
};
const FRENCH_MONTH = [null, 'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const CITIES = '(Paris|Lyon|Marseille|Bruxelles|Genève|Geneve|Toulouse|Nice|Bordeaux|Luxembourg|Luxemburg)';

function cleanText(s) {
  return (s || '')
    .replace(/&nbsp;/g, ' ').replace(/&#8211;/g, '–').replace(/&#8217;|&rsquo;/g, "'")
    .replace(/&#038;|&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
function monthToNum(m) { return MONTH_NUM[(m || '').toLowerCase().replace(/\./g, '').trim()] ?? null; }
function pad(n) { return String(n).padStart(2, '0'); }
function monthName(n) { return FRENCH_MONTH[n] || ''; }

/** Cherche le premier prix (nombre + €) à proximité d'un mot-clé. */
function priceNear(html, keyword) {
  const i = html.indexOf(keyword);
  if (i < 0) return null;
  const win = html.slice(i, i + 160).replace(/<[^>]+>/g, ' ');
  const m = win.match(/(\d[\d\s\u00a0]{1,8})\s*€/);
  return m ? parseInt(m[1].replace(/[\s\u00a0]/g, ''), 10) : null;
}

/** « 1390€ /Pers » / « 1 390 € » → entier. */
function parsePrice(s) {
  const m = (s || '').match(/(\d[\d\s\u00a0]*)\s*€/);
  return m ? parseInt(m[1].replace(/[\s\u00a0]/g, ''), 10) : null;
}

function durationFromDates(a, b) {
  if (!a || !b) return null;
  const n = Math.round((new Date(b) - new Date(a)) / 86400000);
  return n > 0 ? n : null;
}

/** Infère l'année à partir du mois (fenêtre « omra 2026-2027 »). */
function inferYear(mn) {
  const now = new Date();
  const cm = now.getMonth() + 1;
  return mn < cm ? now.getFullYear() + 1 : now.getFullYear();
}

/** Saison « OMRA 2026-2027 » la plus récente lue dans la page → { start, end } ou null. */
function seasonYears(html) {
  const re = /Omra\s*(20\d{2})\s*[-–—]\s*(20\d{2})/gi;
  let best = null;
  let m;
  while ((m = re.exec(html)) !== null) {
    const s = parseInt(m[1], 10);
    const e = parseInt(m[2], 10);
    if (!best || e > best.end) best = { start: s, end: e };
  }
  return best;
}

/**
 * Parse une date « du 02 au 12 Déc. » / « du 03 Fév. au 14 Mar. ».
 * yearHint = année de RÉFÉRENCE (année de fin) ; en l'absence d'indice, la
 * résolution de l'année est faite par l'appelant via resolveYear().
 * Renvoie { date_start, date_end, month_departure } ou null.
 */
function parseDateRange(text, yearHint) {
  if (!text) return null;
  const t = cleanText(text).toLowerCase();
  // à cheval sur 2 mois : « du 03 Fév. au 14 Mar. »
  let m = t.match(/^du\s+(\d{1,2})\s+([a-zà-ÿ]+)\.?\s+au\s+(\d{1,2})\s+([a-zà-ÿ]+)\.?\s*$/);
  if (m) {
    const mn1 = monthToNum(m[2]);
    const mn2 = monthToNum(m[4]);
    if (mn1 && mn2) {
      const year = yearHint != null ? yearHint : inferYear(mn2);
      const startYear = mn2 < mn1 ? year - 1 : year;
      return {
        date_start: `${startYear}-${pad(mn1)}-${pad(m[1])}`,
        date_end: `${year}-${pad(mn2)}-${pad(m[3])}`,
        month_departure: `${monthName(mn1)} ${startYear}`,
      };
    }
  }
  // même mois : « du 02 au 12 Déc. »
  m = t.match(/^du\s+(\d{1,2})\s+au\s+(\d{1,2})\s+([a-zà-ÿ]+)\.?\s*$/);
  if (m) {
    const mn = monthToNum(m[3]);
    if (mn) {
      const year = yearHint != null ? yearHint : inferYear(mn);
      return {
        date_start: `${year}-${pad(mn)}-${pad(m[1])}`,
        date_end: `${year}-${pad(mn)}-${pad(m[2])}`,
        month_departure: `${monthName(mn)} ${year}`,
      };
    }
  }
  return null;
}

/** Année de référence (de fin) : titre → saison → inférence par mois. */
function resolveYear(mnEnd, titleYear, season) {
  if (titleYear) return titleYear;
  if (season && mnEnd) return mnEnd >= 9 ? season.start : season.end;
  if (mnEnd) return inferYear(mnEnd);
  return new Date().getFullYear();
}

/** Ville de départ : « DEPART LUXEMBOURG » dans le titre, sinon « Départ de X ». */
function cityFrom(title, iconItems) {
  const tm = (title || '').match(/depart\s+(?:de\s+)?([A-Za-zÀ-ÿ]+)/i);
  if (tm) return cap(tm[1].toLowerCase());
  for (const it of iconItems) {
    const cm = it.match(/^départ\s+de\s+([A-Za-zÀ-ÿ]+)/i);
    if (cm) return cap(cm[1].toLowerCase());
  }
  return 'Paris';
}

/** Hôtels : « N nuits à Makkah hôtel X » / « N nuits à Médine hôtel Y ». */
function hotelsFrom(iconItems) {
  let makkah = null;
  let medinah = null;
  for (const it of iconItems) {
    if (!makkah) {
      const m = it.match(/nuits\s+à\s+Makkah\s+hôtel\s+(.+)/i);
      if (m) makkah = cleanText(m[1]);
    }
    if (!medinah) {
      const m = it.match(/nuits\s+à\s+Médine\s+hôtel\s+(.+)/i);
      if (m) medinah = cleanText(m[1]);
    }
  }
  return { makkah, medinah };
}

/**
 * @param {string} html   HTML brut de la page de listing (accueil, /omra/, …).
 * @param {string} url    URL de la page de listing.
 * @param {{name:string,url:string}} agency
 * @returns {Array<object>} une offre par séjour (idSejour).
 */
export default function parse(html, url, agency) {
  const base = 'https://www.omrasounnah.com/';
  const clean = html.replace(/<!--[\s\S]*?-->/g, ''); // retire les boutons en commentaire HTML

  // 1) Liens d'enregistrement idSejour (bouton prix + bouton « Réserver » éventuel)
  const linkRe = /<a\b[^>]*href="([^"]*idSejour=(\d+)[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
  const links = [];
  let m;
  while ((m = linkRe.exec(clean)) !== null) {
    links.push({
      pos: m.index,
      href: m[1].replace(/&amp;/g, '&').replace(/&#0*38;|&#x0*26;/gi, '&'),
      id: m[2],
      text: cleanText(m[3].replace(/<[^>]+>/g, ' ')),
    });
  }
  if (!links.length) return [];
  const airlineM = html.match(/(royal[- ]?jordanian|saudia|qatar|emirates|turkish|tunisair|flynas|transavia|egyptair|air[- ]?alg[ée]rie)[^."]*(?:\.png|\.jpg|\.webp|\.svg)/i);
  const airline = airlineM ? airlineM[1].replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : null;

  // 1ère occurrence d'un idSejour = bouton prix (les suivantes = « Réserver »).
  const byId = new Map();
  const order = [];
  for (const l of links) {
    if (!byId.has(l.id)) { byId.set(l.id, l); order.push(l.id); }
  }

  // 2) Titres des cartes (h2 « elementor-heading-title »)
  const h2s = [];
  const h2re = /<h2[^>]*class="[^"]*elementor-heading-title[^"]*"[^>]*>([\s\S]*?)<\/h2>/gi;
  while ((m = h2re.exec(clean)) !== null) {
    h2s.push({ pos: m.index, text: cleanText(m[1].replace(/<[^>]+>/g, ' ')) });
  }

  const season = seasonYears(clean);
  const offers = [];

  for (const id of order) {
    const l = byId.get(id);

    // segment de la carte : du bouton prix jusqu'au prochain lien idSejour
    let segEnd = clean.length;
    for (const x of links) { if (x.pos > l.pos) { segEnd = x.pos; break; } }
    const seg = clean.slice(l.pos, segEnd);

    // titre = dernier h2 précédant le bouton prix
    let title = null;
    for (const h of h2s) { if (h.pos < l.pos) title = h.text; else break; }

    // prix = texte du bouton prix (« 1390€ /Pers »)
    let price_eur = parsePrice(l.text);
    if (!price_eur) price_eur = priceNear(seg, '€');

    // offre complète : bouton final « COMPLET » au lieu de « Réserver »
    const is_complet = /elementor-button-text">\s*COMPLET\s*<\//i.test(seg);

    // page détail (domaine principal) ; à défaut le lien d'enregistrement
    const detailM = seg.match(/href="(\/omrasounnah-omra-[^"]+)"/);
    let offer_url = detailM ? detailM[1] : l.href;
    try { offer_url = new URL(offer_url, base).href.split('#')[0].split('?')[0]; } catch (e) { /* garde tel quel */ }

    // liste icon-list : date, ville, hôtels, durée
    const items = [...seg.matchAll(/elementor-icon-list-text">([\s\S]*?)<\/span>/g)]
      .map(x => cleanText(x[1].replace(/<[^>]+>/g, ' ')));

    const dateText = items.find(it => /^du\s+\d{1,2}\s/i.test(it));
    const { makkah, medinah } = hotelsFrom(items);
    const departure_city = cityFrom(title, items);

    // année de référence : titre → saison → mois de fin
    const titleYearM = (title || '').match(/(20\d{2})/);
    const titleYear = titleYearM ? parseInt(titleYearM[1], 10) : null;
    // mois de fin pour la résolution d'année (lit le dernier mois de la date)
    const mnEnd = (() => {
      const c = (dateText || '').match(/([a-zà-ÿ]+)\.?\s*$/i);
      return c ? monthToNum(c[1]) : null;
    })();
    const year = resolveYear(mnEnd, titleYear, season);

    const dr = parseDateRange(dateText, year);
    if (!dr) continue;

    const hash = crypto.createHash('md5')
      .update(agency.name + '|' + id + '|' + dr.date_start + '|' + (price_eur || 0))
      .digest('hex').slice(0, 12);

    offers.push({
      agency_name: agency.name,
      agency_url: agency.url,
      offer_title: title,
      offer_url,
      price_eur,
      month_departure: dr.month_departure,
      departure_city,
      duration_nights: durationFromDates(dr.date_start, dr.date_end),
      hotel_makkah: makkah,
      hotel_medinah: medinah,
      airline,
      date_start: dr.date_start,
      date_end: dr.date_end,
      is_complet,
      source_hash: 'scrape_' + hash,
      formula_type: 'essentiel',
    });
  }
  return offers;
}
