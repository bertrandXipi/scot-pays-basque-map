"""Le SCoT Pays Basque & Seignanx tel qu'il est publié sur le Géoportail de l'urbanisme.

- fiche du document et liste des pièces (API du Géoportail : /api/document/<id>/details et /files) ;
- périmètre officiel (Géoplateforme, WFS « wfs_scot:scot »).
La date de chaque pièce de procédure est lue dans son nom normalisé (<siren>_<AAAAMMJJ>_<type>_<dépôt>.pdf).
Sorties : data/scot_doc.json, data/scot_perimetre.geojson. PDF mis en cache dans <dossier_travail>/scot/.
Usage : python3 -I scripts/scot_gpu.py <dossier_travail>
"""
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W = os.path.join(sys.argv[1], "scot")
os.makedirs(W, exist_ok=True)
GRID = "scot_256404278"
GPU = "https://www.geoportail-urbanisme.gouv.fr"
WFS = ("https://data.geopf.fr/wfs/ows?service=WFS&version=2.0.0&request=GetFeature&typeName=wfs_scot:scot"
       "&outputFormat=application/json&CQL_FILTER=partition=%27" + GRID + "%27")


def get(url, path=None):
    args = ["curl", "--doh-url", "https://1.1.1.1/dns-query", "-s", "-L", "-m", "120", "-A", "Mozilla/5.0", url]
    if path:
        subprocess.run(args + ["-o", path], check=True)
        return path
    return subprocess.run(args, capture_output=True, text=True, check=True).stdout


# périmètre + identifiant du document en vigueur
per = json.loads(get(WFS))
assert len(per["features"]) == 1, len(per["features"])
f = per["features"][0]
doc_id = f["properties"]["gpu_doc_id"]


def rnd(c):
    return [rnd(x) for x in c] if isinstance(c[0], list) else [round(c[0], 5), round(c[1], 5)]


f["geometry"]["coordinates"] = rnd(f["geometry"]["coordinates"])
f["properties"] = {"nom": f["properties"]["title"], "partition": GRID}
json.dump({"type": "FeatureCollection", "features": [f]}, open(os.path.join(ROOT, "data", "scot_perimetre.geojson"), "w"), ensure_ascii=False)

det = json.loads(get(f"{GPU}/api/document/{doc_id}/details"))
files = json.loads(get(f"{GPU}/api/document/{doc_id}/files"))

ROLE = {"pas": "principale", "doo": "principale", "daac": "principale"}
ORDRE = {"pas": 0, "doo": 1, "daac": 2}
COURT = {"pas": "PAS", "doo": "DOO", "daac": "DAACL"}
PROC = {"arrete_perimetre": "Arrêté préfectoral fixant le périmètre", "delib_prescription": "Lancement de l'élaboration du SCoT",
        "debat_pas": "Débat sur le Projet d'aménagement stratégique", "delib_arret": "Arrêt du projet de SCoT",
        "delib_approbation": "Approbation", "avis_eval_env": "Avis de l'autorité environnementale",
        "avis_ppa": "Avis des personnes publiques associées"}


def pdf_text(name):
    path = os.path.join(W, name)
    if not os.path.exists(path):
        get(f"{GPU}/api/document/{doc_id}/files/{name}", path)
    out = subprocess.run(["pdftotext", "-l", "3", path, "-"], capture_output=True, text=True).stdout
    return re.sub(r"\s+", " ", out)


pieces = []
for x in files:
    name = x["name"]
    m = re.match(r"\d{9}_(?:(\d{8})_)?(.+?)_\d{8}\.pdf$", name)
    date, key = (m.group(1), m.group(2)) if m else (None, name)
    p = {"fichier": name, "titre": x["title"], "rubrique": x["path"] or "Pièces du SCoT", "cle": key,
         "url": f"{GPU}/api/document/{doc_id}/files/{name}"}
    if date:
        p["date"] = f"{date[:4]}-{date[4:6]}-{date[6:]}"
    if key in ROLE:
        p["rubrique"] = "Pièces du SCoT"
        p["court"] = COURT[key]
        p["ordre"] = ORDRE[key]
    if key in PROC:
        p["etape"] = PROC[key]
    pieces.append(p)

# deux « délibérations d'approbation » : on lit l'objet de chacune pour les distinguer
for p in pieces:
    if p["cle"] == "delib_approbation":
        t = pdf_text(p["fichier"])
        m = re.search(r"(?:Objet|OBJET)\s*:?\s*(.{10,220}?)(?:\s+(?:Le|La|Vu|VU|Date|Nombre)\b)", t)
        p["objet_pdf"] = m.group(1).strip() if m else t[:220]

