/* Carte du SCoT Pays Basque & Seignanx — version « élus ». Maquette : MapLibre GL + données publiques.
   Même moteur que le démonstrateur SFN (branche main) ; ici : indicateurs par commune, délibérations et avis du syndicat, fiche commune.
   Tout l'état vit dans S ; window.demo expose une API pour les tests (scripts/capture_elus.cjs). */

const Q = new URLSearchParams(location.search);
const INTRO = Q.get("intro") !== "0";
const STYLE_LIGHT = "data/style-plan-ign-gris.json";   // copie de PLAN.IGN « gris » (IGN Géoplateforme), mer et fond recolorés
const STYLE_DARK = "data/style-openfreemap-dark.json"; // copie d'OpenFreeMap « dark »
const DEM_TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const WMTS = (layer, fmt) => `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=${encodeURIComponent(fmt)}`;
const WMS = (layer) => `https://mapsref.brgm.fr/wxs/georisques/risques?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layer}&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=512&HEIGHT=512&FORMAT=image/png&TRANSPARENT=true`;
const HOME = { center: [-1.2, 43.29], zoom: 8.95, pitch: 0, bearing: 0 };

/* Indicateurs par commune (aplat de couleur, un à la fois) */
const RAMP_SEQ = ["#e6f3f4", "#b3dadd", "#6fb8bf", "#2c8f9a", "#0b5d68"];
const RAMP_HOT = ["#fff1d6", "#fdc98a", "#f59a52", "#d9582b", "#8f2414"];
const RAMP_DIV = ["#b2182b", "#ef8a62", "#f7f7f7", "#67a9cf", "#2166ac"];
const INDIC = {
  avis: { group: "Le syndicat", label: "Avis et décisions du syndicat concernant la commune", short: "Avis du syndicat", unit: "", ramp: RAMP_SEQ, breaks: [2, 3, 5, 8],
    src: "Délibérations et décisions publiées sur scot-pbs.fr (2017 → 2026), classement automatique", get: (c) => c.n_avis || null },
  du: { group: "Urbanisme et foncier", label: "Document d'urbanisme en vigueur", short: "Document d'urbanisme", unit: "",
    cats: { PLUi: ["#008094", "PLUi"], PLU: ["#7cc4cb", "PLU communal"], CC: ["#f59a52", "Carte communale"], aucun: ["#d6d3d1", "Aucun document publié (RNU)"] },
    src: "Géoportail de l'urbanisme (documents « en vigueur », octobre 2026)", get: (c) => c.du_type },
  constr: { group: "Urbanisme et foncier", label: "Logements autorisés par an pour 1 000 habitants (2021-2025)", short: "Construction", unit: " ‰", ramp: RAMP_HOT,
    src: "SDES, Sitadel — logements autorisés, données non estimées", get: (c) => c.log_aut_5ans_1000hab },
  conso: { group: "Urbanisme et foncier", label: "Espaces naturels, agricoles et forestiers consommés 2011-2025 (ha)", short: "Consommation d'espaces", unit: " ha", ramp: RAMP_HOT,
    src: "Cerema, fichiers fonciers — suivi de la consommation d'espaces (ZAN)", get: (c) => c.conso_ha_2011_2025 },
  prix_maison: { group: "Logement", label: "Prix médian des maisons (€/m²)", short: "Prix maisons", unit: " €/m²", ramp: RAMP_HOT,
    src: "DVF géolocalisées (DGFiP, Etalab), ventes 2024-2025 (2022-2025 si moins de 5 ventes)", get: (c) => c.prix_maison_m2 },
  prix_appart: { group: "Logement", label: "Prix médian des appartements (€/m²)", short: "Prix appartements", unit: " €/m²", ramp: RAMP_HOT,
    src: "DVF géolocalisées (DGFiP, Etalab), ventes 2024-2025", get: (c) => c.prix_appart_m2 },
  effort: { group: "Logement", label: "Prix d'un logement de 70 m², en années de niveau de vie médian", short: "Effort d'achat", unit: " ans", ramp: RAMP_HOT,
    src: "Calcul : prix médian DVF (maisons, à défaut appartements) × 70 m² ÷ niveau de vie médian Filosofi 2021", get: (c) => c.annees_revenu_70m2 },
  sru: { group: "Logement", label: "Taux de logements sociaux (communes soumises à la loi SRU)", short: "Logements sociaux SRU", unit: " %", ramp: RAMP_DIV.slice().reverse(), breaks: [10, 15, 20, 25],
    src: "Ministère du Logement, inventaire SRU au 1er janvier 2025 (publié 08/2026)", get: (c) => (c.sru ? c.sru.taux : null) },
  part_rs: { group: "Logement", label: "Part de résidences secondaires", short: "Résidences secondaires", unit: " %", ramp: RAMP_HOT,
    src: "INSEE, recensement 2021 (base communale logement)", get: (c) => c.part_rs },
  vacance: { group: "Logement", label: "Logements vacants du parc privé", short: "Vacance", unit: " %", ramp: RAMP_SEQ,
    src: "LOVAC 2026 (ministère du Logement) — secret statistique sous 11 logements", get: (c) => c.taux_vacance },
  majoration: { group: "Logement", label: "Majoration de la taxe d'habitation sur les résidences secondaires", short: "Majoration THRS", unit: " %", ramp: RAMP_HOT, breaks: [1, 20, 40, 60],
    src: "DGFiP, REI 2025 — taux voté par la commune (zone tendue)", get: (c) => c.majoration_rs_pct },
  evol_pop: { group: "Habitants et revenus", label: "Évolution de la population 2011-2022", short: "Évolution population", unit: " %", ramp: RAMP_DIV, breaks: [-5, -0.01, 5, 15],
    src: "INSEE, populations légales (via Cerema)", get: (c) => c.evol_pop_pct },
  revenu: { group: "Habitants et revenus", label: "Niveau de vie médian (€ par an et par unité de consommation)", short: "Niveau de vie", unit: " €", ramp: RAMP_SEQ,
    src: "INSEE, Filosofi 2021 (dernier millésime publié) — secret statistique pour les très petites communes", get: (c) => c.niveau_vie_median },
  pauvrete: { group: "Habitants et revenus", label: "Taux de pauvreté (seuil à 60 % du niveau de vie médian)", short: "Pauvreté", unit: " %", ramp: RAMP_HOT,
    src: "INSEE, Filosofi 2021 — publié pour les communes de plus de 1 000 ménages", get: (c) => c.taux_pauvrete },
  catnat: { group: "Risques", label: "Arrêtés de catastrophe naturelle depuis 1982", short: "CatNat", unit: "", ramp: RAMP_HOT,
    src: "Géorisques, base GASPAR", get: (c) => c.catnat_total },
};
const GROUPS = ["Le syndicat", "Urbanisme et foncier", "Logement", "Habitants et revenus", "Risques"];
const ND = () => (S.theme === "dark" ? "#1e293b" : "#e2e8f0");
const indValue = (I, c) => { const v = I.get(c); return v == null ? null : I.cats ? (I.cats[v] || [, v])[1] : fmt(v, 1) + I.unit; };
/* Couches superposables */
const LAYER_ORDER = ["elus", "zonage", "tdc", "deb", "sub", "friches"];
const GPU_WMS = (layer) => `https://data.geopf.fr/wms-v/ows?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layer}&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=512&HEIGHT=512&FORMAT=image/png&TRANSPARENT=true`;
const LAYERS = {
  zonage: { label: "Zonage des PLU et cartes communales", zoomHint: "cliquez une parcelle pour sa zone", short: "Zonage PLU", color: "#E2001A",
    src: "Géoportail de l'urbanisme (Géoplateforme IGN)", url: "https://www.geoportail-urbanisme.gouv.fr/", kind: "wms", tiles: GPU_WMS("zone_secteur"), hue: 0, sat: 0, opacity: 0.6,
    scale: [["#E2001A", "U"], ["#F4A3A3", "AU"], ["#FFEB3B", "A"], ["#56AA02", "N"]] },
  tdc: { label: "Recul du trait de côte (communes exposées)", short: "Trait de côte", color: "#DB2777",
    src: "Liste nationale des communes exposées (décret, 2026)", url: "https://www.data.gouv.fr/", kind: "vector" },
  deb: { label: "Inondation par les cours d'eau (crue centennale)", zoomHint: "côte basque, zoomez", short: "Inondation (TRI)", color: "#2563EB",
    src: "Géorisques / BRGM, TRI « Côtier basque »", url: "https://www.georisques.gouv.fr/", kind: "wms", wms: "ALEA_SYNT_01_02MOY", hue: 95, opacity: 0.72 },
  sub: { label: "Submersion marine (centennale, climat 2100)", zoomHint: "littoral, zoomez", short: "Submersion (TRI)", color: "#7C3AED",
    src: "Géorisques / BRGM, TRI", url: "https://www.georisques.gouv.fr/", kind: "wms", wms: "ALEA_SYNT_03_03MCC", hue: 170, opacity: 0.78 },
  elus: { label: "Élus du Syndicat mixte (portraits)", short: "Élus du SCoT", color: "#008094",
    src: "Trombinoscope scot-pbs.fr (octobre 2026)", url: "https://www.scot-pbs.fr/le-trombinoscot/", kind: "markers" },
  friches: { label: "Friches à reconquérir", short: "Friches", color: "#B45309",
    src: "Cerema, Cartofriches (07/10/2026)", url: "https://cartofriches.cerema.fr/", kind: "vector" },
};
const AVIS_C = { "favorable": "#16A34A", "favorable avec réserves": "#D97706", "défavorable": "#DC2626", "approuvé": "#0E7C86", "prend acte": "#64748B", "non déterminé": "#94A3B8", "—": "#94A3B8" };
const AVIS_RANK = { "défavorable": 5, "favorable avec réserves": 4, "favorable": 3, "approuvé": 2, "prend acte": 1, "non déterminé": 0, "—": 0 };
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

const DEFAULTS = { ind: "avis", on: "elus", fond: "plan", theme: "light" };
const S = {
  theme: Q.get("theme") === "dark" ? "dark" : "light",
  basemap: ["ortho", "vide"].includes(Q.get("fond")) ? Q.get("fond") : Q.get("basemap") === "ortho" ? "ortho" : "plan",
  ind: Q.has("ind") ? (INDIC[Q.get("ind")] ? Q.get("ind") : null) : "avis",
  layers: Q.has("on") ? Object.fromEntries(LAYER_ORDER.map((k) => [k, Q.get("on").split(",").includes(k)])) : { elus: true, zonage: false, tdc: false, deb: false, sub: false, friches: false },
  tab: "territoire", selected: null, hovered: null, orbit: null,
  df: { annee: "", instance: "", type: "", avis: "", q: "", commune: "" }, dlimit: 25,
  data: {}, map: null, ready: false, introDone: !INTRO, styleReady: false,
};

