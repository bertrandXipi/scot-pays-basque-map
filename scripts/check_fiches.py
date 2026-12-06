"""Contrôle des fiches SFN (critère D4 de la Definition of Done) et des secteurs de démonstration.

Vérifie : ≥ 15 fiches, champs obligatoires, enjeux/contextes connus, au moins une source avec URL,
coût renseigné, identifiants uniques ; secteurs : solutions existantes, codes INSEE présents dans l'index.
Usage : python3 -I scripts/check_fiches.py
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, "data")
F = json.load(open(os.path.join(D, "fiches.json"), encoding="utf-8"))
E = json.load(open(os.path.join(D, "enjeux.json"), encoding="utf-8"))
S = json.load(open(os.path.join(D, "secteurs.json"), encoding="utf-8"))
IDX = {c["code"]: c["nom"] for c in json.load(open(os.path.join(D, "communes_index.json"), encoding="utf-8"))}
REQ = ["id", "nom", "famille", "resume", "enjeux", "contextes", "benefices", "conditions", "acteurs", "cout", "delai", "exemple", "scot", "sources"]
errs = []
ids = set()
for f in F["fiches"]:
    for k in REQ:
        if k not in f or not f[k]:
            errs.append(f"{f.get('id')}: champ manquant {k}")
    if f["id"] in ids:
        errs.append(f"doublon {f['id']}")
    ids.add(f["id"])
    for e in f["enjeux"]:
        if e not in E["enjeux"]:
            errs.append(f"{f['id']}: enjeu inconnu {e}")
    for c in f["contextes"]:
        if c not in E["contextes"]:
            errs.append(f"{f['id']}: contexte inconnu {c}")
    if not any(s.get("url", "").startswith("http") for s in f["sources"]):
        errs.append(f"{f['id']}: aucune source avec URL")
    if not f["cout"].get("fourchette"):
        errs.append(f"{f['id']}: coût sans fourchette")
    if not f["scot"].get("ref") or not f["scot"].get("plui"):
        errs.append(f"{f['id']}: référence SCoT/PLUi incomplète")
if len(F["fiches"]) < 15:
    errs.append(f"seulement {len(F['fiches'])} fiches (< 15)")
if "valid" not in F.get("avertissement", "").lower():
    errs.append("avertissement 'à valider' absent")
for s in S:
    for sol in s["solutions"]:
        if sol not in ids:
            errs.append(f"secteur {s['id']}: solution inconnue {sol}")
    for c in s["communes"]:
        if c not in IDX:
            errs.append(f"secteur {s['id']}: code INSEE inconnu {c}")
    for e in s["enjeux"]:
        if e not in E["enjeux"]:
            errs.append(f"secteur {s['id']}: enjeu inconnu {e}")
print(f"{len(F['fiches'])} fiches, {len(S)} secteurs, {len(errs)} erreur(s)")
for e in errs:
    print(" -", e)
sys.exit(1 if errs else 0)
