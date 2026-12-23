// The JumpStart original 3.0.8.63 to 3.0.8.90, one outcome test per feature, on both builds: the new makers (Trophy, Fitted Case, Lamp,
// Gameboard, Dowel Connector Forge) and Paper Honeycomb make bodies that build, and on the site their code is fetched when opened, not
// at startup; Storage from Shape, Twist, Sketch > Shapes, cuts that leave a body in pieces, Advanced groups, Revolve axes, the
// see-through Extrude, drawing with a finger, fonts (new ones and your own), several geometry engines, the Chat Builder, and old
// projects that must keep their volumes. The shapes themselves are measured in upstream30890-kernel.test.mjs.
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { body, boot, bodies, buildOf, IDENTITY, loadDoc, newDoc, prim, waitIdle, watchErrors } from "./helpers.mjs";

const at = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const box = (id, w, d, h, m = IDENTITY, mods = []) => body(id, "Box " + id, prim("box", { w, d, h, r: 0, c: 0 }, mods), m);
const advanced = (name, extra = {}) => newDoc(name, "advanced", { seq: 20, ...extra });
const near = (got, want, tol, what) => { expect(got, what).toBeGreaterThan(want - tol); expect(got, what).toBeLessThan(want + tol); };
// a closed sketch of straight lines through the corners
const sketch = (id, corners, plane = {}, extra = {}) => ({
  id, name: id, seq: 1, hidden: false, cons: [], dims: [], plane: { o: [0, 0, 0], x: [1, 0, 0], n: [0, 0, 1], ...plane },
  pts: corners.map(([x, y], i) => ({ id: "p" + i, x, y })), ents: corners.map((_, i) => ({ id: "e" + i, t: "line", a: "p" + i, b: "p" + ((i + 1) % corners.length) })), ...extra,
});
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

// Every engine is done (waitIdle knows the main one; bodies may still be in an extra engine) and every shown body has a mesh or an error
async function settled(page, count = 0) {
  await expect.poll(() => page.evaluate(() => window.__store.doc.bodies.length), { timeout: 60_000 }).toBeGreaterThanOrEqual(count);
  await page.waitForFunction(() => !window.__app.kernel.building() && !window.__app.kernel.slow.inflight, null, { timeout: 150_000 });
  await waitIdle(page, 150_000);
}
async function allBuilt(page, count = 1) {
  await settled(page, count);
  const list = await bodies(page);
  expect(list.filter((b) => b.error || !(b.volume > 0)), "bodies with an error or no volume").toEqual([]);
  return list;
}
async function field(page, id, value) {
  const input = page.locator("#" + id);
  await input.fill(String(value));
  await input.press("Tab");
}
const choose = (page, id, label) => page.locator(`#${id} button`, { hasText: label }).first().click();
async function accept(page) {
  await page.locator("#cmd-ok").click();
  await expect(page.locator("#cmd")).toBeHidden({ timeout: 60_000 });
}
const volumeOf = (page, id) => page.evaluate((id) => window.__app.scene.views.get(id).data.volume, id);
const worldBox = (page, id) => page.evaluate((id) => { const b = window.__app.scene.bodyTightBox(id), p = [b.min.toArray(), b.max.toArray()]; return { size: p[1].map((v, k) => v - p[0][k]), mid: p[1].map((v, k) => (v + p[0][k]) / 2) }; }, id);
// where a world point is on the screen
const onScreen = (page, p) => page.evaluate(([x, y, z]) => { const a = window.__app, q = a.vp.project(a.vp.camera.position.clone().set(x, y, z)), r = a.vp.canvas.getBoundingClientRect(); return [r.left + q[0], r.top + q[1]]; }, p);
// the view has stopped turning or zooming (entering a sketch and Fit animate it)
const stillView = (page) => page.waitForFunction(() => {
  const v = window.__app.vp.view, now = [v.az, v.el, v.dist].map((n) => n.toFixed(5)).join(), t = window.__still || (window.__still = { at: "", n: 0 });
  t.n = now === t.at ? t.n + 1 : 0; t.at = now;
  if (t.n < 8) return false;
  delete window.__still;
  return true;
}, null, { polling: 50 });
// every toast from now on, in order; an error starts with "err: "
const recordToasts = (page) => page.evaluate(() => { const a = window.__app, show = a.toast; window.__toasts = []; a.toast = (m, kind, ...rest) => { window.__toasts.push((kind === "err" ? "err: " : "") + m); return show.call(a, m, kind, ...rest); }; });
const toasts = (page) => page.evaluate(() => window.__toasts.slice());

