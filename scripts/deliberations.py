"""Index des délibérations et avis du Syndicat mixte du SCoT Pays Basque & Seignanx, géolocalisés par commune.

Entrées :
  - textes des PDF publiés sur scot-pbs.fr (prospects/<pbs>/archives-texte/*.txt et deliberations-2026/texte/*.txt du projet scot-prospect)
  - liste des URL des PDF (une par ligne) pour relier chaque texte à son document d'origine
Sortie : data/deliberations.json — une entrée par décision : date de séance, année, instance, objet, type, communes, sens de l'avis,
         extrait, lien. Les comptes rendus groupés (« Compte rendu des décisions du Bureau ») sont découpés en décisions.
Tout est extrait automatiquement : le sens de l'avis est « non déterminé » quand la formule n'est pas reconnue.

Usage : python3 -I scripts/deliberations.py <dossier_textes_archives> <dossier_textes_2026> <liste_urls.txt>
"""
import json
import os
import re
import sys
import unicodedata
import urllib.parse
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARCH, D26, URLS = sys.argv[1], sys.argv[2], sys.argv[3]
idx = json.load(open(os.path.join(ROOT, "data", "communes_index.json"), encoding="utf-8"))
MOIS = {m: i for i, m in enumerate(["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"], 1)}


def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


# noms de communes normalisés (y compris variantes sans tirets, « st » / « saint »)
# noms basques employés dans les noms de fichiers et les objets (« ITSASU-PLU-REVISION »)
BASQUE = {"Itxassou": "itsasu", "Saint-Jean-de-Luz": "donibane lohizune", "Bayonne": "baiona", "Biarritz": "miarritze", "Anglet": "angelu",
          "Hendaye": "hendaia", "Ciboure": "ziburu", "Cambo-les-Bains": "kanbo", "Hasparren": "hazparne", "Ustaritz": "uztaritze",
          "Saint-Pée-sur-Nivelle": "senpere", "Ascain": "azkaine", "Urrugne": "urruna", "Larressore": "larresoro", "Espelette": "ezpeleta",
          "Sare": "sara", "Bidart": "bidarte", "Guéthary": "getaria", "Arcangues": "arrangoitze", "Bassussarry": "basusarri",
          "Villefranque": "milafranga", "Mouguerre": "mugerre", "Saint-Jean-Pied-de-Port": "donibane garazi", "Mauléon-Licharre": "maule",
          "Saint-Palais": "donapaleu", "Louhossoa": "luhuso", "Jatxou": "jatsu", "Halsou": "haltsu", "Lahonce": "lehuntze", "Urcuit": "urketa",
          "Briscous": "beskoitze", "Bardos": "bardoze", "Bidache": "bidaxune", "Saint-Étienne-de-Baïgorry": "baigorri", "Larceveau-Arros-Cibits": "larzabale"}
COMM = []
for c in idx:
    n = norm(c["nom"])
    variants = {n, n.replace(" ", ""), n.replace("saint ", "st ")}
    if c["nom"] in BASQUE:
        variants.add(BASQUE[c["nom"]])
    COMM.append((c["code"], c["nom"], variants))
COMM.sort(key=lambda x: -len(x[1]))  # les noms longs d'abord (Saint-Jean-de-Luz avant Luz)
_first = Counter(norm(c["nom"]).split()[0] for c in idx)
ALIAS = {norm(c["nom"]).split()[0]: (c["code"], c["nom"]) for c in idx
         if len(norm(c["nom"]).split()) > 1 and len(norm(c["nom"]).split()[0]) >= 4 and _first[norm(c["nom"]).split()[0]] == 1
         and norm(c["nom"]).split()[0] not in ("saint", "sainte")}


def communes_from_filename(fname):
    toks = norm(re.sub(r"^\d{6}_", "", fname).replace("_", " ").replace("-", " ")).split()
    found = find_communes(" ".join(toks))
    if not found:
        for t in toks:
            if t in ALIAS:
                found.append(ALIAS[t])
                break
    return found

