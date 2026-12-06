# SCoT map for elected officials (Pays Basque & Seignanx)

**Live demo: https://bertrandxipi.github.io/scot-pays-basque-map/** (add `?intro=0` to skip the intro flight)

![Map of the 166 municipalities coloured by number of opinions issued by the syndicate](docs/preview.png)

An **unofficial demonstrator** built from public open data: a map of the 166 municipalities covered by the
SCoT (regional planning scheme) of the Pays Basque & Seignanx, designed for the elected officials who sit on
the planning syndicate. It is not a document of the Syndicat mixte and is not affiliated with it; the approved
planning documents remain the only reference.

## What it does

- **Territory tab**: choose an indicator and the map colours every municipality (opinions issued by the
  syndicate, housing permits per 1,000 inhabitants, social housing and SRU law status, median income and
  poverty, median price per m2 from DVF, purchase effort, vacant and second homes, land take 2011-2025,
  population change). Ranked list, hover value, municipality sheet on click.
- **Deliberations tab**: 366 deliberations, decisions and opinions published as PDFs by the syndicate
  (2017 to 2026), indexed automatically (date, body, municipality, direction of the opinion). The PDF stays authoritative.
- **The SCoT tab**: the planning document in force and its parts (Géoportail de l'urbanisme API), perimeter,
  timeline of changes.
- **My municipality**: planning document in force (PLUi, PLU, carte communale or none), zoning under the click
  (API Carto IGN), risks (Géorisques), key figures.
- **Layers**: IGN plan or aerial basemap, 3D relief, flood and coastal submersion hazard, built-up soils,
  hedgerows, brownfields (Cartofriches), members of the syndicate's board on the map (names, roles and photos
  as published on the syndicate's own public "trombinoscope" page; photos are linked, not copied).
- Light and dark themes, mobile layout.

## Technically notable

- No build step: `index.html` + vanilla JS, MapLibre GL, Turf and d3 vendored in `assets/`.
- Every dataset is rebuilt by a script in `scripts/` from its official source (geo.api.gouv.fr, Sitadel,
  SRU inventory, INSEE Filosofi and RPLS, DVF, LOVAC, DGFiP REI, Cerema land files, Géorisques GASPAR,
  Géoportail de l'urbanisme), with secondary statistical secrecy respected ("not published" rather than guessed).
- Deliberation PDFs are parsed into a searchable index (`scripts/deliberations.py`).
- Checks: `scripts/check_elus_data.py`, `scripts/check_scot.py`, `scripts/check_fiches.py`, plus headless
  Chromium captures with console-error and load-time checks (`scripts/capture_elus.cjs`).

## Run

```bash
python3 scripts/serve.py      # http://127.0.0.1:8765/   (PORT=... to change)
```
URL options: `?intro=0`, `?theme=dark`, `?basemap=ortho`. An internet connection is needed for basemaps,
relief and hazard layers.

## Data and licences

All sources, vintages and what is approximated are listed in [`data/SOURCES.md`](data/SOURCES.md) and
[`data/SOURCES_ELUS.md`](data/SOURCES_ELUS.md). Mostly Licence Ouverte / Etalab 2.0 (IGN, INSEE, DGFiP,
Cerema, Géorisques, ministries) and ODbL (OpenStreetMap via OpenFreeMap). No API key is used.
Code: MIT.

## Human x AI

Bertrand chose the audience (elected officials rather than technicians), the indicators worth showing and
the rule "public data only, sources on screen, nothing presented as official". Claude Code agents wrote the
data scripts, the map application and the automated checks, one commit per working step.
