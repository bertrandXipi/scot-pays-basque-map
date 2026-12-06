"""Élus du Syndicat mixte (trombinoscope de scot-pbs.fr) → data/elus.json, rattachés à leur commune.

La page https://www.scot-pbs.fr/le-trombinoscot/ contient un tableau JavaScript « const GROUPS=[…] » : on le lit comme
une donnée (sans l'exécuter), puis on reconnaît la commune dans « Maire de Pagolle », « Élu d'Anglet »…
Usage : python3 -I scripts/trombi.py <page_trombinoscot.html>
"""
import difflib
import json
import os
import re
import sys
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://www.scot-pbs.fr/wp-content/uploads/trombi/"
src = open(sys.argv[1], encoding="utf-8", errors="replace").read()
i = src.find("const GROUPS=")
j = src.find("];", i)
assert i > 0 and j > i, "tableau GROUPS introuvable"
js = src[i + len("const GROUPS="): j + 1]


def js_to_json(s):
    """Littéral JS (clés nues, chaînes '…' ou "…", true/false) → JSON."""
    out, k = [], 0
    while k < len(s):
        ch = s[k]
        if ch in "'\"":
            q, k, buf = ch, k + 1, []
            while s[k] != q:
                if s[k] == "\\":
                    buf.append(s[k + 1]); k += 2; continue
                buf.append(s[k]); k += 1
            out.append(json.dumps("".join(buf), ensure_ascii=False)); k += 1
        elif ch.isalpha() or ch == "_":
            m = re.match(r"[A-Za-z_]\w*", s[k:])
            w = m.group(0)
            out.append(w if w in ("true", "false", "null") else json.dumps(w)); k += len(w)
        else:
            out.append(ch); k += 1
    return "".join(out)


groups = json.loads(js_to_json(js))


def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


idx = json.load(open(os.path.join(ROOT, "data", "communes_index.json"), encoding="utf-8"))
by_norm = {norm(c["nom"]): c for c in idx}
elus, sans, coquilles = [], [], []
for g in groups:
    for m in g["members"]:
        txt = m.get("commune", "")
        name = re.sub(r"^(?:maire|maire deleguee?|elue?|adjointe? au maire|conseill[eè]re? municipale?)\s+(?:de la |de l |du |des |de |d |a )?", "", norm(txt))
        c = by_norm.get(name)
        if not c:  # « Élu de Saint-Jean-de-Luz, adjoint … » : plus long nom de commune contenu dans le texte
            cands = [k for k in by_norm if re.search(r"\b" + re.escape(k) + r"\b", norm(txt))]
            c = by_norm[max(cands, key=len)] if cands else None
        if not c:  # coquille sur la page (« Ordiap » pour Ordiarp) : nom le plus proche, signalé
            near = difflib.get_close_matches(name, list(by_norm), n=1, cutoff=0.85)
            if near:
                c = by_norm[near[0]]
                coquilles.append(f'{m["prenom"]} {m["nom"]} : « {txt} » → {c["nom"]}')
        photo = m.get("photo")
        e = {"groupe": g["label"], "role": m.get("role", ""), "civ": m.get("civ", ""), "prenom": m["prenom"], "nom": m["nom"],
             "fonction": txt, "mandat": m.get("mandat", ""), "code": c["code"] if c else None, "commune": c["nom"] if c else None,
             "photo": (photo if photo.startswith("http") else BASE + photo + ".jpg") if photo else None}
        elus.append(e)
        if not c:
            sans.append(f'{m["prenom"]} {m["nom"]} — {txt}')
json.dump(elus, open(os.path.join(ROOT, "data", "elus.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print(f"{len(elus)} élus ; {sum(1 for e in elus if e['code'])} rattachés à une commune ; {len({e['code'] for e in elus if e['code']})} communes")
for g in groups:
    print(f"  {g['label']} : {len(g['members'])}")
for x in coquilles:
    print("  coquille corrigée :", x)
for x in sans:
    print("  sans commune :", x)
