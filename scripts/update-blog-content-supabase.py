#!/usr/bin/env python3
"""Met à jour le contenu (markdown) des 10 brouillons 2027 dans Supabase, par slug."""
import json
import os
import urllib.parse
import urllib.request

SUPABASE_URL = "https://lptyhenryzhztdwpkvsc.supabase.co"
KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")

if not KEY:
    print("❌ SUPABASE_SERVICE_ROLE_KEY manquante")
    raise SystemExit(1)

d = json.load(open("scripts/blog-posts-2027.json"))
arts = d if isinstance(d, list) else d.get("posts", d.get("articles", []))

ok = 0
for a in arts:
    slug = a["slug"]
    body = json.dumps({"content": a["content"]}).encode("utf-8")
    req = urllib.request.Request(
        f"{SUPABASE_URL}/rest/v1/blog_posts?slug=eq.{urllib.parse.quote(slug)}",
        data=body,
        method="PATCH",
        headers={
            "apikey": KEY,
            "Authorization": f"Bearer {KEY}",
            "Content-Type": "application/json",
            "Prefer": "return=minimal",
        },
    )
    try:
        urllib.request.urlopen(req, timeout=20)
        ok += 1
        print(f"  ✅ {slug}")
    except Exception as e:
        print(f"  ❌ {slug}: {e}")

print(f"\n{ok}/{len(arts)} articles mis à jour")
