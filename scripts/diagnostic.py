"""Diagnostic territorial et indice de priorité SFN par commune (points 1 et 3 du dossier d'offre).

Entrée : data/communes_index.json (produit par prepare_data.py + elevation.py : GASPAR, Cerema, listes nationales).
Sorties :
  - dossier-offre/data/diagnostic_communes.csv : une ligne par commune, toutes les variables + sous-indices
  - dossier-offre/01-diagnostic-territorial.md : chiffres clés, tableaux par espace et par enjeu
  - dossier-offre/03-secteurs-prioritaires.md : classement des communes par enjeu et indice combiné
  - data/communes.geojson + communes_index.json : ajout des sous-indices (couche « Priorité SFN » de la maquette)

L'indice est une PROPOSITION de méthode, transparente et paramétrable (poids en tête de fichier), à valider et à
compléter par l'écologue (trame verte et bleue, zones humides, données de terrain non publiques).
Usage : python3 -I scripts/diagnostic.py
"""
import csv
import json
import os
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, "data")
OUT = os.path.join(ROOT, "dossier-offre")
os.makedirs(os.path.join(OUT, "data"), exist_ok=True)

# Poids de l'indice combiné (somme = 1) — à discuter avec l'écologue et le syndicat
POIDS = {"eau_risques": 0.35, "littoral": 0.15, "ville_chaleur": 0.20, "foncier": 0.20, "sols_ruissellement": 0.10}

idx = json.load(open(os.path.join(D, "communes_index.json"), encoding="utf-8"))


def norm(values):
    """Normalisation 0-100 par rang centile (robuste aux valeurs extrêmes)."""
    order = sorted(set(values))
    if len(order) <= 1:
        return {v: 0 for v in values}
    rank = {v: i / (len(order) - 1) for i, v in enumerate(order)}
    return {v: round(100 * rank[v]) for v in values}


rows = []
for c in idx:
    dd = c.get("risques_ddrm", [])
    cat = c.get("catnat", {})
    has = lambda s: any(s in x for x in dd)
    r = {
        "code": c["code"], "nom": c["nom"], "epci": c["epci"], "population": c.get("population") or 0,
        "densite_insee": c.get("densite_insee", ""), "loi_littoral": c.get("loi_littoral", False), "loi_montagne": c.get("loi_montagne", False),
        "trait_de_cote": c.get("trait_de_cote", False), "surf_ha": c.get("surf_ha", 0),
        "conso_ha_2011_2025": c.get("conso_ha_2011_2025", 0), "catnat_total": c.get("catnat_total", 0),
        "catnat_inondation": cat.get("Inondation", 0), "catnat_vagues": cat.get("Vagues / submersion", 0),
        "catnat_secheresse": cat.get("Sécheresse (argiles)", 0), "catnat_mvt": cat.get("Mouvement de terrain", 0),
        "pprn_approuves": c.get("pprn_approuves", 0), "pprn_prescrits": c.get("pprn_prescrits", 0), "azi": c.get("azi", False),
        "ddrm_crue_rapide": has("crue torrentielle"), "ddrm_crue_lente": has("débordement lent"), "ddrm_ruissellement": has("ruissellement"),
        "ddrm_submersion": has("submersion"), "ddrm_feu": has("Feu de forêt"), "ddrm_mvt": has("Mouvement de terrain"),
    }
    r["conso_pct_surface"] = round(100 * r["conso_ha_2011_2025"] / r["surf_ha"], 2) if r["surf_ha"] else 0
    # scores bruts par enjeu
    r["_eau"] = r["catnat_inondation"] * 2 + (5 if r["azi"] else 0) + 4 * r["pprn_approuves"] + 2 * r["pprn_prescrits"] + 3 * r["ddrm_crue_rapide"] + 3 * r["ddrm_crue_lente"]
    r["_litt"] = (10 if r["trait_de_cote"] else 0) + (6 if r["ddrm_submersion"] else 0) + (4 if r["loi_littoral"] else 0) + 2 * (r["catnat_vagues"] if r["loi_littoral"] else 0)
    r["_ville"] = {"Urbain dense": 10, "Urbain intermédiaire": 7, "Rural périurbain": 3}.get(r["densite_insee"], 1) + r["population"] / 20000
    r["_foncier"] = r["conso_ha_2011_2025"] + 20 * r["conso_pct_surface"]
    r["_sols"] = 4 * r["ddrm_ruissellement"] + r["catnat_mvt"] + r["catnat_secheresse"] / 2
    rows.append(r)

