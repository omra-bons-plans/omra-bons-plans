#!/usr/bin/env node
/**
 * Synchronise les offres scrapées (une par date) avec Supabase, multi-agences.
 * Matching par source_hash (stable). Usage : node sync-offers.mjs <fichier.json> [--dry-run]
 */
import fs from 'fs';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://lptyhenryzhztdwpkvsc.supabase.co';
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
if (!KEY) { console.error('❌ SUPABASE_SERVICE_ROLE_KEY manquante'); process.exit(1); }

const HEADERS = {
  apikey: KEY,
  Authorization: `Bearer ${KEY}`,
  'Content-Type': 'application/json',
};

async function supabaseRpc(method, path, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method, headers: HEADERS, body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) { const txt = await res.text(); throw new Error(`${method} ${path} → ${res.status}: ${txt.slice(0, 150)}`); }
  const txt = await res.text();
  return txt ? JSON.parse(txt) : [];
}

async function syncAgency(agencyName, offers, dryRun) {
  // dédoublonner par source_hash (2 offres identiques = 1)
  const seen = new Set();
  const uniq = [];
  for (const o of offers) {
    if (!seen.has(o.source_hash)) { seen.add(o.source_hash); uniq.push(o); }
  }
  console.log(`[sync] ${agencyName} — ${uniq.length} offres scrapées`);

  const existing = await supabaseRpc('GET',
    `omra_offers?select=id,source_hash,price_eur,is_complet,hotel_makkah,hotel_medinah,date_end,airline&agency_name=eq.${encodeURIComponent(agencyName)}&status=eq.active&limit=5000`);
  console.log(`[sync] ${existing.length} offres existantes`);

  const existingByHash = new Map(existing.map(o => [o.source_hash, o]));
  const scrapedHashes = new Set(uniq.map(o => o.source_hash));

  const inserts = [], priceUpdates = [], hotelUpdates = [], completIds = [];
  for (const o of uniq) {
    const found = existingByHash.get(o.source_hash);
    if (!found) { inserts.push(o); continue; }
    if (found.price_eur !== o.price_eur || !!found.is_complet !== !!o.is_complet) priceUpdates.push({ id: found.id, price: o.price_eur, is_complet: o.is_complet || false });
    // Enrichissement : appliquer uniquement les valeurs NON nulles apportées par le scrape
    const enrich = { id: found.id };
    if (o.hotel_makkah && o.hotel_makkah !== found.hotel_makkah) enrich.hotel_makkah = o.hotel_makkah;
    if (o.hotel_medinah && o.hotel_medinah !== found.hotel_medinah) enrich.hotel_medinah = o.hotel_medinah;
    if (o.date_end && o.date_end !== found.date_end) enrich.date_end = o.date_end;
    if (o.airline && o.airline !== found.airline) enrich.airline = o.airline;
    if (Object.keys(enrich).length > 1) hotelUpdates.push(enrich);
  }
  for (const [hash, rec] of existingByHash) {
    if (!scrapedHashes.has(hash) && !rec.is_complet) completIds.push(rec.id);
  }

  if (dryRun) {
    console.log(`  → ${inserts.length} à AJOUTER, ${priceUpdates.length} à maj, ${completIds.length} à « Complet »`);
    return;
  }

  for (const o of inserts) {
    await supabaseRpc('POST', 'omra_offers', {
      agency_name: o.agency_name, agency_url: o.agency_url, offer_title: o.offer_title, offer_url: o.offer_url,
      price_eur: o.price_eur, month_departure: o.month_departure, date_start: o.date_start, date_end: o.date_end,
      departure_city: o.departure_city, formula_type: o.formula_type || 'essentiel', duration_nights: o.duration_nights,
      hotel_makkah: o.hotel_makkah, hotel_medinah: o.hotel_medinah, airline: o.airline, source_hash: o.source_hash,
      status: 'active', is_complet: o.is_complet || false, visa_included: true, flights_included: true, scraped_at: new Date().toISOString(),
    });
  }
  for (const p of priceUpdates) {
    await supabaseRpc('PATCH', `omra_offers?id=eq.${p.id}`, { price_eur: p.price, is_complet: p.is_complet, scraped_at: new Date().toISOString() });
  }
  for (const h of hotelUpdates) {
    const { id, ...fields } = h;
    fields.scraped_at = new Date().toISOString();
    await supabaseRpc('PATCH', `omra_offers?id=eq.${id}`, fields);
  }
  for (const id of completIds) {
    await supabaseRpc('PATCH', `omra_offers?id=eq.${id}`, { is_complet: true });
  }

  console.log(`[sync] ✅ ${inserts.length} ajoutées, ${priceUpdates.length} mises à jour, ${completIds.length} marquées « Complet »`);
}

async function main() {
  const file = process.argv[2];
  const dryRun = process.argv.includes('--dry-run');
  if (!file) { console.error('Usage : node sync-offers.mjs <fichier.json> [--dry-run]'); process.exit(1); }
  const todayISO = new Date().toISOString().split('T')[0];
  const scraped = JSON.parse(fs.readFileSync(file, 'utf8')).filter(o => !o.error && o.price_eur && o.date_start && o.date_start >= todayISO);
  const dropped = JSON.parse(fs.readFileSync(file, 'utf8')).length - scraped.length;
  if (dropped > 0) console.log(`[sync] 🗑 ${dropped} offre(s) expirée(s) ou sans date ignorée(s)`);
  if (!scraped.length) { console.log('⚠️ aucune offre valide'); return; }

  // Supprimer les offres expirées en base (départs déjà passés)
  if (!dryRun) {
    try {
      await supabaseRpc('DELETE', `omra_offers?date_start=lt.${todayISO}&status=eq.active`);
      console.log('[sync] 🗑 offres expirées supprimées de la base');
    } catch (e) {
      console.error(`[sync] ⚠️ suppression offres expirées: ${e.message.slice(0, 120)}`);
    }
  }

  const byAgency = new Map();
  for (const o of scraped) {
    if (!byAgency.has(o.agency_name)) byAgency.set(o.agency_name, []);
    byAgency.get(o.agency_name).push(o);
  }
  for (const [agencyName, offers] of byAgency) {
    try {
      await syncAgency(agencyName, offers, dryRun);
    } catch (e) {
      console.error(`[sync] ❌ ${agencyName} échouée: ${e.message.slice(0, 120)}`);
    }
  }
  console.log('[sync] Terminé — chaque agence est traitée isolément, un échec ne bloque pas les autres.');
}

main().catch(e => { console.error('❌', e.message); process.exit(1); });