const $ = (s, el = document) => el.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmt = (n, d = 0) => (n == null ? "—" : Number(n).toLocaleString("fr-FR", { maximumFractionDigits: d }));
const norm = (x) => String(x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const dateFr = (d) => { if (!d) return "date inconnue"; const [y, m, j] = d.split("-"); return `${+j} ${MOIS[+m - 1]} ${y}`; };

/* ---------------- données ---------------- */
async function loadData() {
  const names = ["communes.geojson", "epci.geojson", "communes_index.json", "friches.geojson", "deliberations.json", "elus.json", "scot_doc.json", "scot_perimetre.geojson"];
  const res = await Promise.all(names.map((n) => fetch(`data/${n}`).then((r) => { if (!r.ok) throw new Error(`data/${n} ${r.status}`); return r.json(); })));
  S.data = { communes: res[0], epci: res[1], index: res[2], friches: res[3], delibs: res[4], elus: res[5], scot: res[6], perimetre: res[7] };
  // élus : ordre protocolaire (Président, vice-présidents, Bureau, Conseil)
  const rk = (e) => (e.role === "Président" ? 0 : /Vice/.test(e.role) ? 1 : /Bureau/.test(e.role) ? 2 : 3);
  S.data.elus.forEach((e) => (e.rank = rk(e)));
  S.data.elus.sort((a, b) => a.rank - b.rank || a.nom.localeCompare(b.nom, "fr"));
  S.data.elusByCode = {};
  for (const e of S.data.elus) if (e.code) (S.data.elusByCode[e.code] ||= []).push(e);
  S.data.byCode = Object.fromEntries(S.data.index.map((c) => [c.code, c]));
  // décisions par commune
  S.data.delibByCode = {};
  for (const d of S.data.delibs) for (const k of d.communes) (S.data.delibByCode[k] ||= []).push(d);
  for (const c of S.data.index) {
    c.n_avis = (S.data.delibByCode[c.code] || []).length;
    c.n_elus = (S.data.elusByCode[c.code] || []).length;
    c.taux_vacance = c.vacants_prive_26 != null && c.parc_prive_25 ? Math.round(1000 * c.vacants_prive_26 / c.parc_prive_25) / 10 : null;
    const p0 = (c.pop_2022 || 0) - (c.evol_pop_2011_2022 || 0);
    c.evol_pop_pct = c.evol_pop_2011_2022 != null && p0 > 0 ? Math.round(1000 * c.evol_pop_2011_2022 / p0) / 10 : null;
  }
  for (const f of S.data.communes.features) {
    const p = f.properties, c = S.data.byCode[p.code];
    c.km2 = Math.round(turf.area(f) / 1e5) / 10;
    for (const [k, I] of Object.entries(INDIC)) p["i_" + k] = I.get(c) ?? null;
  }
  for (const [k, I] of Object.entries(INDIC)) if (!I.breaks && !I.cats) I.breaks = quantiles(S.data.index.map(I.get));
  S.data.bounds = turf.bbox(S.data.communes);
  S.data.years = [...new Set(S.data.delibs.map((d) => d.annee).filter(Boolean))].sort().reverse();
  S.data.types = [...new Set(S.data.delibs.map((d) => d.type))].sort((a, b) => a.localeCompare(b, "fr"));
  const dl = $("#communes-list");
  for (const c of S.data.index) dl.appendChild(el("option", null, esc(c.nom)));
}

// 4 seuils (5 classes) aux quantiles, arrondis à 2 chiffres significatifs
function quantiles(vals) {
  const v = vals.filter((x) => typeof x === "number").sort((a, b) => a - b);
  const r = (x) => { if (!x) return x; const p = Math.pow(10, Math.floor(Math.log10(Math.abs(x))) - 1); return Math.round(x / p) * p; };
  const b = [0.2, 0.4, 0.6, 0.8].map((q) => r(v[Math.min(v.length - 1, Math.floor(q * v.length))]));
  return [...new Set(b)].filter((x, i, a) => i === 0 || x > a[i - 1]);
}

/* ---------------- carte ---------------- */
function buildMap() {
  if (maplibregl.setMaxParallelImageRequests) maplibregl.setMaxParallelImageRequests(8);
  const map = new maplibregl.Map({
    container: "map", style: S.theme === "dark" ? STYLE_DARK : STYLE_LIGHT,
    center: INTRO ? [-6.5, 44.2] : HOME.center, zoom: INTRO ? 4.3 : HOME.zoom, pitch: 0, bearing: 0,
    maxPitch: 75, minZoom: 2, attributionControl: false, antialias: true, hash: false, fadeDuration: 200,
  });
  S.map = map;
  map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: "Relief : Mapzen/AWS Terrain Tiles · Risques : Géorisques-BRGM · DVF, LOVAC, INSEE, Cerema" }), "bottom-right");
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true, showCompass: true }), "top-right");
  map.on("style.load", onStyleLoad);
  map.on("error", (e) => {
    const err = e && e.error;
    if (!err || err.name === "AbortError" || /abort/i.test(String(err.message))) return;
    if ([404, 400, 204].includes(err.status)) return; // tuile hors couverture
    console.warn("carte :", err.message || err, err.url || "");
  });
  map.on("mousemove", "communes-fill", onHover);
  map.on("mouseleave", "communes-fill", () => hover(null));
  map.on("click", "communes-fill", (e) => {
    if (map.getLayer("friches-pt") && map.queryRenderedFeatures(e.point, { layers: ["friches-pt"] }).length) return;
    if (S.tab === "deliberations" && map.queryRenderedFeatures(e.point, { layers: ["delib-pt"] }).length) return;
    const f = e.features[0];
    if (f && S.layers.zonage && S.tab !== "deliberations") return zonePopup(e.lngLat, f.properties.code);
    if (f) S.tab === "deliberations" ? delibCommune(f.properties.code) : selectCommune(f.properties.code, false);
  });
  map.on("click", "friches-pt", (e) => {
    const p = e.features[0].properties;
    const yn = (v) => (v === true || v === "true" ? "oui" : "non");
    new maplibregl.Popup({ maxWidth: "300px" }).setLngLat(e.lngLat).setHTML(`<b>${esc(p.nom)}</b><br>${esc(p.commune)} · ${esc(p.statut)}<br>Unité foncière : ${fmt(p.surface_m2)} m²<br>Débordement centennal : ${yn(p.debordement_100)} · Submersion : ${yn(p.submersion_100_cc)}<br><small>Cartofriches (Cerema) × Géorisques</small>`).addTo(map);
  });
  map.on("mouseenter", "friches-pt", () => (map.getCanvas().style.cursor = "pointer"));
  map.once("style.load", () => { if (INTRO) setTimeout(intro, 50); else finishIntro(); });
  setTimeout(() => { if (!S.introDone) finishIntro(); }, 14000);
  const markReady = () => { if (!S.ready) { S.ready = true; window.__ready = true; if (location.hash) { if (!/^#commune\//.test(location.hash)) map.jumpTo(homeCam()); applyRoute(); } } };
  map.on("idle", () => { if (S.styleReady && S.introDone) markReady(); });
  const poll = setInterval(() => {
    if (S.ready) return clearInterval(poll);
    if (S.styleReady && S.introDone && !map.isMoving()) { S.still = (S.still || 0) + 1; if (S.still >= 8 || map.areTilesLoaded()) markReady(); }
    else S.still = 0;
  }, 500);
}

function firstSymbolId() {
  const l = S.map.getStyle().layers.find((x) => x.type === "symbol");
  return l ? l.id : undefined;
}

function indColor(k) {
  const I = INDIC[k];
  if (I.cats) return ["match", ["get", "i_" + k], ...Object.entries(I.cats).flatMap(([v, [col]]) => [v, col]), ND()];
  const ramp = I.ramp.slice(0, I.breaks.length + 1);
  const step = ["step", ["get", "i_" + k], ramp[0]];
  I.breaks.forEach((b, i) => step.push(b, ramp[i + 1]));
  return ["case", ["==", ["typeof", ["get", "i_" + k]], "number"], step, ND()];
}

function onStyleLoad() {
  const map = S.map;
  const dark = S.theme === "dark";
  const before = firstSymbolId();
  const add = (layer, top = false) => { if (!map.getLayer(layer.id)) map.addLayer(layer, top ? undefined : before); };
  const src = (id, def) => { if (!map.getSource(id)) map.addSource(id, def); };

  src("dem", { type: "raster-dem", tiles: [DEM_TILES], encoding: "terrarium", tileSize: 256, maxzoom: 14, attribution: "" });
  src("dem-hs", { type: "raster-dem", tiles: [DEM_TILES], encoding: "terrarium", tileSize: 256, maxzoom: 14 });
  src("ortho", { type: "raster", tiles: [WMTS("ORTHOIMAGERY.ORTHOPHOTOS", "image/jpeg")], tileSize: 256, maxzoom: 19, bounds: [-1.79, 42.95, -0.77, 43.6], attribution: "© IGN Géoplateforme" });
  src("communes", { type: "geojson", data: S.data.communes, promoteId: "code" });
  src("epci", { type: "geojson", data: S.data.epci });
  src("friches", { type: "geojson", data: S.data.friches });
  src("delib", { type: "geojson", data: delibPoints() });
  const bounds = [-1.86, 42.9, -0.72, 43.62];
  for (const [id, L] of Object.entries(LAYERS)) if (L.kind === "wms") src(`src-${id}`, { type: "raster", tiles: [L.tiles || WMS(L.wms)], tileSize: 512, maxzoom: L.tiles ? 14 : 15, bounds, attribution: L.tiles ? "Zonage : Géoportail de l'urbanisme" : "" });
  // au-delà du 1:10 000 le Géoportail ne rend plus que les contours : aplats agrandis du niveau 14 + contours nets par-dessus
  src("src-zonage-hd", { type: "raster", tiles: [LAYERS.zonage.tiles], tileSize: 512, minzoom: 15, maxzoom: 19, bounds });
  src("scot-per", { type: "geojson", data: S.data.perimetre });

  add({ id: "ortho", type: "raster", source: "ortho", layout: { visibility: S.basemap === "ortho" ? "visible" : "none" },
    paint: { "raster-opacity": 1, "raster-saturation": dark ? -0.35 : -0.1, "raster-brightness-max": dark ? 0.55 : 1 } });
  add({ id: "hillshade", type: "hillshade", source: "dem-hs", paint: {
    "hillshade-exaggeration": dark ? 0.6 : 0.5, "hillshade-illumination-anchor": "map", "hillshade-illumination-direction": 320,
    "hillshade-shadow-color": dark ? "#02060f" : "#2f3f55", "hillshade-highlight-color": dark ? "#5fb3bf" : "#ffffff", "hillshade-accent-color": dark ? "#0b1220" : "#52657d" } });
  // indicateur : aplat sous les rasters de risques
  add({ id: "communes-ind", type: "fill", source: "communes", layout: { visibility: S.ind && S.tab !== "deliberations" ? "visible" : "none" },
    paint: { "fill-color": indColor(S.ind || "avis"), "fill-opacity": indOpacity(), "fill-opacity-transition": { duration: 300 } } });
  for (const [id, L] of Object.entries(LAYERS)) {
    if (L.kind !== "wms") continue;
    add({ id: `lyr-${id}`, type: "raster", source: `src-${id}`, layout: { visibility: S.layers[id] ? "visible" : "none" },
      paint: { "raster-opacity": L.opacity, "raster-hue-rotate": L.hue, "raster-saturation": L.sat ?? 0.35, "raster-fade-duration": 200 } });
  }
  add({ id: "lyr-zonage-hd", type: "raster", source: "src-zonage-hd", minzoom: 14.5, layout: { visibility: S.layers.zonage ? "visible" : "none" }, paint: { "raster-opacity": 0.95, "raster-fade-duration": 200 } });
  add({ id: "delib-fill", type: "fill", source: "communes", layout: { visibility: S.tab === "deliberations" ? "visible" : "none" }, paint: {
    "fill-color": ["case", ["!=", ["feature-state", "dcol"], null], ["to-color", ["feature-state", "dcol"]], "rgba(0,0,0,0)"],
    "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 0.85, 0.45] } });
  const accent = dark ? "#2DD4BF" : "#008094";
  add({ id: "tdc-fill", type: "fill", source: "communes", filter: ["==", ["get", "trait_de_cote"], true], layout: { visibility: S.layers.tdc ? "visible" : "none" },
    paint: { "fill-color": "#DB2777", "fill-opacity": 0.2 } });
  add({ id: "communes-fill", type: "fill", source: "communes", paint: {
    "fill-color": accent,
    "fill-opacity": ["case", ["boolean", ["feature-state", "selected"], false], 0.16, ["boolean", ["feature-state", "hover"], false], 0.2, 0] } });
  add({ id: "communes-line", type: "line", source: "communes", paint: { "line-color": dark ? "#94a3b8" : "#ffffff", "line-opacity": 0.8, "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.5, 12, 1.4] } });
  add({ id: "tdc-line", type: "line", source: "communes", filter: ["==", ["get", "trait_de_cote"], true], layout: { visibility: S.layers.tdc ? "visible" : "none" },
    paint: { "line-color": "#DB2777", "line-width": 2.2, "line-dasharray": [2, 1.5] } });
  add({ id: "epci-halo", type: "line", source: "epci", paint: { "line-color": dark ? "#0b1220" : "#ffffff", "line-width": 5, "line-opacity": 0.75, "line-blur": 1 } });
  add({ id: "epci-line", type: "line", source: "epci", paint: { "line-color": accent, "line-width": 2.4 } });
  // périmètre officiel du SCoT (Géoportail de l'urbanisme)
  add({ id: "scot-per-halo", type: "line", source: "scot-per", paint: { "line-color": dark ? "#0b1220" : "#ffffff", "line-width": 7, "line-opacity": 0.8, "line-blur": 1.5 } });
  add({ id: "scot-per-line", type: "line", source: "scot-per", paint: { "line-color": dark ? "#f8fafc" : "#0f172a", "line-width": ["case", ["==", S.tab, "scot"], 3, 1.6], "line-dasharray": [3, 2] } });
  add({ id: "communes-selected", type: "line", source: "communes", paint: {
    "line-color": dark ? "#f8fafc" : "#0f172a", "line-width": ["case", ["boolean", ["feature-state", "selected"], false], 3, 0] } });
  add({ id: "friches-pt", type: "circle", source: "friches", layout: { visibility: S.layers.friches ? "visible" : "none" }, paint: {
    "circle-radius": ["interpolate", ["linear"], ["sqrt", ["get", "surface_m2"]], 0, 4, 100, 7, 300, 13],
    "circle-color": "#B45309", "circle-stroke-color": dark ? "#0b1220" : "#ffffff", "circle-stroke-width": 1.5, "circle-opacity": 0.92 } });
  // décisions du syndicat : une pastille par commune (taille = nombre, couleur = avis le plus marquant), au-dessus des libellés
  add({ id: "delib-pt", type: "circle", source: "delib", layout: { visibility: S.tab === "deliberations" ? "visible" : "none" }, paint: {
    "circle-radius": ["interpolate", ["linear"], ["get", "n"], 1, 6, 5, 11, 15, 18],
    "circle-color": ["get", "color"], "circle-opacity": 0.9, "circle-stroke-color": dark ? "#0b1220" : "#ffffff", "circle-stroke-width": 2 } }, true);
  add({ id: "delib-n", type: "symbol", source: "delib", layout: { visibility: S.tab === "deliberations" ? "visible" : "none",
    "text-field": ["to-string", ["get", "n"]], "text-size": 11, "text-font": map.getStyle().layers.find((l) => l.layout && l.layout["text-font"])?.layout["text-font"] || ["Noto Sans Regular"], "text-allow-overlap": true },
    paint: { "text-color": "#ffffff" } }, true);
  for (const id of ["delib-pt"]) {
    map.on("mouseenter", id, () => (map.getCanvas().style.cursor = "pointer"));
    map.on("click", id, (e) => { const f = e.features[0]; if (f) delibCommune(f.properties.code); });
  }
  if (!dark && map.getSource("plan_ign")) {
    add({ id: "bati-3d", type: "fill-extrusion", source: "plan_ign", "source-layer": "bati_surf", minzoom: 13.5, paint: {
      "fill-extrusion-color": "#d9d4c7", "fill-extrusion-height": ["coalesce", ["to-number", ["get", "hauteur"], 9], 9], "fill-extrusion-opacity": 0.85 } });
  }
  tintWater(dark);
  S.baseVis = {};
  if (S.basemap !== "plan") applyBasemapLayers();
  if (S.introDone && S.basemap !== "vide") enableTerrain();
  if (S.selected) map.setFeatureState({ source: "communes", id: S.selected }, { selected: true });
  S.styleReady = true;
  if (S.tab === "deliberations") setTimeout(refreshDelibMap, 0);
  renderLegend();
}

function tintWater(dark) {
  const map = S.map;
  const first = map.getStyle().layers[0];
  if (!map.getLayer("sea")) map.addLayer({ id: "sea", type: "background", paint: { "background-color": dark ? "#0a1a26" : "#c9dfe6" } }, first && first.id);
  if (!dark && map.getLayer("bckgrd")) map.setPaintProperty("bckgrd", "fill-color", "#f7f5ef");
  for (const l of map.getStyle().layers) {
    const sl = l["source-layer"] || "";
    if (!(/hydro_surf|water|ocean/.test(sl) || /^(fond|background)/i.test(l.id))) continue;
    try {
      if (l.type === "fill") map.setPaintProperty(l.id, "fill-color", dark ? "#0c2633" : "#cfe4ea");
      if (l.type === "background") map.setPaintProperty(l.id, "background-color", dark ? "#0b1220" : "#eef1ea");
    } catch (e) { /* ignore */ }
  }
}

function enableTerrain() {
  if (S.basemap === "vide") return;  // fond « communes seules » : carte à plat
  try { if (S.map.getSource("dem")) S.map.setTerrain({ source: "dem", exaggeration: 1.3 }); } catch (e) { console.warn("terrain", e); }
}

function intro() {
  const map = S.map;
  try { map.setProjection && map.setProjection({ type: "globe" }); } catch (e) { /* mercator */ }
  setTimeout(() => {
    try { map.flyTo({ ...homeCam(), duration: 5000, curve: 1.35, essential: true }); map.once("moveend", finishIntro); }
    catch (e) { finishIntro(); }
  }, 1000);
  setTimeout(finishIntro, 9000);
}

function finishIntro() {
  if (S.introDone) return;
  if (!INTRO) S.map.jumpTo(homeCam());
  try { S.map.setProjection && S.map.setProjection({ type: "mercator" }); } catch (e) { /* ignore */ }
  enableTerrain();
  S.introDone = true;
  document.body.classList.remove("is-intro");
  const i = $("#intro");
  if (i) { i.classList.add("is-hidden"); setTimeout(() => i.remove(), 1300); }
}

function homeCam() {
  try {
    const c = S.map.cameraForBounds(S.data.bounds, { padding: panelPadding() });
    if (c) return { center: c.center, zoom: c.zoom, pitch: 0, bearing: 0 };
  } catch (e) { /* repli */ }
  return { ...HOME };
}
function panelPadding() {
  const mobile = matchMedia("(max-width: 860px)").matches;
  return mobile ? { top: 70, bottom: Math.round(innerHeight * 0.46) + 40, left: 10, right: 10 } : { top: 80, bottom: 70, left: 450, right: 40 };
}

/* ---------------- survol ---------------- */
const tip = el("div", "hover-tip");
document.body.appendChild(tip);
function onHover(e) {
  if (S.zpop || S.overMk) return hover(null);  // fenêtre de zonage ouverte : pas d'infobulle par-dessus
  const f = e.features[0];
  if (!f) return hover(null);
  hover(f.properties.code);
  const c = S.data.byCode[f.properties.code];
  const I = INDIC[S.ind];
  const v = I ? I.get(c) : null;
  tip.innerHTML = `${esc(c.nom)}<small>${I ? `${esc(I.short)} : ${v == null ? "non disponible" : esc(indValue(I, c))} · ` : ""}${c.n_avis} avis du syndicat${c.n_elus ? ` · ${c.n_elus} élu${c.n_elus > 1 ? "s" : ""} au SCoT` : ""}</small>`;
  tip.style.left = e.originalEvent.clientX + "px"; tip.style.top = e.originalEvent.clientY + "px";
  tip.classList.add("is-on");
  S.map.getCanvas().style.cursor = "pointer";
}
function hover(code) {
  if (S.hovered && S.hovered !== code) S.map.setFeatureState({ source: "communes", id: S.hovered }, { hover: false });
  if (code) S.map.setFeatureState({ source: "communes", id: code }, { hover: true });
  else { tip.classList.remove("is-on"); S.map.getCanvas().style.cursor = ""; }
  S.hovered = code;
}

/* ---------------- navigation (historique du navigateur) ---------------- */
const TABS = ["scot", "territoire", "deliberations", "commune"];
function route(hash, push = true) {
  const h = hash ? "#" + hash : location.pathname + location.search;
  if (push && location.hash !== (hash ? "#" + hash : "")) history.pushState(null, "", h);
}
function applyRoute() {
  const [kind, id] = decodeURIComponent(location.hash.slice(1)).split("/");
  if (kind === "commune" && S.data.byCode[id]) { if (S.selected !== id || S.tab !== "commune") selectCommune(id, true, false); }
  else if (kind === "onglet" && TABS.includes(id)) { if (S.selected) deselectCommune(false, false); setTab(id, false); }
  else { if (S.selected) deselectCommune(false, false); setTab("territoire", false); S.map.flyTo({ ...homeCam(), duration: 1800, essential: true }); }
}

function showPanel(on) {
  document.body.classList.toggle("no-panel", !on);
  $("#btn-panel").setAttribute("aria-expanded", String(on));
  $("#btn-panel").title = on ? "Masquer le panneau" : "Afficher le panneau";
  $("#panel").inert = !on;
}
function selectCommune(code, fly = true, push = true) {
  const c = S.data.byCode[code];
  if (!c) return;
  showPanel(true);
  if (S.selected) S.map.setFeatureState({ source: "communes", id: S.selected }, { selected: false });
  S.selected = code;
  S.map.setFeatureState({ source: "communes", id: code }, { selected: true });
  setTab("commune", false);
  route(`commune/${code}`, push);
  if (fly) flyCommune(code);
}
function deselectCommune(fly = true, push = true) {
  if (S.selected) S.map.setFeatureState({ source: "communes", id: S.selected }, { selected: false });
  S.selected = null;
  if (S.tab === "commune") renderPanel();
  route("onglet/commune", push);
  if (fly) S.map.flyTo({ ...homeCam(), duration: 2000, essential: true });
}
function flyCommune(code) {
  const c = S.data.byCode[code];
  const z = c.km2 > 60 ? 11 : c.km2 > 20 ? 11.8 : 12.6;
  S.map.flyTo({ center: c.centroid, zoom: z, pitch: 45, bearing: 0, duration: 2400, padding: panelPadding(), essential: true });
}

/* ---------------- élus : portraits sur la carte ---------------- */
function initials(e) { return ((e.prenom || "")[0] || "") + ((e.nom || "")[0] || ""); }
function avatar(e, cls = "av") {
  const fb = `<span class=&quot;${cls} av-i&quot;>${esc(initials(e))}</span>`;
  return e.photo ? `<img class="${cls}" src="${esc(e.photo)}" alt="" loading="lazy" onerror="this.outerHTML='${fb}'">` : `<span class="${cls} av-i">${esc(initials(e))}</span>`;
}
// élus d'une même commune : regroupés en une vignette avec pastille en vue d'ensemble,
// déployés en couronne autour du centre de la commune quand on zoome (≥ ELU_SPREAD)
const ELU_SPREAD = 11.5;
function buildElusMarkers() {
  S.markers = [];
  S.mkGroups = [];
  for (const [code, list] of Object.entries(S.data.elusByCode)) {
    const c = S.data.byCode[code];
    const ndec = S.data.delibs.filter((d) => d.communes.includes(code)).length;
    const foot = `<span class="et-foot">${esc(c.nom)} · ${fmt(c.population)} hab.${ndec ? ` · ${ndec} décision${ndec > 1 ? "s" : ""} du syndicat` : ""}<em>Cliquer pour la fiche</em></span>`;
    const row = (x, more) => `<span class="et-row${more ? " et-more" : ""}"><span class="et-t">
        <small class="et-role">${esc(x.role)}</small><b>${esc(x.civ ? x.civ + " " : "")}${esc(x.prenom)} ${esc(x.nom)}</b><span>${esc([x.fonction, x.mandat].filter(Boolean).join(" · "))}</span></span></span>`;
    const group = { code, n: list.length, items: [] };
    list.forEach((e, i) => {
      // l'élément positionné par MapLibre (transform) ne doit porter aucune transition : sinon les vignettes suivent la carte avec retard
      const m = el("div", "elu-mk");
      const tip = i === 0 ? list.slice(0, 3).map((x, j) => row(x, j > 0)).join("") + (list.length > 3 ? `<span class="et-more et-plus">+ ${list.length - 3} autres élus</span>` : "") : row(e, false);
      m.innerHTML = `<button class="elu-in${e.rank <= 1 ? " is-exec" : ""}" aria-label="${esc(e.prenom)} ${esc(e.nom)}">${avatar(e)}${i === 0 && list.length > 1 ? `<b class="elu-n">${list.length}</b>` : ""}</button>
        <span class="elu-tip" role="tooltip">${tip}${foot}</span>`;
      // la mini-fiche passe sous la vignette près du haut de l'écran, et se cale sur les bords
      m.onmouseleave = () => { S.overMk = false; };
      m.onmouseenter = () => { S.overMk = true; hover(null); const r = m.getBoundingClientRect(), t = m.querySelector(".elu-tip"); t.classList.toggle("below", r.top < 230); t.classList.toggle("al-l", r.left < 170); t.classList.toggle("al-r", innerWidth - r.right < 170); };
      m.onclick = (ev) => {
        ev.stopPropagation();
        // groupe replié : un clic zoome sur la commune, ce qui déploie les élus
        if (group.n > 1 && !S.mkSpread) return S.map.flyTo({ center: c.centroid, zoom: ELU_SPREAD + 1, duration: 1200, padding: panelPadding(), essential: true });
        openElu(code, i);
      };
      const mk = new maplibregl.Marker({ element: m, anchor: "center" }).setLngLat(c.centroid);
      group.items.push({ m, mk });
      S.markers.push(mk);
    });
    S.mkGroups.push(group);
  }
  showElus(S.layers.elus);
  sizeElus();
  S.map.on("zoom", sizeElus);
}
// taille des vignettes selon le zoom (30 px → 64 px) et déploiement des groupes
function sizeElus() {
  const z = S.map.getZoom();
  const px = Math.round(Math.max(30, Math.min(64, 30 + (z - 9.5) * 8.5)));
  S.map.getContainer().style.setProperty("--mk", px + "px");
  const spread = z >= ELU_SPREAD;
  const changed = spread !== S.mkSpread || px !== S.mkPx;
  S.mkSpread = spread; S.mkPx = px;
  if (!changed) return;
  for (const g of S.mkGroups || []) {
    if (g.n < 2) continue;
    const r = px * (g.n > 4 ? 1.15 : g.n > 2 ? 0.95 : 0.7);
    g.items.forEach(({ m, mk }, i) => {
      m.classList.toggle("is-hidden", !spread && i > 0);
      m.classList.toggle("is-spread", spread);
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / g.n;
      mk.setOffset(spread ? [Math.round(r * Math.cos(a)), Math.round(r * Math.sin(a))] : [0, 0]);
    });
  }
}
function showElus(on) {
  for (const m of S.markers || []) on ? m.addTo(S.map) : m.remove();
}
function setElusLayer(on) {
  S.layers.elus = on;
  showElus(on && S.tab !== "deliberations");
  layersChanged();
}

/* fiche d'un élu (fenêtre) : grande photo, rôle, mandats, autres élus de la commune */
function openElu(code, i) {
  const list = S.data.elusByCode[code] || [];
  const e = list[i];
  if (!e) return;
  const c = S.data.byCode[code];
  const m = $("#elu-modal");
  m.innerHTML = `<div class="em-box" role="dialog" aria-modal="true" aria-label="${esc(e.prenom)} ${esc(e.nom)}">
    <button class="em-x icon-btn" aria-label="Fermer">✕</button>
    <div class="em-photo">${e.photo ? `<img src="${esc(e.photo)}" alt="${esc(e.prenom)} ${esc(e.nom)}" onerror="this.outerHTML='<span class=&quot;em-ini&quot;>${esc(initials(e))}</span>'">` : `<span class="em-ini">${esc(initials(e))}</span>`}</div>
    <div class="em-body">
      <div class="em-role">${esc(e.role)}</div>
      <h3>${esc(e.prenom)} <b>${esc(e.nom)}</b></h3>
      <p class="em-f">${esc(e.fonction)}</p>
      ${e.mandat ? `<p class="em-m">${esc(e.mandat)}</p>` : ""}
      <p class="muted">${esc(c.epci)} · ${fmt(c.pop_2022 || c.population)} habitants · ${c.n_avis} avis du syndicat sur la commune</p>
      ${list.length > 1 ? `<div class="em-others"><div class="fam">Élus de ${esc(c.nom)} au SCoT</div>${list.map((x, k) => `<button class="em-o${k === i ? " is-on" : ""}" data-k="${k}" title="${esc(x.prenom)} ${esc(x.nom)}">${avatar(x)}</button>`).join("")}</div>` : ""}
      <div class="btn-row"><button class="btn primary em-go">Fiche de ${esc(c.nom)}</button>${c.n_avis ? `<button class="btn em-dl">Délibérations sur ${esc(c.nom)}</button>` : ""}</div>
      <p class="muted">Source : <a href="https://www.scot-pbs.fr/le-trombinoscot/" target="_blank" rel="noopener">trombinoscope du SCoT</a></p>
    </div></div>`;
  m.classList.add("is-open");
  m.setAttribute("aria-hidden", "false");
  m.querySelector(".em-x").onclick = closeElu;
  m.querySelector(".em-go").onclick = () => { closeElu(); selectCommune(code); };
  if (m.querySelector(".em-dl")) m.querySelector(".em-dl").onclick = () => { closeElu(); S.df.commune = ""; showPanel(true); setTab("deliberations"); delibCommune(code); };
  m.querySelectorAll(".em-o").forEach((b) => (b.onclick = () => openElu(code, +b.dataset.k)));
  m.querySelector(".em-x").focus();
}
function closeElu() {
  const m = $("#elu-modal");
  m.classList.remove("is-open");
  m.setAttribute("aria-hidden", "true");
}

/* ---------------- calques : état partagé (URL), panneau, légende ---------------- */
function syncURL() {
  const q = new URLSearchParams(location.search);
  const on = LAYER_ORDER.filter((k) => S.layers[k]).join(",");
  const set = (k, v, def) => (v === def ? q.delete(k) : q.set(k, v));
  set("ind", S.ind || "aucun", DEFAULTS.ind);
  set("on", on, DEFAULTS.on);
  set("fond", S.basemap, DEFAULTS.fond);
  set("theme", S.theme, DEFAULTS.theme);
  q.delete("basemap");
  const qs = q.toString();
  history.replaceState(history.state, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
}
function activeCount() { return (S.ind ? 1 : 0) + LAYER_ORDER.filter((k) => S.layers[k]).length; }
function layersChanged() {
  syncURL();
  const be = $("#btn-elus"); if (be) be.setAttribute("aria-pressed", String(!!S.layers.elus));
  renderLegend();
  const b = $("#btn-layers");
  if (b) b.querySelector(".n").textContent = activeCount() || "";
  if ($("#layers-pop").classList.contains("is-open")) renderLayersPop();
}
function openLayers(on = true) {
  const p = $("#layers-pop"), b = $("#btn-layers");
  p.classList.toggle("is-open", on);
  p.setAttribute("aria-hidden", String(!on));
  b.setAttribute("aria-expanded", String(on));
  if (on) { renderLayersPop(); setTimeout(() => (p.querySelector('[aria-checked="true"]') || p.querySelector("button")).focus(), 0); }
}
function hideAll() {
  setInd(null);
  for (const k of LAYER_ORDER) if (S.layers[k]) setLayer(k, false);
}
function resetLayers() {
  setInd(DEFAULTS.ind);
  for (const k of LAYER_ORDER) setLayer(k, k === "elus");
  setBasemap("plan");
}
function renderLayersPop() {
  const p = $("#layers-pop");
  const n = activeCount();
  const radio = (k, I) => {
    const on = S.ind === k;
    const sw = I ? (I.cats ? Object.values(I.cats).map(([c]) => `<i style="background:${c}"></i>`).join("") : I.ramp.map((c) => `<i style="background:${c}"></i>`).join("")) : "";
    return `<button class="lp-opt" role="radio" aria-checked="${on}" data-ind="${k || ""}" title="${I ? esc(I.label + " — " + I.src) : "Aucune couleur"}">
      <span class="lp-radio"></span><span class="lp-t">${esc(I ? I.short : "Aucune")}</span>${I ? `<span class="lp-ramp">${sw}</span>` : ""}</button>`;
  };
  p.innerHTML = `<div class="lp-head"><h2 id="lp-title">Calques <small>${n ? `${n} actif${n > 1 ? "s" : ""}` : "aucun actif"}</small></h2>
      <button class="lp-x icon-btn" aria-label="Fermer les calques">✕</button></div>
    <div class="lp-body">
      <section><h3>Fond de carte</h3><div class="lp-seg" role="radiogroup" aria-label="Fond de carte">
        ${[["plan", "Plan"], ["ortho", "Photo aérienne"], ["dark", "Sombre"], ["vide", "Communes seules"]].map(([k, t]) => {
          const on = k === "dark" ? S.theme === "dark" : S.theme !== "dark" && S.basemap === k;
          return `<button role="radio" aria-checked="${on}" data-fond="${k}">${t}</button>`; }).join("")}</div></section>
      <section><h3>Couleur des communes <small>une à la fois</small></h3>
        <div role="radiogroup" aria-label="Couleur des communes">${radio(null)}
        ${GROUPS.map((g) => `<div class="lp-group">${esc(g)}</div>` + Object.entries(INDIC).filter(([, I]) => I.group === g).map(([k, I]) => radio(k, I)).join("")).join("")}</div></section>
      <section><h3>Par-dessus <small>cumulables</small></h3>
        ${LAYER_ORDER.map((k) => { const L = LAYERS[k]; return `<button class="lp-chk" role="switch" aria-checked="${!!S.layers[k]}" data-layer="${k}">
          <span class="lp-sw" style="--c:${L.color}"></span><span class="lp-t">${esc(L.label)}${L.zoomHint ? `<small>${esc(L.zoomHint)}</small>` : ""}</span><span class="switch" aria-hidden="true"></span></button>`; }).join("")}
      </section>
    </div>
    <div class="lp-foot"><button class="btn" data-act="hide" ${n ? "" : "disabled"}>Tout masquer</button><button class="btn" data-act="reset">Réinitialiser</button></div>`;
  p.setAttribute("aria-labelledby", "lp-title");
  p.querySelector(".lp-x").onclick = () => { openLayers(false); $("#btn-layers").focus(); };
  p.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const keep = b.dataset.ind != null ? `[data-ind="${b.dataset.ind}"]` : b.dataset.layer ? `[data-layer="${b.dataset.layer}"]` : b.dataset.fond ? `[data-fond="${b.dataset.fond}"]` : null;
    if (b.dataset.ind != null) setInd(b.dataset.ind || null);
    else if (b.dataset.layer) setLayer(b.dataset.layer, !S.layers[b.dataset.layer]);
    else if (b.dataset.fond) { if (b.dataset.fond === "dark") setTheme("dark"); else { setTheme("light"); setBasemap(b.dataset.fond); } }
    else if (b.dataset.act === "hide") hideAll();
    else if (b.dataset.act === "reset") resetLayers();
    else return;
    renderLayersPop();
    const f = keep && p.querySelector(keep); if (f) f.focus();  // le focus clavier reste sur l'option activée
  };
  // flèches haut / bas entre les options d'un même groupe radio
  p.onkeydown = (e) => {
    if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
    const opts = [...p.querySelectorAll(".lp-opt")];
    const i = opts.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    opts[(i + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length].focus();
  };
}

/* ---------------- couches ---------------- */
function setInd(k) {
  S.ind = k;
  const map = S.map;
  if (map.getLayer("communes-ind")) {
    map.setLayoutProperty("communes-ind", "visibility", k && S.tab !== "deliberations" ? "visible" : "none");
    if (k) map.setPaintProperty("communes-ind", "fill-color", indColor(k));
  }
  layersChanged();
  if (S.tab === "territoire" || (S.tab === "commune" && !S.selected)) renderPanel(true);
}
function setLayer(id, on) {
  S.layers[id] = on;
  if (id === "elus") return setElusLayer(on);
  if (id === "zonage") { dimInd(); if (!on && S.zpop) S.zpop.remove(); }
  const ids = id === "elus" ? [] : id === "tdc" ? ["tdc-fill", "tdc-line"] : id === "friches" ? ["friches-pt"] : id === "zonage" ? ["lyr-zonage", "lyr-zonage-hd"] : [`lyr-${id}`];
  for (const l of ids) if (S.map.getLayer(l)) S.map.setLayoutProperty(l, "visibility", on ? "visible" : "none");
  layersChanged();
}
const OWN = /^(sea|ortho|hillshade|lyr-|communes|tdc-|epci-|bati-3d|delib|friches|scot-)/;
// fonds : « plan » (IGN), « ortho » (photo + libellés), « vide » (les 166 communes seules : ni routes, ni libellés, ni relief)
function applyBasemapLayers() {
  const mode = S.basemap, map = S.map;
  S.baseVis ||= {};
  for (const l of map.getStyle().layers) {
    if (OWN.test(l.id) || l.type === "background") continue;
    if (!(l.id in S.baseVis)) S.baseVis[l.id] = (l.layout && l.layout.visibility) || "visible";  // visibilité d'origine du style
    const hide = mode === "vide" || (mode === "ortho" && ["fill", "line", "fill-extrusion"].includes(l.type));
    try { map.setLayoutProperty(l.id, "visibility", hide ? "none" : S.baseVis[l.id]); } catch (e) { /* ignore */ }
  }
  const vide = mode === "vide";
  for (const id of ["hillshade", "bati-3d"]) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", vide ? "none" : "visible");
  if (map.getLayer("sea")) map.setPaintProperty("sea", "background-color", vide ? (S.theme === "dark" ? "#0b1220" : "#eef1f3") : (S.theme === "dark" ? "#0a1a26" : "#c9dfe6"));
  if (map.getLayer("communes-line")) map.setPaintProperty("communes-line", "line-color", vide ? (S.theme === "dark" ? "#64748b" : "#94a3b8") : (S.theme === "dark" ? "#94a3b8" : "#ffffff"));
  if (vide) { try { map.setTerrain(null); } catch (e) { /* ignore */ } } else if (S.introDone) enableTerrain();
}
function setBasemap(mode) {
  S.basemap = mode;
  if (S.map.getLayer("ortho")) S.map.setLayoutProperty("ortho", "visibility", mode === "ortho" ? "visible" : "none");
  dimInd();
  applyBasemapLayers();
  layersChanged();
}
function setTheme(theme) {
  if (theme === S.theme) return;
  S.theme = theme;
  document.body.dataset.theme = theme;
  $("#btn-theme").setAttribute("aria-pressed", String(theme === "dark"));
  layersChanged();
  S.styleReady = false;
  try { S.map.setTerrain(null); } catch (e) { /* ignore */ }
  S.map.setStyle(theme === "dark" ? STYLE_DARK : STYLE_LIGHT, { diff: false });
}
function toggleOrbit(on) {
  $("#btn-orbit").setAttribute("aria-pressed", String(on));
  if (!on) { if (S.orbit) cancelAnimationFrame(S.orbit); S.orbit = null; return; }
  let last = performance.now();
  const step = (t) => { const dt = (t - last) / 1000; last = t; S.map.setBearing(S.map.getBearing() + dt * 4.5); S.orbit = requestAnimationFrame(step); };
  S.orbit = requestAnimationFrame(step);
}

/* ---------------- délibérations ---------------- */
function filtered(ignoreYear = false) {
  const f = S.df, q = norm(f.q);
  return S.data.delibs.filter((d) => (ignoreYear || !f.annee || d.annee === f.annee) && (!f.instance || d.instance === f.instance) && (!f.type || d.type === f.type)
    && (!f.avis || d.avis === f.avis) && (!f.commune || d.communes.includes(f.commune)) && (!q || norm(d.objet + " " + d.communes_noms.join(" ") + " " + d.extrait).includes(q)));
}
function delibPoints() {
  const by = {};
  for (const d of filtered()) for (const k of d.communes) {
    const b = (by[k] ||= { n: 0, worst: "non déterminé" });
    b.n++;
    if ((AVIS_RANK[d.avis] || 0) > (AVIS_RANK[b.worst] || 0)) b.worst = d.avis;
  }
  return { type: "FeatureCollection", features: Object.entries(by).filter(([k]) => S.data.byCode[k]).map(([k, b]) => ({
    type: "Feature", geometry: { type: "Point", coordinates: S.data.byCode[k].centroid },
    properties: { code: k, n: b.n, avis: b.worst, color: AVIS_C[b.worst] || "#94A3B8" } })) };
}
function refreshDelibMap() {
  const s = S.map && S.map.getSource("delib");
  if (!s) return;
  const fc = delibPoints();
  s.setData(fc);
  for (const c of S.data.index) S.map.setFeatureState({ source: "communes", id: c.code }, { dcol: null });
  for (const f of fc.features) S.map.setFeatureState({ source: "communes", id: f.properties.code }, { dcol: f.properties.color });
}
function delibCommune(code) {
  // dans l'onglet Délibérations, cliquer une commune filtre la liste sur elle (sans quitter l'onglet)
  S.df.commune = S.df.commune === code ? "" : code;
  S.dlimit = 25;
  refreshDelibMap();
  renderPanel();
  if (S.df.commune) { const c = S.data.byCode[code]; S.map.flyTo({ center: c.centroid, zoom: Math.max(S.map.getZoom(), 10), duration: 1400, padding: panelPadding(), essential: true }); }
}
function flashCommunes(codes, on) {
  for (const k of codes) S.map.setFeatureState({ source: "communes", id: k }, { hover: on });
}
function indOpacity() {
  const o = (S.basemap === "ortho" ? 0.55 : 0.72) * (S.layers.zonage ? 0.3 : 1);
  return ["interpolate", ["linear"], ["zoom"], 9.5, o, 13, o * 0.45];
}
function dimInd() {
  if (S.map.getLayer("communes-ind")) S.map.setPaintProperty("communes-ind", "fill-opacity", indOpacity());
}
function showDelibLayer(on) {
  showElus(!on && S.layers.elus);
  if (S.map.getLayer("communes-ind")) S.map.setLayoutProperty("communes-ind", "visibility", !on && S.ind ? "visible" : "none");
  if (on) refreshDelibMap();
  for (const l of ["delib-pt", "delib-n", "delib-fill"]) if (S.map.getLayer(l)) S.map.setLayoutProperty(l, "visibility", on ? "visible" : "none");
}
function avisBadge(a) {
  return `<span class="avis" style="--c:${AVIS_C[a] || "#94A3B8"}">${esc(a === "—" ? "document" : a)}</span>`;
}
function delibCard(d, withCommunes = true) {
  const comm = withCommunes && d.communes.length ? `<div class="dc-comm">${d.communes.map((k, i) => `<button class="lnk" data-code="${k}">${esc(d.communes_noms[i])}</button>`).join(" · ")}</div>` : "";
  return `<article class="dcard${d.communes.length ? " has-c" : ""}" data-c="${d.communes.join(",")}">
    <div class="dc-top"><span class="dc-type">${esc(d.type)}</span>${avisBadge(d.avis)}</div>
    <div class="dc-obj">${esc(d.objet)}</div>${comm}
    <details><summary>Extrait${d.decision ? ` · décision n° ${esc(d.decision)}` : ""}</summary><p>${esc(d.extrait)}</p></details>
    ${d.url ? `<a class="dc-pdf" href="${esc(d.url)}" target="_blank" rel="noopener">Document officiel (PDF) ↗</a>` : ""}
  </article>`;
}
// séances : regroupement par date et instance
function seances(list) {
  const g = new Map();
  for (const d of list) { const k = (d.date || "?") + "|" + d.instance; if (!g.has(k)) g.set(k, []); g.get(k).push(d); }
  return [...g.entries()].map(([k, items]) => ({ date: k.split("|")[0], instance: k.split("|")[1], items }));
}

const f0 = () => S.df;
function renderDelibs(body) {
  const all = S.data.delibs;
  const L = filtered();
  if (f0().commune) {
    const c = S.data.byCode[f0().commune];
    const hd = el("div", "dfocus", `<div><div class="fam">Décisions concernant</div><b>${esc(c.nom)}</b></div>`);
    const fiche = el("button", "btn", "Fiche commune"); fiche.onclick = () => selectCommune(c.code);
    const x = el("button", "btn", "✕ Toutes"); x.onclick = () => delibCommune(c.code);
    hd.append(fiche, x); body.appendChild(hd);
  } else body.appendChild(el("p", "lead", `<b>${fmt(all.length)}</b> décisions et avis du Bureau et du Conseil syndical depuis 2017. Sur la carte, chaque commune concernée prend la couleur de l'avis rendu ; <b>cliquez une commune</b> pour ne voir que ses décisions, <b>survolez une décision</b> pour la situer.`));
  const f = S.df;
  const sel = (key, opts, all) => `<select class="select" data-k="${key}"><option value="">${all}</option>${opts.map(([v, t]) => `<option value="${esc(v)}" ${f[key] === v ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
  const box = el("div", "filters");
  box.innerHTML = `<div class="row">${sel("annee", S.data.years.map((y) => [y, y]), "Toutes les années")}${sel("instance", [["Conseil syndical", "Conseil syndical"], ["Bureau syndical", "Bureau syndical"], ["Président", "Décisions du Président"]], "Toutes les instances")}</div>
    <div class="row">${sel("type", S.data.types.map((t) => [t, t]), "Tous les sujets")}${sel("avis", Object.keys(AVIS_C).filter((a) => a !== "—").map((a) => [a, a]), "Tous les avis")}</div>
    <input class="select" type="search" data-k="q" placeholder="Chercher : PLU, ZAD, Hendaye, carrières…" value="${esc(f.q)}">`;
  box.onchange = box.oninput = (e) => { const k = e.target.dataset.k; if (!k) return; if (e.type === "input" && k !== "q") return; f[k] = e.target.value; S.dlimit = 25; refreshDelibMap(); renderPanel(true); };
  body.appendChild(box);
  // histogramme par année (cliquable)
  body.appendChild(el("h2", "section", "Par année"));
  body.appendChild(yearChart(filtered(true)));
  const nComm = new Set(L.flatMap((d) => d.communes)).size;
  const ss = seances(L);
  body.appendChild(el("h2", "section", `${fmt(L.length)} décision${L.length > 1 ? "s" : ""} · ${ss.length} séance${ss.length > 1 ? "s" : ""} · ${nComm} commune${nComm > 1 ? "s" : ""}`));
  const cnt = {};
  for (const d of L) cnt[d.avis] = (cnt[d.avis] || 0) + 1;
  body.appendChild(el("div", "legend-avis", Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([a, n]) => `${avisBadge(a)} <span class="num">${n}</span>`).join(" ")));
  const list = el("div", "seances");
  let shown = 0;
  for (const s of ss) {
    if (shown >= S.dlimit) break;
    shown += s.items.length;
    list.insertAdjacentHTML("beforeend", `<section class="seance"><h3><span>${esc(s.instance)}</span> · ${esc(dateFr(s.date === "?" ? null : s.date))} <small>${s.items.length} décision${s.items.length > 1 ? "s" : ""}</small></h3>${s.items.map((d) => delibCard(d)).join("")}</section>`);
  }
  if (!L.length) list.appendChild(el("p", "muted", "Aucune décision ne correspond à ces filtres."));
  body.appendChild(list);
  if (shown < L.length) {
    const more = el("button", "btn", `Afficher plus (${L.length - shown} restantes)`);
    more.onclick = () => { S.dlimit += 40; renderPanel(true); };
    body.appendChild(more);
  }
  list.onclick = (e) => {
    const b = e.target.closest(".lnk"); if (b) return delibCommune(b.dataset.code);
    const card = e.target.closest(".dcard");
    if (card && !e.target.closest("a,summary,details") && card.dataset.c) {
      const codes = card.dataset.c.split(",");
      const pts = codes.map((k) => S.data.byCode[k].centroid);
      if (pts.length === 1) S.map.flyTo({ center: pts[0], zoom: Math.max(S.map.getZoom(), 10.5), duration: 1200, padding: panelPadding(), essential: true });
      else S.map.fitBounds(turf.bbox(turf.multiPoint(pts)), { padding: { ...panelPadding(), top: 140, bottom: 140 }, maxZoom: 11, duration: 1200 });
    }
  };
  list.onmouseover = (e) => { const card = e.target.closest(".dcard"); if (card && card !== S.hoverCard) { if (S.hoverCard) flashCommunes(S.hoverCard.dataset.c.split(",").filter(Boolean), false); S.hoverCard = card; flashCommunes(card.dataset.c.split(",").filter(Boolean), true); } };
  list.onmouseleave = () => { if (S.hoverCard) flashCommunes(S.hoverCard.dataset.c.split(",").filter(Boolean), false); S.hoverCard = null; };
  body.appendChild(el("p", "muted", "Index construit automatiquement à partir des PDF publiés sur scot-pbs.fr : date, instance, commune et sens de l'avis sont extraits du texte et peuvent comporter des erreurs. Le document officiel fait foi."));
}

function yearChart(list) {
  const years = S.data.years.slice().reverse();
  const by = Object.fromEntries(years.map((y) => [y, { fav: 0, res: 0, def: 0, aut: 0 }]));
  for (const d of list) { if (!by[d.annee]) continue; const b = by[d.annee]; if (d.avis === "favorable") b.fav++; else if (d.avis === "favorable avec réserves") b.res++; else if (d.avis === "défavorable") b.def++; else b.aut++; }
  const w = 380, h = 120, pad = 18;
  const max = Math.max(1, ...years.map((y) => Object.values(by[y]).reduce((a, b) => a + b, 0)));
  const bw = (w - 10) / years.length;
  const svg = d3.create("svg").attr("viewBox", `0 0 ${w} ${h}`).attr("class", "chart ychart");
  const cols = [["fav", AVIS_C.favorable], ["res", AVIS_C["favorable avec réserves"]], ["def", AVIS_C["défavorable"]], ["aut", "#94A3B8"]];
  years.forEach((y, i) => {
    const g = svg.append("g").attr("transform", `translate(${5 + i * bw},0)`).attr("class", "yb" + (S.df.annee === y ? " on" : "")).attr("role", "button").attr("tabindex", 0)
      .on("click", () => { S.df.annee = S.df.annee === y ? "" : y; S.dlimit = 25; refreshDelibMap(); renderPanel(true); });
    g.append("rect").attr("x", 0).attr("y", 0).attr("width", bw).attr("height", h).attr("fill", "transparent");
    let acc = 0;
    for (const [k, c] of cols) {
      const v = by[y][k]; if (!v) continue;
      const hh = (v / max) * (h - pad - 14);
      g.append("rect").attr("x", 3).attr("width", bw - 6).attr("y", h - pad - acc - hh).attr("height", hh).attr("fill", c).attr("rx", 2);
      acc += hh;
    }
    const tot = Object.values(by[y]).reduce((a, b) => a + b, 0);
    if (tot) g.append("text").attr("x", bw / 2).attr("y", h - pad - acc - 3).attr("text-anchor", "middle").attr("class", "num").text(tot);
    g.append("text").attr("x", bw / 2).attr("y", h - 4).attr("text-anchor", "middle").attr("class", "yl").text("’" + y.slice(2));
  });
  return svg.node();
}

/* ---------------- panneau ---------------- */
function setTab(tab, push = true) {
  if (push && tab !== S.tab) route(tab === "commune" && S.selected ? `commune/${S.selected}` : `onglet/${tab}`);
  S.tab = tab;
  for (const b of document.querySelectorAll(".tab")) { const on = b.dataset.tab === tab; b.classList.toggle("is-active", on); b.setAttribute("aria-selected", String(on)); }
  if (S.map) { showDelibLayer(tab === "deliberations"); dimInd(); renderLegend(); if (S.map.getLayer("scot-per-line")) S.map.setPaintProperty("scot-per-line", "line-width", tab === "scot" ? 3 : 1.6); }
  renderPanel();
}
function renderPanel(keepScroll = false) {
  const body = $("#panel-body");
  const y = body.scrollTop;
  const focus = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.k;
  body.innerHTML = "";
  ({ scot: renderScot, territoire: renderTerritoire, deliberations: renderDelibs, commune: renderCommune })[S.tab](body);
  body.scrollTop = keepScroll ? y : 0;
  if (focus === "q") { const q = body.querySelector('[data-k="q"]'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
}

function renderTerritoire(body) {
  body.appendChild(el("p", "lead", "Les chiffres clés des 166 communes. Choisissez ce que la carte colore ; survolez une commune pour sa valeur, cliquez pour sa fiche."));
  const pick = el("label", "ind-pick", `<span class="fam">La carte colore les communes selon</span>
    <select class="select" id="ind-select"><option value="">Aucune couleur</option>${GROUPS.map((g) => `<optgroup label="${esc(g)}">${Object.entries(INDIC).filter(([, I]) => I.group === g).map(([k, I]) => `<option value="${k}" ${S.ind === k ? "selected" : ""}>${esc(I.short)}</option>`).join("")}</optgroup>`).join("")}</select>`);
  pick.querySelector("select").onchange = (e) => setInd(e.target.value || null);
  body.appendChild(pick);
  const more = el("button", "lnk lp-more", "Plus de calques : fond, élus, risques, friches…"); more.onclick = (e) => { e.stopPropagation(); openLayers(true); };
  body.appendChild(more);
  if (S.ind) {
    const I = INDIC[S.ind];
    body.appendChild(el("p", "muted", `<b>${esc(I.label)}</b><br>Source : ${esc(I.src)}`));
    if (I.cats) {
      const cnt = {};
      for (const c of S.data.index) { const v = I.get(c) || "aucun"; cnt[v] = (cnt[v] || 0) + 1; }
      body.appendChild(el("div", "cat-bars", Object.entries(I.cats).map(([k, [col, t]]) => `<div><span class="sw" style="background:${col}"></span>${esc(t)}<b class="num">${cnt[k] || 0}</b></div>`).join("")));
    } else {
      const top = S.data.index.filter((c) => I.get(c) != null).sort((a, b) => I.get(b) - I.get(a));
      body.appendChild(el("h2", "section", "Les plus élevés"));
      const ol = el("ol", "toplist");
      ol.innerHTML = top.slice(0, 8).map((c) => `<li><button class="lnk" data-code="${c.code}">${esc(c.nom)}</button><span class="num">${esc(indValue(I, c))}</span></li>`).join("");
      ol.onclick = (e) => { const b = e.target.closest(".lnk"); if (b) selectCommune(b.dataset.code); };
      body.appendChild(ol);
      const miss = S.data.index.length - top.length;
      if (miss) body.appendChild(el("p", "muted", `${miss} commune${miss > 1 ? "s" : ""} sans valeur (non concernée, trop peu de données ou secret statistique) : en gris.`));
    }
  }
  body.appendChild(el("h2", "section", "Les élus du Syndicat mixte"));
  const exec = S.data.elus.filter((e) => e.rank <= 2);
  const ge = el("div", "elu-grid");
  ge.innerHTML = exec.map((e) => `<button class="elu-mini${e.rank <= 1 ? " is-exec" : ""}" data-code="${e.code || ""}" data-n="${esc(e.prenom)} ${esc(e.nom)}" title="${esc(e.fonction)}">${avatar(e)}<span class="t"><b>${esc(e.prenom)} ${esc(e.nom)}</b><small>${esc(e.rank <= 1 ? e.role + " · " + (e.commune || "") : e.commune || e.fonction)}</small></span></button>`).join("");
  ge.onclick = (ev) => { const b = ev.target.closest(".elu-mini"); if (b && b.dataset.code) openElu(b.dataset.code, S.data.elusByCode[b.dataset.code].findIndex((x) => `${x.prenom} ${x.nom}` === b.dataset.n)); };
  body.appendChild(ge);
  body.appendChild(el("p", "muted", `Président, vice-présidents et Bureau (${exec.length}). Les ${S.data.elus.length - exec.length} autres titulaires du Conseil syndical sont sur la carte, chacun sur sa commune. Source : <a href="https://www.scot-pbs.fr/le-trombinoscot/" target="_blank" rel="noopener">trombinoscope</a>.`));
}

function renderCommune(body) {
  if (!S.selected) {
    body.appendChild(el("p", "lead", "Choisissez une commune : ses chiffres logement, foncier et risques, et tous les avis rendus par le syndicat à son sujet."));
    const tools = el("div", "row");
    const q = el("input", "select"); q.type = "search"; q.placeholder = "Filtrer les 166 communes…"; q.value = S.comFilter || "";
    const so = el("select", "select", [["nom", "Tri : nom"], ["pop", "Tri : population"], ["avis", "Tri : avis du syndicat"], ["ind", "Tri : indicateur affiché"]]
      .map(([k, t]) => `<option value="${k}" ${S.comSort === k ? "selected" : ""}>${t}</option>`).join(""));
    tools.append(q, so); body.appendChild(tools);
    const list = el("div", "com-list"); body.appendChild(list);
    const I = INDIC[S.ind];
    const draw = () => {
      const f = norm(q.value.trim());
      const key = { nom: (a, b) => a.nom.localeCompare(b.nom, "fr"), pop: (a, b) => (b.population || 0) - (a.population || 0), avis: (a, b) => b.n_avis - a.n_avis,
        ind: (a, b) => (!I ? 0 : I.cats ? String(I.get(a) || "").localeCompare(String(I.get(b) || "")) : (I.get(b) ?? -1e9) - (I.get(a) ?? -1e9)) }[S.comSort || "nom"];
      const L = S.data.index.filter((c) => !f || norm(c.nom).includes(f)).sort(key);
      list.innerHTML = L.map((c) => `<button class="com-item" data-code="${c.code}"><span class="ci"><span class="n">${esc(c.nom)}</span>
        <span class="m">${esc(c.epci)} · ${fmt(c.population)} hab. · ${c.n_avis} avis</span>
        <span class="v">${I && I.get(c) != null ? esc(indValue(I, c)) : ""}</span></span></button>`).join("") || `<p class="muted">Aucune commune.</p>`;
    };
    q.oninput = () => { S.comFilter = q.value; draw(); };
    so.onchange = () => { S.comSort = so.value; draw(); };
    list.onclick = (e) => { const b = e.target.closest(".com-item"); if (b) selectCommune(b.dataset.code); };
    draw();
    return;
  }
  const c = S.data.byCode[S.selected];
  const back = el("button", "back-btn", "← Toutes les communes"); back.onclick = () => deselectCommune(); body.appendChild(back);
  body.appendChild(el("div", "fam", esc(c.epci) + (c.loi_littoral ? " · loi Littoral" : "") + (c.loi_montagne ? " · loi Montagne" : "")));
  const h = el("h3", "c-name", esc(c.nom)); body.appendChild(h);
  const evo = c.evol_pop_pct != null ? ` · ${c.evol_pop_pct > 0 ? "+" : ""}${fmt(c.evol_pop_pct, 1)} % depuis 2011` : "";
  body.appendChild(el("p", "muted", `${fmt(c.pop_2022 || c.population)} habitants (2022)${evo} · ${fmt(c.km2, 1)} km² · ${esc(c.densite_insee || "")}`));

  const kp = (v, lab, sub) => `<div class="kpi"><b>${v}</b><span>${lab}</span>${sub ? `<em>${sub}</em>` : ""}</div>`;
  const ev = (x) => (x == null ? "" : `${x > 0 ? "+" : ""}${x} % depuis 2022`);
  const E = S.data.elusByCode[c.code] || [];
  body.appendChild(el("h2", "section", E.length ? `Élu${E.length > 1 ? "s" : ""} au Syndicat mixte du SCoT` : "Représentation au Syndicat mixte"));
  if (E.length) body.appendChild(el("div", "elu-cards", E.map((e, k) => `<div class="elu-card" role="button" tabindex="0" data-k="${k}">${avatar(e, "av av-l")}<div><div class="r">${esc(e.role)}</div><b>${esc(e.civ)} ${esc(e.prenom)} ${esc(e.nom)}</b><div class="f">${esc(e.fonction)}${e.mandat ? ` · ${esc(e.mandat)}` : ""}</div></div></div>`).join("")));
  body.querySelectorAll(".elu-card").forEach((b) => (b.onclick = () => openElu(c.code, +b.dataset.k)));
  if (!E.length) body.appendChild(el("p", "muted", `Aucun titulaire du Conseil syndical n'est élu de ${esc(c.nom)} : la commune y est représentée par les délégués de ${esc(c.epci)}.`));
  body.appendChild(el("h2", "section", "Logement"));
  body.appendChild(el("div", "kpis", [
    kp(c.prix_maison_m2 ? fmt(c.prix_maison_m2) + " €" : "—", "le m², maisons", c.prix_maison_m2 ? ev(c.prix_maison_evol) || `${c.ventes_maison} ventes` : "trop peu de ventes"),
    kp(c.prix_appart_m2 ? fmt(c.prix_appart_m2) + " €" : "—", "le m², appartements", c.prix_appart_m2 ? ev(c.prix_appart_evol) || `${c.ventes_appart} ventes` : "trop peu de ventes"),
    kp(c.part_rs != null ? fmt(c.part_rs, 1) + " %" : "—", "résidences secondaires", c.res_secondaires != null ? `${fmt(c.res_secondaires)} logements (${c.rs_millesime})` : ""),
    kp(c.taux_vacance != null ? fmt(c.taux_vacance, 1) + " %" : "—", "vacance parc privé", c.vacants_prive_26 != null ? `${fmt(c.vacants_prive_26)} logements, dont ${fmt(c.vacants_2ans_26)} depuis 2 ans et plus` : "secret statistique"),
    kp(c.majoration_rs_pct ? "+" + c.majoration_rs_pct + " %" : "non", "majoration taxe d'habitation RS", c.locaux_majorables ? `${fmt(c.locaux_majorables)} locaux concernés` : ""),
  ].join("")));
  const sr = c.sru;
  const lls = sr && sr.lls != null ? sr.lls : c.lls_rpls;
  body.appendChild(el("div", "kpis", [
    kp(sr ? fmt(sr.taux, 1) + " %" : lls != null ? fmt(lls) : "—", sr ? `logements sociaux (objectif ${fmt(sr.cible)} %)` : "logements sociaux",
      sr ? `${fmt(sr.lls)} logements · loi SRU${sr.carencee ? " · <b class='warn-t'>commune carencée</b>" : sr.deficitaire ? " · déficitaire" : " · objectif atteint"}${sr.exemptee ? " · exemptée" : ""}` : lls != null ? "RPLS 2024 · non soumise à la loi SRU" : "non soumise à la loi SRU ; parc non diffusé"),
    kp(c.annees_revenu_70m2 != null ? fmt(c.annees_revenu_70m2, 1) + " ans" : "—", "de niveau de vie médian pour 70 m²", "effort d'achat (DVF × Filosofi)"),
  ].join("")));
  if (sr && sr.prelevement) body.appendChild(el("p", "muted", `Prélèvement SRU 2026 : ${fmt(sr.prelevement)} €.`));

  body.appendChild(el("h2", "section", "Urbanisme et construction"));
  const DU = { PLUi: "PLU intercommunal", PLU: "PLU communal", CC: "Carte communale", aucun: "Aucun document publié" };
  body.appendChild(el("div", "kpis", [
    kp(esc(DU[c.du_type] || "—"), c.du_approbation ? "approuvé le " + c.du_approbation.split("-").reverse().join("/") : c.du_type === "aucun" ? "règlement national d'urbanisme probable" : "",
      [c.du_versions > 1 ? `${c.du_versions} versions publiées` : "", c.du_psmv ? "+ plan de sauvegarde (PSMV)" : "", c.du_id ? `<a href="https://www.geoportail-urbanisme.gouv.fr/document/by-id/${esc(c.du_id)}" target="_blank" rel="noopener">voir sur le Géoportail ↗</a>` : ""].filter(Boolean).join(" · ")),
    kp(fmt(c.log_aut_5ans), `logements autorisés ${esc(c.sitadel_periode || "")}`, c.log_aut_5ans_1000hab != null ? `${fmt(c.log_aut_5ans_1000hab, 1)} par an pour 1 000 habitants · ${fmt(c.log_com_5ans)} commencés` : ""),
  ].join("")));
  if (c.log_aut_an) body.appendChild(constrChart(c));
  const zb = el("div", "btn-row");
  zb.innerHTML = `<button class="btn" data-zon aria-pressed="${!!S.layers.zonage}">${S.layers.zonage ? "Masquer le zonage" : "Voir le zonage du PLU sur la carte"}</button>
    <a class="btn" href="https://www.geoportail-urbanisme.gouv.fr/map/#tile=1&lon=${c.centroid[0].toFixed(5)}&lat=${c.centroid[1].toFixed(5)}&zoom=14" target="_blank" rel="noopener">Carte du Géoportail ↗</a>`;
  zb.querySelector("[data-zon]").onclick = () => { setLayer("zonage", !S.layers.zonage); renderPanel(true); };
  body.appendChild(zb);

  body.appendChild(el("h2", "section", "Habitants et revenus"));
  body.appendChild(el("div", "kpis", [
    kp(c.niveau_vie_median ? fmt(c.niveau_vie_median) + " €" : "—", "niveau de vie médian (2021)", c.niveau_vie_median ? "par an et par unité de consommation" : "secret statistique"),
    kp(c.taux_pauvrete != null ? fmt(c.taux_pauvrete, 1) + " %" : "—", "taux de pauvreté", c.taux_pauvrete != null ? (c.d1_niveau_vie && c.d9_niveau_vie ? `10 % les plus modestes < ${fmt(c.d1_niveau_vie)} € · 10 % les plus aisés > ${fmt(c.d9_niveau_vie)} €` : "") : "publié au-delà de 1 000 ménages"),
  ].join("")));

  body.appendChild(el("h2", "section", "Foncier et risques"));
  body.appendChild(el("div", "kpis", [
    kp(c.conso_ha_2011_2025 != null ? fmt(c.conso_ha_2011_2025, 1) + " ha" : "—", "d'espaces consommés 2011-2025", "Cerema, base du suivi ZAN"),
    kp(c.catnat_total, "arrêtés CatNat depuis 1982", c.catnat_dernier ? "dernier : " + c.catnat_dernier.split("-").reverse().join("/") : ""),
    kp(c.pprn_approuves || 0, "PPRN approuvé(s)", c.pprn_prescrits ? c.pprn_prescrits + " prescrit(s)" : ""),
    kp(c.trait_de_cote ? "oui" : "non", "recul du trait de côte", c.trait_de_cote ? "liste nationale" : ""),
  ].join("")));
  // décisions du syndicat concernant la commune
  const D = (S.data.delibByCode[c.code] || []).slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  body.appendChild(el("h2", "section", `Avis et décisions du syndicat — ${D.length}`));
  if (D.length) {
    const tl = el("div", "timeline");
    tl.innerHTML = D.map((d) => `<div class="tl-item"><div class="tl-date">${esc(dateFr(d.date))}<br><small>${esc(d.instance)}</small></div>${delibCard(d, false)}</div>`).join("");
    body.appendChild(tl);
  } else body.appendChild(el("p", "muted", "Aucune décision publiée ne cite cette commune (ou elle n'a pas été reconnue dans le texte)."));
  const row = el("div", "btn-row");
  const fly = el("button", "btn primary", "Voir en 3D"); fly.onclick = () => flyCommune(c.code); row.appendChild(fly);
  const pr = el("button", "btn", "Imprimer la fiche"); pr.onclick = () => window.print(); row.appendChild(pr);
  body.appendChild(row);
  body.appendChild(el("p", "muted", "Sources : DVF (DGFiP), LOVAC 2026, INSEE (recensement 2021, Filosofi 2021), inventaire SRU 2025, RPLS 2024, Sitadel, Géoportail de l'urbanisme, DGFiP REI 2025, Cerema, Géorisques, délibérations publiées sur scot-pbs.fr. Données publiques, non validées par le Syndicat mixte."));
}

// logements autorisés (barres) et commencés (points) par an
function constrChart(c) {
  const ys = Object.keys(c.log_aut_an).sort();
  const w = 380, h = 110, pad = 16;
  const max = Math.max(1, ...ys.map((y) => Math.max(c.log_aut_an[y], c.log_com_an[y] || 0)));
  const bw = (w - 10) / ys.length;
  const svg = d3.create("svg").attr("viewBox", `0 0 ${w} ${h}`).attr("class", "chart ychart").attr("role", "img")
    .attr("aria-label", `Logements autorisés par an à ${c.nom}, ${ys[0]} à ${ys[ys.length - 1]}`);
  ys.forEach((y, i) => {
    const g = svg.append("g").attr("transform", `translate(${5 + i * bw},0)`);
    const a = c.log_aut_an[y], m = c.log_com_an[y] || 0, H = h - pad - 14;
    g.append("rect").attr("x", 3).attr("width", bw - 6).attr("y", h - pad - (a / max) * H).attr("height", (a / max) * H).attr("fill", "var(--accent)").attr("opacity", 0.8).attr("rx", 2)
      .append("title").text(`${y} : ${a} autorisés, ${m} commencés`);
    g.append("circle").attr("cx", bw / 2).attr("cy", h - pad - (m / max) * H).attr("r", 2.6).attr("fill", "#E4572E");
    if (a) g.append("text").attr("x", bw / 2).attr("y", h - pad - (a / max) * H - 3).attr("text-anchor", "middle").attr("class", "num").text(a);
    g.append("text").attr("x", bw / 2).attr("y", h - 3).attr("text-anchor", "middle").attr("class", "yl").text("’" + y.slice(2));
  });
  const wrap = el("figure", "constr");
  wrap.appendChild(svg.node());
  wrap.appendChild(el("figcaption", "muted", `<span class="sw" style="background:var(--accent)"></span> autorisés &nbsp; <span class="dot" style="background:#E4572E"></span> commencés · Sitadel (SDES)`));
  return wrap;
}

/* ---------------- zonage du PLU : zone sous le clic (API Carto du Géoportail) ---------------- */
async function zonePopup(lngLat, code) {
  const c = S.data.byCode[code];
  if (S.zpop) S.zpop.remove();
  hover(null);
  const pop = S.zpop = new maplibregl.Popup({ maxWidth: "320px" }).setLngLat(lngLat).setHTML(`<b>${esc(c.nom)}</b><br><span class="muted">Recherche de la zone…</span>`).addTo(S.map);
  pop.on("close", () => { if (S.zpop === pop) S.zpop = null; });
  const open = () => `<button class="lnk" data-fiche="${code}">Fiche de ${esc(c.nom)} →</button>`;
  const wire = () => { const b = pop.getElement() && pop.getElement().querySelector("[data-fiche]"); if (b) b.onclick = () => { pop.remove(); selectCommune(code, false); }; };
  try {
    const geom = encodeURIComponent(JSON.stringify({ type: "Point", coordinates: [+lngLat.lng.toFixed(6), +lngLat.lat.toFixed(6)] }));
    const r = await fetch(`https://apicarto.ign.fr/api/gpu/zone-urba?geom=${geom}`);
    if (!r.ok) throw new Error(r.status);
    const f = ((await r.json()).features || [])[0];
    if (!f) { pop.setHTML(`<b>${esc(c.nom)}</b><br>Pas de zonage publié ici (${c.du_type === "CC" ? "carte communale sans zonage détaillé" : "règlement national d'urbanisme ou document non numérisé"}).<br>${open()}`); return wire(); }
    const p = f.properties;
    const TZ = { U: "zone urbaine", AUc: "zone à urbaniser (constructible)", AUs: "zone à urbaniser (fermée)", A: "zone agricole", N: "zone naturelle et forestière", ZC: "secteur constructible (carte communale)", ZnC: "secteur non constructible (carte communale)" };
    const fic = p.nomfic ? String(p.nomfic).split("#")[0] : "";
    const reg = p.urlfic || (fic && p.gpu_doc_id ? `https://www.geoportail-urbanisme.gouv.fr/api/document/${p.gpu_doc_id}/files/${encodeURIComponent(fic)}` : "");
    const doc = String(p.idurba || "").replace(/^(\w+?)_(PLUi?|CC|PSMV)_(\d{4})(\d{2})(\d{2}).*/, "$2 approuvé le $5/$4/$3");
    pop.setHTML(`<div class="zp"><span class="zp-code" style="background:${(LAYERS.zonage.scale.find(([, t]) => t === String(p.typezone).replace(/[cs]$/, "")) || ["#94A3B8"])[0]}">${esc(p.libelle)}</span>
      <b>${esc(p.libelong || TZ[p.typezone] || p.typezone)}</b><br><span class="muted">${esc(TZ[p.typezone] || p.typezone)} · ${esc(c.nom)}${doc && doc !== p.idurba ? " · " + esc(doc) : ""}</span><br>
      ${reg ? `<a href="${esc(reg)}" target="_blank" rel="noopener">Règlement de la zone (PDF) ↗</a><br>` : ""}${open()}<br><small class="muted">Géoportail de l'urbanisme</small></div>`);
    wire();
  } catch (err) {
    pop.setHTML(`<b>${esc(c.nom)}</b><br>Le Géoportail ne répond pas pour l'instant.<br>${open()}`); wire();
  }
}

/* ---------------- onglet « Le SCoT » : le document en vigueur (Géoportail de l'urbanisme) ---------------- */
function renderScot(body) {
  const D = S.data.scot;
  const P = Object.fromEntries(D.pieces.map((p) => [p.cle, p]));
  const pub = (D.publication || "").split(" ")[0];
  body.appendChild(el("p", "lead", `Le Schéma de cohérence territoriale fixe, pour les 166 communes, les grands choix d'aménagement que les PLU doivent respecter. Voici le document en vigueur, tel qu'il est publié sur le Géoportail de l'urbanisme.`));
  body.appendChild(el("div", "scot-status", `<span class="dot"></span><div><b>En vigueur</b> · approuvé le 11 décembre 2025, modifié le 8 octobre 2026<br><small>Publié sur le Géoportail le ${esc(pub)} · ${esc(D.producteur || "")}</small></div>`));

  body.appendChild(el("h2", "section", "Les trois pièces du SCoT"));
  const ROLE = {
    pas: ["Le projet", "Le projet politique pour le territoire : ce que les élus veulent pour les 20 prochaines années."],
    doo: ["Les règles", "Les orientations et objectifs que les PLU, PLUi et cartes communales doivent respecter. C'est la pièce opposable."],
    daac: ["Le commerce", "Où peuvent s'implanter les commerces, l'artisanat et la logistique, et à quelles conditions."],
  };
  const g = el("div", "scot-pieces");
  g.innerHTML = ["pas", "doo", "daac"].filter((k) => P[k]).map((k) => `<a class="scot-piece" href="${esc(P[k].url)}" target="_blank" rel="noopener">
      <span class="sp-k">${esc(P[k].court)}</span><span class="sp-r">${ROLE[k][0]}</span><b>${esc(P[k].titre)}</b><small>${ROLE[k][1]}</small><span class="sp-dl">Ouvrir le PDF ↗</span></a>`).join("");
  body.appendChild(g);

  body.appendChild(el("h2", "section", "De 2017 à aujourd'hui"));
  const tl = el("ol", "scot-tl");
  tl.innerHTML = D.etapes.map((e, i) => {
    const key = e.titre.startsWith("Suspension") ? "warn" : e.titre.startsWith("Approbation") || e.titre.startsWith("Évolution") ? "key" : "";
    const links = [e.pdf ? `<a href="${esc(e.pdf)}" target="_blank" rel="noopener">Pièce officielle ↗</a>` : "",
      e.delib_id ? `<button class="lnk" data-delib="${esc(e.date)}">Voir dans les délibérations</button>` : "",
      ...(e.annexes || []).map((a) => `<a href="${esc(a.pdf)}" target="_blank" rel="noopener">${esc(a.titre)} ↗</a>`)].filter(Boolean).join(" · ");
    const coms = e.communes ? `<div class="st-coms" data-i="${i}">${e.communes.map((k) => `<button class="chip" data-code="${k}">${esc(S.data.byCode[k].nom)}</button>`).join("")}</div>` : "";
    return `<li class="${key}"><time>${esc(dateFr(e.date))}</time><b>${esc(e.titre)}</b><p>${esc(e.detail)}</p>${coms}${links ? `<div class="st-links">${links}</div>` : ""}${e.source ? `<small class="muted">Source : ${esc(e.source)}</small>` : ""}</li>`;
  }).join("");
  tl.onclick = (ev) => {
    const ch = ev.target.closest("[data-code]"); if (ch) return selectCommune(ch.dataset.code);
    const d = ev.target.closest("[data-delib]");
    if (d) { S.df = { annee: d.dataset.delib.slice(0, 4), instance: "", type: "SCoT (procédure)", avis: "", q: "", commune: "" }; setTab("deliberations"); }
  };
  tl.onmouseover = (ev) => { const b = ev.target.closest(".st-coms"); if (b && !b.dataset.on) { b.dataset.on = 1; flashCommunes(D.etapes[b.dataset.i].communes, true); } };
  tl.onmouseout = (ev) => { const b = ev.target.closest(".st-coms"); if (b && !b.contains(ev.relatedTarget)) { delete b.dataset.on; flashCommunes(D.etapes[b.dataset.i].communes, false); } };
  body.appendChild(tl);

  body.appendChild(el("h2", "section", "Les annexes"));
  const ul = el("ul", "scot-annexes");
  ul.innerHTML = D.pieces.filter((p) => p.rubrique === "Annexes").map((p) => `<li><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.titre)} ↗</a></li>`).join("");
  body.appendChild(ul);

  const row = el("div", "btn-row");
  row.innerHTML = `<button class="btn" data-zon>${S.layers.zonage ? "Masquer le zonage des PLU" : "Voir le zonage des PLU sur la carte"}</button><a class="btn" href="${esc(D.source)}" target="_blank" rel="noopener">Fiche sur le Géoportail ↗</a>`;
  row.querySelector("[data-zon]").onclick = () => { setLayer("zonage", !S.layers.zonage); renderPanel(true); };
  body.appendChild(row);
  body.appendChild(el("p", "muted", `Le trait pointillé sur la carte est le périmètre officiel du SCoT. Source : <a href="${esc(D.source)}" target="_blank" rel="noopener">Géoportail de l'urbanisme</a>, document ${esc(D.nom_normalise || "")}.`));
}

/* ---------------- légende : chaque calque actif, avec son bouton pour le retirer ---------------- */
function renderLegend() {
  const lg = $("#legend");
  lg.innerHTML = "";
  const dl = S.tab === "deliberations";
  const x = (what, label) => `<button class="lg-x" data-off="${what}" aria-label="Retirer ${esc(label)}" title="Retirer">✕</button>`;
  if (dl) {
    lg.appendChild(el("div", "lg", `<div class="lg-t">Délibérations <small>(onglet actif)</small></div><div class="lg-scale">${["favorable", "favorable avec réserves", "défavorable", "approuvé"].map((a) => `<span><i style="background:${AVIS_C[a]}"></i>${a}</span>`).join("")}</div>`));
  } else if (S.ind) {
    const I = INDIC[S.ind];
    let items;
    if (I.cats) items = Object.values(I.cats).map(([c, t]) => `<span><i style="background:${c}"></i>${esc(t)}</span>`);
    else {
      const b = I.breaks, r = I.ramp;
      const lab = (i) => i === 0 ? `< ${fmt(b[0], 1)}` : i === b.length ? `≥ ${fmt(b[b.length - 1], 1)}` : `${fmt(b[i - 1], 1)} – ${fmt(b[i], 1)}`;
      items = b.concat([null]).map((_, i) => `<span><i style="background:${r[i]}"></i>${lab(i)}</span>`).concat([`<span><i style="background:${ND()}"></i>n.d.</span>`]);
    }
    lg.appendChild(el("div", "lg lg-ind", `<div class="lg-t"><button class="lg-name" data-open="1" title="Changer d'indicateur">${esc(I.short)}${I.unit ? ` <small>(${esc(I.unit.trim())})</small>` : ""} <span aria-hidden="true">▾</span></button>${x("ind", I.short)}</div><div class="lg-scale">${items.join("")}</div>`));
  }
  const over = LAYER_ORDER.filter((k) => S.layers[k] && !(dl && k === "elus"));
  if (over.length) lg.appendChild(el("div", "lg lg-over", over.map((k) => `<span class="lg-chip">${LAYERS[k].scale ? LAYERS[k].scale.map(([c, t]) => `<span class="lg-mini"><i style="background:${c}"></i>${t}</span>`).join("") : `<span class="sw" style="background:${LAYERS[k].color}"></span>`}${esc(LAYERS[k].short)}${x(k, LAYERS[k].short)}</span>`).join("")));
  if (!lg.children.length) lg.appendChild(el("div", "lg lg-empty", `Aucun calque affiché · <button class="lnk" data-open="1">ouvrir les calques</button>`));
}

/* ---------------- init ---------------- */
async function init() {
  document.body.dataset.theme = S.theme;
  if (INTRO) document.body.classList.add("is-intro");
  $("#btn-theme").setAttribute("aria-pressed", String(S.theme === "dark"));
  await loadData();
  const st = $("#intro-stats"); if (st) st.innerHTML = `<span><b>166</b> communes</span><span><b>${fmt(S.data.delibs.length)}</b> décisions depuis 2017</span><span><b>${Object.keys(INDIC).length}</b> indicateurs</span>`;
  buildMap();
  S.map.once("style.load", buildElusMarkers);
  renderPanel();
  for (const b of document.querySelectorAll(".tab")) b.onclick = () => { if (b.dataset.tab === "commune" && S.selected) { setTab("commune"); return; } setTab(b.dataset.tab); renderLegend(); };
  $("#btn-theme").onclick = () => setTheme(S.theme === "dark" ? "light" : "dark");
  $("#btn-layers").onclick = (e) => { e.stopPropagation(); openLayers(!$("#layers-pop").classList.contains("is-open")); };
  $("#btn-layers").querySelector(".n").textContent = activeCount() || "";
  document.addEventListener("click", (e) => { const p = $("#layers-pop"); const path = e.composedPath(); if (p.classList.contains("is-open") && !path.includes(p) && !path.includes($("#legend"))) openLayers(false); });
  $("#legend").onclick = (e) => {
    const off = e.target.closest("[data-off]");
    if (off) { const k = off.dataset.off; if (k === "ind") setInd(null); else setLayer(k, false); return; }
    if (e.target.closest("[data-open]")) { e.stopPropagation(); openLayers(true); }
  };
  $("#btn-orbit").onclick = () => toggleOrbit(!S.orbit);
  $("#btn-elus").setAttribute("aria-pressed", String(!!S.layers.elus));
  $("#btn-elus").onclick = () => { setLayer("elus", !S.layers.elus); if (S.layers.elus && S.tab === "deliberations") setTab("territoire"); };
  document.addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() !== "e" || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
    $("#btn-elus").click();
  });
  showPanel(true);
  $("#panel-x").onclick = (e) => { e.stopPropagation(); showPanel(false); $("#btn-panel").focus(); };
  $("#btn-panel").onclick = () => { const on = document.body.classList.contains("no-panel"); showPanel(on); if (on) $("#panel .tab.is-active").focus(); };
  $("#elu-modal").onclick = (e) => { if (e.target.id === "elu-modal") closeElu(); };
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if ($("#elu-modal").classList.contains("is-open")) return closeElu();
    if ($("#layers-pop").classList.contains("is-open")) { openLayers(false); $("#btn-layers").focus(); }
  });
  $("#search").addEventListener("change", (e) => {
    const n = norm(e.target.value.trim());
    if (!n) return;
    const c = S.data.index.find((x) => norm(x.nom) === n) || S.data.index.find((x) => norm(x.nom).startsWith(n));
    if (c) { selectCommune(c.code); e.target.value = ""; e.target.blur(); }
  });
  $("#panel").addEventListener("click", (e) => { if (e.target.closest(".tabs") && matchMedia("(max-width: 860px)").matches) $("#panel").classList.add("is-expanded"); });
  window.addEventListener("popstate", applyRoute);
  if (!INTRO) $("#intro").remove();
  window.demo = {
    S, get map() { return S.map; }, setInd, setLayer, selectCommune, deselectCommune, setTab, showPanel, setTheme, setBasemap, toggleOrbit, filtered,
    delibCommune, openElu, closeElu, setElusLayer, openLayers, hideAll, resetLayers,
    setFilter: (k, v) => { S.df[k] = v; refreshDelibMap(); renderPanel(true); },
    whenIdle: () => new Promise((r) => { S.map.once("idle", r); setTimeout(r, 15000); }),
    whenReady: () => new Promise((r) => { const t = setInterval(() => { if (S.ready) { clearInterval(t); r(); } }, 100); }),
  };
}

init().catch((e) => { console.error(e); document.body.insertAdjacentHTML("beforeend", `<pre style="position:fixed;inset:auto 0 0 0;background:#fee;color:#900;padding:12px;z-index:99">${esc(e.message)}</pre>`); });
