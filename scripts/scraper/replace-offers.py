#!/usr/bin/env python3
"""
Remplace les offres d'une agence par les offres scrapées (une ligne par date).
Usage : python3 replace-offers.py <fichier-scraped.json>
Env : SUPABASE_SERVICE_ROLE_KEY
"""
import json
import os
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone

SUPABASE_URL = "https://lptyhenryzhztdwpkvsc.supabase.co"
KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
if not KEY:
    print("❌ SUPABASE_SERVICE_ROLE_KEY manquante")
    sys.exit(1)

HEADERS = {
    "apikey": KEY,
    "Authorization": f"Bearer {KEY}",
    "Content-Type": "application/json",
}


def rpc(method, path, body=None):
    req = urllib.request.Request(
        f"{SUPABASE_URL}/rest/v1/{path}",
        data=json.dumps(body).encode() if body else None,
        method=method,
        headers=HEADERS,
    )
    res = urllib.request.urlopen(req, timeout=30)
    b = res.read()
    return json.loads(b) if b else []


offers = [o for o in json.load(open(sys.argv[1])) if not o.get("error") and o.get("price_eur")]
# dédoublonner par source_hash (2 offres identiques date+prix+hôtel = 1)
seen = set()
offers = [o for o in offers if not (o["source_hash"] in seen or seen.add(o["source_hash"]))]
if not offers:
    print("⚠️ aucune offre valide")
    sys.exit(1)

agency = offers[0]["agency_name"]
print(f"[replace] {agency} — {len(offers)} offres à insérer")

# 1. supprimer toutes les offres actives de l'agence
existing = rpc(
    "GET",
    f"omra_offers?select=id&agency_name=eq.{urllib.parse.quote(agency)}&status=eq.active&limit=5000",
)
if existing:
    ids = [o["id"] for o in existing]
    for i in range(0, len(ids), 100):
        batch = ids[i : i + 100]
        filt = ",".join(f'"{x}"' for x in batch)
        rpc("DELETE", f"omra_offers?id=in.({filt})")
    print(f"  supprimé {len(ids)} anciennes offres")

# 2. insérer les nouvelles
for o in offers:
    rpc("POST", "omra_offers", {
        "agency_name": o["agency_name"],
        "agency_url": o["agency_url"],
        "offer_title": o["offer_title"],
        "offer_url": o["offer_url"],
        "price_eur": o["price_eur"],
        "month_departure": o["month_departure"],
        "date_start": o["date_start"],
        "date_end": o["date_end"],
        "departure_city": o["departure_city"],
        "formula_type": o.get("formula_type") or "essentiel",
        "duration_nights": o.get("duration_nights"),
        "hotel_makkah": o.get("hotel_makkah"),
        "hotel_medinah": o.get("hotel_medinah"),
        "source_hash": o["source_hash"],
        "status": "active",
        "is_complet": bool(o.get("is_complet", False)),
        "visa_included": True,
        "flights_included": True,
        "scraped_at": datetime.now(timezone.utc).isoformat(),
    })

print(f"✅ {len(offers)} offres insérées pour {agency}")