// the files the page has fetched (the buffer is enlarged before boot, so nothing loaded at startup falls out of it)
const loadedFiles = (page, re) => page.evaluate((src) => performance.getEntriesByType("resource").map((e) => e.name).filter((n) => new RegExp(src).test(n)), re.source);
const ON_USE = /\/(trophy|fitcasecmd|lampcmd|gameboardcmd|sketchshapes)-[^/]+\.js$|\/helpers\/(dowelforge\.html|fonts\/)/;
const chunk = (name) => new RegExp(`/${name}-[^/]+\\.js$`);

// a maker from the Advanced Makers menu; on the site its code comes now, once
async function openMakers(page, info, item, file) {
  await page.locator("#ad-makers").click();
  await page.locator("#" + item).click();
  if (file && buildOf(info) === "site") await expect.poll(() => loadedFiles(page, file).then((l) => l.length)).toBe(1);
}

let errors;
test.beforeEach(async ({ page }, info) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => { try { performance.setResourceTimingBufferSize(10_000); } catch {} });
  errors = watchErrors(page);
  await boot(page, info);
});
test.afterEach(async ({}, info) => { if (info.status === "passed") expect(errors.filter((e) => !BLOCKED_SW.test(e))).toEqual([]); });
// playwright.config.mjs blocks service workers with a script of Playwright's own in every frame; in the Forge's sandboxed page that script throws this
const BLOCKED_SW = /Service worker is disabled because the context is sandboxed/;

test("the new makers, the shape outlines and the new fonts are not fetched at startup", async ({ page }, info) => {
  test.skip(buildOf(info) !== "site", "the single file has everything inside");
  expect(await loadedFiles(page, /\/app\.js/), "the list of fetched files works").not.toEqual([]);
  await loadDoc(page, advanced("Startup", { bodies: [box("a", 20, 20, 20)] }));
  expect(await loadedFiles(page, ON_USE)).toEqual([]);
});

test("Trophy Maker: a basketball trophy comes in as parts in one group, all built", async ({ page }, info) => {
  await loadDoc(page, advanced("Trophy"));
  await openMakers(page, info, "mk-trophy", chunk("trophy"));
  await page.locator('#tr-toppers [data-id="basketball"]').click();
  await accept(page);
  const list = await allBuilt(page, 3);
  expect(list.some((b) => /Basketball/.test(b.name)), list.map((b) => b.name).join()).toBe(true);
  const { folders, loose } = await page.evaluate(() => { const d = window.__store.doc; return { folders: d.folders.map((f) => [f.name, !!f.group]), loose: d.bodies.filter((b) => b.folder !== d.folders[0].id).length }; });
  expect(folders).toEqual([[expect.stringContaining("Trophy"), true]]);
  expect(loose).toBe(0);
  await page.evaluate(() => window.__store.undo());
  expect(await page.evaluate(() => window.__store.doc.bodies.length)).toBe(0);
});

test("Fitted Case Maker: a case with a pocket for each picked item, and a lid", async ({ page }, info) => {
  await loadDoc(page, advanced("Case", { bodies: [box("bar", 40, 12, 8), body("puck", "Puck", prim("cylinder", { w: 20, d: 20, h: 20, r: 0, c: 0 }), at(45, 0, 0))] }));
  await page.evaluate(() => window.__app.select(["bar", "puck"]));
  await openMakers(page, info, "mk-fitcase", chunk("fitcasecmd"));
  await expect(page.locator("#fc-info")).toContainText("2 pockets");
  await choose(page, "fc-lid", "Lift-off");
  await accept(page);
  await allBuilt(page, 4);
  const parts = await page.evaluate(() => window.__store.doc.bodies.map((b) => [!!b.fitcase, !!b.fitPart]));
  expect(parts.filter(([main]) => main)).toHaveLength(1);
  expect(parts.filter(([, part]) => part)).toHaveLength(1);
});

test("Lamp Maker: a table lamp's parts all build; editing opens it again and Light it up shows the room", async ({ page }, info) => {
  await loadDoc(page, advanced("Lamp"));
  await openMakers(page, info, "mk-lamp", chunk("lampcmd"));
  await page.selectOption("#lm-style", "table");
  await expect(page.locator("#lm-info")).toContainText(/\d+ parts/);
  const parts = +(await page.locator("#lm-info").textContent()).match(/(\d+) parts/)[1];
  await accept(page);
  expect(await allBuilt(page, parts)).toHaveLength(parts);
  const main = await page.evaluate(() => window.__store.doc.bodies.filter((b) => b.lamp).map((b) => b.id));
  expect(main).toHaveLength(1);
  await page.evaluate((id) => { window.__app.advanced.editBody(id); }, main[0]);
  await expect(page.locator("#lm-style")).toHaveValue("table");
  await page.locator("#lm-sim").click();
  await expect(page.locator("#lamp-sim-canvas")).toBeVisible();
  await page.locator("#ls-close").click();
  await expect(page.locator("#lamp-sim-canvas")).toHaveCount(0);
});

