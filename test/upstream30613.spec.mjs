// Outcome checks for upstream 3.0.6.13's new features, in both builds: Smart Remove, X-Ray, feature labels, Wrap,
// Game Studio (and its game player helper), MechLab, tool search and the project notebook.
import { test, expect } from "@playwright/test";
import { boot, watchErrors, loadDoc, waitIdle, bodies, newDoc, body, prim } from "./helpers.mjs";

let page, errors;
test.beforeAll(async ({ browser }, info) => {
  page = await browser.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  errors = watchErrors(page);
  await boot(page, info);
});
test.afterAll(async () => { await page.close(); });
test.afterEach(() => { expect(errors, "console or page errors").toEqual([]); });
const run = (fn, arg) => page.evaluate(fn, arg);
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const box = (w, d, h, mods = []) => prim("box", { w, d, h, r: 0, c: 0 }, mods);
const cyl = (d, h) => prim("cylinder", { w: d, d, h, r: 0, c: 0 });
const cut = (tool, m, seq = 2) => ({ id: "x" + seq, seq, t: "bool", op: "cut", tool, m });
const smartRemove = (faces) => ({ id: "sr", seq: 20, t: "smartremove", faces, grow: "feature", size: "medium", method: "auto" });
const closeDialogs = () => run(() => document.querySelectorAll(".modal-back").forEach((m) => m.remove()));

test("Smart Remove gives back the plain box for a hole and refuses a main face", async () => {
  test.setTimeout(180_000);
  const hole = [cut(cyl(10, 20), T(10, 0, 0))];
  await loadDoc(page, newDoc("Smart Remove", "advanced", { seq: 30, bodies: [
    body("plain", "Box with hole", box(60, 40, 20, hole), T(-90, 0, 0)),
    body("sr", "Hole removed", box(60, 40, 20, [...hole, smartRemove([{ t: "CYLINDRE", c: [10, 0, 10] }])]), T(0, 0, 0)),
    body("main", "Main face", box(60, 40, 20, [smartRemove([{ t: "PLANE", c: [0, 0, 20], n: [0, 0, 1] }])]), T(90, 0, 0)),
  ] }));
  const list = await bodies(page);
  const by = (id) => list.find((b) => b.id === id);
  expect(by("plain").error).toBeNull();
  expect(by("plain").volume).toBeLessThan(48000 - 500); // the hole is really there before Smart Remove
  expect(by("sr").error).toBeNull();
  expect(by("sr").volume).toBeCloseTo(48000, 0);
  expect(by("main").error, "a main face is refused").toBeTruthy();
});

test("X-Ray turns on and the view reports it", async () => {
  await loadDoc(page, newDoc("XRay", "advanced", { bodies: [body("b", "Block", box(60, 40, 20))] }));
  expect(await run(() => window.__app.xray.on)).toBe(false);
  await expect(page.locator("#xray-chip")).toBeHidden();
  await run(() => window.__app.xray.set(true));
  await expect.poll(() => run(() => ({ on: window.__app.xray.on, chip: !document.getElementById("xray-chip").hidden, pressed: document.getElementById("ad-xray")?.getAttribute("aria-pressed") })))
    .toEqual({ on: true, chip: true, pressed: "true" });
  await expect(page.locator("#xray-chip")).toBeVisible();
  await page.click("#xray-off");
  await expect.poll(() => run(() => window.__app.xray.on)).toBe(false);
  await expect(page.locator("#xray-chip")).toBeHidden();
});

test("feature labels appear for a design with features and go away when turned off", async () => {
  await loadDoc(page, newDoc("Labels", "advanced", { bodies: [body("b", "Plate", box(60, 40, 20, [cut(cyl(10, 20), T(10, 0, 0))]))] }));
  await waitIdle(page);
  const summary = await run(() => window.__app.labels.summary(window.__store.doc.bodies[0].id));
  expect(summary.faces).toBeGreaterThan(0);
  expect(summary.holes.length).toBe(1);
  await run(() => window.__app.labels.setOn(true));
  await expect.poll(() => run(() => window.__app.labels.shown.length), { timeout: 20_000 }).toBeGreaterThan(0);
  expect(await run(() => window.__app.labels.on)).toBe(true);
  expect(await run(() => window.__app.labels.shown.some((s) => /-H\d/.test(s)))).toBe(true);
  await run(() => window.__app.labels.setOn(false));
  await expect.poll(() => run(() => window.__app.labels.shown.length)).toBe(0);
  expect(await run(() => window.__app.labels.on)).toBe(false);
});

