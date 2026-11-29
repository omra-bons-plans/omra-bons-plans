#!/usr/bin/env node
/**
 * Synchronise les offres scrapées avec Supabase.
 * Usage : node sync-offers.mjs <fichier-scraped.json> [--dry-run]
 * Env : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *
 * Logique (par URL d'offre, clé stable) :
 *  - offre scrapeée absente de la base → INSERT (status active, is_complet false)
 *  - offre scrapeée présente → prix mis à jour sur TOUTES les lignes de cette URL
 *  - offre en base absente du scrape → is_complet = true sur toutes ses lignes
 */
import fs from 'fs';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://lptyhenryzhztdwpkvsc.supabase.co';
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
if (!KEY) {
  console.error('❌ SUPABASE_SERVICE_ROLE_KEY manquante');
  process.exit(1);
}

const HEADERS = {
  apikey: KEY,
  Authorization: `Bearer ${KEY}`,
  'Content-Type': 'application/json',
};

async function supabaseRpc(method, path, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: HEADERS,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`${method} ${path} → ${res.status}: ${txt.slice(0, 150)}`);
  }
  const txt = await res.text();
  return txt ? JSON.parse(txt) : [];
}

async function main() {
  const file = process.argv[2];
  const dryRun = process.argv.includes('--dry-run');
  if (!file) {
    console.error('Usage : node sync-offers.mjs <fichier.json> [--dry-run]');
    process.exit(1);
  }
  const scraped = JSON.parse(fs.readFileSync(file, 'utf8')).filter(o => !o.error && o.price_eur);
  if (!scraped.length) {
    console.log('⚠️ Aucune offre valide à synchroniser');
    return;
  }

  const agencyName = scraped[0].agency_name;
  console.log(`[sync] ${agencyName} — ${scraped.length} offres scrapées`);

  // 1. récupérer les offres existantes de cette agence (par nom, plus fiable que l'URL)
  const existing = await supabaseRpc('GET',
    `omra_offers?select=id,source_hash,price_eur,is_complet&agency_name=eq.${encodeURIComponent(agencyName)}&status=eq.active&limit=5000`
  );
  console.log(`[sync] ${existing.length} offres existantes en base`);

  // matching par source_hash (stable, unique par date)
  const existingByHash = new Map(existing.map(o => [o.source_hash, o]));
  const scrapedHashes = new Set(scraped.map(o => o.source_hash));

  // 2. préparer les écritures
  const inserts = [];
  const priceUpdates = [];
  const completIds = [];
  for (const o of scraped) {
    const found = existingByHash.get(o.source_hash);
    if (!found) {
      inserts.push(o);
    } else if (found.price_eur !== o.price_eur || found.is_complet) {
      priceUpdates.push({ id: found.id, price: o.price_eur });
    }
  }
  for (const [hash, rec] of existingByHash) {
    if (!scrapedHashes.has(hash) && !rec.is_complet) completIds.push(rec.id);
  }

  if (dryRun) {
    console.log('\n===== DRY-RUN (aucune écriture) =====');
    console.log(`${inserts.length} à AJOUTER, ${priceUpdates.length} à mettre à jour, ${completIds.length} à marquer « Complet »`);
    for (const o of inserts) console.log(`  + ${o.price_eur}€  ${o.date_start || ''}  ${o.offer_url.split('/').slice(-2)[0]}`);
    for (const p of priceUpdates) console.log(`  ~ ${p.price}€  (id ${p.id.slice(0, 8)})`);
    for (const id of completIds) console.log(`  ✕ COMPLET  (id ${id.slice(0, 8)})`);
    console.log('=======================================');
    return;
  }

  // 3. écrire
  for (const o of inserts) {
    await supabaseRpc('POST', 'omra_offers', {
      agency_name: o.agency_name,
      agency_url: o.agency_url,
      offer_title: o.offer_title,
      offer_url: o.offer_url,
      price_eur: o.price_eur,
      month_departure: o.month_departure,
      date_start: o.date_start,
      date_end: o.date_end,
      departure_city: o.departure_city,
      formula_type: o.formula_type || 'essentiel',
      duration_nights: o.duration_nights,
      hotel_makkah: o.hotel_makkah,
      hotel_medinah: o.hotel_medinah,
      source_hash: o.source_hash,
      status: 'active',
      is_complet: false,
      visa_included: true,
      flights_included: true,
      scraped_at: new Date().toISOString(),
    });
  }
  for (const p of priceUpdates) {
    await supabaseRpc('PATCH', `omra_offers?id=eq.${p.id}`, {
      price_eur: p.price,
      is_complet: false,
      scraped_at: new Date().toISOString(),
    });
  }
  for (const id of completIds) {
    await supabaseRpc('PATCH', `omra_offers?id=eq.${id}`, { is_complet: true });
  }

  console.log(`[sync] ✅ ${inserts.length} ajoutées, ${priceUpdates.length} mises à jour, ${completIds.length} marquées « Complet »`);
}

main().catch(e => { console.error('❌', e.message); process.exit(1); });