# URL d'origine : nom de fichier « AAAAMM_<base> » → URL
url_of = {}
for u in open(URLS, encoding="utf-8").read().split():
    m = re.search(r"/(20\d{2})/(\d{2})/([^/]+)$", u)
    if m:
        base = re.sub(r"[^\w.\-]", "_", urllib.parse.unquote(m.group(3)))
        url_of[f"{m.group(1)}{m.group(2)}_{base[:-4]}"] = u
        url_of[base[:-4]] = u


STRUCT = re.compile(r"agglomeration de bayonne et du sud des landes|communaute d agglomeration du pays basque|pays basque et du seignanx|"
                    r"pays de (?:hasparren|bidache|cize|soule|nive adour|amikuze|iholdy oztibarre)|iholdy o[sz]tibarre|soule xiberoa|garazi baigorri|errobi|pole (?:territorial )?[a-z ]{3,30}|"
                    r"\b(?:avenue|rue|bd|boulevard) [a-z ]{3,40}\b|64100 bayonne|bayonne tel")


def find_communes(text):
    t = " " + STRUCT.sub(" ", norm(text)) + " "
    tc = t.replace(" ", "")
    found = []
    for code, nom, vs in COMM:
        for v in vs:
            if (" " + v + " ") in t or (len(v) >= 9 and v.replace(" ", "") in tc and " " not in v):
                if code not in [x for x, _ in found]:
                    found.append((code, nom))
                break
    return found


def seance_date(fname, text):
    m = re.search(r"(?:CS|BS)[_-]?(20\d{2})(\d{2})(\d{2})", fname)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    m = re.search(r"\b(?:CS|BS)(20\d{2})(\d{2})(\d{2})\d{0,3}\b", text[:6000])
    if m and 1 <= int(m.group(2)) <= 12:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    t = norm(text[:4000])
    m = re.search(r"(?:seance|conseil syndical|bureau syndical|bureau du|reuni[^0-9]{0,60}le)\D{0,40}(\d{1,2}) (janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre) (20\d{2})", t)
    if m:
        return f"{m.group(3)}-{MOIS[m.group(2)]:02d}-{int(m.group(1)):02d}"
    m = re.search(r"(\d{2})[._](\d{2})[._](\d{2,4})", fname)
    if m:
        y = m.group(3) if len(m.group(3)) == 4 else "20" + m.group(3)
        return f"{y}-{m.group(2)}-{m.group(1)}"
    return None


def instance(fname, text):
    f = fname.upper()
    if "BS" in re.findall(r"(?<![A-Z])(BS|CS)(?=[_-]?\d|[_-])", f) or "BUREAU" in f:
        return "Bureau syndical"
    if "DECISIONS_DU_PRES" in f or "DECISION_DU_PRES" in f:
        return "Président"
    if re.search(r"(?<![A-Z])CS", f) or "CONSEIL" in f or re.match(r"^\d{6}_OJ", fname) or "PV_DU" in f:
        return "Conseil syndical"
    t = norm(text[:3000])
    if "bureau syndical" in t and "conseil syndical" not in t[:400]:
        return "Bureau syndical"
    return "Conseil syndical"