test("Wrap raises a drawing round a cylinder and the volume grows", async () => {
  test.setTimeout(180_000);
  const line = (a, b) => ({ t: "line", a, b });
  const sq = [line([-10, -10], [10, -10]), line([10, -10], [10, 10]), line([10, 10], [-10, 10]), line([-10, 10], [-10, -10])];
  const wrap = { id: "wr", seq: 20, t: "wrap", p: [0, -30, 25], n: [0, -1, 0], regions: [{ outer: sq, holes: [] }], aw: 20, ah: 20, cx0: 0, cy0: 0, w: 20, angle: 0, flip: false, ox: 0, oy: 0, depth: 1, mode: "raise", name: "Square" };
  await loadDoc(page, newDoc("Wrap", "advanced", { seq: 30, bodies: [
    body("plain", "Can", cyl(60, 50), T(-90, 0, 0)),
    body("raised", "Can raised", prim("cylinder", { w: 60, d: 60, h: 50, r: 0, c: 0 }, [wrap]), T(0, 0, 0)),
    body("cutw", "Can cut", prim("cylinder", { w: 60, d: 60, h: 50, r: 0, c: 0 }, [{ ...wrap, id: "wc", mode: "cut" }]), T(90, 0, 0)),
  ] }));
  const list = await bodies(page);
  const by = (id) => list.find((b) => b.id === id);
  for (const b of list) expect(b.error, b.name).toBeNull();
  expect(by("raised").volume).toBeGreaterThan(by("plain").volume + 50);
  expect(by("cutw").volume).toBeLessThan(by("plain").volume - 50);
});

test("Game Studio opens, loads a template and exports a game that carries the player", async () => {
  test.setTimeout(180_000);
  await loadDoc(page, newDoc("Game", "beginner"));
  await page.click("#btn-game");
  await expect(page.locator("#gstudio")).toBeVisible();
  await expect.poll(() => run(() => window.__app.gameStudio.isOpen)).toBe(true);
  await run(() => { const g = window.__app.gameStudio; g.closeDialog(); g.load(g.templates[0].make()); });
  await expect.poll(() => run(() => (window.__app.gameStudio.game?.entities || []).length)).toBeGreaterThan(0);
  // Through the real export menu, so the helper file is fetched on first use.
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), (async () => { await page.click("#gs-exp"); await page.click('[data-exp="html"]'); })()]);
  const chunks = [];
  for await (const c of await download.createReadStream()) chunks.push(c);
  const file = Buffer.concat(chunks).toString("utf8");
  expect(download.suggestedFilename()).toMatch(/\.html$/);
  expect(file).toContain("JS3DGame.start");
  // the player (about 600 KB) must be inside the file, not an empty script (gamestudio.js's html export has to load it first)
  expect.soft(file.length, "the exported game holds the game player").toBeGreaterThan(100_000);
  // the Steam package path does load the player (gameexport.js steamZip), which proves the helper file arrives in this build
  const zipSize = await run(async () => (await window.__app.gameStudio._steam()).bytes.length);
  expect(zipSize).toBeGreaterThan(100_000);
  await run(() => window.__app.gameStudio.close());
  await expect.poll(() => run(() => window.__app.gameStudio.isOpen)).toBe(false);
});

