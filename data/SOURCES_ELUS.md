# Sources — carte des élus (branche carte-elus)

| Donnée | Source | Millésime | Remarques |
|---|---|---|---|
| Communes, EPCI | geo.api.gouv.fr (IGN Admin Express) | 2026 | 166 communes (CAPB 158 + Seignanx 8) |
| Élus du Syndicat mixte | Trombinoscope https://www.scot-pbs.fr/le-trombinoscot/ | octobre 2026 | 66 titulaires (exécutif 3, Bureau 21, Conseil 42) ; deux coquilles de la page corrigées (« Ordiap », « Saint-Martin-d'Arberou ») ; photos servies par scot-pbs.fr |
| Document d'urbanisme en vigueur | Géoportail de l'urbanisme (API document) + API Carto IGN (PLUi de secteur de la CAPB) | 16/10/2026 | PLUi 63, PLU 39, carte communale 15, aucun document publié 49 (RNU ou document non numérisé) ; PLUi du Seignanx approuvé le 25/06/2026 rattaché aux 8 communes |
| Logements autorisés / commencés | SDES, Sitadel, séries annuelles communales (données non estimées) | 2013-2025 (millésime 09/2026) | Indicateur : autorisés 2021-2025 par an pour 1 000 habitants |
| Logements sociaux, loi SRU | Ministère du Logement, « Communes et inventaire SRU » | inventaire au 01/01/2025, publié 08/2026 | 18 communes soumises ; taux, objectif, déficit, carence, prélèvement |
| Parc social (hors SRU) | INSEE, RPLS au 1er janvier 2024 (fichier communal) | 2024 | Diffusé pour les communes à IRIS seulement : petites communes « non diffusé » |
| Niveau de vie, pauvreté | INSEE, Filosofi 2021 | 2021 (pas d'édition 2022 : suppression de la taxe d'habitation) | 152 communes ; pauvreté publiée au-delà de 1 000 ménages |
| Effort d'achat | Calcul | — | Prix médian DVF (maisons, à défaut appartements) × 70 m² ÷ niveau de vie médian |
| Prix médians au m² | DVF géolocalisées, DGFiP / Etalab | ventes 2022-2025 | Ventes d'un seul logement, ≥ 9 m², 300-30 000 €/m² ; médiane 2024-2025 si ≥ 5 ventes |
| Logements vacants | LOVAC, ministère du Logement | 2026 | Parc privé ; secret statistique sous 11 logements |
| Résidences secondaires | INSEE, base communale logement | RP 2021 | |
| Majoration THRS | DGFiP, REI | 2025 | Taux voté par la commune |
| Consommation d'espaces | Cerema, fichiers fonciers | 2011-2025 | Base du suivi ZAN |
| Population | INSEE (via Cerema) | 2011, 2022 | |
| Risques | Géorisques (GASPAR, TRI), liste nationale trait de côte | 2026 | |
| Friches | Cerema, Cartofriches | 07/10/2026 | |
| Délibérations, décisions, avis | PDF publiés sur scot-pbs.fr | 2017 → 08/10/2026 | Index automatique : date, instance, commune et sens de l'avis extraits du texte ; le PDF fait foi |

Reconstruire : `scripts/donnees_elus.py`, `scripts/deliberations.py`, `scripts/trombi.py <page.html>`.
Contrôler : `PORT=8096 python3 scripts/serve.py &` puis `node scripts/capture_elus.cjs` (Chromium headless).

## Le SCoT en vigueur (onglet « Le SCoT »)
- Document et pièces : Géoportail de l'urbanisme, document `344b800b319042f8c1dc811b11c5c973` (partition `scot_256404278`), publié le 15/10/2026 — API `/api/document/<id>/details` et `/files`. Script : `scripts/scot_gpu.py`.
- Périmètre : Géoplateforme IGN, WFS `wfs_scot:scot`.
- Frise : dates lues dans les noms des pièces ; suspension partielle du 13/02/2026 et évolutions lues dans la délibération du 08/10/2026 (OJ n°9).

## Zonage des PLU
- Images : Géoplateforme IGN, WMS `zone_secteur` (Géoportail de l'urbanisme).
- Zone sous le clic : API Carto IGN `gpu/zone-urba` ; règlement : fichier du document sur le Géoportail.
