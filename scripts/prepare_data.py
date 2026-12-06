"""Prépare data/communes.geojson et data/epci.geojson pour le démonstrateur SFN.

Entrées (téléchargées par scripts/fetch_sources.sh dans un dossier de travail) :
  - capb.geojson, seignanx.geojson : contours des communes (geo.api.gouv.fr, Admin Express)
  - epci_capb.geojson, epci_seignanx.geojson : contours des deux EPCI
  - tdc_64.json, tdc_40.json : communes exposées au recul du trait de côte (liste nationale, décret)
  - gaspar/*.csv : base GASPAR (Géorisques) — risques DDRM, arrêtés CatNat, PPRN, AZI
Sortie : data/communes.geojson (166 communes + attributs d'exposition), data/epci.geojson, data/communes_index.json

Usage : python3 -I scripts/prepare_data.py <dossier_travail>
"""
import csv
import glob
import json
import os
import sys
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = sys.argv[1]
OUT = os.path.join(ROOT, "data")
os.makedirs(OUT, exist_ok=True)


def load(name):
    return json.load(open(os.path.join(WORK, name), encoding="utf-8"))


def centroid(geom):
    """Centroïde approché (moyenne des sommets de l'anneau extérieur le plus long)."""
    rings = []
    if geom["type"] == "Polygon":
        rings = [geom["coordinates"][0]]
    else:
        rings = [p[0] for p in geom["coordinates"]]
    ring = max(rings, key=len)
    xs = [p[0] for p in ring]
    ys = [p[1] for p in ring]
    return [round(sum(xs) / len(xs), 5), round(sum(ys) / len(ys), 5)]


def round_coords(c, nd=5):
    if isinstance(c[0], (int, float)):
        return [round(c[0], nd), round(c[1], nd)]
    return [round_coords(x, nd) for x in c]


# --- communes
feats = []
for name, epci in (("capb.geojson", "CA Pays Basque"), ("seignanx.geojson", "CC du Seignanx")):
    for f in load(name)["features"]:
        f["properties"] = {"code": f["properties"]["code"], "nom": f["properties"]["nom"],
                           "population": f["properties"].get("population"), "epci": epci}
        f["geometry"]["coordinates"] = round_coords(f["geometry"]["coordinates"])
        feats.append(f)
codes = {f["properties"]["code"] for f in feats}
assert len(feats) == 166, len(feats)

# --- trait de côte (liste nationale des communes exposées, décret)
tdc = set()
for name in ("tdc_64.json", "tdc_40.json"):
    for r in load(name)["data"]:
        if r.get("is_currently_active", True):
            tdc.add(r["code_commune"])

# --- GASPAR
gdir = os.path.join(WORK, "gaspar")


def read_csv(pattern):
    path = sorted(glob.glob(os.path.join(gdir, pattern)))[-1]
    with open(path, encoding="utf-8", errors="replace", newline="") as f:
        return list(csv.DictReader(f, delimiter=";"))


risques = defaultdict(set)
for r in read_csv("ddrm_risq_gaspar_*.csv"):
    if r["cod_commune"] in codes:
        risques[r["cod_commune"]].add(r["lib_risque"].strip())

catnat = defaultdict(Counter)
catnat_last = {}
for r in read_csv("catnat_gaspar_*.csv"):
    c = r["code_commune"]
    if c in codes:
        lib = r["lib_risque_jo"].strip()
        fam = ("Inondation" if "nondation" in lib or "coulée" in lib.lower() else
               "Vagues / submersion" if "vague" in lib.lower() or "submersion" in lib.lower() else
               "Sécheresse (argiles)" if "écheresse" in lib or "argile" in lib.lower() else
               "Mouvement de terrain" if "terrain" in lib.lower() else
               "Tempête" if "empête" in lib or "vent" in lib.lower() else "Autre")
        catnat[c][fam] += 1
        d = r["date_debut"][:10]
        if d > catnat_last.get(c, ""):
            catnat_last[c] = d

pprn = defaultdict(set)          # risques couverts par un PPRN approuvé et en vigueur
pprn_proc = defaultdict(dict)    # code procédure -> {libellé, état}
for r in read_csv("pprn_gaspar_*.csv"):
    c = r.get("CODE INSEE COMMUNE", "")
    if c not in codes:
        continue
    lib = (r.get("LIBELLE RISQUE 2") or r.get("LIBELLE RISQUE 1") or "").strip()
    if r.get("ANNULATION") or r.get("ABROGATION") or r.get("DEPRESCRIPTION"):
        etat = None  # annulé, abrogé ou déprescrit : ne compte pas
    elif r.get("APPROBATION"):
        etat = "approuvé"
    elif r.get("PRESCRIPTION"):
        etat = "prescrit"
    else:
        etat = None
    if etat:
        pprn_proc[c][r["CODE PROCEDURE"]] = {"libelle": r["LIBELLE PROCEDURE"].strip(), "risque": lib, "etat": etat,
                                             "date": r.get("APPROBATION") or r.get("PRESCRIPTION")}
        if etat == "approuvé" and lib:
            pprn[c].add(lib)

