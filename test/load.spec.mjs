// Load tests: the workspace opens before the geometry engine is ready, the engine's note and its failure message,
// and the site working offline on a second visit through its service worker (src/loadui.js, src/sw.js).
// Case 1 runs on both builds; 2-4 need the engine as a separate download, so they run on the site only.
// The config blocks service workers for every other spec; case 4 allows one in its own context.
// The offline case does not assert on requestfailed: Chromium reports a worker request answered by the service worker a second time as a failed network leg.
import { test, expect } from "@playwright/test";
import { readdirSync, readFileSync, writeFileSync, mkdtempSync, cpSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve } from "../mcp/serve.mjs";
import { helperLists } from "../tools/helper-files.mjs";
import { watchErrors, buildOf, quarantine } from "./helpers.mjs";

test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { if (localStorage.getItem("jumpstart.face") === null) localStorage.setItem("jumpstart.face", "original"); } catch {} }); });

const HELPER_COUNT = helperLists().precache.length; // the helper files the service worker saves at install (tools/helper-files.mjs "precache"); "on-use" ones (the Floor Planner) are kept only once fetched
// jumpstart-3d: the big extras are cached on first open (build.mjs lazyModule): Marble Run Maker, and from the JumpStart original 3.0.8.4-3.0.8.62
// Scan Studio and the shape library's picture sheet, from 3.0.8.63-3.0.8.90 the Trophy, Fitted Case, Lamp and Gameboard makers and the sketch shapes. test/helperpages.test.mjs checks this list against docs/sw.js.
// jumpstart-3d: Send to Class Quest's code stream (beamcode) and the Academy window (academy) load on first use too, but the service
// worker saves them at install (lazy-precache, so they work offline after a first visit): they count with the chunks below.
const ON_USE_CHUNK = /^(marble|scanstudio|kitthumbs|trophy|fitcasecmd|lampcmd|gameboardcmd|sketchshapes)-/; // jumpstart-3d
const CHUNK_COUNT = readdirSync("docs").filter((f) => /-[A-Z0-9]{8}\.js$/.test(f) && !ON_USE_CHUNK.test(f)).length; // the site build's split chunks the service worker saves at install // jumpstart-3d: all on-use extras left out
const NOT_SINGLE = "the single file embeds the engine";
const SITE_ONLY = "the install manifest is part of the site build";
const meshes = (page) => page.evaluate(() => window.__app.scene.meshes().length);

test("the engine note and the splash are gone once the kernel is ready", async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.goto(info.project.use.baseURL);
  await page.waitForFunction(() => window.__app && window.__app.kernel && window.__app.kernel.ready, null, { timeout: 90_000 });
  await expect(page.locator("#engine")).toBeHidden();
  await expect(page.locator("#loading")).toBeHidden({ timeout: 20_000 });
  expect(await page.evaluate(() => window.__app.kernel.ready)).toBe(true);
  expect(errors).toEqual([]);
});

test("the workspace works while the engine downloads; shapes appear when it is ready", async ({ page }, info) => {
  test.skip(buildOf(info) !== "site", NOT_SINGLE);
  const errors = watchErrors(page);
  let open;
  const gate = new Promise((r) => { open = r; });
  await page.route("**/occt-gz.wasm", async (r) => { await gate; await r.continue(); });
  try {
    await page.goto(info.project.use.baseURL);
    await expect(page.locator("#loading")).toBeHidden({ timeout: 20_000 });
    expect(await page.evaluate(() => window.__app.kernel.ready)).toBe(false);
    await expect(page.locator("#engine")).toBeVisible();
    await expect(page.locator("#engine")).toContainText("Loading the geometry engine");
    await page.click("#mode-advanced");
    await expect(page.locator("#app")).toHaveAttribute("data-mode", "advanced");
    await page.click("#mode-beginner");
    await expect(page.locator("#app")).toHaveAttribute("data-mode", "beginner");
    await page.evaluate(() => JS3D.add("box"));
    expect(await page.evaluate(() => window.__store.doc.bodies.length)).toBe(1);
    expect(await meshes(page)).toBe(0);
  } finally {
    open(); // always let the download go, so a failed assert does not leave the route hanging
  }
  await page.evaluate(() => JS3D.ready());
  expect(await meshes(page)).toBe(1);
  await expect(page.locator("#engine")).toBeHidden();
  expect(errors).toEqual([]);
});

