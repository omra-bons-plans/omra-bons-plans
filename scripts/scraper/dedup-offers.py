#!/usr/bin/env python3
"""
Dédoublonne les offres : 1 ligne par offer_url (on garde le prix minimum, le « à partir de »).
Usage : python3 dedup-offers.py [--apply]
Env : SUPABASE_SERVICE_ROLE_KEY
"""
import json
import os
import sys
import urllib.parse
import urllib.request
from collections import defaultdict

SUPABASE_URL = "https://lptyhenryzhztdwpkvsc.supabase.co"
KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
if not KEY:
    print("❌ SUPABASE_SERVICE_ROLE_KEY manquante")
    sys.exit(1)

APPLY = "--apply" in sys.argv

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
    body = res.read()
    if not body:
        return []
    return json.loads(body)


# 1. toutes les offres actives
all_offers = rpc(
    "GET",
    "omra_offers?select=id,offer_url,price_eur,updated_at,is_complet&status=eq.active&limit=5000",
)
print(f"{len(all_offers)} offres actives")

# 2. grouper par URL
groups = defaultdict(list)
for o in all_offers:
    groups[o["offer_url"]].append(o)

# 3. déterminer le gardien par groupe (prix min, puis le plus récent)
to_delete = []
to_keep = 0
for url, rows in groups.items():
    if len(rows) == 1:
        to_keep += 1
        continue
    # garder : prix minimum ; en cas d'égalité, le plus récent (updated_at)
    keeper = min(rows, key=lambda r: (r["price_eur"] or 10**9, -len(r.get("updated_at") or "")))
    for r in rows:
        if r["id"] != keeper["id"]:
            to_delete.append(r["id"])
    to_keep += 1

print(f"{to_keep} URL uniques à conserver, {len(to_delete)} doublons à supprimer")

if not APPLY:
    print("\n[DRY-RUN] aucun changement. Relancez avec --apply pour supprimer.")
    # échantillon
    for url, rows in list(groups.items())[:3]:
        if len(rows) > 1:
            prix = sorted(r["price_eur"] for r in rows)
            print(f"  ex: {url.split('/')[-2]} → {len(rows)} lignes, prix {prix}")
    sys.exit(0)

# 4. supprimer par lots de 100
ids = to_delete
for i in range(0, len(ids), 100):
    batch = ids[i:i + 100]
    filt = ",".join(f'"{x}"' for x in batch)
    rpc("DELETE", f"omra_offers?id=in.({filt})")
    print(f"  supprimé {len(batch)} doublons ({i + len(batch)}/{len(ids)})")

print(f"✅ {len(ids)} doublons supprimés, {to_keep} offres conservées")
