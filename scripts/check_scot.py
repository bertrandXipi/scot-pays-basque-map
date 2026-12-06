"""Contrôles S1-S2 : document du SCoT et périmètre (données issues de scripts/scot_gpu.py).
Usage : python3 -I scripts/check_scot.py
"""
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = json.load(open(os.path.join(ROOT, "data", "scot_doc.json")))
P = json.load(open(os.path.join(ROOT, "data", "scot_perimetre.geojson")))
ko = 0


def ok(name, cond, info=""):
    global ko
    ko += not cond
    print("✓" if cond else "✗", name, info)


def code(url):
    out = subprocess.run(["curl", "--doh-url", "https://1.1.1.1/dns-query", "-s", "-L", "-m", "60", "-A", "Mozilla/5.0", "-r", "0-99",
                          "-o", "/dev/null", "-w", "%{http_code} %{content_type}", url], capture_output=True, text=True).stdout
    return out


pieces = D["pieces"]
ok("S1 19 pièces", len(pieces) == 19, str(len(pieces)))
ok("S1 PAS, DOO, DAAC présents", all(any(p["cle"] == k for p in pieces) for k in ("pas", "doo", "daac")))
ok("S1 statut en vigueur", D["statut"] == "EN_VIGUEUR", D["statut"])
bad = []
for p in pieces:
    r = code(p["url"])
    if not (r.startswith("200") or r.startswith("206")) or "pdf" not in r:
        bad.append((p["fichier"], r))
ok("S1 toutes les pièces répondent (PDF)", not bad, str(bad))
et = D["etapes"]
ok("S1 frise ordonnée 2017 → 2026", [e["date"] for e in et] == sorted(e["date"] for e in et) and et[0]["date"].startswith("2017") and et[-1]["date"].startswith("2026"))
ok("S1 frise reliée aux délibérations", sum(1 for e in et if e.get("delib_id")) >= 4, str(sum(1 for e in et if e.get("delib_id"))))
f = P["features"]
ok("S2 périmètre : un polygone", len(f) == 1 and f[0]["geometry"]["type"] in ("Polygon", "MultiPolygon"))
xs = [c[0] for poly in f[0]["geometry"]["coordinates"] for ring in poly for c in ring]
ys = [c[1] for poly in f[0]["geometry"]["coordinates"] for ring in poly for c in ring]
ok("S2 emprise Pays Basque & Seignanx", -1.85 < min(xs) < -1.7 and -0.8 < max(xs) < -0.7 and 42.9 < min(ys) < 43.0 and 43.55 < max(ys) < 43.65,
   f"{min(xs):.2f} {max(xs):.2f} {min(ys):.2f} {max(ys):.2f}")
print(f"{'OK' if not ko else str(ko) + ' échec(s)'}")
sys.exit(1 if ko else 0)
