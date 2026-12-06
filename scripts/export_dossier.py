"""Exporte, depuis data/fiches.json et data/enjeux.json, les pièces 02 (grille de choix) et 04 (catalogue de fiches)
du dossier d'offre. Ainsi la maquette et les documents disent toujours la même chose.
Usage : python3 -I scripts/export_dossier.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "dossier-offre")
F = json.load(open(os.path.join(ROOT, "data", "fiches.json"), encoding="utf-8"))
E = json.load(open(os.path.join(ROOT, "data", "enjeux.json"), encoding="utf-8"))
EN, CX = E["enjeux"], E["contextes"]
fiches = F["fiches"]
DOTS = {0: "", 1: "●", 2: "●●", 3: "●●●"}

# ---------- 02 : méthode et grille
L = ["# 02 — Méthode de choix des solutions fondées sur la nature (premier jet)", "",
     "> Proposition de méthode à valider par l'écologue. Elle s'appuie sur les cadres publiés : définition et standard de l'UICN,",
     "> parcours du Life intégré ARTISAN (Office français de la biodiversité), guide « Renaturer » de la Fédération des SCoT (2024),",
     "> ressources du Cerema et du centre de ressources Génie écologique.", "",
     "## Principe", "",
     "Pour un **secteur** donné, on part de ses **enjeux** (vulnérabilités constatées) et de son **contexte** (urbain, périurbain, littoral,",
     "rural, montagne), puis on classe les solutions selon :", "",
     "1. **Pertinence** : efficacité attendue de la solution sur chaque enjeu (0 à 3, colonne « enjeux » des fiches).",
     "2. **Adaptation au contexte** : la solution est-elle praticable dans ce type d'espace (foncier, usages, réglementation) ?",
     "3. **Faisabilité** : coût, délai, maîtrise foncière, acteurs à mobiliser, entretien.",
     "4. **Co-bénéfices** : biodiversité, carbone, cadre de vie, santé, paysage.", "",
     "Score de pertinence d'une solution pour un secteur = Σ (pertinence pour l'enjeu × poids de l'enjeu dans le secteur), réduit de 40 %",
     "si la solution n'est pas adaptée au contexte. C'est la règle appliquée dans le comparateur de la maquette.", "",
     "## Grille solutions × enjeux (pertinence 1 à 3)", "",
     "| Solution | " + " | ".join(v["court"] for v in EN.values()) + " | Contextes |",
     "|---|" + "---|" * len(EN) + "---|"]
for f in fiches:
    L.append(f"| {f['nom']} | " + " | ".join(DOTS[f['enjeux'].get(k, 0)] for k in EN) + " | " + ", ".join(CX[c]["label"] for c in f["contextes"]) + " |")
L += ["", "## Critères de faisabilité à renseigner par site", "",
      "| Critère | Question | Source |", "|---|---|---|",
      "| Foncier | Qui maîtrise le terrain ? Acquisition, convention, servitude ? | cadastre, EPF, communes |",
      "| Hydrologie | La solution change-t-elle les écoulements à l'aval ? Étude hydraulique nécessaire ? | syndicats de rivière, GEMAPI |",
      "| Sols | Perméabilité, pollution, argiles ? | études de sol, BASIAS/BASOL |",
      "| Réglementation | Loi sur l'eau, Natura 2000, loi Littoral, sites classés ? | DDTM, DREAL |",
      "| Usages | Agriculture, loisirs, stationnement, accès ? | communes, chambre d'agriculture |",
      "| Coûts | Investissement, entretien, aides mobilisables (Agence de l'eau, Fonds vert, Région) | fiches, retours d'expérience |",
      "| Suivi | Quels indicateurs pour mesurer le résultat ? | observatoire du SCoT (action 1.2) |", "",
      "## Ce qui reste à faire avec l'écologue", "",
      "- Valider ou corriger les pertinences de la grille (expertise et retours d'expérience).",
      "- Ajouter les critères écologiques fins (continuités de la trame verte et bleue, zones humides, espèces).",
      "- Calibrer les poids des enjeux avec le syndicat (comité technique).", ""]
open(os.path.join(OUT, "02-methode-choix-sfn.md"), "w", encoding="utf-8").write("\n".join(L))

# ---------- 04 : catalogue
L = ["# 04 — Catalogue des fiches solutions (premier jet)", "", f"> {F['avertissement']}", "",
     f"{len(fiches)} fiches. Les mêmes fiches alimentent la maquette (onglet « Solutions »).", ""]
for f in fiches:
    L += [f"## {f['nom']}", f"*{f['famille']}* — contextes : {', '.join(CX[c]['label'] for c in f['contextes'])}", "", f["resume"], "",
          "**Enjeux traités** : " + ", ".join(f"{EN[k]['court']} ({'●' * v})" for k, v in sorted(f["enjeux"].items(), key=lambda x: -x[1])), "",
          "**Bénéfices attendus**", *[f"- {b}" for b in f["benefices"]], "",
          "**Conditions de mise en œuvre**", *[f"- {b}" for b in f["conditions"]], "",
          "**Acteurs à mobiliser**", *[f"- {b}" for b in f["acteurs"]], "",
          f"**Ordre de grandeur** : {f['cout']['fourchette']} ({f['cout']['note']}) — délai : {f['delai']}", "",
          f"**Dans le SCoT** : {f['scot']['ref']}", "", f"**Dans les PLUi** : {f['scot']['plui']}", "",
          f"**Exemple** : {f['exemple']['lieu']}", "",
          "**Sources** : " + " ; ".join(f"[{s['titre']}]({s['url']})" for s in f["sources"]), "", "---", ""]
open(os.path.join(OUT, "04-catalogue-fiches.md"), "w", encoding="utf-8").write("\n".join(L))
print(f"02 et 04 écrits ({len(fiches)} fiches)")