test("Gameboard Maker: a blank grid's parts all build; folded in half it has two panels and pins", async ({ page }, info) => {
  await loadDoc(page, advanced("Board"));
  await openMakers(page, info, "mk-gameboard", chunk("gameboardcmd"));
  await page.selectOption("#gb-template", "grid");
  await expect(page.locator("#gb-info")).toContainText(/\d+ parts/);
  const parts = +(await page.locator("#gb-info").textContent()).match(/(\d+) parts/)[1];
  await accept(page);
  expect(await allBuilt(page, parts)).toHaveLength(parts);
  const main = await page.evaluate(() => window.__store.doc.bodies.find((b) => b.gameboard).id);
  await page.evaluate((id) => { window.__app.advanced.editBody(id); }, main);
  await expect(page.locator("#gb-template")).toHaveValue("grid");
  await choose(page, "gb-fold", "Folds in half");
  await accept(page);
  const folded = await allBuilt(page, parts + 1);
  expect(folded.filter((b) => /pin/i.test(b.name)), folded.map((b) => b.name).join()).not.toEqual([]);
  expect(await page.evaluate(() => window.__store.doc.bodies.find((b) => b.gameboard).gameboard.fold)).toBe("two");
});

test("Dowel Connector Forge: a cube frame comes in as 8 connectors and 12 dowels, from a page shut off from the app", async ({ page }, info) => {
  await loadDoc(page, advanced("Frame"));
  await openMakers(page, info, "mk-dowel", /\/helpers\/dowelforge\.html/);
  const forge = page.frameLocator(".dowelforge iframe");
  await expect(forge.locator("#js3d-bar button").first()).toBeVisible();
  // jumpstart-3d: project files opened in the Forge are outside data, so its page must never share the app's origin
  const sandbox = await page.locator(".dowelforge iframe").getAttribute("sandbox");
  expect(sandbox).toContain("allow-scripts");
  expect(sandbox).not.toContain("allow-same-origin");
  await forge.locator("#nav button[data-tab=struct]").click();
  await forge.locator("#genShape").click();
  await forge.locator("#js3d-struct2").click();
  await expect(page.locator(".dowelforge")).toBeHidden();
  const list = await allBuilt(page, 20);
  expect([/^Connector/, /^Dowel/].map((re) => list.filter((b) => re.test(b.name)).length)).toEqual([8, 12]);
  // a 3/8" rod is 9.5 mm across
  const rod = await worldBox(page, list.find((b) => /^Dowel/.test(b.name)).id);
  near(Math.min(...rod.size), 9.5, 0.2, "rod thickness");
  expect(await page.evaluate(() => window.__store.doc.folders.filter((f) => f.group).length)).toBeGreaterThan(0);
});

test("Paper Honeycomb: a ball becomes thin walls, as a step that can be edited", async ({ page }) => {
  await loadDoc(page, advanced("Honeycomb", { bodies: [body("ball", "Ball", prim("sphere", { w: 40, d: 40, h: 40 }))] }));
  const whole = await volumeOf(page, "ball");
  await page.evaluate(() => { window.__app.select(["ball"]); window.__app.advanced.honeycomb(); });
  await field(page, "hc-cell", 10);
  await field(page, "hc-wall", 1);
  await accept(page);
  await allBuilt(page);
  const left = (await volumeOf(page, "ball")) / whole;
  expect(left).toBeGreaterThan(0.05);
  expect(left).toBeLessThan(0.5);
  await page.locator('.tl-item[aria-label*="Paper honeycomb"]').dblclick();
  await expect(page.locator("#hc-cell")).toHaveValue(/^10/);
});

