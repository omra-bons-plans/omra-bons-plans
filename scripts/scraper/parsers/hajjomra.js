/**
 * Parseur HajjOmra (Méridianis Voyages) — https://www.hajjomra.com
 *
 * Page DÉTAIL /tour/<slug> (1 offre par page, site Laravel + booking « Bravo »).
 * La page /page/omra (listing) ne contient NI compagnie NI hôtels : le scraper
 * est donc passé en mode DÉTAIL (offerUrlPattern /tour/<slug>).
 *
 * Champs lus sur la fiche détail :
 *   - Titre        : <h1> (ex. « DECEMBRE ROTANA MEDINE 23 »).
 *   - Dates        : <input id="datevol" value="23/12/2026@02/01/2027"> (départ@retour),
 *                    repli sur « Du X Mois Au Y Mois » (année déduite de la saison).
 *   - Prix         : chambre QUAD (minimum) puis « À Partir De X € ».
 *                    NB : séparateur de milliers « . » (ex. « 2.290 € ») → on retire
 *                    tous les caractères non numériques avant parseInt.
 *   - Hôtels       : « - 5 nuits à la Mecque <a …><strong> ROTANA JABAL OMAR 5*</strong></a> »
 *                    et « - 5 nuits à Médine <a …><strong> BOSPHORUS WAQF SAFI</strong></a> ».
 *   - Compagnie    : « - Vol avec SAUDI AIRLINES ».
 *   - Durée        : « Durée : 10 Jours » (repli : diff. date_start/date_end).
 *   - Ville départ : non renseignée sur la fiche → défaut « Paris ».
 *
 * Signature : export default function parse(html, url, agency) -> offre[]
 */
import crypto from 'crypto';

