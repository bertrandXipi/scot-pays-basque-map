"""Données « élus », second lot : construction (Sitadel), logement social (RPLS, SRU), revenus (Filosofi).
Ajoutées à data/communes_index.json et data/communes.geojson.

Fichiers attendus dans <dossier_travail> :
  - sitadel_com.csv : SDES, « Logements autorisés et commencés, séries annuelles (données non estimées) », fichier communal
  - rpls/data_RPLS2024_COM.csv : INSEE, RPLS au 1er janvier 2024
  - sru_2026.csv : ministère du Logement, « Communes et inventaire SRU » (data.gouv.fr, 08/2026), encodage latin-1
  - filo/DS_FILOSOFI_CC_data.csv : INSEE, Filosofi 2021 (dernier millésime : pas d'édition 2022)
Usage : python3 -I scripts/donnees_elus2.py <dossier_travail>
"""
import csv
import json
import os
import sys
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W = sys.argv[1]
idx = json.load(open(os.path.join(ROOT, "data", "communes_index.json"), encoding="utf-8"))
codes = {c["code"] for c in idx}


def num(x):
    try:
        return float(str(x).replace(" ", "").replace(" ", "").replace(",", ".").replace("%", ""))
    except ValueError:
        return None


# ---------- Sitadel : logements autorisés / commencés par an (tous logements)
aut, com = defaultdict(dict), defaultdict(dict)
with open(os.path.join(W, "sitadel_com.csv"), encoding="utf-8", newline="") as fh:
    for r in csv.DictReader(fh, delimiter=";"):
        if r["COMM"] in codes and r["TYPE_LGT"] == "Tous Logements":
            aut[r["COMM"]][r["ANNEE"]] = int(num(r["LOG_AUT"]) or 0)
            com[r["COMM"]][r["ANNEE"]] = int(num(r["LOG_COM"]) or 0)
years = sorted({y for d in aut.values() for y in d})
last = years[-1]

# ---------- RPLS
rpls = {}
with open(os.path.join(W, "rpls", "data_RPLS2024_COM.csv"), encoding="utf-8", newline="") as fh:
    for r in csv.DictReader(fh, delimiter=";"):
        if r["CodGeo"] in codes:
            rpls[r["CodGeo"]] = r

# ---------- SRU
sru = {}
with open(os.path.join(W, "sru_2026.csv"), encoding="latin-1", newline="") as fh:
    rd = csv.reader(fh, delimiter=";")
    head = next(rd)
    for row in rd:
        r = dict(zip(head, row))
        if r.get("Code_INSEE_commune") in codes:
            sru[r["Code_INSEE_commune"]] = r


def col(r, start):
    k = next((k for k in r if k.strip().startswith(start)), None)
    return r[k].strip() if k else ""


# ---------- Filosofi
filo = defaultdict(dict)
with open(os.path.join(W, "filo", "DS_FILOSOFI_CC_data.csv"), encoding="utf-8", newline="") as fh:
    for r in csv.DictReader(fh, delimiter=";"):
        if r["GEO_OBJECT"] == "COM" and r["GEO"] in codes and r["OBS_VALUE"] != "":
            filo[r["GEO"]][r["FILOSOFI_MEASURE"]] = num(r["OBS_VALUE"])

out = {}
for c in idx:
    k = c["code"]
    d = {}
    a, m = aut.get(k, {}), com.get(k, {})
    d["log_aut_an"] = {y: a.get(y, 0) for y in years if y >= "2013"}
    d["log_com_an"] = {y: m.get(y, 0) for y in years if y >= "2013"}
    recent = [y for y in years if y > str(int(last) - 5)]  # 5 dernières années
    d["log_aut_5ans"] = sum(a.get(y, 0) for y in recent)
    d["log_com_5ans"] = sum(m.get(y, 0) for y in recent)
    pop = c.get("pop_2022") or c.get("population") or 0
    d["log_aut_5ans_1000hab"] = round(1000 * d["log_aut_5ans"] / pop / len(recent), 1) if pop else None  # par an et pour 1 000 habitants
    d["sitadel_periode"] = f"{recent[0]}-{recent[-1]}"
    r = rpls.get(k)
    d["lls_rpls"] = int(num(r["nbLsPls"])) if r and num(r["nbLsPls"]) is not None else None  # absent = non diffusé (petites communes)
    d["lls_loyer_m2"] = num(r["medLoy"]) if r and r.get("medLoy") else None
    s = sru.get(k)
    if s and col(s, "Commune_sru_au_01_01_2026") == "1":
        d["sru"] = {
            "taux": num(col(s, "Taux_SRU")), "cible": num(col(s, "Taux_cible")), "lls": num(col(s, "Nombre_lls")),
            "deficitaire": col(s, "commune_deficitaire") == "1", "carencee": col(s, "Commune_carencee") == "1",
            "exemptee": col(s, "Commune_exemptee") == "1",
            "prelevement": num(col(s, "Prelevement_net")) if num(col(s, "Prelevement_net")) else None,
            "inventaire": col(s, "Nombre_lls") if num(col(s, "Nombre_lls")) is None else None,
        }
    else:
        d["sru"] = None
    f = filo.get(k, {})
    d["niveau_vie_median"] = f.get("MED_SL")
    d["taux_pauvrete"] = f.get("PR_MD60")
    d["d1_niveau_vie"], d["d9_niveau_vie"] = f.get("D1_SL"), f.get("D9_SL")
    # effort d'achat : prix d'un logement de 70 m² (médiane maisons, à défaut appartements) en années de niveau de vie médian
    prix = c.get("prix_maison_m2") or c.get("prix_appart_m2")
    d["annees_revenu_70m2"] = round(prix * 70 / d["niveau_vie_median"], 1) if prix and d["niveau_vie_median"] else None
    out[k] = d

for c in idx:
    c.update(out[c["code"]])
json.dump(idx, open(os.path.join(ROOT, "data", "communes_index.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
gp = os.path.join(ROOT, "data", "communes.geojson")
gj = json.load(open(gp, encoding="utf-8"))
for feat in gj["features"]:
    feat["properties"].update({kk: v for kk, v in out[feat["properties"]["code"]].items() if not isinstance(v, dict)})
json.dump(gj, open(gp, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

print(f"Sitadel {years[0]}-{last} : {len(aut)} communes ; RPLS : {len(rpls)} ; SRU soumises : {sum(1 for v in out.values() if v['sru'])} ; Filosofi : {len(filo)}")
for c in sorted(idx, key=lambda c: -(c.get("log_aut_5ans") or 0))[:5]:
    print("  ", c["nom"], c["log_aut_5ans"], c["log_aut_5ans_1000hab"], c["lls_rpls"], c["sru"] and (c["sru"]["taux"], c["sru"]["cible"], c["sru"]["carencee"]), c["niveau_vie_median"], c["annees_revenu_70m2"])