azi = set()
for r in read_csv("azi_gaspar_*.csv"):
    if r["cod_commune"] in codes:
        azi.add(r["cod_commune"])

for f in feats:
    p = f["properties"]
    c = p["code"]
    p["centroid"] = centroid(f["geometry"])
    p["trait_de_cote"] = c in tdc
    p["risques_ddrm"] = sorted(risques.get(c, []))
    p["catnat"] = dict(catnat.get(c, {}))
    p["catnat_total"] = sum(catnat.get(c, {}).values())
    p["catnat_dernier"] = catnat_last.get(c)
    p["pprn"] = sorted(pprn.get(c, []))
    procs = list(pprn_proc.get(c, {}).values())
    p["pprn_approuves"] = sum(1 for x in procs if x["etat"] == "approuvé")
    p["pprn_prescrits"] = sum(1 for x in procs if x["etat"] == "prescrit")
    p["pprn_liste"] = sorted(procs, key=lambda x: x["date"] or "")
    p["azi"] = c in azi
    p["littoral"] = c in tdc or any("ittoral" in x or "ubmersion" in x for x in p["risques_ddrm"] | set()) if False else (
        c in tdc or any(("ubmersion" in x) for x in p["risques_ddrm"]))

# --- Cerema : consommation d'espaces 2011-2025, classement loi Littoral / loi Montagne, typologie de densité (INSEE)
conso = {}
cp = os.path.join(WORK, "conso_com.csv")
if os.path.exists(cp):
    with open(cp, encoding="utf-8", newline="") as fh:
        for r in csv.DictReader(fh):
            if r["idcom"] in codes:
                conso[r["idcom"]] = r
for f in feats:
    p = f["properties"]
    r = conso.get(p["code"])
    if not r:
        continue
    p["loi_littoral"] = r["littoral"] == "C"
    p["loi_montagne"] = r["montagne_urba"] == "in"
    p["densite_insee"] = r["libdens_aav"]
    p["conso_ha_2011_2025"] = round(float(r["naf11art25"] or 0) / 1e4, 1)
    p["conso_hab_ha"] = round(float(r["art11hab25"] or 0) / 1e4, 1) if "art11hab25" in r else None
    p["surf_ha"] = round(float(r["surfcom2025"] or 0) / 1e4, 1)
    p["pop_2022"] = int(float(r["pop22"] or 0))
    p["evol_pop_2011_2022"] = int(float(r["pop1122"] or 0))

with open(os.path.join(OUT, "communes.geojson"), "w", encoding="utf-8") as f:
    json.dump({"type": "FeatureCollection", "features": feats}, f, ensure_ascii=False, separators=(",", ":"))

# --- EPCI
ef = []
for name in ("epci_capb.geojson", "epci_seignanx.geojson"):
    g = load(name)
    g["geometry"]["coordinates"] = round_coords(g["geometry"]["coordinates"])
    g["properties"] = {"code": g["properties"]["code"], "nom": g["properties"]["nom"], "population": g["properties"].get("population")}
    ef.append(g)
with open(os.path.join(OUT, "epci.geojson"), "w", encoding="utf-8") as f:
    json.dump({"type": "FeatureCollection", "features": ef}, f, ensure_ascii=False, separators=(",", ":"))

# --- index léger (sans géométrie) pour la recherche
idx = [{k: v for k, v in f["properties"].items()} for f in feats]
with open(os.path.join(OUT, "communes_index.json"), "w", encoding="utf-8") as f:
    json.dump(sorted(idx, key=lambda x: x["nom"]), f, ensure_ascii=False, separators=(",", ":"))

print(f"{len(feats)} communes ; trait de côte : {sum(p['properties']['trait_de_cote'] for p in feats)} ; "
      f"avec PPRN : {sum(bool(p['properties']['pprn']) for p in feats)} ; AZI : {sum(p['properties']['azi'] for p in feats)} ; "
      f"catnat total : {sum(p['properties']['catnat_total'] for p in feats)}")
print("risques DDRM distincts :", sorted({x for s in risques.values() for x in s}))
print("PPRN distincts :", sorted({x for s in pprn.values() for x in s}))
for f in sorted(feats, key=lambda f: -f["properties"]["catnat_total"])[:8]:
    p = f["properties"]
    print("  ", p["nom"], p["catnat_total"], p["catnat"], p["pprn"])