const MONTH_NUM = {
  janvier: 1, fevrier: 2, février: 2, mars: 3, avril: 4, mai: 5, juin: 6,
  juillet: 7, aout: 8, août: 8, septembre: 9, octobre: 10, novembre: 11,
  decembre: 12, décembre: 12,
};
const MONTH_FULL = {
  janvier: 'janvier', fevrier: 'février', février: 'février', mars: 'mars',
  avril: 'avril', mai: 'mai', juin: 'juin', juillet: 'juillet', aout: 'août',
  août: 'août', septembre: 'septembre', octobre: 'octobre', novembre: 'novembre',
  decembre: 'décembre', décembre: 'décembre',
};
const MONTH_NAME = ['', 'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

function cleanText(s) {
  return (s || '').replace(/\s+/g, ' ').replace(/&nbsp;/g, ' ').replace(/&rsquo;/g, "'").trim();
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
function pad(n) { return String(n).padStart(2, '0'); }
function monthToNum(m) { return MONTH_NUM[(m || '').toLowerCase()] || null; }
function monthFull(m) { return MONTH_FULL[(m || '').toLowerCase()] || (m || ''); }

/** « 2.290 € » / « 1 500 € » → entier (retire tout sauf les chiffres). */
function parsePrice(s) {
  const d = (s || '').replace(/[^\d]/g, '');
  return d ? parseInt(d, 10) : null;
}

/** Nettoie le nom d'hôtel : retire le classement « 5* » terminal (ex. « ROTANA JABAL OMAR 5* »). */
function cleanHotelName(s) {
  return cleanText(s).replace(/\s*\d\s*\*\s*$/, '').trim();
}

function durationFromDates(a, b) {
  if (!a || !b) return null;
  const n = Math.round((new Date(b) - new Date(a)) / 86400000);
  return n > 0 ? n : null;
}

/** Saison « Omra 2026-2027 » lue dans la page → { start, end } (repli sur l'année courante). */
function seasonYears(html) {
  let m = html.match(/Omra\s*(20\d{2})\s*[-–—]\s*(20\d{2})/i);
  if (!m) m = html.match(/(20\d{2})\s*[-–—]\s*(20\d{2})/);
  if (m) return { start: parseInt(m[1], 10), end: parseInt(m[2], 10) };
  const y = new Date().getFullYear();
  return { start: y, end: y + 1 };
}

/** Année d'un mois de départ donné (mois >= 9 → saison début, sinon saison fin). */
function yearForMonth(mn, season) {
  return mn >= 9 ? season.start : season.end;
}

function parse(html, url, agency) {
  // --- Dates : input caché « datevol » 23/12/2026@02/01/2027 ---
  let date_start = null, date_end = null;
  const dv = html.match(/datevol[^>]*value="(\d{2})\/(\d{2})\/(\d{4})@(\d{2})\/(\d{2})\/(\d{4})"/i);
  if (dv) {
    date_start = `${dv[3]}-${dv[2]}-${dv[1]}`;
    date_end = `${dv[6]}-${dv[5]}-${dv[4]}`;
  } else {
    // Repli : « Du X Mois Au Y Mois » (sans année → déduite de la saison).
    const season = seasonYears(html);
    const dr = html.match(/Du\s+(\d{1,2})\s+([A-Za-zÀ-ÿ]+)\s+Au\s+(\d{1,2})\s+([A-Za-zÀ-ÿ]+)/i);
    if (dr) {
      const mn1 = monthToNum(dr[2]);
      const mn2 = monthToNum(dr[4]);
      if (mn1 && mn2) {
        const startYear = yearForMonth(mn1, season);
        const endYear = mn2 < mn1 ? startYear + 1 : startYear;
        date_start = `${startYear}-${pad(mn1)}-${pad(dr[1])}`;
        date_end = `${endYear}-${pad(mn2)}-${pad(dr[3])}`;
      }
    }
  }

  // Page sans date exploitable (placeholder « Prochainement », listing, etc.) → pas d'offre.
  if (!date_start) return [];

  // --- Prix : minimum = chambre QUAD, repli « À Partir De » ---
  let price_eur = null;
  const quad = html.match(/data-room-type="CHAMBRE QUAD"[\s\S]*?Prix\s*:\s*<span[^>]*>([^<]+)<\/span>/i);
  if (quad) price_eur = parsePrice(quad[1]);
  if (!price_eur) {
    const apm = html.match(/À\s*Partir\s*De[\s\S]{0,200}?([\d][\d\s.\u00a0]*)\s*€/i);
    if (apm) price_eur = parsePrice(apm[1]);
  }

  // --- Titre : <h1> (repli <title>) ---
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const titleTag = html.match(/<title>([^<]*)<\/title>/i);
  const offer_title = cleanText((h1 && h1[1]) || (titleTag && titleTag[1]) || '');

  // --- Compagnie : « - Vol avec SAUDI AIRLINES » ---
  const airlineM = html.match(/Vol\s+avec\s+([A-Za-zÀ-ÿ]+(?:\s+[A-Za-zÀ-ÿ]+)*)/i);
  const airline = airlineM ? cleanText(airlineM[1]) : null;

  // --- Hôtels ---
  const makkahM = html.match(/nuits\s+à\s+la\s+Mecque[\s\S]*?<strong>\s*([^<\r\n]+)/i);
  const medinahM = html.match(/nuits\s+à\s+Médine[\s\S]*?<strong>\s*([^<\r\n]+)/i);
  const hotel_makkah = makkahM ? cleanHotelName(makkahM[1]) : null;
  const hotel_medinah = medinahM ? cleanHotelName(medinahM[1]) : null;

  // --- Durée : « Durée : 10 Jours » (repli diff. dates) ---
  const durM = html.match(/Durée\s*:\s*(\d+)\s*Jours/i);
  let duration_nights = durM ? parseInt(durM[1], 10) : null;
  if (!duration_nights) duration_nights = durationFromDates(date_start, date_end);

  // --- Ville de départ : non renseignée sur la fiche → défaut Paris ---
  const cityM = html.match(/départ\s+de\s*(Paris|Lyon|Marseille|Bruxelles|Genève|Toulouse|Nice|Bordeaux)/i);
  const departure_city = cityM ? cap(cityM[1]) : 'Paris';

  // --- Mois de départ dérivé de date_start ---
  const dm = date_start.match(/^\d{4}-(\d{2})-/);
  const month_departure = dm ? `${MONTH_NAME[parseInt(dm[1], 10)]} ${date_start.slice(0, 4)}` : null;

  // --- Hash md5 stable : identité agence + URL détail + date + prix ---
  const hash = crypto.createHash('md5')
    .update(`${agency.name}|${url}|${date_start}|${price_eur || 0}`)
    .digest('hex').slice(0, 12);

  return [{
    agency_name: agency.name,
    agency_url: agency.url,
    offer_title,
    offer_url: url,
    price_eur,
    month_departure,
    departure_city,
    duration_nights,
    hotel_makkah,
    hotel_medinah,
    airline,
    date_start,
    date_end,
    source_hash: 'scrape_' + hash,
    formula_type: 'essentiel',
  }];
}

export default parse;
