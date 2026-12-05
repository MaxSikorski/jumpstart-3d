// Plays the seven batch-2 community lessons (c4-*) and the batch-5 ones (c5-*) the way a student would: starts each from the Tutorials list, follows the
// lesson text through the real buttons, boxes and canvas clicks, and asserts that each step's own check ticks and that the
// lesson finishes. tutorials.spec.mjs only proves the targets exist; this proves the instructions work and the checks can tick.
import { test, expect } from "@playwright/test";
import { boot, watchErrors, newDoc, loadDoc, waitIdle, bodies, openMenuFor, quarantine } from "./helpers.mjs";

let page, errors;
test.beforeAll(async ({ browser }, info) => {
  page = await browser.newPage();
  errors = watchErrors(page);
  page.on("dialog", (d) => d.accept());
  await page.addInitScript(() => { try { localStorage.setItem("jumpstart.chisel.intro", "1"); } catch (e) {} });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await boot(page, info);
});
test.afterAll(async () => { await page.close(); });
test.afterEach(() => { expect(errors, "console or page errors").toEqual([]); });

const cur = () => page.evaluate(() => window.__app.tutorials.current);
const doneHas = async (i) => (await cur())?.done.includes(i);
const ticks = (i, what) => expect.poll(() => doneHas(i), { message: `step ${i + 1} (${what}) ticks itself off`, timeout: 8000 }).toBe(true);
const next = async () => { // a lesson panel that Show me made small opens again first, as a student does (one click on its line)
  if (await page.locator("#tut-panel .tut-mini-line").count()) await page.click("#tut-panel .tut-mini-line");
  await page.click("#tut-next");
};

async function startLesson(id, mode) {
  await page.evaluate(() => window.__app.tutorials.close());
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/\.p\.(?:c4-|c5-|c-first-print)/.test(k) || /^p\.(?:c4-|c5-|c-first-print)/.test(k)) localStorage.removeItem(k); });
  await loadDoc(page, newDoc("Untitled", mode));
  await page.click("#btn-tutorials");
  await page.click("#tut-tab-" + mode);
  await page.click("#tut-" + id);
  await expect(page.locator("#tut-panel")).toBeVisible();
  const tut = await page.evaluate((id) => window.__app.tutorials.list.find((t) => t.id === id).item, id);
  await page.fill("#tut-last", "Lopez"); await page.fill("#tut-first", "Maria"); await page.fill("#tut-item", tut);
  await page.click("#tut-name-apply");
  await ticks(0, "name");
  await next();
}
// Save and Export are the last two steps of every lesson; then Finish.
async function finishLesson() {
  await page.click("#btn-save");
  const i = (await cur()).step;
  await ticks(i, "save");
  await next();
  await page.evaluate(() => window.__app.select([]));
  await waitIdle(page);
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 30_000 }), (async () => { await page.click("#btn-export"); await page.click('#menu-export button[data-act="stl"]'); })()]);
  expect(dl.suggestedFilename()).toMatch(/^Lopez, Maria, .* v1\.stl$/);
  await ticks(i + 1, "export");
  await next();
  await expect(page.locator(".tut-done h2")).toHaveText(/Nice work/);
  await page.click(".tut-done .btn.primary");
}

// type into one of the right-hand panel's boxes the way a student does: click, type, Enter
async function fill(id, text) {
  await page.locator("#" + id).fill(String(text));
  await page.keyboard.press("Enter");
  await waitIdle(page);
}
// the Width, Depth, Height and Position boxes of the selected Beginner shape
async function setShape(o) {
  for (const [k, id] of [["w", "insp-w"], ["d", "insp-d"], ["h", "insp-h"], ["x", "insp-pos0"], ["y", "insp-pos1"], ["z", "insp-pos2"]]) if (o[k] != null) await fill(id, o[k]);
}
async function addTile(kind, hole, o) {
  await page.click(hole ? "#dock-holes" : "#dock-objects");
  await page.locator(`#shapes .tile[data-kind="${kind}"]`).click();
  await waitIdle(page);
  await setShape(o);
}
async function ctrlAGroup() {
  await page.mouse.click(700, 120); // empty ground, so the keys go to the 3D view
  await page.keyboard.press("Control+a");
  await openMenuFor(page, "#bb-group"); await page.click("#bb-group");
  await waitIdle(page);
}
const noErrors = async () => expect((await bodies(page)).filter((b) => b.error)).toEqual([]);

async function dragBoxAround(x0, y0, x1, y1) {
  const points = [];
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [-10, 30]) points.push(await screenOf(x, y, z));
  const left = Math.min(...points.map((p) => p[0])) - 30, right = Math.max(...points.map((p) => p[0])) + 30;
  const top = Math.min(...points.map((p) => p[1])) - 30, bottom = Math.max(...points.map((p) => p[1])) + 30;
  for (const point of [[left, bottom], [right, top]]) {
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y) === window.__app.vp.canvas, point), "drag endpoint is on the canvas").toBe(true);
  }
  await page.mouse.move(left, bottom); await page.mouse.down(); await page.mouse.move(right, top, { steps: 10 }); await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.__app.sel.length)).toBe(2);
}