test("a failed engine download says so and leaves the workspace usable", async ({ page }, info) => {
  test.skip(buildOf(info) !== "site", NOT_SINGLE);
  watchErrors(page); // the 404 and the engine's error are expected here
  await page.route("**/occt-gz.wasm", (r) => r.fulfill({ status: 404, body: "" }));
  await page.goto(info.project.use.baseURL);
  await expect(page.locator(".toast.err")).toContainText("couldn't start", { timeout: 20_000 }); // lasts about 5 s
  await expect(page.locator("#loading")).toBeHidden({ timeout: 20_000 });
  await expect(page.locator("#engine.err")).toContainText("couldn't start");
  await expect(page.locator("#engine.err")).toContainText("(404)");
  await page.click("#mode-advanced");
  await expect(page.locator("#app")).toHaveAttribute("data-mode", "advanced");
});

test("the site manifest and its icons load at their declared sizes", async ({ page }, info) => {
  test.skip(buildOf(info) !== "site", NOT_SINGLE);
  const baseURL = info.project.use.baseURL;
  await page.goto(baseURL);
  const manifestResponse = await page.request.get(new URL("manifest.webmanifest", baseURL).href);
  expect(manifestResponse.status()).toBe(200);
  expect(manifestResponse.headers()["content-type"]).toBe("application/manifest+json");
  const manifest = await manifestResponse.json();
  expect(manifest).toMatchObject({
    name: "JumpStart 3D",
    short_name: "JumpStart 3D",
    start_url: "./",
    scope: "./",
    display: "standalone",
    background_color: "#eef1f4",
    theme_color: "#1b232d",
  });
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "manifest.webmanifest");
  expect(manifest.icons).toEqual([
    { src: "icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "favicon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
  ]);

  for (const icon of manifest.icons) {
    expect(icon.purpose).toBe("any");
    const url = new URL(icon.src, baseURL).href;
    const response = await page.request.get(url);
    expect(response.status(), icon.src).toBe(200);
    const [width, height] = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }, url);

    if (icon.type === "image/png") {
      const [expectedWidth, expectedHeight] = icon.sizes.split("x").map(Number);
      expect([width, height], icon.src).toEqual([expectedWidth, expectedHeight]);
    } else {
      expect(icon.type, icon.src).toBe("image/svg+xml");
      expect(icon.sizes, icon.src).toBe("any");
      expect(width, icon.src).toBeGreaterThan(0);
      expect(height, icon.src).toBeGreaterThan(0);
    }
  }
});

test("the single file has no web manifest link", async ({ page }, info) => {
  test.skip(buildOf(info) !== "single", SITE_ONLY);
  await page.goto(info.project.use.baseURL);
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(0);
});