test("MechLab opens with lessons", async () => {
  await loadDoc(page, newDoc("MechLab", "advanced"));
  await run(() => localStorage.removeItem("jumpstart3d.mechlab"));
  await page.click("#ws-simulate");
  await page.click("#sim-mechlab");
  await expect(page.locator("#mechlab")).toBeVisible();
  const total = await run(() => window.__app.mechlab.total());
  expect(total).toBeGreaterThan(20);
  await expect.poll(() => run(() => document.querySelectorAll(".ml-card").length)).toBeGreaterThan(10);
  const counts = await run(() => window.__app.mechlab.counts());
  expect(counts.length).toBeGreaterThan(1);
  expect(counts.reduce((n, c) => n + c.n, 0)).toBe(total);
  await run(() => window.__app.mechlab.go("lesson", { id: "gears" }));
  await expect.poll(() => run(() => document.querySelectorAll(".ml-step").length)).toBeGreaterThan(0);
  await run(() => window.__app.mechlab.close());
  await expect(page.locator("#mechlab")).toBeHidden();
});

test("tool search finds a tool by name and choosing it runs it", async () => {
  test.setTimeout(120_000);
  await loadDoc(page, newDoc("Search", "beginner", { bodies: [body("b", "Block", box(60, 40, 20))] }));
  await page.click("#btn-toolsearch");
  await expect(page.locator("#ts-input")).toBeVisible();
  await page.fill("#ts-input", "fillet");
  await expect.poll(() => run(() => document.querySelectorAll("#ts-list .ts-item").length)).toBeGreaterThan(0);
  const labels = await run(() => [...document.querySelectorAll("#ts-list .ts-item .ts-l")].map((e) => e.textContent));
  expect(labels.some((l) => /fillet/i.test(l))).toBe(true);
  expect(labels[0]).toMatch(/fillet/i);
  await page.keyboard.press("Enter");
  await expect(page.locator("#ts-pal")).toHaveCount(0);
  // the chosen tool is running: its panel is open (the Beginner Fillet is the first match, so the mode stays)
  await expect.poll(() => run(() => !!window.__app.command), { timeout: 15_000 }).toBe(true);
  expect(await run(() => String(window.__app.command.title || ""))).toMatch(/fillet/i);
  await page.keyboard.press("Escape");
  await expect.poll(() => run(() => !!window.__app.command)).toBe(false);
});

test("the notebook opens, takes an entry and keeps it", async () => {
  test.setTimeout(120_000);
  await loadDoc(page, newDoc("Notebook", "advanced", { bodies: [body("b", "Stand", box(60, 40, 30))] }));
  await closeDialogs();
  await page.click("#btn-notebook");
  await expect(page.locator("#nb-pad")).toBeVisible();
  const note = "I measured my phone: 75 mm wide.";
  await page.fill("#nb-input", note);
  await page.press("#nb-input", "Enter");
  await expect(page.locator(".nb-entry")).toHaveCount(1);
  await expect(page.locator(".nb-entry .nb-words")).toHaveValue(note);
  const kept = await run(() => window.__app.notebook.data.entries.map((e) => e.text || e.caption || ""));
  expect(kept.join(" ")).toContain(note);
  // saved under the design's id in IndexedDB (the notebook is kept there, not inside the design file)
  await expect.poll(() => run(() => new Promise((res) => {
    const r = indexedDB.open("jumpstart3d-notebooks", 1);
    r.onsuccess = () => { const q = r.result.transaction("nb").objectStore("nb").get(window.__store.doc.id); q.onsuccess = () => res(JSON.stringify(q.result || {}).includes("I measured my phone")); q.onerror = () => res(false); };
    r.onerror = () => res(false);
  })), { timeout: 10_000 }).toBe(true);
  await run(() => window.__app.notebook.close());
});

test("motion capture loads the pose model and finds 17 body points (on-use helper files on the site)", async () => {
  test.setTimeout(180_000);
  const r = await run(async () => {
    const bridge = window.__JS3D_CHISEL__;
    const notes = [];
    await bridge.pose.load((s) => notes.push(s));
    const n = 192, data = new Uint8ClampedArray(n * n * 4).fill(128);
    const pts = await bridge.pose.detect({ data, width: n, height: n });
    return { notes, count: pts.length, finite: pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.s)) };
  });
  expect(r.notes.at(-1)).toMatch(/^Ready \((webgl|cpu)\)$/);
  expect(r.count).toBe(17);
  expect(r.finite).toBe(true);
});
