// A user's screen recording (2026-11-10): the grid on the build plate goes blurry while you drag a shape and sharp again
// when you let go. The High and Normal performance modes drew fewer pixels while anything moved. Max (2026-11-30): keep the
// build plate fixed and the same whatever you do. Proof from the user's side, on a 2x screen like the reporter's Mac:
//  - a real mouse drag of a shape keeps the canvas at its resting resolution the whole way (High and Normal), and the shape moved;
//  - a patch of plate far from the shape looks pixel for pixel the same during the drag as after it;
//  - orbiting (right drag) and zooming (wheel) keep the resting resolution too.
import { test, expect } from "@playwright/test";
import { boot, watchErrors, loadDoc, newDoc, body, prim } from "./helpers.mjs";

const M0 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const design = () => newDoc("sharp-grid", "beginner", { bodies: [body("b1", "Cylinder", prim("cylinder", { w: 20, d: 20, h: 20, r: 0, c: 0 }), M0)] });
// resting resolution of each mode (viewport.js PERF), capped by the 2x screen
const REST = { high: 1.25, normal: 1 };

let page, errors;
const run = (fn, arg) => page.evaluate(fn, arg);
const frames = () => run(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const ratio = () => run(() => { const { vp } = window.__app; return { dpr: vp.renderer.getPixelRatio(), scale: vp.canvas.width / vp.canvas.clientWidth }; });
const settle = async () => { for (let ok = 0; ok < 2;) { await page.waitForTimeout(200); ok = (await run(() => !window.__app.vp.isMoving())) ? ok + 1 : 0; } };
const matrixX = () => run(() => { const s = window.__store, b = (s.preview || s.doc).bodies.find((q) => q.id === "b1"); return b.m[12]; });
// a spot on the cylinder's top face where a press lands on it and nothing covers it
const spotOn = () => run(() => {
  const { vp, scene } = window.__app, b = scene.bodyTightBox("b1"), r = vp.canvas.getBoundingClientRect();
  for (const f of [0.5, 0.4, 0.6]) {
    const [px, py] = vp.project(vp.view.target.clone().set(b.min.x + f * (b.max.x - b.min.x), b.min.y + f * (b.max.y - b.min.y), b.max.z));
    const e = { clientX: r.left + px, clientY: r.top + py }, hit = scene.pickFace(e);
    if (document.elementFromPoint(e.clientX, e.clientY) === vp.canvas && hit && hit.body === "b1") return { x: e.clientX, y: e.clientY };
  }
  return null;
});
// a 120 x 80 patch of bare plate round the plate point 60 mm left of and 40 mm behind the shape, all of it on the canvas
const platePatch = () => run(() => {
  const { vp } = window.__app, r = vp.canvas.getBoundingClientRect();
  const [px, py] = vp.project(vp.view.target.clone().set(-60, 40, 0));
  const clip = { x: Math.round(r.left + px - 60), y: Math.round(r.top + py - 40), width: 120, height: 80 };
  const pts = [[clip.x, clip.y], [clip.x + 119, clip.y], [clip.x, clip.y + 79], [clip.x + 119, clip.y + 79], [clip.x + 60, clip.y + 40]];
  return pts.every(([x, y]) => document.elementFromPoint(x, y) === vp.canvas) ? clip : null;
});

async function open(level) {
  await loadDoc(page, design());
  // zoomed out so the shape and a patch of bare plate both fit
  await run((level) => { const a = window.__app; a.setPerf(level, true); a.vp.fit(a.scene.allBox()); }, level);
  await settle(); // fit animates: zoom out only once it has finished
  await run(() => { const { vp } = window.__app; vp.view.dist *= 2.2; vp.updateCamera(); vp.request(); });
  await settle();
  await frames();
  expect((await ratio()).dpr, `${level} at rest`).toBeCloseTo(REST[level], 3);
}
const expectRest = (seen, level, what) => { for (const r of seen) { expect(r.dpr, `pixel ratio ${what}`).toBeCloseTo(REST[level], 3); expect(r.scale, `canvas pixels per CSS pixel ${what}`).toBeCloseTo(REST[level], 1); } };

test.beforeEach(async ({ browser }, info) => {
  page = await browser.newPage({ deviceScaleFactor: 2 }); // on a 1x screen High draws 1 pixel per pixel either way
  errors = watchErrors(page);
  await boot(page, info);
});
test.afterEach(async () => { const e = errors; await page.close(); expect(e, "console or page errors").toEqual([]); });

for (const level of ["high", "normal"]) {
  test(`${level}: dragging a shape keeps the resting resolution the whole way, and bare plate looks the same during the drag as after it`, async () => {
    await open(level);
    const s = await spotOn(), clip = await platePatch();
    expect(s, "a visible spot on the cylinder").not.toBeNull();
    expect(clip, "a patch of bare plate on the canvas").not.toBeNull();
    const x0 = await matrixX();
    await page.mouse.move(s.x, s.y);
    await page.mouse.down();
    const seen = [];
    for (let i = 1; i <= 16; i++) {
      await page.mouse.move(s.x + i * 4, s.y + i * 2);
      await frames();
      seen.push(await ratio());
    }
    const during = await page.screenshot({ clip });
    seen.push(await ratio()); // still mid-drag after the screenshot
    expect(await matrixX(), "the shape follows the mouse").toBeGreaterThan(x0 + 3);
    await page.mouse.up();
    expectRest(seen, level, "during the drag");
    await settle();
    await frames();
    const after = await page.screenshot({ clip });
    expect(during.equals(after), "bare plate looks pixel for pixel the same during the drag and after it").toBe(true);
  });
}

test("high: orbiting with a right drag and zooming with the wheel keep the resting resolution", async () => {
  await open("high");
  const clip = await platePatch();
  expect(clip, "a patch of bare plate on the canvas").not.toBeNull();
  const x = clip.x + 60, y = clip.y + 40;
  const view0 = await run(() => ({ az: window.__app.vp.view.az, dist: window.__app.vp.view.dist }));
  await page.mouse.move(x, y);
  await page.mouse.down({ button: "right" });
  const orbit = [];
  for (let i = 1; i <= 10; i++) { await page.mouse.move(x + i * 8, y + i * 3); await frames(); orbit.push(await ratio()); }
  await page.mouse.up({ button: "right" });
  expect(await run(() => window.__app.vp.view.az), "the view orbited").not.toBeCloseTo(view0.az, 3);
  expectRest(orbit, "high", "while orbiting");
  await settle();
  const zoom = [];
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, -60); await frames(); zoom.push(await ratio()); }
  expect(await run(() => window.__app.vp.view.dist), "the view zoomed in").toBeLessThan(view0.dist);
  expectRest(zoom, "high", "while zooming");
});