# Ville et chaleur : échelle fixe sur la grille de densité INSEE (un classement par rang gonflerait les villages)
VILLE = {"Urbain dense": 100, "Urbain intermédiaire": 70, "Rural périurbain": 30, "Rural non périurbain": 5}
for r in rows:
    r["idx_ville_chaleur"] = VILLE.get(r["densite_insee"], 5)
for key, col in (("_eau", "idx_eau_risques"), ("_litt", "idx_littoral"), ("_foncier", "idx_foncier"), ("_sols", "idx_sols_ruissellement")):
    n = norm([r[key] for r in rows])
    for r in rows:
        r[col] = n[r[key]] if r[key] > 0 else 0
for r in rows:
    r["idx_priorite"] = round(POIDS["eau_risques"] * r["idx_eau_risques"] + POIDS["littoral"] * r["idx_littoral"] + POIDS["ville_chaleur"] * r["idx_ville_chaleur"]
                              + POIDS["foncier"] * r["idx_foncier"] + POIDS["sols_ruissellement"] * r["idx_sols_ruissellement"])
    for k in [k for k in r if k.startswith("_")]:
        del r[k]
rows.sort(key=lambda r: -r["idx_priorite"])

with open(os.path.join(OUT, "data", "diagnostic_communes.csv"), "w", encoding="utf-8-sig", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys()), delimiter=";")
    w.writeheader()
    w.writerows(rows)

# --- intégration à la maquette (couche « Priorité SFN »)
byc = {r["code"]: r for r in rows}
gj = json.load(open(os.path.join(D, "communes.geojson"), encoding="utf-8"))
for f in gj["features"]:
    r = byc[f["properties"]["code"]]
    for k in ("idx_priorite", "idx_eau_risques", "idx_littoral", "idx_ville_chaleur", "idx_foncier", "idx_sols_ruissellement"):
        f["properties"][k] = r[k]
