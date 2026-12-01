/**
 * Parseur Al Maqam Voyages — https://almaqamvoyages.com
 *
 * Offres INLINE sur les pages mensuelles (/omra-decembre/, /omra-janvier/,
 * /omra-novembre/, /omra-ramadan/). Chaque offre est introduite par un
 * titre <h3 class="thegem-heading"> « Du D au D mois AAAA » (parfois à cheval
 * sur 2 mois : « Du 25 déc. 2026 au 2 janv. 2027 »), suivi du bloc :
 *   - « Séjour : N nuits – ... »
 *   - « Hôtel à Médine : X (ou équivalent) » / « Hôtel à Makkah : Y (ou équivalent) »
 *   - une grille de chambres <div class="chambre"> dont la 1ère (quadruple = 4 lits)
 *     porte le prix minimum : <div class="chambre-prix">2 199€/pers</div>
 *   - tampon « Complet » (tampon-complet.png) sur les offres épuisées.
 *
 * Signature : export default function parse(html, url, agency) -> offre[]
 */
import crypto from 'crypto';

const MONTHS = '(janvier|fevrier|février|mars|avril|mai|juin|juillet|aout|août|septembre|octobre|novembre|decembre|décembre|ramadan)';

const MONTH_NUM = {
  janvier: 1, janv: 1,
  février: 2, fevrier: 2, fév: 2, fev: 2, fevr: 2,
  mars: 3,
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

const MONTH_FULL = {
  janvier: 'janvier', janv: 'janvier',
  février: 'février', fevrier: 'février', fév: 'février', fev: 'février', fevr: 'février',
  mars: 'mars',
  avril: 'avril', avr: 'avril',
  mai: 'mai',
  juin: 'juin',
  juillet: 'juillet', juil: 'juillet',
  août: 'août', aout: 'août',
  septembre: 'septembre', sept: 'septembre',
  octobre: 'octobre', oct: 'octobre',
  novembre: 'novembre', nov: 'novembre',
  décembre: 'décembre', decembre: 'décembre', déc: 'décembre', dec: 'décembre',
};

// Token mois (noms pleins + abréviations avec point optionnel), CAPTURANT.
const MONTH_TOKEN = '(janvier|février|fevrier|janv|févr|fév|fevr|fev|mars|avril|avr|mai|juin|juillet|juil|août|aout|septembre|sept|octobre|oct|novembre|nov|décembre|decembre|déc|dec)\\.?';

function cleanText(s) {
  return (s || '').replace(/\s+/g, ' ').replace(/&nbsp;/g, ' ').replace(/&rsquo;/g, "'").trim();
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
function pad(n) { return String(n).padStart(2, '0'); }
function monthToNum(m) {
  if (!m) return null;
  const key = m.toLowerCase().replace(/\./g, '').trim();
  return MONTH_NUM[key] ?? null;
}
function monthFull(m) {
  if (!m) return '';
  const key = m.toLowerCase().replace(/\./g, '').trim();
  return MONTH_FULL[key] || key;
}
function cleanHotel(s) {
  return cleanText(s)
    .replace(/\(ou équivalent\)/gi, '')
    .replace(/\(ou similaire[^)]*\)/gi, '')
    .replace(/\s*\(\d+\s*m\)/g, '')
    .trim();
}

/** Compagnie aérienne déduite du nom de fichier d'un logo image
 *  (ex. « oneworld-alliance-royal-jordanian-logo-123x45.webp » → « Royal Jordanian »). */
function airlineFromLogo(html) {
  const m = (html || '').match(/(royal[- ]?jordanian|saudia|qatar|emirates|turkish|tunisair|flynas|transavia|egyptair)[^."]*(?:\.png|\.jpg|\.webp|\.svg)/i);
  if (!m) return null;
  return m[1].replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
function priceNear(html, keyword) {
  const i = html.indexOf(keyword);
  if (i < 0) return null;
  const win = html.slice(i, i + 160).replace(/<[^>]+>/g, ' ');
  const m = win.match(/(\d[\d\s\u00a0]{1,8})\s*€/);
  return m ? parseInt(m[1].replace(/[\s\u00a0]/g, '')) : null;
}

/** Parse le titre <h3> « Du D au D mois AAAA » (ou à cheval sur 2 mois). */
function parseDateRange(text) {
  const t = cleanText(text);
  // 1) à cheval avec 2 années explicites : « Du 25 déc. 2026 au 2 janv. 2027 »
  //    groupes : 1=jour1, 2=mois1, 3=année1, 4=jour2, 5=mois2, 6=année2
  let m = t.match(new RegExp(`du\\s+(\\d{1,2})\\s+${MONTH_TOKEN}\\s+(\\d{4})\\s+au\\s+(\\d{1,2})\\s+${MONTH_TOKEN}\\s+(\\d{4})`, 'i'));
  if (m) {
    const mn1 = monthToNum(m[2]);
    const mn2 = monthToNum(m[5]);
    if (mn1 && mn2) {
      return {
        date_start: `${m[3]}-${pad(mn1)}-${pad(m[1])}`,
        date_end: `${m[6]}-${pad(mn2)}-${pad(m[4])}`,
        month_departure: `${cap(monthFull(m[2]))} ${m[3]}`,
      };
    }
  }
  // 2) à cheval avec 1 seule année (celle de fin) : « Du 27 janv. au 6 fév. 2027 »
  //    groupes : 1=jour1, 2=mois1, 3=jour2, 4=mois2, 5=année
  m = t.match(new RegExp(`du\\s+(\\d{1,2})\\s+${MONTH_TOKEN}\\s+au\\s+(\\d{1,2})\\s+${MONTH_TOKEN}\\s+(\\d{4})`, 'i'));
  if (m) {
    const mn1 = monthToNum(m[2]);
    const mn2 = monthToNum(m[4]);
    const y = parseInt(m[5], 10);
    if (mn1 && mn2) {
      const startYear = mn2 < mn1 ? y - 1 : y;
      return {
        date_start: `${startYear}-${pad(mn1)}-${pad(m[1])}`,
        date_end: `${y}-${pad(mn2)}-${pad(m[3])}`,
        month_departure: `${cap(monthFull(m[2]))} ${startYear}`,
      };
    }
  }
  // 3) même mois : « Du 20 au 31 décembre 2026 »
  //    groupes : 1=jour1, 2=jour2, 3=mois, 4=année
  m = t.match(new RegExp(`du\\s+(\\d{1,2})\\s+au\\s+(\\d{1,2})\\s+${MONTH_TOKEN}\\s+(\\d{4})`, 'i'));
  if (m) {
    const mn = monthToNum(m[3]);
    if (mn) {
      return {
        date_start: `${m[4]}-${pad(mn)}-${pad(m[1])}`,
        date_end: `${m[4]}-${pad(mn)}-${pad(m[2])}`,
        month_departure: `${cap(monthFull(m[3]))} ${m[4]}`,
      };
    }
  }
  return null;
}

function parse(html, url, agency) {
  const offers = [];
  const title = cleanText((html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '').split(/\s+-\s+/)[0] || '';

  // collecte des blocs-offre : chaque <h3 class="thegem-heading"> ouvre une offre
  const headingRe = /<h3[^>]*class="thegem-heading[^"]*"[^>]*>([\s\S]*?)<\/h3>/gi;
  const headings = [];
  let m;
  while ((m = headingRe.exec(html)) !== null) {
    const text = cleanText(m[1].replace(/<[^>]+>/g, ' '));
    headings.push({ start: m.index, end: m.index + m[0].length, text });
  }

  for (let i = 0; i < headings.length; i++) {
    const h = headings[i];
    const dr = parseDateRange(h.text);
    if (!dr) continue;

    const segEnd = i + 1 < headings.length ? headings[i + 1].start : html.length;
    const seg = html.slice(h.end, segEnd);
    const segText = cleanText(seg.replace(/<[^>]+>/g, ' '));

    // prix minimum = 1ère chambre (quadruple, 4 lits) de la grille <div class="chambre-prix">
    const priceM = seg.match(/chambre-prix">\s*([\d\s\u00a0]+)€\/pers/);
    const price_eur = priceM ? parseInt(priceM[1].replace(/[\s\u00a0]/g, ''), 10) : null;
    if (!price_eur) continue;

    const durM = segText.match(/Séjour\s*:\s*(\d+)\s*nuits/i);
    const duration_nights = durM ? parseInt(durM[1], 10) : null;

    const medM = seg.match(/[Hh]ôtel à (?:Médine|Medine)\s*:\s*([^<(]+)/);
    const makM = seg.match(/[Hh]ôtel à (?:Makkah|Makka|la Mecque|La Mecque)\s*:\s*([^<(]+)/);
    const hotel_medinah = medM ? cleanHotel(medM[1]) : null;
    const hotel_makkah = makM ? cleanHotel(makM[1]) : null;

    // Compagnie : logo image dans le bloc-offre, sinon logo de la page.
    const airline = airlineFromLogo(seg) || airlineFromLogo(html);

    const cityM = segText.match(/départ\s+(?:depuis|de)\s+(Paris|Lyon|Marseille|Bruxelles|Toulouse|Nice|Bordeaux)/i);
    const departure_city = cityM ? cap(cityM[1]) : 'Paris';

    const is_complet = /tampon-complet|alt="Complet"/i.test(seg);

    const hash = crypto.createHash('md5')
      .update(`${agency.name}|${url}|${dr.date_start}|${price_eur}`)
      .digest('hex').slice(0, 12);

    offers.push({
      agency_name: agency.name,
      agency_url: agency.url,
      offer_title: title,
      offer_url: url,
      price_eur,
      month_departure: dr.month_departure,
      departure_city,
      duration_nights,
      hotel_makkah,
      hotel_medinah,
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

export default parse;
