"""Document d'urbanisme en vigueur de chaque commune, d'après le Géoportail de l'urbanisme (API publique).

Pour chaque commune : documents publiés sur sa « grille » (code INSEE) et sur celle de son EPCI (PLUi). Le document
en vigueur est celui au statut « document.production » ; sa date d'approbation est lue dans son nom normalisé
(<grille>_<TYPE>_<AAAAMMJJ>). Les versions archivées donnent le nombre d'évolutions publiées.
Réponses mises en cache dans <dossier_travail>/gpu/ (l'API limite le débit).
Usage : python3 -I scripts/urbanisme_gpu.py <dossier_travail>
"""
import json
import os
import re
import subprocess
import sys
import time
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W = os.path.join(sys.argv[1], "gpu")
os.makedirs(W, exist_ok=True)
API = "https://www.geoportail-urbanisme.gouv.fr/api/document?grid="
EPCI = {"CA Pays Basque": "200067106", "CC du Seignanx": "244000865"}


def docs(grid):
    path = os.path.join(W, f"{grid}.json")
    if os.path.exists(path):
        return json.load(open(path))
    for attempt in range(4):
        out = subprocess.run(["curl", "--doh-url", "https://1.1.1.1/dns-query", "-s", "-m", "60", "-A", "Mozilla/5.0", API + grid],
                             capture_output=True, text=True).stdout
        try:
            d = json.loads(out or "null")
        except ValueError:
            d = None
        if isinstance(d, list):
            json.dump(d, open(path, "w"))
            time.sleep(0.4)
            return d
        time.sleep(3 + 4 * attempt)  # limite de débit ou panne : on réessaie
    return None


def covering(c):
    """Documents qui couvrent le centre de la commune (API Carto « gpu/document ») : sert à rattacher les communes
    à un PLUi de secteur (la CAPB en a plusieurs : « _A », « _C »…)."""
    path = os.path.join(W, f"pt_{c['code']}.json")
    if os.path.exists(path):
        return json.load(open(path))
    geom = urllib.parse.quote(json.dumps({"type": "Point", "coordinates": c["centroid"]}))
    for attempt in range(4):
        out = subprocess.run(["curl", "--doh-url", "https://1.1.1.1/dns-query", "-s", "-m", "60", "-A", "Mozilla/5.0",
                              f"https://apicarto.ign.fr/api/gpu/document?geom={geom}"], capture_output=True, text=True).stdout
        try:
            props = [f["properties"] for f in json.loads(out)["features"]]
            json.dump(props, open(path, "w"))
            time.sleep(0.3)
            return props
        except (ValueError, KeyError, TypeError):
            time.sleep(3 + 4 * attempt)
    return None


def approb(d):
    m = re.search(r"_(\d{8})(?:_|$)", d.get("originalName", ""))
    return f"{m.group(1)[:4]}-{m.group(1)[4:6]}-{m.group(1)[6:]}" if m else None


idx = json.load(open(os.path.join(ROOT, "data", "communes_index.json"), encoding="utf-8"))
out, unknown = {}, 0
for c in idx:
    ds = docs(c["code"])
    if ds is None:
        unknown += 1
        out[c["code"]] = {"du_type": None}
        continue
    live = [d for d in ds if d.get("status") == "document.production" and d.get("type") in ("PLU", "PLUi", "CC", "POS", "PSMV")]
    main = sorted([d for d in live if d["type"] != "PSMV"], key=lambda d: approb(d) or "", reverse=True)
    if not main:  # pas de document sur la grille communale : PLUi (de secteur) qui couvre la commune ?
        cov = [x for x in (covering(c) or []) if x.get("gpu_status") == "production" and x.get("du_type") in ("PLUi", "PLU", "CC")]
        ids = {x["gpu_doc_id"] for x in cov}
        main = [d for siren in EPCI.values() for d in (docs(siren) or []) if d["id"] in ids]
    if not main:  # PLUi d'EPCI sans secteur (nom sans suffixe « _A ») : il couvre toutes les communes de l'EPCI (API Carto parfois en retard)
        whole = [d for d in (docs(EPCI[c["epci"]]) or []) if d.get("status") == "document.production" and d.get("type") == "PLUi"
                 and re.fullmatch(r"\d{9}_PLUi_\d{8}", d.get("originalName", ""))]
        main = whole[:1]
    rnu = any((d.get("grid") or {}).get("rnu") for d in ds)
    d0 = main[0] if main else None
    hist = [d for d in ds if d.get("type") == (d0 or {}).get("type") and d.get("legalStatus") == "APPROVED"]
    out[c["code"]] = {
        "du_type": d0["type"] if d0 else "aucun",  # aucun document en vigueur publié : RNU ou document non numérisé
        "du_approbation": approb(d0) if d0 else None,
        "du_versions": len({approb(d) for d in hist if approb(d)}) if d0 else 0,
        "du_psmv": any(d["type"] == "PSMV" for d in live),
        "du_id": d0["id"] if d0 else None,
        "du_nom": d0["originalName"] if d0 else None,
    }
for c in idx:
    c.update(out[c["code"]])
json.dump(idx, open(os.path.join(ROOT, "data", "communes_index.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
gp = os.path.join(ROOT, "data", "communes.geojson")
gj = json.load(open(gp, encoding="utf-8"))
for f in gj["features"]:
    f["properties"].update(out[f["properties"]["code"]])
json.dump(gj, open(gp, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
from collections import Counter
print("types :", Counter(v["du_type"] for v in out.values()).most_common(), "; API sans réponse :", unknown)
print("documents :", Counter(v.get("du_nom") for v in out.values() if v.get("du_type") == "PLUi").most_common())