TYPES = [
    ("Dérogation (L.142-5)", r"derog|l142 5|l 142 5|ouverture a l urbanisation"),
    ("Zone d'aménagement différé", r"\bzad\b|zone d amenagement differe"),
    ("Patrimoine (PSMV, SPR)", r"\bpsmv\b|plan de sauvegarde|\bavap\b|site patrimonial remarquable"),
    ("PLUi", r"\bplui\b"),
    ("PLU", r"\bplu\b|plan local d urbanisme"),
    ("Carte communale", r"carte communale|\bcc elaboration"),
    ("Règlement local de publicité", r"\brlp\b|reglement local de publicite"),
    ("Commerce (CDAC)", r"\bcdac\b|amenagement commercial"),
    ("Documents cadres (SRADDET, SAGE, PCAET…)", r"sraddet|\bsage\b|pcaet|schema regional|carrieres|plh\b|programme local de l habitat|ppri|pprn|parc naturel"),
    ("SCoT (procédure)", r"approbation du scot|arret du projet|evolution du scot|projet d amenagement strategique|\bpas\b|bilan de la concertation|enquete publique"),
    ("Budget et finances", r"budget|compte administratif|compte de gestion|orientations budgetaires|affectation des resultats|\bdob\b|\brob\b"),
    ("Administration et élus", r"election|indemnit|reglement interieur|delegation|composition|installation|representation|cao\b|personnel|effectifs|assurance"),
    ("Marchés et études", r"marche|consultation pour|convention|etude|audap|prestat"),
]


def type_of(text):
    t = norm(text)
    if re.match(r"administration generale|election|indemnit|modification du nombre de vp", t):
        return "Administration et élus"
    for lab, rx in TYPES:
        if re.search(rx, t):
            return lab
    return "Autre"


def avis_of(text):
    t = norm(text)
    # formule de décision explicite (« ➔ Émet un avis favorable… ») : elle prime sur le reste du texte
    m = re.search(r"emet un avis (favorable|defavorable|positif|negatif)([^.]{0,80})", t)
    if m:
        if m.group(1) in ("defavorable", "negatif"):
            return "défavorable"
        return "favorable avec réserves" if re.search(r"reserve|recommandation|observation", m.group(2)) else "favorable"
    if re.search(r"avis defavorable|emet un avis negatif|s oppose", t):
        return "défavorable"
    if re.search(r"favorable (?:sous|assorti|avec) (?:reserve|des reserve|recommandation|observation)|sous reserve", t) and "favorable" in t:
        return "favorable avec réserves"
    if re.search(r"avis favorable|emet un avis positif|accorde la derogation|ne s oppose pas|donne son accord", t):
        return "favorable"
    if re.search(r"prend acte|a pris acte", t):
        return "prend acte"
    if re.search(r"approuve|adopte|a approuve|valide", t):
        return "approuvé"
    return "non déterminé"


def objet_of(text, fname):
    t = re.sub(r"\s+", " ", text)
    t = re.sub(r"(L)\.(\d)", r"\1 \2", t)  # « L.142-5 » ne doit pas couper la phrase
    for rx in (r"OJ\s*(?:n°|N°)\s*\d+\s*[–-]\s*(.{10,260}?)(?: Rapporteur| Le Syndicat| Le Bureau| Vu |\.)", r"Objet\s*:\s*(.{10,260}?)(?: Le Syndicat| Le Bureau| Vu |\.)",
               r"D[ée]cision\s*n°\s*[\d-]+\s*[–-]\s*(.{10,260}?)(?: Le Syndicat| Le Bureau| Vu |\.)"):
        m = re.search(rx, t)
        if m:
            return m.group(1).strip(" –-")[:220]
    base = re.sub(r"^\d{6}_", "", re.sub(r"\.txt$", "", fname))
    base = re.sub(r"^(?:CS|BS)?\d{8}_?|^OJ\s?\d+[_ -]*|[_-]tampon$", "", base)
    return re.sub(r"[_-]+", " ", base)[:160]


def clean_extract(text, n=420):
    t = re.sub(r"\s+", " ", text)
    m = re.search(r"(?:EMET|ÉMET|DONNE|ACCORDE|APPROUVE|PREND ACTE|➔|EST FAVORABLE|SOUHAITE)[^.]{20,%d}" % n, t, re.I)
    return (m.group(0) if m else t[:n]).strip()[:n]