// quarantined: reloading a page with a service worker ends in "WebKit encountered an internal error" under Playwright on Linux
test("a second visit loads from the service worker and works offline", async ({ browser }, info) => {
  quarantine(info, ["site-webkit"], "WebKit's internal error on reload with a service worker");
  test.skip(buildOf(info) !== "site", NOT_SINGLE);
  test.setTimeout(240_000);
  const server = await serve("docs");
  let context;
  try {
    context = await browser.newContext({ viewport: { width: 1400, height: 880 }, serviceWorkers: "allow" });
    const page = await context.newPage();
    const errors = watchErrors(page);
    await page.addInitScript(() => { try { localStorage.setItem("jumpstart.chisel.intro", "1"); if (localStorage.getItem("jumpstart.face") === null) localStorage.setItem("jumpstart.face", "original"); } catch (e) {} });
    await page.goto(server.url);
    await page.waitForFunction(() => window.__app && window.__app.kernel && window.__app.kernel.ready, null, { timeout: 90_000 });
    const version = (await page.evaluate(() => fetch("sw.js").then((r) => r.text()))).match(/const VERSION = "([0-9a-f]{10})"/)[1];
    await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state), { timeout: 30_000 }).toBe("activated");
    const cached = await page.evaluate(async () => {
      const names = (await caches.keys()).filter((k) => k.startsWith("jumpstart-3d-"));
      return { names, entries: names.length ? (await (await caches.open(names[0])).keys()).length : 0 };
    });
    expect(cached).toEqual({ names: ["jumpstart-3d-" + version], entries: 4 + CHUNK_COUNT + HELPER_COUNT + readdirSync("docs/fonts").filter((f) => f.endsWith(".woff2")).length }); // the page, app, worker, engine, the helper pages and the fonts

    await server.close();
    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => window.__app && window.__app.kernel && window.__app.kernel.ready, null, { timeout: 90_000 });
    await expect(page.locator("#loading")).toBeHidden({ timeout: 20_000 });
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    await expect(page.locator(".toast", { hasText: "new version" })).toHaveCount(0);
    await page.evaluate(() => JS3D.add("box"));
    await page.evaluate(() => JS3D.ready());
    expect(await meshes(page)).toBe(1);
    expect(errors).toEqual([]);
  } finally {
    await context?.close();
    await server.close();
  }
});

// Upgrades. The previous build's service worker kept four files (plus the split chunks), no fonts and no helper pages; its cache name came from a hash we do not have, so a copy of docs/
// with the worker written back to that shape stands in for it ("oldbuild00"). The same server and browser then switch to the real docs/.
const OLD = "jumpstart-3d-oldbuild00";
const OLD_COUNT = 4 + CHUNK_COUNT; // the page, app, worker, engine and the split chunks
const FONT_COUNT = readdirSync("docs/fonts").filter((f) => f.endsWith(".woff2")).length;
const siteInto = (live, { old, without } = {}) => {
  rmSync(live, { recursive: true, force: true });
  mkdirSync(live, { recursive: true });
  cpSync("docs", live, { recursive: true });
  if (old) {
    rmSync(join(live, "fonts"), { recursive: true, force: true });
    const sw = readFileSync(join(live, "sw.js"), "utf8").replace(/const VERSION = "[0-9a-f]{10}";/, 'const VERSION = "oldbuild00";').replace(/const FONTS = \[.*\];/, "const FONTS = [];").replace(/const HELPERS = \[(.*)\];/, (m, list) => "const HELPERS = [" + list.split(",").filter((s) => !s.includes("helpers/")).join(",") + "];"); // the split chunks stay: the app cannot start without them
    writeFileSync(join(live, "sw.js"), sw);
  }
  if (without) rmSync(join(live, "fonts", without));
};
const cacheState = (page) => page.evaluate(async () => {
  const out = {};
  for (const k of (await caches.keys()).filter((k) => k.startsWith("jumpstart-3d-"))) out[k] = (await (await caches.open(k)).keys()).length;
  return out;
});
const installOldSite = async (live, browser, server) => {
  const context = await browser.newContext({ viewport: { width: 1400, height: 880 }, serviceWorkers: "allow" });
  const page = await context.newPage();
  await page.addInitScript(() => { try { localStorage.setItem("jumpstart.chisel.intro", "1"); if (localStorage.getItem("jumpstart.face") === null) localStorage.setItem("jumpstart.face", "original"); } catch (e) {} });
  await page.goto(server.url);
  await page.waitForFunction(() => window.__app && window.__app.kernel && window.__app.kernel.ready, null, { timeout: 90_000 });
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state), { timeout: 30_000 }).toBe("activated");
  expect(await cacheState(page)).toEqual({ [OLD]: OLD_COUNT });
  return { context, page };
};
const offlineStillWorks = async (context, page, server) => {
  await server.close();
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => window.__app && window.__app.kernel && window.__app.kernel.ready, null, { timeout: 90_000 });
  await expect(page.locator("#loading")).toBeHidden({ timeout: 20_000 });
  await page.evaluate(() => JS3D.add("box"));
  await page.evaluate(() => JS3D.ready());
  expect(await meshes(page)).toBe(1);
};