# frise de la procédure : pièces datées du Géoportail + étapes lues dans la délibération du 08/10/2026
# (OJ n°9, « Évolution du SCoT pour donner suite à la mise en œuvre par le Préfet de l'article L. 143-25 »)
DETAIL = {
    "arrete_perimetre": "Le préfet fixe le périmètre du SCoT : Agglomération Pays Basque et Communauté de communes du Seignanx.",
    "delib_prescription": "Le Conseil syndical lance l'élaboration du SCoT et fixe les modalités de concertation.",
    "debat_pas": "Débat en Conseil syndical sur les orientations du projet (PAS).",
    "delib_arret": "Le projet de SCoT est arrêté et le bilan de la concertation tiré ; il part en consultation.",
    "avis_eval_env": "Avis de l'autorité environnementale sur le projet arrêté.",
    "avis_ppa": "Avis de l'État, des collectivités et des chambres consultées (personnes publiques associées).",
}
EVOL_2026 = ["64125", "64024", "64102", "64122", "64189", "64545", "64260", "40312"]
delibs = json.load(open(os.path.join(ROOT, "data", "deliberations.json")))
proc = {d["date"]: d for d in delibs if d.get("type") == "SCoT (procédure)"}
etapes = []
# les avis (PPA, autorité environnementale) sont des annexes de la délibération d'approbation, transmises avec elle
# le 17/12/2025 : ce ne sont pas des étapes datées de ce jour
annexes_appro = [{"titre": p["etape"], "pdf": p["url"]} for p in pieces if p["cle"] in ("avis_ppa", "avis_eval_env")]
for p in sorted((p for p in pieces if p.get("date") and p.get("etape") and not p["cle"].startswith("avis_")), key=lambda p: p["date"]):
    e = {"date": p["date"], "titre": p["etape"], "detail": DETAIL.get(p["cle"], ""), "pdf": p["url"]}
    if p["cle"] == "delib_approbation" and p["date"] == "2025-12-11":
        e["detail"] = ("Le Conseil syndical approuve le SCoT (OJ n°3), après prise en compte des avis recueillis sur le projet "
                       "arrêté ; transmis au contrôle de légalité le 17/12/2025.")
        e["annexes"] = annexes_appro
    if p["cle"] == "delib_approbation" and p["date"] == "2026-10-08":
        e["titre"] = "Évolution du SCoT demandée par le préfet"
        e["detail"] = ("Le Conseil syndical intègre les évolutions convenues avec l'État (loi Littoral) : secteurs requalifiés "
                       "à Bidart, Anglet et Bayonne, coupures d'urbanisation précisées entre Biarritz et Bidart et sur la Corniche "
                       "(Ciboure, Urrugne, Hendaye), densification encadrée dans les espaces proches du rivage, zone portuaire de Tarnos, "
                       "cartes rendues opposables. Le préfet lève alors la suspension partielle.")
        e["communes"] = EVOL_2026
    d = proc.get(p["date"])
    if d:
        e["delib_id"] = d["id"]
        e["delib_url"] = d.get("url")
    etapes.append(e)
etapes.append({"date": "2026-02-13", "titre": "Suspension partielle par le préfet",
               "detail": "Au titre du contrôle de légalité (art. L. 143-25 du code de l'urbanisme), le préfet suspend le caractère "
                         "exécutoire du SCoT sur des points localisés de la loi Littoral, sans remettre en cause l'économie du projet.",
               "source": "délibération du 08/10/2026, OJ n°9"})
etapes.append({"date": "2026-10-15", "titre": "Mise en ligne sur le Géoportail de l'urbanisme",
               "detail": "Le SCoT en vigueur est publié sur le Géoportail, où il est opposable.", "source": "Géoportail de l'urbanisme"})
etapes.sort(key=lambda e: e["date"])

out = {
    "etapes": etapes,
    "source": f"{GPU}/document/by-id/{doc_id}",
    "doc_id": doc_id, "partition": GRID, "titre": det["title"], "producteur": det.get("producer"),
    "statut": det.get("effectiveStatus"), "publication": det.get("publicationDate"),
    "nom_normalise": det.get("originalName"), "bbox": det.get("bbox"), "pieces": pieces,
}
json.dump(out, open(os.path.join(ROOT, "data", "scot_doc.json"), "w"), ensure_ascii=False, indent=1)
print(len(pieces), "pièces ;", sum(1 for p in pieces if p.get("date")), "datées")
for p in pieces:
    if p["cle"] == "delib_approbation":
        print(p["date"], "→", p["objet_pdf"][:200])