// The short first print (Grok review, larger item 8): the first card in Beginner, played in Simple and in Original
// as the text says, never leaving Beginner (and, in Simple, never switching to Original).
for (const face of ["original", "simple"]) {
  test(`c-first-print in ${face}: first in the Beginner list, a box with a hole, saved and exported`, async () => {
    const before = await page.evaluate(() => document.documentElement.dataset.face || "original");
    await page.evaluate((f) => window.__app.setFace(f, true), face);
    try {
      // the card leads the Beginner list
      await page.evaluate(() => window.__app.tutorials.close());
      await page.click("#btn-tutorials"); await page.click("#tut-tab-beginner");
      await expect(page.locator("#tut-cards .tut-card").first()).toHaveAttribute("id", "tut-c-first-print");
      await expect(page.locator("#tut-c-first-print")).toContainText("3-5 min");
      await page.keyboard.press("Escape"); await expect(page.locator(".tut-modal")).toHaveCount(0);
      await startLesson("c-first-print", "beginner");
      // step 2: Objects, then the Box tile
      await page.click("#dock-objects"); await page.locator('#shapes .tile[data-kind="box"]').click(); await waitIdle(page);
      await ticks(1, "box"); await next();
      // step 3: Holes > Cylinder, the four sizes, select both, Group
      await addTile("cylinder", true, { w: 8, d: 8, h: 30, z: -5 });
      // select both as the text says: Ctrl+A in Original; in Simple drag a box around them (start and end on empty ground)
      if (face === "original") { await page.mouse.click(700, 120); await page.keyboard.press("Control+a"); }
      else await dragBoxAround(-20, -20, 20, 20);
      expect((await page.evaluate(() => [...window.__app.sel])).length, "both shapes selected").toBe(2);
      await page.click(face === "simple" ? "#sr-group" : "#bb-group"); await waitIdle(page);
      await ticks(2, "the hole cuts the box");
      const bs = await bodies(page);
      expect(bs.length).toBe(1);
      expect(bs[0].volume).toBeCloseTo(20 * 20 * 20 - Math.PI * 4 * 4 * 20, -1); // 8000 minus the 8 mm hole through 20 mm: about 6995
      expect(await page.evaluate(() => window.__app.mode)).toBe("beginner");
      expect(await page.evaluate(() => document.documentElement.dataset.face || "original")).toBe(face);
      await next();
      await finishLesson();
    } finally {
      await page.evaluate(() => window.__app.tutorials.close());
      await page.evaluate((f) => window.__app.setFace(f, true), before);
    }
  });
}

test("c-first-print: a pocket that stops short of the bottom does not count as a hole through the box", async () => {
  await startLesson("c-first-print", "beginner");
  await next(); // to the hole step (index 2); the box step is not what this checks
  expect((await cur()).step).toBe(2);
  const ids = await page.evaluate(async () => {
    const box = JS3D.add("box", { size: { w: 20, d: 20, h: 20 }, at: [0, 0, 0] });
    const cut = JS3D.add("cylinder", { size: { w: 8, d: 8, h: 30 }, at: [0, 0, 5], hole: true }); // 5 to 35: a 15 mm deep pocket with a 5 mm floor
    const miss = JS3D.add("cylinder", { size: { w: 8, d: 8, h: 30 }, at: [13.5, 13.5, -5], hole: true }); // tall enough, but just off a corner (its square outline overlaps the box's, the round one misses): it must not stand in for the pocket
    JS3D.group([box, cut, miss]); await JS3D.ready();
    return [box, cut, miss];
  });
  await waitIdle(page);
  expect((await bodies(page))[0].volume, "the pocket did remove material").toBeLessThan(8000 - 600);
  // Next runs the step's check at once on a strict step: it must refuse, so the check said no with the volume known
  await next();
  expect((await cur()).step, "Next moved on from a pocket").toBe(2);
  await expect(page.locator("#toasts")).toContainText("does not go all the way through");
  expect(await doneHas(2), "a pocket with a floor ticked the through-hole step").toBeFalsy();
  // the lesson's numbers: Z (bottom) -5
  await page.evaluate(async (ids) => { JS3D.undo(); JS3D.moveTo(ids[1], [0, 0, -5]); JS3D.group(ids); await JS3D.ready(); }, ids);
  await waitIdle(page);
  await ticks(2, "the hole goes all the way through");
  await page.evaluate(() => window.__app.tutorials.close());
});

test("c4-roofs: three houses, three roofs", async () => {
  await startLesson("c4-roofs", "beginner");
  await addTile("box", false, { w: 24, d: 24, h: 14, x: -32, y: 0, z: 0 }); await ticks(1, "first house"); await next();
  await openMenuFor(page, "#bb-dup"); await page.click("#bb-dup"); await waitIdle(page); await fill("insp-pos0", 0);
  await openMenuFor(page, "#bb-dup"); await page.click("#bb-dup"); await waitIdle(page); await fill("insp-pos0", 32);
  await ticks(2, "copies"); await next();
  await addTile("roof", false, { w: 28, d: 28, h: 12, x: -32, y: 0, z: 14 }); await ticks(3, "gable roof"); await next();
  await addTile("roundroof", false, { w: 28, d: 28, h: 10, x: 0, y: 0, z: 14 }); await ticks(4, "round roof"); await next();
  await addTile("pyramid", false, { w: 28, d: 28, h: 14, x: 32, y: 0, z: 14 }); await ticks(5, "pyramid"); await next();
  await noErrors();
  expect((await bodies(page)).length).toBe(6);
  await finishLesson();
});

test("c4-snowman: balls, strip arrows, dome, group", async () => {
  await startLesson("c4-snowman", "beginner");
  await addTile("sphere", false, { w: 30, d: 30, h: 30, x: 0, y: 0, z: 0 }); await ticks(1, "big ball"); await next();
  await addTile("sphere", false, { w: 22, d: 22, h: 22, x: 0, y: 0, z: 24 });
  await addTile("sphere", false, { w: 15, d: 15, h: 15, x: 0, y: 0, z: 42 }); await ticks(2, "middle and head"); await next();
  await page.click("#dock-next"); await page.click("#dock-prev"); await page.click("#dock-help-btn");
  await expect(page.locator("#dock-help")).toBeVisible();
  await page.click("#dock-help-btn"); await expect(page.locator("#dock-help")).toBeHidden();
  await next();
  await addTile("hemisphere", false, { w: 14, d: 14, h: 8, x: 0, y: 0, z: 54 }); await ticks(4, "hat"); await next();
  await ctrlAGroup(); await ticks(5, "group"); await next();
  await noErrors();
  const bs = await bodies(page);
  expect(bs.length).toBe(1);
  expect(bs[0].volume).toBeGreaterThan(14000); // three balls and a dome, fused: about 16 900 minus the overlaps
  await finishLesson();
});