test("Storage from Shape: a box becomes a case with drawers out of the top, smaller together than the box", async ({ page }) => {
  await loadDoc(page, advanced("Drawers", { bodies: [box("s", 120, 90, 60)] }));
  await page.evaluate(() => { window.__app.select(["s"]); window.__app.advanced.openStorage(); });
  await choose(page, "st-style", "Drawers");
  await choose(page, "st-side", "Top");
  await expect(page.locator("#st-pull")).toContainText("Handle bar");
  await page.locator("#cmd-ok").click();
  await expect.poll(() => page.evaluate(() => window.__store.doc.bodies.filter((b) => b.node.t === "storage").length), { timeout: 90_000 }).toBeGreaterThanOrEqual(3);
  await settled(page);
  const parts = await page.evaluate(() => window.__store.doc.bodies.filter((b) => b.node.t === "storage").map((b) => ({ name: b.name, side: b.node.p.side, volume: window.__app.scene.views.get(b.id).data?.volume, error: window.__app.scene.errors.get(b.id) || null })));
  expect(parts.filter((p) => p.error || !(p.volume > 1000) || p.side !== "top")).toEqual([]);
  expect(parts.filter((p) => /drawer/i.test(p.name)).length).toBeGreaterThanOrEqual(2);
  expect(parts.reduce((s, p) => s + p.volume, 0)).toBeLessThan(120 * 90 * 60);
});

test("Twist: a bar turned twice keeps its volume, and the step can be edited", async ({ page }) => {
  await loadDoc(page, advanced("Twist", { bodies: [box("bar", 16, 8, 100)] }));
  await page.evaluate(() => { window.__app.select(["bar"]); window.__app.advanced.bender("twist"); });
  await field(page, "bd-twist", 720);
  await accept(page);
  await allBuilt(page);
  const step = () => page.evaluate(() => window.__store.doc.bodies[0].node.mods.map((m) => [m.t, m.kind, m.angle]));
  expect(await step()).toEqual([["bend", "twist", 720]]);
  near(await volumeOf(page, "bar"), 12800, 400, "twisted volume");
  await page.evaluate(() => { window.__app.advanced.editFeature("bar", window.__store.doc.bodies[0].node.mods[0].id); });
  await expect(page.locator("#bd-twist")).toHaveValue(/^720/);
  await field(page, "bd-twist", 90);
  await accept(page);
  await allBuilt(page);
  expect(await step()).toEqual([["bend", "twist", 90]]);
});

test("Sketch > Shapes: over 200 outlines, fetched when first opened; a heart 40 mm across extrudes", async ({ page }, info) => {
  await loadDoc(page, advanced("Heart", { sketches: [sketch("s1", [])] }));
  await page.evaluate(() => window.__app.enterSketch("s1"));
  await page.locator("#sk-shape").click();
  await expect(page.locator('#pal-shapegrid [data-shape="heart"]')).toBeVisible();
  expect(await page.locator("#pal-shapegrid [data-shape]").count()).toBeGreaterThanOrEqual(200);
  if (buildOf(info) === "site") expect(await loadedFiles(page, chunk("sketchshapes"))).toHaveLength(1);
  await page.fill("#pal-shapefind", "lightning");
  await expect(page.locator("#pal-shapegrid [data-shape]")).toHaveCount(1);
  await page.fill("#pal-shapefind", "");
  await page.locator('#pal-shapegrid [data-shape="heart"]').click();
  const size = await page.evaluate(() => {
    const s = window.__app.sketcher;
    s.click({ p: [0, 0] }, null); s.click({ p: [20, 0] }, null); // its middle, then its size
    const k = window.__store.doc.sketches[0], span = (c) => Math.max(...k.pts.map((q) => q[c])) - Math.min(...k.pts.map((q) => q[c]));
    return { kinds: k.ents.map((e) => e.t), w: span("x"), h: span("y") };
  });
  expect(size.kinds).toEqual(["spline", "spline"]);
  near(Math.max(size.w, size.h), 40, 0.01, "heart size");
  await page.evaluate(() => { window.__app.exitSketch(); window.__app.advanced.extrude({ sketch: "s1" }); });
  await field(page, "ex-dist", 5);
  await accept(page);
  const [heart] = await allBuilt(page);
  const filled = heart.volume / 5 / (size.w * size.h);
  expect(filled).toBeGreaterThan(0.5); // more than a triangle, less than the box round it
  expect(filled).toBeLessThan(0.95);
});

