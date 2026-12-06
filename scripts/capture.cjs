/* Captures et contrôles automatiques du démonstrateur (critères D1-D9 de progress.json).
   Chromium HEADLESS uniquement (aucune fenêtre). Playwright est pris dans demo-avant-apres/node_modules.
   Usage : node scripts/capture.cjs [url]   (défaut http://127.0.0.1:8765/)  → captures/*.png, captures/rapport.json */
const path = require("path");
const fs = require("fs");
const { createRequire } = require("module");
const PW_ROOT = process.env.PW_ROOT || __filename; // playwright resolved from this repo (npm i playwright) or from PW_ROOT
const { chromium } = createRequire(PW_ROOT)("playwright");

const BASE = process.argv[2] || "http://127.0.0.1:8765/";
// Le DNS du Mac peut tomber (NextDNS) : on résout les hôtes distants par DoH (1.1.1.1) et on les passe à Chromium.
const { execFileSync } = require("child_process");
const HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com", "data.geopf.fr", "s3.amazonaws.com", "elevation-tiles-prod.s3.amazonaws.com",
  "mapsref.brgm.fr", "tiles.openfreemap.org"];
function resolverRules() {
  const rules = [];
  for (const h of HOSTS) {
    try {
      const ip = execFileSync("curl", ["--doh-url", "https://1.1.1.1/dns-query", "-s", "-o", "/dev/null", "-m", "15", "-w", "%{remote_ip}", `https://${h}/`]).toString().trim();
      if (ip) rules.push(`MAP ${h} ${ip}`);
    } catch (e) { /* hôte injoignable : Chromium tentera le DNS système */ }
  }
  return rules.join(",");
}
const RULES = resolverRules();
console.log("résolution DoH :", RULES || "(aucune)");
const OUT = path.join(__dirname, "..", "captures");
fs.mkdirSync(OUT, { recursive: true });
const report = { base: BASE, date: new Date().toISOString(), scenarios: [], console_errors: [], page_errors: [], perf: {} };

async function newPage(browser, viewport, url) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: "fr-FR", colorScheme: "light" });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") report.console_errors.push({ url, text: m.text().slice(0, 300) }); });
  page.on("response", (r) => { if (r.status() >= 400) (report.http_errors = report.http_errors || []).push(`${r.status()} ${r.url().slice(0, 160)}`); });
  page.on("pageerror", (e) => report.page_errors.push({ url, text: String(e).slice(0, 300) }));
  const t0 = Date.now();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  try { await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }); }
  catch (e) { // un fond de carte distant lent : on recharge une fois
    report.retries = (report.retries || 0) + 1;
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 90000 });
  }
  const t = Date.now() - t0;
  const nav = await page.evaluate(() => ({ dcl: Math.round(performance.timing.domContentLoadedEventEnd - performance.timing.navigationStart), now: Math.round(performance.now()) }));
  return { page, ctx, ready_ms: t, nav };
}
const idle = (page) => page.evaluate(() => window.demo.whenIdle());
const shot = async (page, name) => { await page.waitForTimeout(600); await page.screenshot({ path: path.join(OUT, name), fullPage: false }); report.scenarios.push(name); console.log("✓", name); };