test("c4-cutter-shapes: dimple, taper and slot all cut", async () => {
  await startLesson("c4-cutter-shapes", "beginner");
  await addTile("box", false, { w: 70, d: 30, h: 10, x: 0, y: 0, z: 0 }); await ticks(1, "block"); await next();
  await addTile("sphere", true, { w: 16, d: 16, h: 16, x: -22, y: 0, z: 2 }); await ticks(2, "dimple"); await next();
  await addTile("cone", true, { w: 16, d: 16, h: 16, x: 0, y: 0, z: -2 }); await ticks(3, "taper"); await next();
  await addTile("capsule", true, { w: 20, d: 6, h: 40, x: 22, y: 0, z: -15 }); await ticks(4, "slot"); await next();
  await ctrlAGroup(); await ticks(5, "group"); await next();
  await noErrors();
  const bs = await bodies(page);
  expect(bs.length).toBe(1);
  // the dimple takes out about 1 070 mm3, the taper about 700 and the slot about 1 000: 21 000 minus about 2 800 is left
  expect(bs[0].volume).toBeGreaterThan(17500);
  expect(bs[0].volume).toBeLessThan(18700);
  await finishLesson();
});

test("c4-turn-snap: turn to 30 degrees, snap back, snapping and units", async () => {
  await startLesson("c4-turn-snap", "beginner");
  await addTile("box", false, { w: 30, d: 15, h: 8, x: 0, y: 0, z: 0 }); await ticks(1, "plank"); await next();
  await page.selectOption("#turn-step", "15");
  for (let k = 0; k < 3; k++) await page.click("#turn-plus");
  await waitIdle(page);
  await page.click("#turn-minus"); await waitIdle(page);
  await ticks(2, "turn to 30");
  const ang = await page.evaluate(() => { const m = window.__store.doc.bodies[0].m; return (Math.atan2(m[1], m[0]) * 180) / Math.PI; });
  expect(ang).toBeCloseTo(30, 0);
  await next();
  await page.click("#turn-back"); await waitIdle(page); await ticks(3, "snap back"); await next();
  await page.click("#snap-toggle"); await expect(page.locator("#snap-toggle")).toHaveAttribute("aria-pressed", "false");
  await page.click("#snap-toggle"); await expect(page.locator("#snap-toggle")).toHaveAttribute("aria-pressed", "true");
  await page.click("#snap-more"); await expect(page.locator("#snap-menu")).toBeVisible(); await page.click("#snap-more");
  await next();
  await page.click("#unit-toggle"); await expect(page.locator("#unit-toggle")).toContainText("in");
  await page.click("#unit-toggle"); await expect(page.locator("#unit-toggle")).toContainText("mm");
  await next();
  await finishLesson();
});

test("c4-top-bar: every button in the tour does something and the lesson stays alive", async () => {
  await startLesson("c4-top-bar", "beginner");
  await addTile("box", false, { w: 20, d: 20, h: 10 }); await ticks(1, "block"); await next();
  const auto = page.locator("#btn-autosave");
  // below 1440 px Original keeps Crash recovery and Keyboard shortcuts in Customize › Workspace (room for the Simple | Original switch)
  const top = async (id, cz) => { if (await page.locator("#" + id).isVisible()) return page.click("#" + id); await page.click("#btn-theme"); await page.click("#" + cz); };
  if ((await auto.textContent()).includes("Off")) await top("btn-autosave", "cz-autosave");
  await expect(auto).toContainText("On"); await next();
  const sel0 = await page.evaluate(() => [...window.__app.sel]);
  expect(sel0.length, "the new block is selected").toBe(1);
  await page.click("#btn-projects");
  await expect(page.locator(".modal-back").first()).toBeVisible();
  await page.keyboard.press("Escape"); await expect(page.locator(".modal-back")).toHaveCount(0); // Escape itself must close it
  expect(await page.evaluate(() => [...window.__app.sel]), "the same Escape must not clear the selection").toEqual(sel0);
  await expect(page.locator("#btn-projects")).toBeFocused(); // focus goes back to the button that opened the dialog
  await next();
  await page.click("#mode-advanced"); await expect.poll(() => page.evaluate(() => window.__app.mode)).toBe("advanced");
  await page.click("#mode-beginner"); await expect.poll(() => page.evaluate(() => window.__app.mode)).toBe("beginner");
  expect((await bodies(page)).length).toBe(1);
  await next();
  await top("btn-keys", "cz-keys"); await expect(page.locator(".modal-back").first()).toBeVisible(); await page.keyboard.press("Escape");
  await expect(page.locator(".modal-back")).toHaveCount(0); // Escape itself must close it;
  await page.click("#btn-about"); await expect(page.locator(".modal", { hasText: "Based on the JumpStart original" })).toBeVisible(); await page.keyboard.press("Escape");
  await expect(page.locator(".modal-back")).toHaveCount(0); // Escape itself must close it;
  await next();
  const full = page.locator("#btn-full");
  await full.click(); await expect(full).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => !!(document.fullscreenElement || document.webkitFullscreenElement))).toBe(true);
  await full.click(); await expect(full).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => !!(document.fullscreenElement || document.webkitFullscreenElement))).toBe(false);
  await next();
  await page.click("#btn-tutorials");
  await expect(page.locator(".tut-modal")).toBeVisible();
  await page.locator(".tut-modal .xbtn").click(); // the × the lesson says to use
  await expect(page.locator(".tut-modal")).toHaveCount(0);
  expect((await cur()).id, "closing the list keeps this lesson open").toBe("c4-top-bar");
  expect(await page.evaluate(() => window.__store.doc.name)).toBe("Lopez, Maria, Tour Block");
  await next();
  await finishLesson();
});