test("a cut right through a body gives two bodies; one Undo gives the whole box back, Redo splits it again", async ({ page }) => {
  await loadDoc(page, advanced("Split", { bodies: [box("a", 60, 40, 20)], sketches: [sketch("s1", rect(-5, -30, 5, 30), { o: [0, 0, 20] }, { onBody: "a" })] }));
  await page.evaluate(() => window.__app.advanced.extrude({ sketch: "s1" }));
  await page.selectOption("#ex-op", "cut");
  await field(page, "ex-dist", -20);
  await accept(page);
  const halves = await allBuilt(page, 2);
  expect(halves).toHaveLength(2);
  for (const b of halves) near(b.volume, 25 * 40 * 20, 5, b.name);
  expect(halves[1].name).toContain("piece 2");
  await page.evaluate(() => window.__store.undo());
  const [whole, ...more] = await allBuilt(page);
  expect(more).toEqual([]);
  near(whole.volume, 60 * 40 * 20, 1, "after one Undo");
  await page.evaluate(() => window.__store.redo());
  expect(await allBuilt(page, 2)).toHaveLength(2);
});

test("Advanced groups: Ctrl+G groups, a click picks the group, Ctrl+Shift+G takes it apart, Undo brings it back", async ({ page }) => {
  await loadDoc(page, advanced("Groups", { bodies: [box("a", 10, 10, 10, at(-30, 0, 0)), box("b", 10, 10, 10), box("c", 10, 10, 10, at(30, 0, 0))] }));
  await page.evaluate(() => { window.__app.fit(); window.__app.select(["a", "b"]); });
  await stillView(page);
  const groups = () => page.evaluate(() => (window.__store.doc.folders || []).filter((f) => f.group).map((f) => window.__store.doc.bodies.filter((b) => b.folder === f.id).map((b) => b.id).join()));
  const picked = () => page.evaluate(() => window.__app.sel.slice().sort().join());
  await page.keyboard.press("Control+g");
  await expect.poll(groups).toEqual(["a,b"]);
  await page.evaluate(() => window.__app.select([]));
  await page.mouse.click(...await onScreen(page, [-30, 0, 10]));
  await expect.poll(picked).toBe("a,b");
  await page.keyboard.press("Control+Shift+g");
  await expect.poll(groups).toEqual([]);
  expect(await page.evaluate(() => window.__store.doc.bodies.length)).toBe(3);
  await page.evaluate(() => window.__store.undo());
  expect(await groups()).toEqual(["a,b"]);
});

test("Revolve: the axis goes through the profile's own plane, its side or a gap beside it; an old design keeps its shape", async ({ page }) => {
  // a 10 x 30 profile, 10 to 20 mm from the origin's line, on a plane 15 mm behind the origin
  const ring = (id, axisAt) => body(id, id, { t: "revolve", sketch: "s1", profiles: [{ key: "e0,e1,e2,e3", pt: [15, 15] }], axis: "Z", angle: 360, mods: [], ...(axisAt && { axisAt }) });
  await loadDoc(page, advanced("Rings", { sketches: [sketch("s1", rect(10, 0, 20, 30), { o: [0, 15, 0], n: [0, -1, 0] })], bodies: [ring("now", "origin"), ring("before")] }));
  await allBuilt(page, 2);
  const now = await worldBox(page, "now"), before = await worldBox(page, "before");
  near(now.size[0], 40, 0.3, "across");
  near(now.mid[1], 15, 0.2, "middle on the sketch's plane");
  near(await volumeOf(page, "now"), Math.PI * 300 * 30, 300, "ring");
  // jumpstart-3d: a design saved before 3.0.8.81 has no axisAt: it still turns round the world's own axis, 50 mm across
  near(before.size[0], 50, 0.3, "old design, across");
  near(before.mid[1], 0, 0.2, "old design, middle");

  await page.evaluate(() => { window.__app.advanced.editBody("now"); });
  await choose(page, "rv-at", "Side 1");
  await field(page, "rv-gap", 5);
  await expect(page.locator("#rv-size")).toContainText("30");
  await accept(page);
  await allBuilt(page, 2);
  near((await worldBox(page, "now")).size[0], 30, 0.3, "across, side 1 with a gap");
  near(await volumeOf(page, "now"), Math.PI * 200 * 30, 250, "ring, side 1 with a gap");
  expect(await page.evaluate(() => { const n = window.__store.doc.bodies.find((b) => b.id === "now").node; return [n.axisAt, n.axisGap]; })).toEqual(["side1", 5]);
});

