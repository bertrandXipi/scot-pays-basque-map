"""Contrôle des données de la carte des élus (critères E1-E4 de progress_elus.json). Code de sortie 1 si un critère échoue.
Usage : python3 -I scripts/check_elus_data.py"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
I = json.load(open(os.path.join(ROOT, "data", "communes_index.json"), encoding="utf-8"))
n = len(I)
res = []


def check(cid, label, ok, info):
    res.append(ok)
    print(("OK  " if ok else "KO  ") + cid, label, "—", info)


du = sum(1 for c in I if c.get("du_type"))
dated = sum(1 for c in I if c.get("du_type") in ("PLU", "PLUi", "CC") and c.get("du_approbation"))
check("E1", "document d'urbanisme", du == n and du >= 150, f"{du}/{n} renseignées, {dated} avec date d'approbation ; procédures en cours : NON VÉRIFIÉ (non publiées par l'API)")
sit = sum(1 for c in I if c.get("log_aut_an") and all(str(y) in c["log_aut_an"] for y in range(2018, 2026)))
check("E2", "Sitadel 2018-2025", sit >= 150, f"{sit}/{n}")
sru = [c for c in I if c.get("sru")]
sru_ok = all(c["sru"].get("taux") is not None and c["sru"].get("cible") is not None for c in sru)
rpls = sum(1 for c in I if c.get("lls_rpls") is not None)
check("E3", "SRU + RPLS", len(sru) > 0 and sru_ok, f"{len(sru)} communes SRU (taux et objectif présents : {sru_ok}) ; RPLS diffusé pour {rpls} communes")
filo = sum(1 for c in I if c.get("niveau_vie_median"))
check("E4", "Filosofi", filo >= 140, f"{filo}/{n} ; {n - filo} en secret statistique (signalé dans la fiche)")
sys.exit(0 if all(res) else 1)