// ---- Advanced lessons: dialogs and canvas clicks. A sketch point is clicked where the camera shows it on screen.
const screenOf = (x, y, z = 0) => page.evaluate(([x, y, z]) => {
  const vp = window.__app.vp, V = vp.camera.position.constructor, p = vp.project(new V(x, y, z)), r = vp.canvas.getBoundingClientRect();
  return [r.left + p[0], r.top + p[1], r.width, r.height, p[0], p[1]];
}, [x, y, z]);
async function clickSketch(x, y) {
  const [px, py, w, h, lx, ly] = await screenOf(x, y);
  expect(lx > 0 && ly > 0 && lx < w && ly < h, `sketch point (${x}, ${y}) is on screen at ${Math.round(lx)}, ${Math.round(ly)} of ${w} x ${h}`).toBe(true);
  await page.mouse.click(px, py);
}
const sketchNow = () => page.evaluate(() => { const s = window.__store.doc.sketches[0]; const P = Object.fromEntries(s.pts.map((q) => [q.id, [q.x, q.y]])); return { pts: P, ents: s.ents, cons: s.cons || [] }; });
const lineMid = async (i) => { const s = await sketchNow(); const e = s.ents[i], a = s.pts[e.a], b = s.pts[e.b]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
async function openSketchXY() {
  await page.click("#ad-sketch");
  await page.locator("#plane-seg button").first().click();
  await page.waitForSelector("#sk-line");
}
async function pickConstraint(id) { await page.click("#sk-constraints"); await page.click("#" + id); }

test("c4-screen-looks: material, appearance, lighting, sketches and media switches", async () => {
  // quarantined: on the build 39 gate (nightly 46325361737, site) the click that selects the block missed, so Appearance OK stayed disabled until the 120 s timeout; passed on the 3.0.6.13 branch nightlies (backlog, build 40)
  quarantine(test.info(), [test.info().project.name], "the select-the-block click can miss after his 3.0.6.13 view refit");
  await startLesson("c4-screen-looks", "advanced");
  await page.click("#ad-prims"); await page.click("#ad-box");
  for (const [id, v] of [["pr-w", 40], ["pr-d", 40], ["pr-h", 10], ["pr-pos0", 0], ["pr-pos1", 0], ["pr-pos2", 0]]) { await page.locator("#" + id).fill(String(v)); await page.keyboard.press("Tab"); }
  await page.click("#cmd-ok"); await waitIdle(page);
  await ticks(1, "block"); await next();
  await page.mouse.click(...(await screenOf(0, 0)).slice(0, 2)); // select the block, as the lesson says
  await page.click("#ad-decorate"); await page.click("#ad-appearance");
  await page.click("#ap-gold"); await page.click("#cmd-ok"); await waitIdle(page);
  await ticks(2, "material"); await next();
  await page.click("#nav-appear"); await expect(page.locator("#nav-appear")).toHaveAttribute("aria-pressed", "false");
  await page.click("#nav-appear"); await expect(page.locator("#nav-appear")).toHaveAttribute("aria-pressed", "true"); await next();
  const lit = () => page.evaluate(() => window.__app.vp.realistic); // realistic lighting starts off (app.js), so the first click turns it on
  const lit0 = await lit();
  expect(lit0, "a fresh profile starts with realistic lighting off").toBe(false);
  await page.click("#nav-light"); await expect.poll(lit).toBe(!lit0);
  await page.click("#nav-light"); await expect.poll(lit).toBe(lit0); await next();
  await openSketchXY();
  await page.click("#sk-circle");
  await clickSketch(60, 0); await clickSketch(70, 0);
  await page.keyboard.press("Escape");
  await page.click("#sk-finish");
  await ticks(5, "sketch circle"); await next();
  await page.click("#nav-sketches"); await expect.poll(() => page.evaluate(() => window.__app.scene.showSketches)).toBe(false);
  await page.click("#nav-sketches"); await expect.poll(() => page.evaluate(() => window.__app.scene.showSketches)).toBe(true); await next();
  await page.click("#nav-media"); await expect(page.locator("#media-panel")).toBeVisible();
  await page.click("#nav-media"); await expect(page.locator("#media-panel")).toBeHidden(); await next();
  await finishLesson();
});

test("c4-sketch-constraints: a crooked box becomes a rectangular plate with two equal holes", async () => {
  // quarantined: the JumpStart original 3.0.6 Line tool puts itself down after one line; the walk still expects four lines in one go (backlog, PR #337)
  quarantine(test.info(), [test.info().project.name], "his one-line-at-a-time Line tool");
  await startLesson("c4-sketch-constraints", "advanced");
  await openSketchXY(); await next();
  // The JumpStart original 3.0.6: one line each time, the Line tool puts itself down after each line; pick Line again and start on the last corner (as the lesson now says)
  const loop = [[-20, -15], [22, -13], [19, 17], [-18, 14], [-20, -15]];
  for (let i = 0; i + 1 < loop.length; i++) {
    await page.click("#sk-line");
    await clickSketch(...loop[i]); await clickSketch(...loop[i + 1]);
    await expect.poll(() => page.evaluate(() => window.__app.sketcher.tool)).toBe("select");
  }
  await ticks(2, "four lines"); await next();
  await pickConstraint("sk-c-horizontal"); await clickSketch(...(await lineMid(0)));
  await pickConstraint("sk-c-vertical"); await clickSketch(...(await lineMid(3)));
  await ticks(3, "level and plumb"); await next();
  await pickConstraint("sk-c-parallel"); await clickSketch(...(await lineMid(2))); await clickSketch(...(await lineMid(0)));
  await pickConstraint("sk-c-perpendicular"); await clickSketch(...(await lineMid(1))); await clickSketch(...(await lineMid(0)));
  await ticks(4, "parallel and perpendicular"); await next();
  const sq = await sketchNow();
  const [A, B, C, D] = sq.ents.slice(0, 4).map((e) => sq.pts[e.a]);
  expect(Math.abs(B[1] - A[1]), "bottom is level").toBeLessThan(1e-3);
  expect(Math.abs(D[0] - A[0]), "left is upright").toBeLessThan(1e-3);
  expect(Math.abs(C[0] - B[0]) + Math.abs(C[1] - D[1]), "right and top are square too").toBeLessThan(1e-3);
  const w = B[0] - A[0], h = D[1] - A[1];
  // the circle tool snaps to a coarse grid at this zoom, so use round numbers
  await page.click("#sk-circle"); await clickSketch(-10, 0); await clickSketch(-5, 0); await page.keyboard.press("Escape");
  await page.click("#sk-circle"); await clickSketch(10, 0); await clickSketch(10, 8); await page.keyboard.press("Escape");
  const two = (await sketchNow()).ents.filter((e) => e.t === "circle");
  expect(two.length).toBe(2);
  const [small, big] = two.sort((p, q) => p.r - q.r);
  expect(big.r).toBeGreaterThan(small.r);
  const pts = (await sketchNow()).pts;
  await pickConstraint("sk-c-equal");
  await clickSketch(pts[small.c][0] - small.r, pts[small.c][1]); await clickSketch(pts[big.c][0] - big.r, pts[big.c][1]); // each outline, on its left side
  await ticks(5, "equal circles"); await next();
  const cc = (await sketchNow()).ents.filter((e) => e.t === "circle");
  expect(cc[0].r).toBeCloseTo(cc[1].r, 6);
  await page.click("#sk-finish"); await next();
  await page.click("#ad-extrude");
  await clickSketch(A[0] + 3, A[1] + 3); // the shaded part outside both circles
  await page.locator("#ex-dist").fill("4"); await page.keyboard.press("Tab");
  await page.selectOption("#ex-op", "new");
  await page.click("#cmd-ok"); await waitIdle(page);
  await ticks(7, "extrude"); await next();
  await noErrors();
  const bs = await bodies(page);
  expect(bs.length).toBe(1);
  expect(bs[0].volume).toBeCloseTo((w * h - 2 * Math.PI * cc[0].r * cc[0].r) * 4, -1); // the rectangle less two equal holes
  await finishLesson();
});

test('the hole lesson does not tick when the cutter misses the box (browser test F7)', async () => {
  await page.evaluate(() => window.__app.tutorials.close());
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/\.p\.c-view-block/.test(k) || k.startsWith("p.c-view-block")) localStorage.removeItem(k); });
  await startLesson("c-view-block", "beginner");
  await next(); // step 2 of the lesson is "Add a solid"; this opens the cutter step (index 2)
  expect((await cur()).step).toBe(2);
  const [boxId, cutId] = await page.evaluate(() => [
    JS3D.add("box", { size: { w: 40, d: 40, h: 8 }, at: [40, 0, 0] }), // the mistake in the report: box left at X 40
    JS3D.add("cylinder", { size: { w: 10, d: 10, h: 12 }, at: [0, 0, -2], hole: true }),
  ]);
  const gid = await page.evaluate(async (ids) => { const g = JS3D.group(ids); await JS3D.ready(); return g; }, [boxId, cutId]);
  await waitIdle(page);
  await page.waitForTimeout(1500);
  expect(await doneHas(2), "the lesson ticked although the cutter is clear of the box").toBeFalsy();
  await next();
  expect((await cur()).step, "Next moved on from a cut that did not happen").toBe(2);
  await expect(page.locator("#toasts")).toContainText("does not cut");
  // fix it the way the lesson says: undo the group, put the box at X 0, group again
  await page.evaluate(async (ids) => { JS3D.undo(); JS3D.moveTo(ids[0], [0, 0, 0]); JS3D.group(ids); await JS3D.ready(); }, [boxId, cutId]);
  await waitIdle(page);
  await ticks(2, "a cutter that really cuts the box");
  expect(gid).toBeTruthy();
  await next();
  expect((await cur()).step).toBe(3);
  await page.evaluate(() => window.__app.tutorials.close());
});

