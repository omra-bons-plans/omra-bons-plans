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
    `omra_offers?select=id,offer_url,price_eur,is_complet&agency_name=eq.${encodeURIComponent(agencyName)}&status=eq.active&limit=5000`
  );
  console.log(`[sync] ${existing.length} offres existantes en base`);

  // grouper par URL (plusieurs lignes peuvent partager la même URL)
  const byUrl = new Map();
  for (const o of existing) {
    if (!byUrl.has(o.offer_url)) byUrl.set(o.offer_url, []);
    byUrl.get(o.offer_url).push(o);
  }
  const scrapedUrls = new Set(scraped.map(o => o.offer_url));

  // 2. préparer les écritures
  const inserts = [];
  const priceUpdates = [];
  const completUrls = [];
  for (const o of scraped) {
    const rows = byUrl.get(o.offer_url);
    if (!rows) {
      inserts.push(o);
    } else {
      const needsUpdate = rows.some(r => r.price_eur !== o.price_eur || r.is_complet);
      if (needsUpdate) priceUpdates.push({ url: o.offer_url, price: o.price_eur });
    }
  }
  for (const [url, rows] of byUrl) {
    if (!scrapedUrls.has(url) && rows.some(r => !r.is_complet)) completUrls.push(url);
  }

  if (dryRun) {
    console.log('\n===== DRY-RUN (aucune écriture) =====');
    console.log(`${inserts.length} à AJOUTER, ${priceUpdates.length} à mettre à jour, ${completUrls.length} à marquer « Complet »`);
    for (const o of inserts) console.log(`  + ${o.price_eur}€  ${o.month_departure || ''} ${o.departure_city || ''}  ${o.offer_url}`);
    for (const p of priceUpdates) console.log(`  ~ ${p.price}€  ${p.url}`);
    for (const u of completUrls) console.log(`  ✕ COMPLET  ${u}`);
    console.log('=======================================');
    return;
  }

  // 3. écrire
  let inserted = 0, updated = 0, markedComplet = 0;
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
      makkah_nights: o.makkah_nights || null,
      medina_nights: o.medina_nights || null,
      hotel_makkah: o.hotel_makkah,
      hotel_medinah: o.hotel_medinah,
      source_hash: o.source_hash,
      status: 'active',
      is_complet: false,
      visa_included: true,
      flights_included: true,
      scraped_at: new Date().toISOString(),
    });
    inserted++;
  }
  for (const p of priceUpdates) {
    for (const r of byUrl.get(p.url)) {
      await supabaseRpc('PATCH', `omra_offers?id=eq.${r.id}`, {
        price_eur: p.price,
        is_complet: false,
        scraped_at: new Date().toISOString(),
      });
    }
    updated++;
  }
  for (const u of completUrls) {
    for (const r of byUrl.get(u)) {
      await supabaseRpc('PATCH', `omra_offers?id=eq.${r.id}`, { is_complet: true });
    }
    markedComplet++;
  }

  console.log(`[sync] ✅ ${inserted} ajoutées, ${updated} mises à jour, ${markedComplet} marquées « Complet »`);
}

main().catch(e => { console.error('❌', e.message); process.exit(1); });