items = []
seen = set()
sources = [(ARCH, f) for f in sorted(os.listdir(ARCH)) if f.endswith(".txt")] + [(D26, f) for f in sorted(os.listdir(D26)) if f.endswith(".txt")]
for d, f in sources:
    stem = f[:-4]
    base_key = re.sub(r"^\d{6}_", "", stem)
    if base_key in seen:
        continue  # même document présent dans les deux dossiers
    seen.add(base_key)
    text = open(os.path.join(d, f), encoding="utf-8", errors="replace").read()
    if len(text.split()) < 60:
        continue  # scan sans texte : ignoré (signalé dans les chiffres)
    url = url_of.get(stem) or url_of.get(base_key) or ""
    date = seance_date(f, text)
    inst = instance(f, text)
    # comptes rendus groupés : une entrée par décision
    flat = re.sub(r"\s+", " ", text)
    parts = re.split(r"(?=(?:BUREAU DU \d{1,2} [A-ZÉÛ]+ 20\d{2} ?: ?)?D[ée]cision n°\s*20\d{2}-\d+)", flat) if re.search(r"compte[ _-]rendu|cr[ _-]decision", norm(f)) else [flat]
    for p in parts:
        if len(p) < 120:
            continue
        m = re.search(r"D[ée]cision n°\s*(20\d{2}-\d+)", p)
        dnum = m.group(1) if m else ""
        md = re.search(r"BUREAU DU (\d{1,2}) ([A-ZÉÛa-zéû]+) (20\d{2})", p)
        dd = date
        if md and norm(md.group(2)) in MOIS:
            dd = f"{md.group(3)}-{MOIS[norm(md.group(2))]:02d}-{int(md.group(1)):02d}"
        objet = objet_of(p, f) if len(parts) == 1 else re.split(r" Le Syndicat| Le Bureau| Ce projet| Il s.agit", re.sub(r"^.*?D[ée]cision n°\s*[\d-]+\s*[–-]\s*", "", re.sub(r"(L)\.(\d)", r"\1 \2", p)))[0][:220]
        head = objet + " " + base_key.replace("_", " ")
        typ = type_of(head + " " + p[:800])
        is_doc = bool(re.match(r"^(?:\d{6}_)?(?:\d+(?:\.\d+)*\._|Annexe|DossierdePresse|Livret|livret|Rapport|PAS|DOO)", f)) and "Decision" not in f
        # le lieu de séance (« réuni à Itxassou (salle…) ») n'est pas la commune concernée : on l'enlève
        body = re.sub(r"r[ée]uni[^.]{0,40}? [àa] [^(.]{2,40}\(", " ", p[:1500])
        comms = [] if typ == "PLUi" else (communes_from_filename(f) if len(parts) == 1 else []) or find_communes(objet)
        if not comms and typ in ("Dérogation (L.142-5)", "Zone d'aménagement différé", "PLU", "Carte communale", "Règlement local de publicité", "Commerce (CDAC)"):
            comms = find_communes(body)
        items.append({
            "id": f"{base_key}#{dnum}" if dnum else base_key,
            "date": dd, "annee": (dd or "")[:4] or None, "instance": inst, "decision": dnum,
            "objet": objet.strip(), "type": "Document du SCoT" if is_doc else typ, "avis": "—" if is_doc else avis_of(p),
            "communes": [c for c, _ in comms][:6], "communes_noms": [n for _, n in comms][:6],
            "extrait": clean_extract(p), "url": url, "fichier": f,
        })

items.sort(key=lambda x: (x["date"] or "0000", x["id"]), reverse=True)
json.dump(items, open(os.path.join(ROOT, "data", "deliberations.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(f"{len(items)} décisions ; avec date {sum(1 for i in items if i['date'])} ; avec commune {sum(1 for i in items if i['communes'])} ; avec lien {sum(1 for i in items if i['url'])}")
print("par année :", dict(sorted(Counter(i["annee"] or "?" for i in items).items())))
print("par instance :", dict(Counter(i["instance"] for i in items)))
print("par type :", Counter(i["type"] for i in items).most_common())
print("par avis :", Counter(i["avis"] for i in items).most_common())
