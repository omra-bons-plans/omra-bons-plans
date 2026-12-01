import crypto from 'node:crypto';

/**
 * Parseur Sabile Voyages (https://sabilevoyages.com) — MODE DÉTAIL.
 * Une fiche = une page /tour/<slug> (plugin Tourmaster). Structure clé :
 *   - <h1 class="tourmaster-single-header-title">Titre | (Départ Ville)</h1>
 *   - JSON-LD Product : "price":"2190" (prix minimum, chambre quadruple)
 *   - <input name="tour-date" value="2027-02-25"> (date de départ ISO)
 *   - « Dates du séjour : Du 25 Février au 10 Mars 2027 »
 *   - « tourmaster-tour-info-departure-location … Paris CDG » (ville)
 *   - HÔTEL MEDINE : <strong>X (N nuits)</strong>
 *   - HÔTEL MAKKAH : <strong>Y (N nuits) &#8211; …</strong>
 * La compagnie est ABSENTE (texte générique) → airline = null.
 *
 * Signature : export default function parse(html, url, agency) -> offre[]
 */
const MONTHS = '(janvier|fevrier|février|mars|avril|mai|juin|juillet|aout|août|septembre|octobre|novembre|decembre|décembre|ramadan)';
const MONTH_NUM = { janvier: 1, fevrier: 2, février: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, août: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, décembre: 12 };
const CITIES = '(Paris|Lyon|Marseille|Bruxelles|Genève|Geneve|Toulouse|Nice|Bordeaux|Casablanca)';