test("Extrude: dragging the arrow shows a see-through shape without a build per move, and letting go gives the right volume", async ({ page }) => {
  await loadDoc(page, advanced("Drag", { bodies: [box("a", 30, 30, 10)] }));
  await page.evaluate(() => { window.__app.fit(); window.__app.advanced.extrude(); });
  await stillView(page);
  await page.mouse.click(...await onScreen(page, [5, 5, 10])); // the top face
  await page.waitForFunction(() => window.__app.command?.arrow);
  await settled(page);
  const [x, y] = await page.evaluate(() => { const a = window.__app, w = a.command.arrow, q = a.vp.project(w.head || w.tip), r = a.vp.canvas.getBoundingClientRect(); return [r.left + q[0], r.top + q[1]]; });
  await page.evaluate(() => { window.__builds = 0; const s = window.__store, f = s.setPreview; s.setPreview = function (...a) { if (a[0]) window.__builds++; return f.apply(this, a); }; });
  const ghost = () => page.evaluate(() => window.__app.vp.world.children.some((g) => (g.children || []).some((c) => c.isMesh && c.geometry?.type === "ExtrudeGeometry")));
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) await page.mouse.move(x, y - 4 * i);
  expect(await ghost(), "a see-through shape follows the drag").toBe(true);
  expect(await page.evaluate(() => window.__builds)).toBeLessThan(10); // twenty moves; a slow machine may rest long enough for a few
  await page.mouse.up();
  await settled(page);
  await expect.poll(ghost, { message: "the real preview replaces it" }).toBe(false);
  const dist = await page.evaluate(() => parseFloat(document.getElementById("ex-dist").value));
  expect(dist).toBeGreaterThan(0);
  await accept(page);
  const list = await allBuilt(page);
  expect(list).toHaveLength(1); // pulled out of the box's own face: joined to it
  near(list[0].volume, 900 * (10 + dist), 900 * 0.06, `pulled ${dist} mm`); // the box shows two decimals
});

test("Extrude on Automatic: a pin that only touches a plate is a new body; one that runs into it, or an asked-for Join, is part of it", async ({ page }) => {
  // the plate's underside is 20 mm above the sketch
  const make = async (dist, op) => {
    await loadDoc(page, advanced("Touch", { bodies: [box("plate", 60, 40, 10, at(0, 0, 20))], sketches: [sketch("s1", rect(-5, -5, 5, 5))] }));
    await page.evaluate(() => window.__app.advanced.extrude({ sketch: "s1" }));
    if (op) await page.selectOption("#ex-op", op);
    await field(page, "ex-dist", dist);
    await accept(page);
    return (await allBuilt(page)).map((b) => Math.round(b.volume)).sort((a, b) => a - b);
  };
  expect(await make(20), "touching").toEqual([2000, 24000]);
  expect(await make(25), "5 mm into the plate").toEqual([26000]);
  expect(await make(20, "join"), "touching, with Join picked").toEqual([26000]);
});

test("Simple: More has each new tool once, and no second Sketch", async ({ page }) => {
  await loadDoc(page, newDoc("Simple", "beginner"));
  await page.evaluate(() => window.__app.setFace("simple", true));
  await page.click("#sr-more");
  const count = (id) => page.locator(`#simple-more [data-for="bb-${id}"]`).count();
  for (const id of ["fitcase", "lamp", "gameboard", "trophy", "dowel", "freehand", "shapes", "honeycomb", "emboss"]) expect(await count(id), id).toBe(1);
  expect(await count("sketchnow")).toBe(0); // Beginner's quick Sketch: the rail has a Sketch button already
  await expect(page.locator("#sr-sketch")).toBeVisible();
});