json.dump(gj, open(os.path.join(D, "communes.geojson"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
for c in idx:
    for k in ("idx_priorite", "idx_eau_risques", "idx_littoral", "idx_ville_chaleur", "idx_foncier", "idx_sols_ruissellement"):
        c[k] = byc[c["code"]][k]
json.dump(idx, open(os.path.join(D, "communes_index.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


# --- 01 diagnostic
def fr(n, d=0):
    s = f"{n:,.{d}f}".replace(",", " ").replace(".", ",")
    return s


def espace(r):
    if r["loi_littoral"]:
        return "Littoral (loi Littoral)"
    if r["loi_montagne"]:
        return "Montagne (loi Montagne)"
    return "Intermédiaire et rétro-littoral"


esp = defaultdict(list)
for r in rows:
    esp[espace(r)].append(r)
tot_pop = sum(r["population"] for r in rows)
L = ["# 01 — Diagnostic territorial (données publiques)", "",
     "> Premier jet généré par `scripts/diagnostic.py` le 16/10/2026 à partir de données publiques ouvertes (sources en fin de document).",
     "> **À compléter et valider par l'écologue** : trame verte et bleue du SCoT, zones humides inventoriées, données de l'Agence de l'eau,",
     "> observations de terrain. Les chiffres ci-dessous sont reproductibles (relancer le script).", "",
     "## Chiffres clés du périmètre", "",
     f"- **{len(rows)} communes** (CA Pays Basque : {sum(1 for r in rows if r['epci']=='CA Pays Basque')}, CC du Seignanx : {sum(1 for r in rows if r['epci']!='CA Pays Basque')}), **{fr(tot_pop)} habitants** (INSEE, geo.api.gouv.fr).",
     f"- **{sum(r['loi_littoral'] for r in rows)} communes loi Littoral**, **{sum(r['loi_montagne'] for r in rows)} communes loi Montagne** (classement Cerema).",
     f"- **{sum(r['trait_de_cote'] for r in rows)} communes** sur la liste nationale des communes exposées au recul du trait de côte : "
     + ", ".join(sorted(r["nom"] for r in rows if r["trait_de_cote"])) + ".",
     f"- **{fr(sum(r['catnat_total'] for r in rows))} arrêtés de catastrophe naturelle** depuis 1982, dont {fr(sum(r['catnat_inondation'] for r in rows))} pour inondation ou coulée de boue (GASPAR).",
     f"- **{sum(1 for r in rows if r['azi'])} communes** couvertes par un atlas des zones inondables ; **{sum(1 for r in rows if r['pprn_approuves'])} communes** avec au moins un plan de prévention des risques naturels approuvé, **{sum(1 for r in rows if r['pprn_prescrits'])}** avec un plan prescrit en cours.",
     f"- **{fr(sum(r['conso_ha_2011_2025'] for r in rows))} ha** d'espaces naturels, agricoles et forestiers consommés entre 2011 et 2025 (Cerema).", "",
     "## Par grand espace", "",
     "| Espace | Communes | Habitants | Arrêtés CatNat | dont inondation | Consommation 2011-2025 (ha) | Communes avec PPRN approuvé |",
     "|---|---|---|---|---|---|---|"]
for k in ("Littoral (loi Littoral)", "Intermédiaire et rétro-littoral", "Montagne (loi Montagne)"):
    g = esp[k]
    L.append(f"| {k} | {len(g)} | {fr(sum(r['population'] for r in g))} | {fr(sum(r['catnat_total'] for r in g))} | {fr(sum(r['catnat_inondation'] for r in g))} | "
             f"{fr(sum(r['conso_ha_2011_2025'] for r in g))} | {sum(1 for r in g if r['pprn_approuves'])} |")
L += ["", "> Les « espaces » ci-dessus suivent les classements Littoral / Montagne ; le SCoT raisonne en trois espaces de vie",
      "> (littoral, intermédiaire, intérieur) dont le découpage exact est à reprendre de ses documents.", "",
      "## Enjeux par famille", "",
      "### Eau : inondations, ruissellement, crues rapides",
      f"- Communes avec risque de crue torrentielle ou à montée rapide (DDRM) : **{sum(r['ddrm_crue_rapide'] for r in rows)}** ; crue lente : **{sum(r['ddrm_crue_lente'] for r in rows)}** ; ruissellement et coulées de boue : **{sum(r['ddrm_ruissellement'] for r in rows)}**.",
      "- Communes les plus touchées par les arrêtés « inondations et coulées de boue » : "
      + ", ".join(f"{r['nom']} ({r['catnat_inondation']})" for r in sorted(rows, key=lambda r: -r["catnat_inondation"])[:8]) + ".",
      "- Le TRI « Côtier basque » (Géorisques) cartographie débordement et submersion sur l'agglomération littorale ; l'intérieur ne dispose que des atlas des zones inondables.", "",
      "### Littoral : submersion, recul du trait de côte, falaises",
      f"- Submersion marine au DDRM : **{sum(r['ddrm_submersion'] for r in rows)} communes**. Arrêtés « chocs mécaniques liés à l'action des vagues » sur les communes littorales : "
      + ", ".join(f"{r['nom']} ({r['catnat_vagues']})" for r in sorted([r for r in rows if r['loi_littoral']], key=lambda r: -r["catnat_vagues"])[:6]) + ".",
      "- NB : des arrêtés « vagues » existent aussi sur des communes intérieures (tempêtes de 1999 notamment, arrêtés globaux) ; ils ne sont pas comptés comme enjeu littoral.", "",
      "### Ville et chaleur",
      f"- Communes « urbain dense » ou « urbain intermédiaire » (grille INSEE) : **{sum(1 for r in rows if r['densite_insee'].startswith('Urbain'))}**, "
      f"soit {fr(sum(r['population'] for r in rows if r['densite_insee'].startswith('Urbain')))} habitants. Pas de donnée locale ouverte d'îlots de chaleur identifiée : "
      "à produire (LiDAR HD de l'IGN pour la canopée, images satellite thermiques).", "",
      "### Sols et foncier",
      "- Plus fortes consommations d'espaces 2011-2025 : " + ", ".join(f"{r['nom']} ({fr(r['conso_ha_2011_2025'], 1)} ha)" for r in sorted(rows, key=lambda r: -r["conso_ha_2011_2025"])[:8]) + ".",
      f"- Retrait-gonflement des argiles : **{sum(1 for r in rows if r['catnat_secheresse'])} communes** avec au moins un arrêté sécheresse.", "",
      "## Données à obtenir pour compléter le diagnostic",
      "- Trame verte et bleue du SCoT (modélisation TerrOïko / CEN Nouvelle-Aquitaine, 2024) — syndicat mixte.",
      "- Inventaires des zones humides (SAGE Adour aval, Côtiers basques, CEN) — structures porteuses de SAGE.",
      "- Données de l'Agence de l'eau Adour-Garonne (état des masses d'eau, prélèvements).",
      "- Occupation du sol à grande échelle détaillée (OCS GE, millésimes) et LiDAR HD (canopée, modèle de surface) — IGN.",
      "- Projets SFN déjà réalisés sur le territoire (communes, intercommunalités, syndicats de rivière).", "",
      "## Sources",
      "- Géorisques, base GASPAR (export du 05/10/2026) : DDRM, arrêtés CatNat, PPRN, atlas des zones inondables.",
      "- Géorisques / BRGM, TRI Côtier basque (WMS).",
      "- Cerema, consommation d'espaces NAF 2011-2025 par commune (data.gouv.fr), classements loi Littoral / loi Montagne, grille de densité INSEE.",
      "- Liste nationale des communes exposées au recul du trait de côte (API DGALN).",
      "- geo.api.gouv.fr (Admin Express, populations INSEE).",
      "- Données détaillées commune par commune : `data/diagnostic_communes.csv`.", ""]
open(os.path.join(OUT, "01-diagnostic-territorial.md"), "w", encoding="utf-8").write("\n".join(L))

# --- 03 secteurs prioritaires
L = ["# 03 — Localisation : communes et secteurs prioritaires (proposition de méthode)", "",
     "> Premier jet généré par `scripts/diagnostic.py`. L'indice est **une proposition à valider** : pondérations à arbitrer avec le syndicat,",
     "> critères écologiques (trame verte et bleue, zones humides) à ajouter par l'écologue, puis vérification de terrain.", "",
     "## Méthode", "",
     "Cinq sous-indices de 0 à 100 (normalisation par rang centile sur les 166 communes), puis un indice combiné pondéré :", "",
     "| Sous-indice | Variables | Poids proposé |", "|---|---|---|",
     f"| Eau et risques d'inondation | arrêtés CatNat inondation, atlas des zones inondables, PPRN approuvés/prescrits, crues (DDRM) | {int(POIDS['eau_risques']*100)} % |",
     f"| Littoral | liste trait de côte, submersion (DDRM), loi Littoral, arrêtés « vagues » en commune littorale | {int(POIDS['littoral']*100)} % |",
     f"| Ville et chaleur | grille de densité INSEE (urbain dense 100, urbain intermédiaire 70, rural périurbain 30, rural 5) | {int(POIDS['ville_chaleur']*100)} % |",
     f"| Foncier | consommation d'espaces 2011-2025 (ha et % de la surface communale) | {int(POIDS['foncier']*100)} % |",
     f"| Sols et ruissellement | ruissellement (DDRM), arrêtés mouvement de terrain et sécheresse | {int(POIDS['sols_ruissellement']*100)} % |", "",
     "Le passage de la commune au **secteur** (quartier, bassin versant, zone d'activités) demande les données fines listées dans le diagnostic.", "",
     "## Les 25 communes prioritaires (indice combiné)", "",
     "| # | Commune | Indice | Eau | Littoral | Ville | Foncier | Sols | Densité INSEE |", "|---|---|---|---|---|---|---|---|---|"]
for i, r in enumerate(rows[:25], 1):
    L.append(f"| {i} | {r['nom']} | **{r['idx_priorite']}** | {r['idx_eau_risques']} | {r['idx_littoral']} | {r['idx_ville_chaleur']} | {r['idx_foncier']} | {r['idx_sols_ruissellement']} | {r['densite_insee']} |")
for lab, col in (("Eau et inondations", "idx_eau_risques"), ("Littoral", "idx_littoral"), ("Foncier", "idx_foncier")):
    L += ["", f"## Top 10 — {lab}", "", ", ".join(f"{r['nom']} ({r[col]})" for r in sorted(rows, key=lambda r: -r[col])[:10]) + "."]
L += ["", "Données complètes : `data/diagnostic_communes.csv` ; carte : couche « Priorité SFN » de la maquette.", ""]
open(os.path.join(OUT, "03-secteurs-prioritaires.md"), "w", encoding="utf-8").write("\n".join(L))
print(f"{len(rows)} communes ; top 5 : " + ", ".join(f"{r['nom']} {r['idx_priorite']}" for r in rows[:5]))