function cleanText(s) {
  return (s || '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&rsquo;|&#8217;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
function monthToNum(m) { return MONTH_NUM[(m || '').toLowerCase()] || null; }
function pad(n) { return String(n).padStart(2, '0'); }
function normMonth(m) {
  return (m || '').toLowerCase().replace(/decembre/g, 'décembre').replace(/fevrier/g, 'février').replace(/aout/g, 'août');
}

/** Nettoie un nom d'hôtel : « (N nuits) », &#8211;, &nbsp;, espaces multiples. */
function cleanHotel(s) {
  return (s || '')
    .replace(/&#8211;|\u2013|\u2014|&ndash;/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s*\(\d+\s*nuits?\)/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function durationFromDates(a, b) {
  if (!a || !b) return null;
  const n = Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  return n > 0 ? n : null;
}

/** « Du 25 Février au 10 Mars 2027 » / « Du 17 au 26 Décembre 2026 » → {date_start, date_end, month}. */
function parseDateRange(text) {
  const t = cleanText(text);
  // à cheval sur 2 mois : « Du 25 Février au 10 Mars 2027 »
  let m = t.match(new RegExp(`Du\\s+(\\d{1,2})\\s+${MONTHS}\\s+au\\s+(\\d{1,2})\\s+${MONTHS}\\s+(\\d{4})`, 'i'));
  if (m) {
    const mn1 = monthToNum(m[2]);
    const mn2 = monthToNum(m[4]);
    if (mn1 && mn2) {
      const y = parseInt(m[5], 10);
      const startYear = mn2 < mn1 ? y - 1 : y;
      return {
        date_start: `${startYear}-${pad(mn1)}-${pad(m[1])}`,
        date_end: `${y}-${pad(mn2)}-${pad(m[3])}`,
        month: cap(normMonth(m[2])) + ' ' + startYear,
      };
    }
  }
  // même mois : « Du 17 au 26 Décembre 2026 »
  m = t.match(new RegExp(`Du\\s+(\\d{1,2})\\s+au\\s+(\\d{1,2})\\s+${MONTHS}\\s+(\\d{4})`, 'i'));
  if (m) {
    const mn = monthToNum(m[3]);
    if (mn) {
      return {
        date_start: `${m[4]}-${pad(mn)}-${pad(m[1])}`,
        date_end: `${m[4]}-${pad(mn)}-${pad(m[2])}`,
        month: cap(normMonth(m[3])) + ' ' + m[4],
      };
    }
  }
  return null;
}

/** Ville de départ depuis « tourmaster-tour-info-departure-location … Paris CDG », sinon le titre « (Départ …) ». */
function extractCity(html, title) {
  const depM = html.match(/tourmaster-tour-info-departure-location[\s\S]{0,150}?<\/i>\s*([^<]+)/i);
  const raw = depM ? cleanText(depM[1]) : null;
  const src = raw || title;
  const cm = (src || '').match(new RegExp(CITIES, 'i'));
  if (cm) return cap(cm[1]);
  if (raw) return cap(raw.split(/\s+/)[0].toLowerCase());
  return 'Paris';
}

export default function parse(html, url, agency) {
  // Titre : h1 de la fiche, sinon <title> (sans le suffixe « - Sabile voyages »)
  const h1 = (html.match(/<h1[^>]*tourmaster-single-header-title[^>]*>([\s\S]*?)<\/h1>/i) || [])[1];
  const title = h1
    ? cleanText(h1)
    : cleanText((html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '').split(/\s+[-|]\s+/)[0] || null;

  // Prix : JSON-LD Product "price":"2190" (chambre quadruple), sinon « €2,190 »
  let price_eur = null;
  const priceJson = (html.match(/"price"\s*:\s*"(\d+)"/i) || [])[1];
  if (priceJson) price_eur = parseInt(priceJson, 10);
  if (!price_eur) {
    const pm = html.match(/tourmaster-tail">€([\d\s.,]+)</i);
    if (pm) price_eur = parseInt(pm[1].replace(/[^\d]/g, ''), 10);
  }

  // Date de départ : <input name="tour-date" value="YYYY-MM-DD"> (ISO), sinon « Dates du séjour »
  let date_start = (html.match(/name="tour-date"\s+value="(\d{4}-\d{2}-\d{2})"/i) || [])[1] || null;
  let date_end = null;
  let month = null;

  const rangeM = html.match(/Dates du séjour\s*:\s*(Du\s+\d{1,2}\s+[A-Za-zÀ-ÿûéèê]+\s+au\s+[^<]+)/i);
  const dr = rangeM ? parseDateRange(rangeM[1]) : null;
  if (dr) {
    if (!date_start) date_start = dr.date_start;
    date_end = dr.date_end;
    month = dr.month;
  }
  // Fallback : « tourmaster-tour-booking-date-display » > 25/02/2027
  if (!date_start) {
    const bd = html.match(/tourmaster-tour-booking-date-display"?\s*>\s*(\d{2})\/(\d{2})\/(\d{4})/i);
    if (bd) date_start = `${bd[3]}-${bd[2]}-${bd[1]}`;
  }

  const departure_city = extractCity(html, title);

  // Hôtels (la compagnie est absente → airline = null)
  const medM = html.match(/H[ÔO]TEL\s+MEDINE\s*:\s*<strong>([^<(]+)/i);
  const makM = html.match(/H[ÔO]TEL\s+MAKKAH\s*:\s*<strong>([^<(]+)/i);
  const hotel_medinah = medM ? cleanHotel(medM[1]) : null;
  const hotel_makkah = makM ? cleanHotel(makM[1]) : null;

  const hash = crypto.createHash('md5')
    .update(agency.name + '|' + url + '|' + (date_start || '') + '|' + (price_eur || 0))
    .digest('hex').slice(0, 12);

  return [{
    agency_name: agency.name,
    agency_url: agency.url,
    offer_title: title,
    offer_url: url,
    price_eur,
    month_departure: month,
    departure_city,
    duration_nights: durationFromDates(date_start, date_end),
    hotel_makkah,
    hotel_medinah,
    airline: null,
    date_start,
    date_end,
    source_hash: 'scrape_' + hash,
    formula_type: 'essentiel',
  }];
}