(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl", "--disable-dev-shm-usage",
    ...(RULES ? [`--host-resolver-rules=${RULES}`] : [])] });
  try {
    // 0. intro (vue globe, avant la fin du vol)
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR" });
      const page = await ctx.newPage();
      await page.goto(BASE, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1800);
      await page.screenshot({ path: path.join(OUT, "00-intro.png") }); report.scenarios.push("00-intro.png"); console.log("✓ 00-intro.png");
      await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
      await shot(page, "00b-apres-intro.png");
      await ctx.close();
    }
    // 1. desktop clair, sans intro
    const d = await newPage(browser, { width: 1440, height: 900 }, BASE + "?intro=0");
    report.perf.desktop = { ready_ms: d.ready_ms, ...d.nav };
    const p = d.page;
    await shot(p, "01-territoire.png");
    // D2 : 166 communes + clic
    report.communes = await p.evaluate(() => window.demo.S.data.communes.features.length);
    await p.evaluate(() => { window.demo.setLayer("deb", true); window.demo.setLayer("sub", true); window.demo.setLayer("choro", true); });
    await idle(p); await shot(p, "02-enjeux.png");
    report.legend_items = await p.evaluate(() => document.querySelectorAll("#legend .lg").length);
    // couches ajoutées : priorité SFN et friches
    await p.evaluate(() => { for (const l of ["deb", "sub", "choro"]) window.demo.setLayer(l, false); window.demo.setLayer("prio", true); window.demo.setLayer("friches", true); });
    await idle(p); await shot(p, "02b-priorite-friches.png");
    report.friches = await p.evaluate(() => window.demo.S.data.friches.features.length);
    await p.evaluate(() => { window.demo.setLayer("prio", false); window.demo.setLayer("friches", false); });
    // D6 : secteurs
    for (const id of ["cote-sud", "adour", "soule"]) {
      await p.evaluate((id) => window.demo.flySector(id), id);
      await p.waitForTimeout(3600); await idle(p); await shot(p, `03-secteur-${id}.png`);
    }
    // commune
    await p.evaluate(() => window.demo.selectCommune("64483"));
    await p.waitForTimeout(3000); await idle(p); await shot(p, "04-commune-saint-jean-de-luz.png");
    report.commune_panel = await p.evaluate(() => ({ titre: document.querySelector("#panel-body h3")?.textContent, kpis: document.querySelectorAll("#panel-body .kpi").length, reco: document.querySelectorAll("#panel-body .card").length }));
    // clic réel sur la carte au centre (test D2)
    const name = await p.evaluate(async () => { const m = window.demo.map; const c = m.getCenter(); const f = m.queryRenderedFeatures(m.project(c), { layers: ["communes-fill"] })[0]; return f ? f.properties.nom : null; });
    report.click_center_feature = name;
    // comparateur
    await p.evaluate(() => { window.demo.S.compare = { enjeu: "submersion", contexte: "littoral", picked: [] }; window.demo.setTab("comparer"); });
    await shot(p, "05-comparateur.png");
    report.compare_cols = await p.evaluate(() => document.querySelectorAll("#panel-body .ccol").length);
    // fiche
    await p.evaluate(() => { window.demo.setTab("solutions"); window.demo.openFiche("marais-retrolittoraux"); });
    await shot(p, "06-fiche.png");
    report.fiches = await p.evaluate(() => window.demo.S.data.fiches.length);
    report.banner = await p.evaluate(() => document.querySelector(".banner")?.textContent.trim().slice(0, 120));
    // thème sombre + ortho
    await p.evaluate(() => { window.demo.closeFiche(); window.demo.setTab("enjeux"); window.demo.goHome(); window.demo.setTheme("dark"); });
    await p.waitForTimeout(2500); await idle(p);
    await p.evaluate(() => window.demo.setBasemap("ortho"));
    await idle(p); await shot(p, "07-sombre-ortho.png");
    await p.evaluate(() => { window.demo.flySector("adour"); });
    await p.waitForTimeout(3800); await idle(p); await shot(p, "08-sombre-adour-3d.png");
    await d.ctx.close();
    // 2. mobile
    const m = await newPage(browser, { width: 390, height: 844 }, BASE + "?intro=0");
    report.perf.mobile = { ready_ms: m.ready_ms, ...m.nav };
    await shot(m.page, "09-mobile.png");
    report.mobile_scroll = await m.page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: innerWidth }));
    await m.page.evaluate(() => window.demo.selectCommune("64102"));
    await m.page.waitForTimeout(3000); await idle(m.page); await shot(m.page, "10-mobile-commune.png");
    await m.page.evaluate(() => window.demo.openFiche("noues"));
    await shot(m.page, "11-mobile-fiche.png");
    await m.ctx.close();
  } finally {
    await browser.close();
  }
  // Un service de tuiles (WMTS/WMS) renvoie 404 pour une tuile vide : ce n'est pas une erreur de l'application.
  // On l'isole, mais on la garde dans le rapport.
  // Erreurs des services de tuiles externes (IGN derrière un pare-feu applicatif qui limite les rafales de tests, BRGM, AWS) :
  // isolées et comptées, mais elles ne sont pas des erreurs de l'application.
  const ext = (report.http_errors || []).filter((u) => /^\d{3} https:\/\/(data\.geopf\.fr|mapsref\.brgm\.fr|s3\.amazonaws\.com|elevation-tiles-prod|tiles\.openfreemap\.org)/.test(u));
  const nRes = report.console_errors.filter((e) => /Failed to load resource/.test(e.text)).length;
  report.tile_404 = ext.filter((u) => u.startsWith("404")).length;
  report.erreurs_services_externes = ext.length;
  report.console_errors_app = report.console_errors.length - Math.min(nRes, ext.length);
  report.ok = report.page_errors.length === 0 && report.console_errors_app === 0 && (report.http_errors || []).length === ext.length;
  fs.writeFileSync(path.join(OUT, "rapport.json"), JSON.stringify(report, null, 1));
  console.log(JSON.stringify({ ...report, scenarios: report.scenarios.length }, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
