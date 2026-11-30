import crypto from 'node:crypto';

/**
 * Parseur Sabile Voyages (https://sabilevoyages.com).
 * Offres INLINE sur les pages mensuelles/villes.
 * Chaque carte = <div class="col-inner box-shadow-2"> contenant, dans l'ordre :
 *   <h1>Titre</h1> + « Du X au Y Mois » (ou « Du DD/MM au DD/MM ») + « Départ de <ville> »
 *   « À partir de <strong>X€</strong> »
 *   <a href="/tour/…">choisir ma formule</a>  (ou bouton « Complet » = offert complet)
 */

const MONTHS = '(janvier|fevrier|février|mars|avril|mai|juin|juillet|aout|août|septembre|octobre|novembre|decembre|décembre|ramadan)';
const MONTH_NUM = { janvier: 1, fevrier: 2, février: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, août: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, décembre: 12 };
const NUM_MONTH = { 1: 'Janvier', 2: 'Février', 3: 'Mars', 4: 'Avril', 5: 'Mai', 6: 'Juin', 7: 'Juillet', 8: 'Août', 9: 'Septembre', 10: 'Octobre', 11: 'Novembre', 12: 'Décembre' };

function cleanText(s) {
  return (s || '').replace(/\s+/g, ' ').replace(/&nbsp;/g, ' ').replace(/&rsquo;/g, "'").trim();
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
function monthToNum(m) { return MONTH_NUM[(m || '').toLowerCase()] || null; }
function pad(n) { return String(n).padStart(2, '0'); }
function normMonth(m) {
  return (m || '').toLowerCase().replace(/decembre/g, 'décembre').replace(/fevrier/g, 'février').replace(/aout/g, 'août');
}
function priceNear(html, keyword) {
  const i = html.indexOf(keyword);
  if (i < 0) return null;
  const win = html.slice(i, i + 160).replace(/<[^>]+>/g, ' ');
  const m = win.match(/(\d[\d\s\u00a0]{1,8})\s*€/);
  return m ? parseInt(m[1].replace(/[\s\u00a0]/g, '')) : null;
}
function durationFromDates(a, b) {
  if (!a || !b) return null;
  return Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 86400000));
}

/** Année dans un slug : « …-2026-… » ou « …-2027/ » ou « …/2026 ». */
function extractYear(s) {
  const m = (s || '').match(/(?:-|\/)(20\d{2})(?:-|\/|$)/);
  return m ? parseInt(m[1]) : null;
}

export default function parse(html, url, agency) {
  const offers = [];
  const cards = html.split('col-inner box-shadow-2').slice(1);
  const now = new Date();

  for (const card of cards) {
    // Titre = premier <h1> de la carte
    const h1 = card.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const title = h1 ? cleanText(h1[1].replace(/<[^>]+>/g, ' ')) : null;

    // Prix minimum (chambre quadruple) = « À partir de <strong>X€</strong> »
    const priceM = card.match(/<strong>\s*([\d\s\u00a0]+)\s*€\s*<\/strong>/i);
    if (!priceM) continue; // carte placeholder / vide → ignorer
    const price_eur = parseInt(priceM[1].replace(/[\s\u00a0]/g, ''));

    // Lien détail (ou bouton « Complet » sans lien)
    const linkM = card.match(/href="(\/tour\/[^"]+)"/i);
    const is_complet = !linkM && /<span>\s*Complet\s*<\/span>/i.test(card);
    let offer_url = linkM ? linkM[1] : url;
    try { offer_url = new URL(offer_url, agency.url).href.split('#')[0].split('?')[0]; } catch (e) { /* garde tel quel */ }

    // Ville de départ (jamais null, défaut Paris)
    const depM = card.match(/Départ de\s*([^<\n]+)/i);
    let departure_city = depM ? cleanText(depM[1]).split(/\s+/)[0] : null;
    if (departure_city) departure_city = cap(departure_city.toLowerCase());
    if (!departure_city) departure_city = 'Paris';

    // Année : slug de l'offre, sinon slug de la page, sinon déduite du mois vs aujourd'hui
    let year = extractYear(offer_url) || extractYear(url);

    let date_start = null, date_end = null, month = null;

    // Format 1 : « Du 17 au 26 Décembre » (jours + nom de mois)
    const drName = card.match(new RegExp('Du\\s+(\\d{1,2})\\s+au\\s+(\\d{1,2})\\s+' + MONTHS, 'i'));
    if (drName) {
      const mn = monthToNum(drName[3]);
      if (!year) {
        const cm = now.getMonth() + 1;
        year = mn < cm ? now.getFullYear() + 1 : now.getFullYear();
      }
      month = cap(normMonth(drName[3])) + ' ' + year;
      if (mn) {
        date_start = `${year}-${pad(mn)}-${pad(drName[1])}`;
        date_end = `${year}-${pad(mn)}-${pad(drName[2])}`;
      }
    } else {
      // Format 2 : « Du 22/12 au 01/01 » (jours/mois numériques, possible chevauchement d'année)
      const drNum = card.match(/Du\s+(\d{1,2})\/(\d{1,2})\s+au\s+(\d{1,2})\/(\d{1,2})/i);
      if (drNum) {
        const sm = parseInt(drNum[2]), em = parseInt(drNum[4]);
        if (!year) {
          const cm = now.getMonth() + 1;
          year = sm < cm ? now.getFullYear() + 1 : now.getFullYear();
        }
        month = (NUM_MONTH[sm] || cap(normMonth(drNum[2]))) + ' ' + year;
        date_start = `${year}-${pad(sm)}-${pad(drNum[1])}`;
        // mois de fin < mois de début → chevauchement d'année (ex. 22/12 → 01/01)
        const endYear = em < sm ? year + 1 : year;
        date_end = `${endYear}-${pad(em)}-${pad(drNum[3])}`;
      } else {
        // Pas de date précise (ex. /omra-janvier/ : « Omra Janvier » seul) → mois depuis titre/slug
        const mTitle = title ? title.match(new RegExp(MONTHS, 'i')) : null;
        const mSlug = offer_url.match(new RegExp(MONTHS, 'i')) || url.match(new RegExp(MONTHS, 'i'));
        const mName = (mTitle && mTitle[1]) || (mSlug && mSlug[1]);
        if (mName && monthToNum(mName)) {
          const mn = monthToNum(mName);
          if (!year) {
            const cm = now.getMonth() + 1;
            year = mn < cm ? now.getFullYear() + 1 : now.getFullYear();
          }
          month = cap(normMonth(mName)) + ' ' + year;
        }
      }
    }

    const identifiant = linkM ? linkM[1] : url;
    const hash = crypto.createHash('md5')
      .update(agency.name + '|' + identifiant + '|' + (date_start || '') + '|' + price_eur)
      .digest('hex').slice(0, 12);

    offers.push({
      agency_name: agency.name,
      agency_url: agency.url,
      offer_title: title,
      offer_url,
      price_eur,
      month_departure: month,
      departure_city,
      duration_nights: durationFromDates(date_start, date_end),
      hotel_makkah: null,
      hotel_medinah: null,
      date_start,
      date_end,
      is_complet,
      source_hash: 'scrape_' + hash,
      formula_type: 'essentiel',
    });
  }
  return offers;
}