test("finger sketch: press, drag and lift draws a rectangle and puts the tool away; the next drag turns the view; it extrudes", async ({ page }) => {
  await loadDoc(page, advanced("Finger", { sketches: [sketch("s1", [])] }));
  await recordToasts(page);
  await page.evaluate(() => window.__app.enterSketch("s1"));
  await stillView(page);
  const spot = (x, y) => page.evaluate(([x, y]) => { const a = window.__app, q = a.vp.project(a.vp.camera.position.clone().set(x, y, 0).applyMatrix4(a.sketcher.mat)), r = a.vp.canvas.getBoundingClientRect(); return [r.left + q[0], r.top + q[1]]; }, [x, y]);
  const finger = (type, [x, y]) => page.evaluate(([type, x, y]) => window.__app.vp.canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: "touch", isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0, buttons: type === "pointerup" ? 0 : 1 })), [type, x, y]);
  const drag = async (a, b) => { await finger("pointerdown", a); for (let i = 1; i <= 8; i++) await finger("pointermove", a.map((v, k) => v + (b[k] - v) * i / 8)); await finger("pointerup", b); };
  const state = () => page.evaluate(() => { const s = window.__store.doc.sketches[0], w = window.__app.vp.view, span = (c) => Math.max(...s.pts.map((q) => q[c])) - Math.min(...s.pts.map((q) => q[c])); return { tool: window.__app.sketcher.tool, lines: s.ents.length, w: span("x"), h: span("y"), view: [w.az, w.el].map((v) => v.toFixed(3)).join() }; });
  await page.evaluate(() => window.__app.sketcher.setTool("rect"));
  const view = (await state()).view;
  await drag(await spot(-20, -10), await spot(20, 10));
  await expect.poll(async () => (await state()).tool).toBe("select");
  const drawn = await state();
  expect(drawn.lines).toBe(4);
  expect(drawn.view, "drawing does not turn the view").toBe(view);
  near(drawn.w, 40, 1.5, "width");
  near(drawn.h, 20, 1.5, "height");
  expect((await toasts(page)).join()).toMatch(/Rectangle put away/);
  const from = await spot(60, -40);
  await drag(from, [from[0] - 140, from[1] + 50]);
  const turned = await state();
  expect(turned.view).not.toBe(view);
  expect(turned.lines).toBe(4);
  await page.evaluate(() => { window.__app.exitSketch(); window.__app.advanced.extrude({ sketch: "s1" }); });
  await field(page, "ex-dist", 5);
  await accept(page);
  const [slab] = await allBuilt(page);
  near(slab.volume, drawn.w * drawn.h * 5, 1, "slab");
});

// extruded sketch text, with the sketch open and the text picked, so its font list shows
const textDoc = (name) => advanced(name, {
  sketches: [sketch("s1", [], {}, { pts: [{ id: "p1", x: 0, y: 0 }], ents: [{ id: "t1", t: "text", p: "p1", str: "Hi", size: 10, angle: 0, font: "sans" }] })],
  bodies: [body("a", "Text", { t: "extrude", sketch: "s1", profiles: [{ key: "text:t1", pt: [2, 2] }], dist: 2, mode: "one", dist2: 5, mods: [] })],
});
async function pickText(page) {
  await page.evaluate(() => { const a = window.__app; a.enterSketch("s1"); a.sketcher.sel = new Set(["t1"]); a.sketcher.redraw(); a.onSketchSelection?.(); });
  await expect(page.locator("#pal-font")).toBeVisible();
}
const textFont = (page) => page.evaluate(() => window.__store.doc.sketches[0].ents[0].font);

