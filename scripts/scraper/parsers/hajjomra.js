/**
 * Parseur HajjOmra (Meridianis Voyages) — https://www.hajjomra.com
 *
 * Page LISTING /page/omra (site Laravel + booking « Bravo »). Les offres sont
 * des cartes inline <div class="item-tour"> regroupées par sections mensuelles
 * (h2 « Omra Décembre », « Omra Janvier », …). Chaque carte contient :
 *   - <div class="item-title"><a href="/tour/<slug>">TITRE</a></div>
 *   - <ul class="list-icon">
 *       <li>… Du <D> <mois> Au <D> <mois> …</li>   (SANS année !)
 *       <li>… Prix Omra à partir de <span class="text-price">1.750 €</span></li>
 *       <li>… Durée du séjour : <span class="text-price">10 jours</span></li>
 *
 * IMPORTANT :
 *   - Le prix utilise le séparateur de milliers « . » (ex. « 1.750 € ») : il
 *     faut retirer TOUS les caractères non numériques avant parseInt.
 *   - Les dates du listing n'ont PAS d'année ; on la déduit de la saison
 *     « Omra 2026-2027 » lue dans le <title>/meta : mois >= 9 → année de début,
 *     mois 1-3 → année de fin.
 *   - La carte « OMRA MARS » est un placeholder « Prochainement » (sans prix) :
 *     elle est ignorée (pas de prix → pas d'offre).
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

function cleanText(s) {
  return (s || '').replace(/\s+/g, ' ').replace(/&nbsp;/g, ' ').replace(/&rsquo;/g, "'").trim();
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
function pad(n) { return String(n).padStart(2, '0'); }
function monthToNum(m) { return MONTH_NUM[(m || '').toLowerCase()] || null; }
function monthFull(m) { return MONTH_FULL[(m || '').toLowerCase()] || (m || ''); }

/** Prix « 1.750 € » / « 1 500 € » → entier (retire tout sauf les chiffres). */
function parsePrice(s) {
  const d = (s || '').replace(/[^\d]/g, '');
  return d ? parseInt(d, 10) : null;
}

function durationFromDates(a, b) {
  if (!a || !b) return null;
  const n = Math.round((new Date(b) - new Date(a)) / 86400000);
  return n > 0 ? n : null;
}

/** Saison « Omra 2026-2027 » lue dans la page → { start, end }. */
function seasonYears(html) {
  let m = html.match(/Omra\s*(20\d{2})\s*[-–—]\s*(20\d{2})/i);
  if (!m) m = html.match(/(20\d{2})\s*[-–—]\s*(20\d{2})/);
  if (m) return { start: parseInt(m[1], 10), end: parseInt(m[2], 10) };
  const y = new Date().getFullYear();
  return { start: y, end: y + 1 };
}

function parse(html, url, agency) {
  const offers = [];
  const { start: seasonStart, end: seasonEnd } = seasonYears(html);

  const items = html.split(/class="item-tour/).slice(1);
  for (const item of items) {
    // titre + lien (le 1er <a href="/tour/..."> de la carte)
    const titleM = item.match(/item-title[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i)
      || item.match(/<a[^>]*href="([^"]*\/tour\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    const dateM = item.match(/Du\s+(\d{1,2})\s+([A-Za-zÀ-ÿ]+)\s+Au\s+(\d{1,2})\s+([A-Za-zÀ-ÿ]+)/i);
    const priceM = item.match(/Prix\s*Omra\s*[àa]\s*partir\s*de[\s\S]*?text-price[^>]*>([\s\S]*?)<\/span>/i);
    const durM = item.match(/Durée\s+du\s+séjour[\s\S]*?text-price[^>]*>([\s\S]*?)<\/span>/i);

    if (!titleM || !dateM || !priceM) continue;
    const price_eur = parsePrice(priceM[1]);
    if (!price_eur) continue;

    const mn1 = monthToNum(dateM[2]);
    const mn2 = monthToNum(dateM[4]);
    if (!mn1 || !mn2) continue;

    // année déduite de la saison (mois >= 9 → saison début, sinon saison fin)
    const startYear = mn1 >= 9 ? seasonStart : seasonEnd;
    const endYear = mn2 < mn1 ? startYear + 1 : startYear;
    const date_start = `${startYear}-${pad(mn1)}-${pad(dateM[1])}`;
    const date_end = `${endYear}-${pad(mn2)}-${pad(dateM[3])}`;

    const offer_title = cleanText(titleM[2]);
    const offer_url = titleM[1].trim();

    let duration_nights = durM ? parseInt(durM[1].replace(/[^\d]/g, ''), 10) || null : null;
    if (!duration_nights) duration_nights = durationFromDates(date_start, date_end);

    const month_departure = `${cap(monthFull(dateM[2]))} ${startYear}`;

    // identifiant_unique = URL de l'offre (distingue 2 offres même date+prix)
    const hash = crypto.createHash('md5')
      .update(`${agency.name}|${offer_url}|${date_start}|${price_eur}`)
      .digest('hex').slice(0, 12);

    offers.push({
      agency_name: agency.name,
      agency_url: agency.url,
      offer_title,
      offer_url,
      price_eur,
      month_departure,
      departure_city: 'Paris',
      duration_nights,
      hotel_makkah: null,
      hotel_medinah: null,
      date_start,
      date_end,
      source_hash: 'scrape_' + hash,
      formula_type: 'essentiel',
    });
  }
  return offers;
}

export default parse;
