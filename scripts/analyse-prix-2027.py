import json, re
from collections import Counter, defaultdict

d = json.load(open("/tmp/offres_2027.json"))

def stars(h):
    if not h:
        return "n/d"
    m = re.search(r"(\d)\s*(?:⭐|★|étoiles?|\*)", h)
    return m.group(1) if m else "n/d"

def stats(offres):
    p = sorted(o["price_eur"] for o in offres if o["price_eur"])
    if not p:
        return {"nb": 0, "min": None, "max": None, "moy": None, "med": None}
    return {
        "nb": len(offres),
        "min": p[0],
        "max": p[-1],
        "moy": round(sum(p) / len(p)),
        "med": p[len(p) // 2],
    }

def norm_mois(m):
    return "Ramadan" if m.lower() == "ramadan" else m

print("=== PRIX PAR VILLE DE DÉPART ===")
for v in ["Paris", "Bruxelles", "Lyon", "Marseille"]:
    s = stats([o for o in d if o["departure_city"] == v])
    print(f"{v}: {s['nb']} offres | dès {s['min']}€ | moy {s['moy']}€ | max {s['max']}€")

print()
print("=== PRIX PAR MOIS DE DÉPART ===")
mois = defaultdict(list)
for o in d:
    mois[norm_mois(o["month_departure"])].append(o)
for m in ["Décembre", "Janvier", "Ramadan", "Mars", "Novembre", "Février"]:
    if mois.get(m):
        s = stats(mois[m])
        print(f"{m}: {s['nb']} offres | dès {s['min']}€ | moy {s['moy']}€ | max {s['max']}€")

print()
print("=== PRIX PAR GAMME D'HÔTEL (La Mecque) ===")
etoiles = defaultdict(list)
for o in d:
    etoiles[stars(o["hotel_makkah"])].append(o)
for e in ["3", "4", "5"]:
    if etoiles.get(e):
        s = stats(etoiles[e])
        print(f"{e}★: {s['nb']} offres | dès {s['min']}€ | moy {s['moy']}€ | max {s['max']}€")

print()
print("=== DISTRIBUTION DES PRIX ===")
tranches = [
    ("moins de 1000€", lambda x: x <= 1000),
    ("1000-1499€", lambda x: 1000 < x <= 1499),
    ("1500-1999€", lambda x: 1499 < x <= 1999),
    ("2000-2499€", lambda x: 1999 < x <= 2499),
    ("2500€ et +", lambda x: x > 2499),
]
for label, f in tranches:
    c = sum(1 for o in d if f(o["price_eur"]))
    print(f"{label}: {c} offres ({round(100 * c / len(d))}%)")

print()
print("=== TOP AGENCES ===")
ag = Counter(o["agency_name"] for o in d)
for a, c in ag.most_common(14):
    prix = min(o["price_eur"] for o in d if o["agency_name"] == a)
    print(f"{a}: {c} offres | dès {prix}€")

print()
print("=== HÔTELS LES PLUS FRÉQUENTS (La Mecque) ===")
hot = Counter(o["hotel_makkah"] for o in d if o["hotel_makkah"])
for h, c in hot.most_common(10):
    print(f"{h}: {c}")

print()
print("=== DURÉE (nuits) ===")
n = sorted(o["duration_nights"] for o in d if o["duration_nights"])
print(f"min {n[0]} | max {n[-1]} | moyenne {round(sum(n)/len(n),1)} nuits")

# sortie JSON pour la page
out = {
    "total": len(d),
    "prix": stats(d),
    "par_ville": {v: stats([o for o in d if o["departure_city"] == v]) for v in ["Paris", "Bruxelles", "Lyon", "Marseille"]},
    "par_mois": {m: stats(mois[m]) for m in ["Décembre", "Janvier", "Ramadan", "Mars", "Novembre", "Février"] if mois.get(m)},
    "par_etoiles": {e: stats(etoiles[e]) for e in ["3", "4", "5"] if etoiles.get(e)},
    "distribution": {label: sum(1 for o in d if f(o["price_eur"])) for label, f in tranches},
    "top_agences": [{"agence": a, "nb": c, "dès": min(o["price_eur"] for o in d if o["agency_name"] == a)} for a, c in ag.most_common(14)],
    "duree": {"min": n[0], "max": n[-1], "moyenne": round(sum(n) / len(n), 1)},
    "visa": sum(1 for o in d if o["visa_included"]),
    "vol": sum(1 for o in d if o["flights_included"]),
}
json.dump(out, open("/tmp/etude_prix_2027.json", "w"), ensure_ascii=False, indent=2)
print()
print("✅ JSON écrit dans /tmp/etude_prix_2027.json")
