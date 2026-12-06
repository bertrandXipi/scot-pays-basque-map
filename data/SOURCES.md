# Sources de données du démonstrateur

Toutes les données sont publiques et ouvertes ; aucune clé API. Date de collecte : 16/10/2026.

| Couche / donnée | Source | Accès | Licence | Remarques |
|---|---|---|---|---|
| Fond de carte « Plan IGN gris » | IGN Géoplateforme, tuiles vectorielles PLAN.IGN | https://data.geopf.fr/annexes/ressources/vectorTiles/styles/PLAN.IGN/gris.json | Licence ouverte Etalab | Thème clair ; bâtiments extrudés depuis la couche `bati_surf` (hauteur 9 m par défaut si absente) |
| Fond de carte sombre | OpenFreeMap « dark » (données OpenStreetMap, schéma OpenMapTiles) | https://tiles.openfreemap.org/styles/dark | ODbL (OSM) | Thème sombre uniquement |
| Photo aérienne | IGN, ORTHOIMAGERY.ORTHOPHOTOS (WMTS) | https://data.geopf.fr/wmts | Licence ouverte Etalab | Mode « photo » |
| Relief 3D et ombrage | Terrain Tiles (Mapzen / AWS Open Data), encodage Terrarium | https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png | Données SRTM, EU-DEM, etc. | Exagération ×1,5 pour la lisibilité |
| Communes (166) et EPCI (2) | geo.api.gouv.fr (Admin Express COG, IGN/INSEE) | https://geo.api.gouv.fr/epcis/200067106/communes · /244000659 | Licence ouverte | Coordonnées arrondies à 5 décimales ; population INSEE |
| Débordement de cours d'eau (TRI, crue centennale) | Géorisques / BRGM, WMS `ALEA_SYNT_01_02MOY` | https://mapsref.brgm.fr/wxs/georisques/risques | Licence ouverte | Ne couvre que le TRI « Côtier basque » ; recoloré (hue) dans l'application |
| Submersion marine (TRI, centennale + changement climatique) | Géorisques / BRGM, WMS `ALEA_SYNT_03_03MCC` | idem | Licence ouverte | idem |
| Sols bâtis et imperméabilisés | IGN, OCS GE 2021-2023, WMTS `OCSGE.CONSTRUCTION.2021-2023` | https://data.geopf.fr/wmts | Licence ouverte | Proxy d'imperméabilisation et de surchauffe ; recoloré |
| Haies | IGN, BD Haie v1 2020, WMTS `IGNF_BD-HAIE-V1_2020` | https://data.geopf.fr/wmts | Licence ouverte | Visible à partir du zoom 10 |
| Communes exposées au recul du trait de côte | Liste nationale (décrets 2022-2026), API DGALN | https://api-aln.datahub.din.developpement-durable.gouv.fr/ref_aln/trait_de_cote/communes | Licence ouverte | 7 communes du SCoT : Anglet, Biarritz, Bidart, Ciboure, Guéthary, Saint-Jean-de-Luz, Ondres |
| Risques par commune (DDRM), arrêtés CatNat, PPRN, atlas des zones inondables | Géorisques, base GASPAR (export du 05/10/2026) | https://files.georisques.fr/GASPAR/gaspar.zip | Licence ouverte | 2 038 arrêtés CatNat sur le périmètre ; familles regroupées par mots-clés (inondation, submersion/vagues, sécheresse, mouvement de terrain, tempête) |
| Loi Littoral, loi Montagne, typologie de densité, consommation d'espaces 2011-2025 | Cerema, « Consommation d'espaces naturels, agricoles et forestiers du 1er janvier 2011 au 1er janvier 2025 » (fichiers fonciers), par commune | https://www.data.gouv.fr/ (jeu Cerema, CSV conso-com) | Licence ouverte | 12 communes loi Littoral, 61 loi Montagne (conforme au dossier de presse du SCoT) ; 2 229 ha consommés 2011-2025 sur le SCoT |
| Altitude par commune | Tuiles Terrarium (z=11) au centroïde de la commune | idem relief | — | Information d'appoint seulement (le contexte « montagne » vient du classement officiel) |
| Friches (81 sites) | Cerema, « Sites référencés dans Cartofriches » (export du 07/10/2026) | https://www.data.gouv.fr/ (jeu Cartofriches, CSV friches-standard) | Licence ouverte | Croisées par point avec le TRI (Géorisques, GetFeatureInfo) : 41 dans le périmètre TRI, 7 en débordement centennal, 5 en submersion centennale avec changement climatique |
| Indice de priorité SFN | Calcul de la maquette (`scripts/diagnostic.py`) à partir de GASPAR, Cerema, listes nationales | — | — | **Proposition de méthode** : poids à valider avec l'écologue et le syndicat |
| Fiches SFN (20) | Rédaction de maquette à partir de Cerema, OFB/UICN, ADEME, Afac-Agroforesteries, Plante & Cité, Conservatoire du littoral, Observatoire de la côte NA, pôles-relais | liens dans chaque fiche | — | **À valider par un écologue.** Les coûts sont des ordres de grandeur indicatifs |
| Références SCoT (PAS, DOO, programme d'actions) | SCoT Pays Basque & Seignanx approuvé le 11/12/2025, ré-approuvé le 08/10/2026 | https://www.scot-pbs.fr/le-scot-approuve/ | — | Renvois aux parties du DOO et aux actions 1.1, 2.2, 2.3, 2.4, 2.5, 2.11 |

## Ce qui est simulé ou approché
- **Contexte de chaque commune** (urbain, périurbain, littoral, rural, montagne) : déduit des classements officiels (loi Littoral, loi Montagne) et de la grille de densité INSEE fournis par le Cerema. Ce n'est pas l'armature urbaine du SCoT (pôles, bourgs), qui reste à intégrer.
- **Enjeux par commune** : pondération simple (0 à 3) à partir des risques DDRM, des arrêtés CatNat, des PPRN et de la liste trait de côte. Règles dans `assets/app.js`, fonction `expositions()`.
- **Classement des solutions** : produit de la pertinence déclarée dans la fiche par le poids de l'enjeu, pondéré par le contexte. Ce n'est pas une évaluation multicritère validée.
- **Îlots de chaleur** : aucune donnée locale ouverte identifiée ; la couche « sols bâtis » sert de proxy.

## Non intégré (données non ouvertes ou non trouvées)
- Trame verte et bleue du SCoT (modélisation TerrOïko / CEN 2024) : à fournir par le syndicat.
- Zones humides inventoriées (SAGE, CEN) : à demander aux structures locales.
- Indicateur national de l'érosion côtière (Cerema) : téléchargement Géolittoral indisponible le 16/10/2026 (« Application fermée »).