test("high: Chisel keeps its resting resolution while you drag in its view", async () => {
  await run(() => { localStorage.setItem("jumpstart.chisel.intro", "1"); window.__app.setPerf("high", true); });
  await page.click("#mode-chisel");
  const frame = await (await page.waitForSelector("#chisel-host iframe")).contentFrame();
  await frame.waitForSelector('#shapes .chip[data-shape="sphere"]', { timeout: 30_000 });
  await run(() => window.__app.setPerf("high", true)); // reaches Chisel now its page is open
  const scale = () => frame.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => { const c = document.getElementById("gl"); r(c.width / c.clientWidth); }))));
  await expect.poll(scale, { timeout: 5000 }).toBeCloseTo(REST.high, 1);
  const box = await (await frame.$("#gl")).boundingBox();
  const x = box.x + box.width * 0.2, y = box.y + box.height * 0.3; // away from the shape in the middle
  await page.mouse.move(x, y);
  await page.mouse.down({ button: "right" });
  const seen = [];
  for (let i = 1; i <= 10; i++) { await page.mouse.move(x + i * 8, y + i * 3); seen.push(await scale()); }
  await page.mouse.up({ button: "right" });
  for (const s of seen) expect(s, "Chisel canvas pixels per CSS pixel while dragging").toBeCloseTo(REST.high, 1);
});
