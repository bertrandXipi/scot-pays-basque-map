"""Friches du territoire (Cartofriches, Cerema) croisées avec les zones inondables et submersibles du TRI (Géorisques/BRGM),
les classements Littoral/Montagne et l'indice de priorité communal : premier repérage pour le marché ZPR.

Entrées : <dossier_travail>/friches.csv (export Cartofriches, data.gouv.fr), data/communes_index.json
Sorties : data/friches.geojson (couche de la maquette), dossier-offre/data/friches_zpr.csv, dossier-offre/13-friches-et-renaturation.md
Interrogation Géorisques : GetFeatureInfo ponctuel (cache dans <dossier_travail>/gfi/). Seul le périmètre du TRI Côtier basque est couvert :
hors TRI, « non » signifie « pas d'information », pas « pas de risque ».
Usage : python3 -I scripts/friches_zpr.py <dossier_travail>
"""
import csv
import hashlib
import json
import os
import subprocess
import sys

csv.field_size_limit(10 ** 9)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = sys.argv[1]
CACHE = os.path.join(WORK, "gfi")
os.makedirs(CACHE, exist_ok=True)
B = "https://mapsref.brgm.fr/wxs/georisques/risques"
LAYERS = {"debordement_100": "ALEA_SYNT_01_02MOY", "submersion_100_cc": "ALEA_SYNT_03_03MCC", "tri": "LIMITETRI_01_02MOY"}


def gfi(layer, lon, lat):
    key = hashlib.md5(f"{layer}{lon:.6f}{lat:.6f}".encode()).hexdigest()
    path = os.path.join(CACHE, key + ".txt")
    if not os.path.exists(path):
        d = 0.0004
        url = (f"{B}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetFeatureInfo&LAYERS={layer}&QUERY_LAYERS={layer}&CRS=EPSG:4326"
               f"&BBOX={lat - d},{lon - d},{lat + d},{lon + d}&WIDTH=11&HEIGHT=11&I=5&J=5&INFO_FORMAT=text/plain&FEATURE_COUNT=1")
        out = subprocess.run(["curl", "--doh-url", "https://1.1.1.1/dns-query", "-s", "-m", "30", url], capture_output=True, text=True).stdout
        if "GetFeatureInfo" not in out:
            return None  # service indisponible : inconnu
        open(path, "w", encoding="utf-8").write(out)
    txt = open(path, encoding="utf-8").read()
    # « GetFeatureInfo results » est toujours présent : une entité trouvée se lit « Feature <n>: »
    return "Search returned no results" not in txt and any(line.strip().startswith("Feature ") for line in txt.splitlines())


idx = {c["code"]: c for c in json.load(open(os.path.join(ROOT, "data", "communes_index.json"), encoding="utf-8"))}
rows = []
with open(os.path.join(WORK, "friches.csv"), encoding="utf-8") as fh:
    for x in csv.DictReader(fh, delimiter=";"):
        if x.get("comm_insee") not in idx:
            continue
        pt = (x.get("geompoint") or "").replace("POINT (", "").replace(")", "").split()
        if len(pt) != 2:
            continue
        lon, lat = float(pt[0]), float(pt[1])
        c = idx[x["comm_insee"]]
        r = {"site_id": x["site_id"], "nom": x["site_nom"][:160], "type": x["site_type"], "statut": x["site_statut"],
             "commune": c["nom"], "code": c["code"], "surface_m2": round(float(x.get("unite_fonciere_surface") or 0)),
             "pollution": x.get("sol_pollution_existe", ""), "zone_plu": x.get("urba_zone_type", ""),
             "source": x.get("source_nom", ""), "lon": lon, "lat": lat,
             "loi_littoral": c.get("loi_littoral", False), "loi_montagne": c.get("loi_montagne", False),
             "idx_commune": c.get("idx_priorite", 0)}
        for k, lay in LAYERS.items():
            r[k] = gfi(lay, lon, lat)
        # score de candidature à la renaturation (proposition) : exposition aux aléas + priorité communale + absence de projet
        s = 0
        s += 40 if r["debordement_100"] else 0
        s += 30 if r["submersion_100_cc"] else 0
        s += round(0.3 * r["idx_commune"])
        s += 10 if r["statut"] in ("friche sans projet", "friche potentielle") else 0
        r["score_zpr"] = s
        rows.append(r)