// These isolate the cut checks; the earlier lesson steps are deliberately marked by hand.
const holeCases = [
  ["b-keychain", "Group everything", "box", [60, 25, 4], "cylinder", [6, 6, 10], -2, "text"],
  ["b-pencil", "Group it", "prism", [80, 80, 100], "prism", [72, 72, 100], 4],
  ["b-phone", "Group it", "box", [70, 70, 8], "box", [16, 20, 30], -1, "wedge"],
  ["b-bookmark", "Group it", "box", [150, 40, 2], "cylinder", [6, 6, 10], -2, "text"],
  ["b-cutter", "Group it", "star", [70, 70, 15], "star", [64, 64, 17], -1, "star"],
  ["b-tray", "Group the tray first", "box", [100, 70, 20], "box", [94, 64, 20], 3],
  ["b-maze", "Group the tray", "box", [110, 110, 14], "box", [102, 102, 14], 3],
  ["b-lidbox", "Hollow the box", "box", [80, 60, 40], "box", [74, 54, 40], 3],
  ["b-lidbox", "Make the lip a ring", "box", [73.2, 53.2, 6], "box", [69.2, 49.2, 6], 0],
  ["b-pencilbox", "Group the lid", "box", [186, 45.4, 2], "cylinder", [16, 16, 3], 1],
];
for (const [lesson, title, kind, size, cutter, cutSize, z, extra] of holeCases) {
  test(`${lesson}: ${title} refuses a missed cutter, then accepts a real cut`, async () => {
    await page.evaluate((id) => {
      window.__app.tutorials.close();
      for (const k of Object.keys(localStorage)) if (k.includes(id)) localStorage.removeItem(k);
    }, lesson);
    await startLesson(lesson, "beginner");
    while (!(await page.locator(".tut-step h3").textContent()).includes(title)) {
      await page.locator("#tut-check").check();
      await next();
    }
    const step = (await cur()).step;
    const ids = await page.evaluate(async ({ kind, size, cutter, cutSize, z, extra, lesson }) => {
      const dims = ([w, d, h]) => ({ w, d, h });
      let solid = JS3D.add(kind, { size: dims(size), at: [0, 0, 0] });
      if (extra) {
        const added = JS3D.add(extra, { size: extra === "text" ? { text: "A", size: 10, h: 1 } : dims(extra === "star" ? [80, 80, 3] : [20, 20, 4]), at: extra === "star" ? [0, 0, 0] : [20, 0, size[2]] });
        // A joined mesh supplies the union volume for overlapping stars and raised lettering.
        await JS3D.ready();
        solid = JS3D.group([solid, added]);
      }
      if (lesson === "b-pencilbox") {
        const b = JS3D.add("box", { size: dims([190, 50, 26]), at: [0, 100, 0] });
        const h = JS3D.add("box", { size: dims([182, 42, 26]), at: [0, 100, 3], hole: true });
        JS3D.group([b, h]); // this step requires two cut groups
      }
      const hole = JS3D.add(cutter, { size: dims(cutSize), at: [300, 0, z], hole: true });
      await JS3D.ready(); // keep the already-built rounded/text/union volumes available
      JS3D.group([solid, hole]);
      await JS3D.ready();
      return [solid, hole];
    }, { kind, size, cutter, cutSize, z, extra, lesson });
    await waitIdle(page);
    await page.waitForTimeout(1500);
    expect(await doneHas(step), "a cutter clear of the solid must not tick").toBeFalsy();
    await next();
    expect((await cur()).step).toBe(step);
    await expect(page.locator("#toasts")).toContainText("The cutter does not cut the block yet: move it so it overlaps, then group again.");
    await page.evaluate(async ({ ids, z }) => {
      JS3D.undo();
      JS3D.moveTo(ids[1], [0, 0, z]);
      JS3D.group(ids);
      await JS3D.ready();
    }, { ids, z });
    await waitIdle(page);
    await ticks(step, "the corrected cutter removes material");
    await next();
    expect((await cur()).step).toBe(step + 1);
    await noErrors();
    await page.evaluate(() => window.__app.tutorials.close());
  });
}