// quarantined: the offline reload ends in "WebKit encountered an internal error" under Playwright on Linux, as in the second-visit test above (run 43450984696)
test("an upgrade from the previous service worker installs the fonts and works offline", async ({ browser }, info) => {
  quarantine(info, ["site-webkit"], "WebKit's internal error on reload with a service worker");
  test.skip(buildOf(info) !== "site", NOT_SINGLE);
  test.setTimeout(240_000);
  const live = mkdtempSync(join(tmpdir(), "js3d-live-"));
  siteInto(live, { old: true });
  const server = await serve(live);
  let context;
  try {
    let page;
    ({ context, page } = await installOldSite(live, browser, server));
    const errors = watchErrors(page);
    siteInto(live); // the new build goes live at the same address
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
    // the new worker takes over and the old cache goes
    await expect.poll(async () => Object.keys(await cacheState(page)).filter((k) => k !== OLD).length === 1 && !(OLD in await cacheState(page)), { timeout: 60_000 }).toBe(true);
    const state = await cacheState(page);
    expect(Object.values(state)).toEqual([4 + CHUNK_COUNT + HELPER_COUNT + FONT_COUNT]);
    await offlineStillWorks(context, page, server);
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    // the fonts come from the new cache: the face loads with the network gone
    expect(await page.evaluate(() => document.fonts.load('500 12px "IBM Plex Sans"').then((f) => f.length))).toBe(1);
    expect(await page.evaluate(() => document.fonts.load('500 12px "Barlow Condensed"').then((f) => f.length))).toBe(1);
    expect(errors).toEqual([]);
  } finally {
    await context?.close();
    await server.close();
    rmSync(live, { recursive: true, force: true });
  }
});

// quarantined: the offline reload ends in "WebKit encountered an internal error" under Playwright on Linux, as in the second-visit test above (run 43450984696)
test("one font failing to download keeps the previous install working offline", async ({ browser }, info) => {
  quarantine(info, ["site-webkit"], "WebKit's internal error on reload with a service worker");
  test.skip(buildOf(info) !== "site", NOT_SINGLE);
  test.setTimeout(240_000);
  const live = mkdtempSync(join(tmpdir(), "js3d-live-"));
  siteInto(live, { old: true });
  const server = await serve(live);
  let context;
  try {
    let page;
    ({ context, page } = await installOldSite(live, browser, server));
    siteInto(live, { without: "ibm-plex-mono-500.woff2" }); // the new build is live but one font answers 404
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
    // the new worker starts (it opens its own cache), cannot fetch every file, and is discarded
    await expect.poll(() => cacheState(page).then((s) => Object.keys(s).length), { timeout: 60_000 }).toBe(2);
    await expect.poll(() => page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return [!!r.installing, !!r.waiting, r.active.state]; }), { timeout: 60_000 }).toEqual([false, false, "activated"]);
    const state = await cacheState(page);
    expect(state[OLD], "the previous cache is untouched").toBe(OLD_COUNT);
    await offlineStillWorks(context, page, server);
    expect(await cacheState(page)).toMatchObject({ [OLD]: OLD_COUNT });
  } finally {
    await context?.close();
    await server.close();
    rmSync(live, { recursive: true, force: true });
  }
});