rows.sort(key=lambda r: -r["score_zpr"])

os.makedirs(os.path.join(ROOT, "dossier-offre", "data"), exist_ok=True)
with open(os.path.join(ROOT, "dossier-offre", "data", "friches_zpr.csv"), "w", encoding="utf-8-sig", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys()), delimiter=";")
    w.writeheader()
    w.writerows(rows)
gj = {"type": "FeatureCollection", "features": [
    {"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(r["lon"], 6), round(r["lat"], 6)]},
     "properties": {k: v for k, v in r.items() if k not in ("lon", "lat")}} for r in rows]}
json.dump(gj, open(os.path.join(ROOT, "data", "friches.geojson"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

n_tri = sum(1 for r in rows if r["tri"])
n_deb = sum(1 for r in rows if r["debordement_100"])
n_sub = sum(1 for r in rows if r["submersion_100_cc"])
unk = sum(1 for r in rows if r["debordement_100"] is None or r["submersion_100_cc"] is None)
L = ["# 13 — Friches et renaturation : premier repérage (marché ZPR)", "",
     "> Généré par `scripts/friches_zpr.py` le 16/10/2026. Sources : Cartofriches (Cerema, export du 07/10/2026), Géorisques/BRGM (TRI Côtier basque),",
     "> Cerema (classements). **Repérage sur données, sans visite** ; à croiser avec la trame verte et bleue, les zones humides et le foncier.", "",
     "## Chiffres", "",
     f"- **{len(rows)} sites** référencés dans Cartofriches sur {len({r['code'] for r in rows})} communes du SCoT, "
     f"{str(round(sum(r['surface_m2'] for r in rows) / 1e4, 1)).replace('.', ',')} ha d'unités foncières (surface cadastrale, pas forcément artificialisée).",
     "- Statuts : " + ", ".join(f"{k} ({v})" for k, v in sorted({s: sum(1 for r in rows if r['statut'] == s) for s in {r['statut'] for r in rows}}.items(), key=lambda x: -x[1])) + ".",
     f"- Dans le périmètre du TRI Côtier basque : **{n_tri}** sites ; en zone de **débordement centennal** : **{n_deb}** ; en zone de **submersion centennale avec changement climatique** : **{n_sub}**.",
     f"- Requêtes Géorisques sans réponse (inconnu) : {unk}.", "",
     "> Hors du TRI, l'absence d'aléa signifie seulement « pas de cartographie TRI » : l'atlas des zones inondables couvre l'intérieur (à intégrer).", "",
     "## Sites candidats (score de proposition)", "",
     "Score = 40 si débordement centennal + 30 si submersion centennale (CC) + 0,3 × indice de priorité de la commune + 10 si pas de projet connu.", "",
     "| # | Site | Commune | Statut | Surface (m²) | Débordement | Submersion | Score |", "|---|---|---|---|---|---|---|---|"]
yn = lambda v: "oui" if v else ("?" if v is None else "non")
for i, r in enumerate(rows[:25], 1):
    L.append(f"| {i} | {r['nom'][:70]} | {r['commune']} | {r['statut']} | {r['surface_m2']:,} | {yn(r['debordement_100'])} | {yn(r['submersion_100_cc'])} | {r['score_zpr']} |".replace(",", " "))
L += ["", "## Usage pour l'offre ZPR", "",
      "- Démontrer la méthode « où renaturer en priorité » sur un cas concret, conforme à la démarche de la Fédération des SCoT",
      "  (carte verte → croisement des enjeux → arbitrage des usages) ; la carte des friches est dans la maquette (couche « Friches »).",
      "- Les friches **avec projet** ne sont pas exclues : un projet peut intégrer une part de renaturation (désimperméabilisation, noues).",
      "- À compléter : friches non recensées (repérage terrain, fichiers fonciers), délaissés routiers, parkings, cours d'école.", "",
      "Données : `data/friches_zpr.csv`.", ""]
open(os.path.join(ROOT, "dossier-offre", "13-friches-et-renaturation.md"), "w", encoding="utf-8").write("\n".join(L))
print(f"{len(rows)} friches ; TRI {n_tri} ; débordement {n_deb} ; submersion {n_sub} ; inconnus {unk}")