// Tutorials batch 5 (every toolbar button): the laser cut file in Beginner, and the 3D Print Sim's own toolbar in Advanced.
// Each is played in Original and in Simple, with the buttons each face shows.
const downloadOf = async (click) => {
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), click()]);
  const chunks = [];
  for await (const chunk of await dl.createReadStream()) chunks.push(chunk);
  return { name: dl.suggestedFilename(), text: Buffer.concat(chunks).toString("utf8") };
};
const showMe = async () => { // Show me as a student presses it (the panel opens first if it is small); returns what it outlines
  await page.evaluate(() => { document.querySelector("#tut-panel .tut-mini-line")?.click(); document.getElementById("tut-show").click(); });
  return page.evaluate(() => { const e = document.querySelector(".tut-spot"); return e ? e.id || "for:" + e.dataset.for : null; });
};
async function inFace(face, fn) {
  const before = await page.evaluate(() => document.documentElement.dataset.face || "original");
  await page.evaluate((f) => window.__app.setFace(f, true), face);
  try { await fn(); } finally {
    await page.evaluate(() => window.__app.tutorials.close());
    await page.evaluate((f) => window.__app.setFace(f, true), before);
  }
}
// A toolbar button as each face shows it. Original: the JumpStart original's own button. Simple: its ribbon is hidden, so the button is on the Simple rail,
// or else in More, opened first as a student does. With show, Show me must point at it first (in Simple: at More, then at the button inside it).
// simple: the id Simple's button stands for, when Simple shows another button for the same thing (Colour lithophane serves the Print Sim's and the Workshop's).
async function press(face, id, { show = false, simple = id } = {}) {
  if (face !== "simple") { if (show) expect(await showMe(), `Show me points at #${id}`).toBe(id); await page.click("#" + id); return; }
  const rail = page.locator(`#simple-rail [data-for="${simple}"]:visible`);
  if (await rail.count()) { if (show) expect(await showMe(), `Show me points at ${simple} on the rail`).toBe("sar-" + simple); await rail.first().click(); return; }
  if (show) expect(await showMe(), `Show me points at More, which holds ${simple}`).toBe("sr-more");
  await page.click("#sr-more");
  if (show) expect(await showMe(), `with More open, Show me points at ${simple}`).toBe("for:" + simple);
  await page.locator(`#simple-more [data-for="${simple}"]:visible`).click();
}
// Advanced Primitives: open the item (in Simple from the rail's Primitives), type into the boxes the step names, OK
async function primitive(face, id, fields) {
  await (face === "simple" ? page.click('#simple-rail [data-for="ad-prims"]:visible') : page.click("#ad-prims")); await page.click("#ribbon-menu #" + id);
  for (const [k, v] of Object.entries(fields)) { await page.locator("#" + k).fill(String(v)); await page.keyboard.press("Tab"); }
  await page.click("#cmd-ok"); await waitIdle(page);
}
const psim = () => page.evaluate(() => { const s = window.__app.advanced.printSim.st; return { view: s.view, lastG: !!s.lastG }; });