test("fonts: 140 to pick from, and a new one is fetched only when it is picked", async ({ page }, info) => {
  const site = buildOf(info) === "site", FONT = /\/helpers\/fonts\//;
  await loadDoc(page, textDoc("Fonts"));
  const [sans] = await allBuilt(page);
  await pickText(page);
  await expect.poll(() => page.locator("#pal-font option").count()).toBeGreaterThanOrEqual(140);
  expect(await loadedFiles(page, FONT), "listing the names fetches no font").toEqual([]);
  await page.selectOption("#pal-font", "vt323");
  await expect.poll(() => textFont(page)).toBe("vt323");
  await page.evaluate(() => window.__app.exitSketch());
  if (site) await expect.poll(async () => (await loadedFiles(page, FONT)).map((u) => u.replace(/.*\//, "").replace(/\?.*/, ""))).toEqual(["vt323.txt"]);
  await expect.poll(async () => { await settled(page); return (await bodies(page))[0].volume; }, { timeout: 60_000 }).not.toBe(sans.volume); // not still in Rounded sans
  await allBuilt(page);
});

test("Load your own font: a .ttf is kept in the design and survives a reload; a file that is not a font is refused", async ({ page }, info) => {
  await loadDoc(page, textDoc("My font"));
  const [sans] = await allBuilt(page);
  await recordToasts(page);
  await pickText(page);
  const load = async (file) => { const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.selectOption("#pal-font", "__load")]); await chooser.setFiles(file); };
  const assets = () => page.evaluate(() => Object.keys(window.__store.doc.assets || {}));

  await load({ name: "notafont.ttf", mimeType: "font/ttf", buffer: Buffer.from("this is not a font") });
  await expect.poll(async () => (await toasts(page)).filter((t) => t.startsWith("err: "))).toHaveLength(1);
  expect(await textFont(page)).toBe("sans");
  expect(await assets()).toEqual([]);

  await load(fileURLToPath(new URL("../src/fontsub/more/lobster.ttf", import.meta.url)));
  await expect.poll(() => textFont(page)).toMatch(/^user-/);
  const key = await textFont(page);
  expect(await assets()).toEqual(["font:" + key]);
  await page.evaluate(() => window.__app.exitSketch());
  await expect.poll(async () => { await settled(page); return (await bodies(page))[0].volume; }, { timeout: 60_000 }).not.toBe(sans.volume);
  const [mine] = await allBuilt(page);

  await page.evaluate(() => window.__app.projects.saveNow());
  await boot(page, info);
  expect(await assets(), "the font is saved with the design").toEqual(["font:" + key]);
  const [again] = await allBuilt(page);
  near(again.volume, mine.volume, 0.2, "the same letters after a reload");
});

test("several engines: eight bodies built side by side all come out right, and Save memory goes back to one engine", async ({ page }) => {
  await page.evaluate(() => {
    const k = window.__app.kernel;
    k.dev.cores = 4; k.dev.mem = 8; k.growAfter = 0; // a CI runner may have two cores; start the extra engines without the short wait
    k.setSpeed("max");
    window.__most = 0;
    window.__watch = setInterval(() => { window.__most = Math.max(window.__most, k.enginesRunning()); }, 50);
  });
  // a twist keeps the volume, and takes the engine long enough for the others to help
  const heights = [60, 65, 70, 75, 80, 85, 90, 95];
  await loadDoc(page, advanced("Many", { bodies: heights.map((h, i) => box("b" + i, 16, 8, h, at(40 * i, 0, 0), [{ id: "t" + i, seq: 2, t: "bend", kind: "twist", u: 2, n: 0, sgn: 1, angle: 720 }])) }));
  const list = await allBuilt(page, 8);
  expect(list).toHaveLength(8);
  list.forEach((b, i) => near(b.volume, 128 * heights[i], 128 * heights[i] * 0.04, b.name));
  expect(await page.evaluate(() => { clearInterval(window.__watch); return window.__most; })).toBeGreaterThan(1);
  await page.evaluate(() => window.__app.kernel.setSpeed("save"));
  await expect.poll(() => page.evaluate(() => window.__app.kernel.enginesRunning())).toBe(1);
});

test("Chat Builder: off until turned on; then it makes a hinge of the size asked for, and nothing leaves the page", async ({ page }, info) => {
  await loadDoc(page, advanced("Chat"));
  await expect(page.locator("#cb-launch")).toBeHidden();
  expect(await page.evaluate(() => [window.__app.chatBuilder.enabled, document.getElementById("tm-chatbuilder").getAttribute("aria-checked")])).toEqual([false, "false"]);
  const outside = [], origin = new URL(info.project.use.baseURL).origin;
  page.on("request", (r) => { if (!/^(data|blob|file):/.test(r.url()) && !r.url().startsWith(origin + "/")) outside.push(r.url()); });
  await page.evaluate(() => document.getElementById("tm-chatbuilder").click());
  await expect(page.locator("#cb-launch")).toBeVisible();
  await page.evaluate(async () => { const c = window.__app.chatBuilder; c.open(); await c.send("make a print-in-place hinge 50 mm long"); });
  await expect.poll(() => page.evaluate(() => window.__store.doc.bodies.filter((b) => b.hinge).map((b) => [b.hinge.type, b.hinge.len])), { timeout: 60_000 }).toEqual([["pip", 50]]);
  await expect.poll(() => page.evaluate(() => !!window.__app.command)).toBe(false);
  await allBuilt(page, 2); // its two leaves
  expect(outside).toEqual([]);
});

test("old projects still build to the volumes they had", async ({ page }) => {
  // golden.spec checks every project byte by byte; this is the quick look at the features the port touched
  const golden = JSON.parse(readFileSync(new URL("./golden.json", import.meta.url), "utf8"));
  for (const file of ["advanced-revolve", "advanced-shell", "advanced-text", "advanced-emboss", "advanced-mirror", "advanced-bool-cut", "beginner-peg-block"].map((f) => f + ".json")) {
    const saved = JSON.parse(readFileSync(new URL("./projects/" + file, import.meta.url), "utf8"));
    await loadDoc(page, saved.doc || saved);
    await settled(page);
    const list = (await bodies(page)).filter((b) => b.volume !== null || b.error);
    expect(list.filter((b) => b.error), file).toEqual([]);
    for (const [name, want] of Object.entries(golden[file].volumes)) {
      const got = list.find((b) => name === `${b.id} ${b.name}`);
      expect(got, `${file}: ${name}`).toBeTruthy();
      near(got.volume, want, Math.max(0.2, want * 0.001), `${file}: ${name}`);
    }
  }
});
