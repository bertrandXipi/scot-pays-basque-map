"""Données « élus » par commune, ajoutées à data/communes_index.json et data/communes.geojson.

Sources (téléchargées dans <dossier_travail>) :
  - DVF géolocalisées (DGFiP, Etalab), départements 64 et 40, 2022 à 2025 : prix médian au m² des maisons et des appartements
    (ventes, mutations d'un seul local d'habitation, surface ≥ 9 m², prix au m² entre 300 et 30 000 € pour écarter les erreurs)
  - LOVAC open data (ministère du Logement), logements vacants du parc privé 2020 → 2026
  - Majoration de taxe d'habitation sur les résidences secondaires (DGFiP REI 2025, via Emet Expertise) : taux voté et nombre de locaux
  - Base communale « logement » INSEE (si disponible) : résidences secondaires
Usage : python3 -I scripts/donnees_elus.py <dossier_travail>
"""
import csv
import glob
import gzip
import json
import os
import statistics
import sys
from collections import defaultdict

csv.field_size_limit(10 ** 9)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W = sys.argv[1]
idx = json.load(open(os.path.join(ROOT, "data", "communes_index.json"), encoding="utf-8"))
codes = {c["code"] for c in idx}

# ---------- DVF
mut = defaultdict(list)   # id_mutation -> lignes
for path in sorted(glob.glob(os.path.join(W, "dvf_*_*.csv.gz"))):
    with gzip.open(path, "rt", encoding="utf-8", newline="") as fh:
        for r in csv.DictReader(fh):
            if r["code_commune"] in codes and r["nature_mutation"] == "Vente":
                mut[r["id_mutation"]].append(r)
prix = defaultdict(lambda: {"Maison": [], "Appartement": []})
for rows in mut.values():
    locs = [r for r in rows if r["type_local"] in ("Maison", "Appartement")]
    if len(locs) != 1 or any(r["type_local"] in ("Local industriel. commercial ou assimilé",) for r in rows):
        continue
    r = locs[0]
    try:
        v, s = float(r["valeur_fonciere"]), float(r["surface_reelle_bati"] or 0)
    except ValueError:
        continue
    if s < 9 or not v:
        continue
    m2 = v / s
    if 300 <= m2 <= 30000:
        prix[r["code_commune"]][r["type_local"]].append((r["date_mutation"][:4], m2))

# ---------- LOVAC
lovac = {}
with open(os.path.join(W, "lovac_communes.csv"), encoding="latin-1", newline="") as fh:
    for r in csv.DictReader(fh, delimiter=";"):
        if r["CODGEO_26"] in codes:
            lovac[r["CODGEO_26"]] = r

# ---------- majoration résidences secondaires
maj = {}
mp = os.path.join(W, "majoration_rs.csv")
if os.path.exists(mp):
    with open(mp, encoding="utf-8-sig", newline="") as fh:
        for r in csv.DictReader(fh, delimiter=";"):
            if r["code_insee"] in codes:
                maj[r["code_insee"]] = r

# ---------- INSEE logement (résidences secondaires), optionnel
rs = {}
for path in glob.glob(os.path.join(W, "base-cc-logement-*.csv")):
    with open(path, encoding="utf-8", errors="replace", newline="") as fh:
        rd = csv.DictReader(fh, delimiter=";")
        yy = [k for k in rd.fieldnames if k.startswith("P") and k.endswith("_RSECOCC")]
        lg = [k for k in rd.fieldnames if k.startswith("P") and k.endswith("_LOG")]
        if not yy or not lg:
            continue
        for r in rd:
            if r["CODGEO"] in codes:
                try:
                    rs[r["CODGEO"]] = {"rs": round(float(r[yy[0]])), "log": round(float(r[lg[0]])), "millesime": yy[0][1:3]}
                except ValueError:
                    pass


def toint(x):
    try:
        return int(float(x))
    except (TypeError, ValueError):
        return None


out = {}
for c in idx:
    k = c["code"]
    d = {}
    for t, key in (("Maison", "maison"), ("Appartement", "appart")):
        vals = prix[k][t]
        recent = [m for y, m in vals if y >= "2024"]
        d[f"prix_{key}_m2"] = round(statistics.median(recent)) if len(recent) >= 5 else (round(statistics.median([m for _, m in vals])) if len(vals) >= 5 else None)
        d[f"ventes_{key}"] = len(vals)
        old = [m for y, m in vals if y == "2022"]
        d[f"prix_{key}_evol"] = round(100 * (statistics.median(recent) / statistics.median(old) - 1)) if len(recent) >= 10 and len(old) >= 10 else None
    lv = lovac.get(k)
    if lv:
        d["vacants_prive_26"] = toint(lv.get("pp_vacant_26"))
        d["vacants_2ans_26"] = toint(lv.get("pp_vacant_plus_2ans_26"))
        d["parc_prive_25"] = toint(lv.get("ff_pp_total_25"))
        d["vacants_prive_20"] = toint(lv.get("pp_vacant_20"))
    mj = maj.get(k)
    d["majoration_rs_pct"] = toint(mj["taux_majoration_pct"]) if mj else 0
    d["locaux_majorables"] = toint(mj["locaux_taxes_susceptibles_de_majoration"]) if mj else None
    if k in rs:
        d.update({"res_secondaires": rs[k]["rs"], "logements": rs[k]["log"],
                  "part_rs": round(100 * rs[k]["rs"] / rs[k]["log"], 1) if rs[k]["log"] else None, "rs_millesime": "20" + rs[k]["millesime"]})
    out[k] = d

for c in idx:
    c.update(out[c["code"]])
json.dump(idx, open(os.path.join(ROOT, "data", "communes_index.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
gp = os.path.join(ROOT, "data", "communes.geojson")
gj = json.load(open(gp, encoding="utf-8"))
for f in gj["features"]:
    f["properties"].update(out[f["properties"]["code"]])
json.dump(gj, open(gp, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

n_p = sum(1 for d in out.values() if d["prix_maison_m2"])
print(f"DVF : {len(mut)} mutations ; prix maison connu pour {n_p} communes, appartement pour {sum(1 for d in out.values() if d['prix_appart_m2'])}")
print(f"LOVAC : {len(lovac)} communes ; majoration RS : {sum(1 for d in out.values() if d['majoration_rs_pct'])} communes ; INSEE RS : {len(rs)}")
for c in sorted(idx, key=lambda c: -(c.get("prix_appart_m2") or 0))[:6]:
    print("  ", c["nom"], c.get("prix_appart_m2"), c.get("prix_maison_m2"), c.get("vacants_prive_26"), c.get("majoration_rs_pct"))