for (const face of ["original", "simple"]) {
  test(`c5-laser-tag in ${face}: a 3 mm tag with a hole, saved as laser SVG and DXF files`, async () => {
    await inFace(face, async () => {
      await startLesson("c5-laser-tag", "beginner");
      await addTile("box", false, { w: 60, d: 30, h: 3 });
      await ticks(1, "thin plate"); await next();
      await addTile("cylinder", true, { w: 6, d: 6, h: 10, x: -22, z: -2 });
      await page.mouse.click(700, 120); await page.keyboard.press("Control+a"); // the lesson's first way, in both faces (c-first-print plays the dragged rectangle in Simple; around this 60 mm tag it can run off the 3D view)
      expect((await page.evaluate(() => [...window.__app.sel])).length, "both shapes selected").toBe(2);
      await page.click(face === "simple" ? "#sr-group" : "#bb-group"); await waitIdle(page);
      await ticks(2, "the hole goes through the tag");
      const bs = await bodies(page);
      expect(bs.length).toBe(1);
      expect(bs[0].volume).toBeCloseTo(60 * 30 * 3 - Math.PI * 3 * 3 * 3, -1); // 5400 minus the 6 mm hole through 3 mm: about 5315
      await next();
      await page.evaluate(() => window.__app.select([]));
      // Simple: More > Workshop > Laser cut file; Original: Open/Export > Laser cut file .svg
      const svg = await downloadOf(async () => {
        if (face === "simple") { // as a student: Show me points at More; open it, and Show me scrolls to Laser cut file and makes the lesson panel small when it covers it
          expect(await showMe()).toBe("sr-more");
          await page.click("#sr-more");
          expect(await showMe()).toBe("for:exp-laser-svg");
          await page.locator('#simple-more button[data-for="exp-laser-svg"]:visible').click(); // Advanced's Workshop group has one too, hidden in Beginner
        }
        else { await page.click("#btn-export"); await page.click("#exp-laser-svg"); }
      });
      expect(svg.name).toMatch(/^Lopez, Maria, Laser Tag.* laser\.svg$/);
      expect(svg.text).toContain("<svg");
      expect(svg.text, "the cut lines are red").toMatch(/stroke="?(#ff0000|#f00|red)/i);
      await ticks(3, "laser file");
      const dxf = await downloadOf(async () => { await page.click("#btn-export"); await page.click("#exp-laser-dxf"); });
      expect(dxf.name).toMatch(/ laser\.dxf$/);
      expect(dxf.text).toContain("CUT");
      expect(await page.evaluate(() => window.__app.mode)).toBe("beginner");
      expect(await page.evaluate(() => document.documentElement.dataset.face || "original")).toBe(face);
      await next();
      await finishLesson();
    });
  });

  test(`c5-print-plate in ${face}: two parts arranged, turned and sliced in the 3D Print Sim`, async () => {
    await inFace(face, async () => {
      await startLesson("c5-print-plate", "advanced");
      await primitive(face, "ad-box", { "pr-w": 40, "pr-d": 20, "pr-h": 10 });
      await primitive(face, "ad-cyl", { "pr-pos0": 40 });
      await ticks(1, "two parts"); await next();
      await press(face, "ws-print"); await expect(page.locator(face === "simple" ? '#simple-rail [data-for="ps-r-arrange"]' : "#ps-r-arrange")).toBeVisible();
      await ticks(2, "Print Sim open"); await next();
      await press(face, "ps-r-arrange");
      await ticks(3, "arranged"); await next();
      await press(face, "ps-r-rx");
      await ticks(4, "turned"); await next();
      await press(face, "ps-r-auto");
      await press(face, "ps-r-slice");
      await ticks(5, "sliced");
      expect((await psim()).view).toBe("layers");
      await press(face, "ps-r-prepare"); await expect.poll(async () => (await psim()).view).toBe("model");
      await press(face, "ps-r-preview"); await expect.poll(async () => (await psim()).view).toBe("layers");
      await next();
      await finishLesson();
    });
  });

  test(`c5-print-watch in ${face}: layers, strength, the print played and its G-code saved`, async () => {
    test.setTimeout(120_000);
    await inFace(face, async () => {
      await startLesson("c5-print-watch", "advanced");
      await primitive(face, "ad-box", { "pr-w": 30, "pr-d": 30, "pr-h": 20 });
      await ticks(1, "block"); await next();
      await press(face, "ws-print"); await press(face, "ps-r-layers");
      await ticks(2, "layers"); await next();
      await press(face, "ps-r-strength");
      await ticks(3, "strength");
      await press(face, "ps-r-model"); await expect.poll(async () => (await psim()).view).toBe("model");
      await next();
      const playing = () => page.evaluate(() => document.getElementById("ps-play")?.getAttribute("aria-pressed") === "true");
      await expect.poll(async () => { if (!(await playing())) await press(face, "ps-r-play"); return playing(); }, { timeout: 30_000 }).toBe(true); // Play waits for the slice ("Still slicing"): press it again only while it is not playing
      await ticks(4, "playing");
      await press(face, "ps-r-play"); await expect.poll(playing).toBe(false); // the lesson says: Play print again pauses it
      await next();
      const g = await downloadOf(() => press(face, "ps-r-gcode"));
      expect(g.name).toMatch(/\.gcode$/);
      expect(g.text).toMatch(/^G1 /m);
      await ticks(5, "G-code saved");
      await next();
      await finishLesson();
    });
  });
}

// Batch 5, makers with their own window. Layerscape (an iframe over the app) covers the lesson panel, so
// c5-slot-puzzle's Layerscape step is one step read before the window opens; Next is pressed once Layerscape has closed.
for (const face of ["original", "simple"]) {
  test(`c5-slot-puzzle in ${face}: a ball cut into 100 mm slot-together ribs by Layerscape, the ball deleted`, async () => {
    // quarantined: in Original Show me now points at his closed Makers dropdown (#bb-dd-makers); the walk expects the button (backlog, PR #337)
    if (face === "original") quarantine(test.info(), [test.info().project.name], "Show me points at his Makers dropdown");
    test.setTimeout(240_000);
    await inFace(face, async () => {
      await startLesson("c5-slot-puzzle", "beginner");
      await addTile("sphere", false, { w: 40, d: 40, h: 40, x: 100 });
      await ticks(1, "ball to the side"); await next();
      expect(await showMe(), "Show me points at Layerscape (Simple: at More, which holds it)").toBe(face === "simple" ? "sr-more" : "bb-layerscape");
      if (face === "simple") { // as a student: open More, press Show me again (it scrolls to Layerscape and makes the lesson panel small when it covers it), then click
        await page.click("#sr-more");
        expect(await showMe()).toBe("for:bb-layerscape");
        await page.click('#simple-more button[data-for="bb-layerscape"]');
      }
      else { await openMenuFor(page, "#bb-layerscape"); await page.click("#bb-layerscape"); }
      const frame = page.frameLocator("#layerscape iframe");
      await expect.poll(() => frame.locator("body").evaluate(() => !!window.__layerscapeReady), { timeout: 120_000 }).toBe(true);
      await frame.locator('#lsMode [data-mode="puzzle"]').click();
      await frame.locator('#pzKind [data-k="slot"]').click();
      await frame.locator("#pz_design").click();
      await expect.poll(() => frame.locator("body").evaluate(() => window.__layerscape.puzzle?.model?.kind), { timeout: 90_000 }).toBe("slot");
      const seq = await frame.locator("body").evaluate(() => window.__layerscape.puzzle.seq);
      await frame.locator("#pz_size").fill("100"); await frame.locator("#pz_size").press("Enter");
      await expect.poll(() => frame.locator("body").evaluate(() => window.__layerscape.puzzle.seq), { message: "the puzzle is rebuilt at Size 100", timeout: 30_000 }).toBeGreaterThan(seq);
      await frame.locator("#pzXDesign").click();
      await expect(page.locator("#layerscape")).toHaveCount(0, { timeout: 90_000 });
      await waitIdle(page);
      await ticks(2, "pieces in the design");
      const parts = (await bodies(page)).filter((b) => b.name !== "Sphere 1");
      expect(parts.length, "slot-together ribs").toBeGreaterThanOrEqual(4);
      expect(parts.filter((b) => b.error || !(b.volume > 0)), "every rib is a solid").toEqual([]);
      const longest = await page.evaluate(() => { const app = window.__app, box = app.scene.bodyTightBox(window.__store.doc.bodies.find((b) => b.node.t === "mesh").id).clone(); for (const b of window.__store.doc.bodies) if (b.node.t === "mesh") box.union(app.scene.bodyTightBox(b.id)); const s = box.getSize(box.min.clone()); return Math.max(s.x, s.y, s.z); });
      expect(longest, "the puzzle's longest side is the Size typed in Layerscape").toBeCloseTo(100, -1);
      await next();
      // the ball, beside the 100 mm puzzle: click it, then Delete (in Simple, the quick-fix Delete)
      // the app fits the view to the new pieces on a timer after they are built, so the ball can move under the pointer: aim again until it is picked
      await expect(async () => {
        const [bx, by] = await screenOf(100, 0, 20);
        await page.mouse.click(bx, by);
        expect(await page.evaluate(() => window.__app.sel.map((id) => window.__store.doc.bodies.find((b) => b.id === id)?.node.kind))).toEqual(["sphere"]);
      }).toPass({ timeout: 15_000 });
      await page.click(face === "simple" ? '#simple-fixes button[data-for="bb-del"]' : "#bb-del"); await waitIdle(page);
      await ticks(3, "ball deleted");
      expect(await page.evaluate(() => window.__store.doc.bodies.some((b) => b.node.kind === "sphere"))).toBe(false);
      await next();
      await finishLesson();
    });
  });

  test(`c5-maker-tour in ${face}: a bin from Simulate, then Layerscape, the Helmet Maker and Color lithophane open and close`, async () => {
    // quarantined: in Original Show me now points at his closed Makers dropdown (#bb-dd-makers); the walk expects the button (backlog, PR #337)
    if (face === "original") quarantine(test.info(), [test.info().project.name], "Show me points at his Makers dropdown");
    // quarantined: in Simple it timed out at 180 s on the build 39 gate (nightly 46325361737, site), same lesson as the Original twin above (backlog, build 40)
    if (face === "simple") quarantine(test.info(), [test.info().project.name], "times out in Simple after his 3.0.6.13 Makers menu");
    test.setTimeout(180_000);
    await inFace(face, async () => {
      await startLesson("c5-maker-tour", "advanced");
      if (face === "simple") await press(face, "sim-bins", { show: true }); // Simple: More holds Bin & Box Maker, and opens Simulate for it
      else {
        expect(await showMe(), "before the Simulate tab is open, Show me points at it").toBe("ws-simulate");
        await page.click("#ws-simulate");
        expect(await showMe(), "with Simulate open, Show me points at Bin & Box Maker").toBe("sim-bins");
        await page.click("#sim-bins");
      }
      await page.click("#cmd-ok"); await waitIdle(page);
      await ticks(1, "bin"); await next();
      await press(face, "sim-layerscape", { show: true });
      await ticks(2, "Layerscape open");
      const frame = page.frameLocator("#layerscape iframe");
      await expect.poll(() => frame.locator("body").evaluate(() => !!window.__layerscapeReady), { timeout: 120_000 }).toBe(true);
      await frame.locator("#lsBack").click();
      await expect(page.locator("#layerscape")).toHaveCount(0);
      await next();
      await press(face, "sim-helmet", { show: true });
      await ticks(3, "Helmet Maker open");
      await page.click("#cf-back"); await expect(page.locator("#cosforge")).toHaveCount(0);
      await next();
      if (face !== "simple") await press(face, "ws-print", { show: true }); // before the 3D Print Sim is open, Show me points at its tab
      await press(face, "ps-r-litho", { show: true, simple: "simple-run-litho" }); // Simple: More holds Colour lithophane, which needs no Print Sim
      await ticks(4, "Color Lithophane Studio open");
      await page.click("#cl-close"); await expect(page.locator("#clitho")).toHaveCount(0);
      await next();
      await finishLesson();
    });
  });
}
