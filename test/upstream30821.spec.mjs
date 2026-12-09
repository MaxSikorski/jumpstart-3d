// The JumpStart original 3.0.8.21: Marble Run tutorials, and signs / grandstands / podiums that stand anywhere.
// Our additions are checked too: tutorials start without loading the studio, the safety cleaner keeps the new
// fields, Escape and a lost pointer put a dragged sign back, arrow keys and R move and turn it, and a sign
// moved off a piece survives that piece being removed.
import { test, expect } from "@playwright/test";
import { boot, loadDoc, newDoc, watchErrors } from "./helpers.mjs";

test.beforeEach(async ({ page }, info) => { await boot(page, info); });

const studio = (page) => page.getByRole("dialog", { name: "Marble Run Maker" });
const run = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__app.marble._ui().run)));
const item = async (page, id) => { const r = await run(page); return [...r.signs, ...r.decor].find((g) => g.id === id); };

// where an ornament stands on screen (its post, just above the floor)
const onScreen = (page, id) => page.evaluate((id) => {
  const u = window.__app.marble._ui();
  const s = u.lay.signs.find((q) => q.sign.id === id), d = u.lay.decor.find((q) => q.d.id === id);
  const e = (s ? s.base : d.M).elements, v = new (u.cam.position.constructor)(e[12], e[13], s ? 40 : 8);
  v.project(u.cam);
  const r = u.canvas.getBoundingClientRect();
  return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, at: [e[12], e[13]] };
}, id);

async function openStudio(page) {
  await page.evaluate(() => window.__app.openMarble());
  await expect(studio(page)).toBeVisible();
  await page.waitForFunction(() => window.__app.marble?._ui()?.lay);
}

test("the Marble Run tab lists 20 tutorials (12 projects and, from the JumpStart original 3.0.8.23, 8 tool guides); the first one starts without loading the studio and walks to Finish", async ({ page }) => {
  const errors = watchErrors(page);
  await loadDoc(page, newDoc("Before the tutorial", "beginner"));
  await page.locator("#btn-tutorials").click();
  await page.locator("#tut-tab-marble").click();
  await expect(page.locator("#tut-cards .tut-card")).toHaveCount(20); // jumpstart-3d: 3.0.8.23 added 8 tool guides (m-t-…)
  await page.locator("#tut-m-first").click();
  await expect(page.locator("#tut-panel")).toBeVisible();

  // a fresh design waits with an empty one-lane run; the studio module is still not loaded
  const started = await page.evaluate(() => ({ marble: typeof window.__app.marble, run: window.__store.doc.marbleRun, tut: window.__app.tutorials.current }));
  expect(started.marble).toBe("undefined");
  expect(started.run).toMatchObject({ lanes: 1, pieces: [], signs: [], decor: [] });
  expect(started.tut.id).toBe("m-first");

  // every Marble Run check answers for any saved run, even a broken one from a file, and never throws
  const thrown = await page.evaluate(() => {
    const { T, list } = window.__app.tutorials, bad = [];
    const finishes = [1, 2, 3].map((i) => ({ id: "f" + i, type: "finish", p: {} }));
    for (const r of [undefined, { pieces: 5, signs: "x", decor: null, marbles: {} }, { pieces: [null, { type: "constructor" }] },
      { pieces: [...finishes, null], signs: [null], decor: [null, { kind: "stand", text: 23 }], marbles: [null] }]) {
      window.__store.doc.marbleRun = r;
      for (const t of list.filter((x) => x.mode === "marble")) for (const s of t.steps) {
        if (s.check) try { s.check(T); } catch (e) { bad.push(t.id + ": " + s.title + ": " + e.message); }
      }
    }
    return bad;
  });
  expect(thrown).toEqual([]);
  await page.evaluate((run) => { window.__store.doc.marbleRun = run; }, started.run);

  const next = () => page.locator("#tut-next").click();
  const stepIs = (title) => expect(page.locator("#tut-panel h3")).toHaveText(title);
  // 1. name the design
  await page.fill("#tut-last", "Lopez"); await page.fill("#tut-first", "Maria"); await page.fill("#tut-item", "First Marble Run");
  await page.click("#tut-name-apply");
  await next();
  // 2. open the studio: Show me points at our More menu, where the Marble Run Maker lives
  await stepIs("Open the Marble Run Maker");
  await page.locator("#tut-show").click();
  await expect(page.locator(".tut-spot")).toHaveId("bb-dd-more");
  await page.locator("#bb-dd-more").click();
  await page.locator("#bb-marble").click();
  await expect(studio(page)).toBeVisible();
  await expect(page.locator("#tut-panel .tut-step.done")).toBeVisible();
  expect((await run(page)).pieces).toHaveLength(0);
  await next();
  // 3-7. snap the track together; each step ticks itself off
  for (const type of ["start", "straight", "curveR", "straight", "finish"]) {
    await page.locator("#mr-add-" + type).click();
    await expect(page.locator("#tut-panel .tut-step.done")).toBeVisible();
    await next();
  }
  expect((await run(page)).pieces.map((p) => p.type)).toEqual(["start", "straight", "curveR", "straight", "finish"]);
  // 8-9. test and race
  await page.locator('#mr-mode button[data-v="test"]').click();
  await expect(page.locator("#tut-panel .tut-step.done")).toBeVisible();
  await next();
  await page.locator("#mr-play").click();
  await expect(page.locator("#tut-panel .tut-step.done")).toBeVisible({ timeout: 20_000 });
  await next();
  // 10. close and save: Finish
  await page.locator("#mr-close").click();
  await page.locator("#btn-save").click();
  await expect(page.locator("#tut-panel .tut-step.done")).toBeVisible();
  await next();
  await expect(page.locator(".tut-done")).toContainText("Lopez, Maria, First Marble Run");
  expect(await page.evaluate(() => window.__store.doc.marbleRun.pieces.length)).toBe(5);
  expect(errors).toEqual([]);
});

test("signs, grandstands and podiums stand anywhere: drag, Escape, arrow keys, R, sizes, words, reopen", async ({ page }) => {
  const errors = watchErrors(page);
  await loadDoc(page, newDoc("Stadium", "beginner"));
  await openStudio(page);
  await page.evaluate(() => { const u = window.__app.marble._ui(); u.sel = null; u.signSel = null; });

  // with no piece picked, a new sign goes on the floor in front of the run
  await page.locator("#mr-deco-sign").click();
  const signs = (await run(page)).signs, sign = signs[signs.length - 1];
  expect(sign).toMatchObject({ piece: null });
  expect(Number.isFinite(sign.x) && Number.isFinite(sign.y)).toBe(true);
  await page.locator("#mr-signtext").fill("START HERE");
  await page.locator("#mr-signtext").press("Tab");
  await page.locator('#mr-signsize button[data-v="4"]').click();
  expect(await item(page, sign.id)).toMatchObject({ text: "START HERE", size: 4 });

  // drag it in the view
  const from = await onScreen(page, sign.id);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 10, { steps: 6 });
  await page.mouse.move(from.x + 90, from.y + 30, { steps: 6 });
  await page.mouse.up();
  const dragged = await item(page, sign.id);
  expect(Math.hypot(dragged.x - from.at[0], dragged.y - from.at[1])).toBeGreaterThan(10);

  // Escape halfway through a drag puts it back and keeps the studio open
  const before = await onScreen(page, sign.id);
  await page.mouse.move(before.x, before.y);
  await page.mouse.down();
  await page.mouse.move(before.x + 80, before.y + 20, { steps: 6 });
  await page.keyboard.press("Escape");
  await page.mouse.move(before.x + 120, before.y + 40, { steps: 4 });
  await page.mouse.up();
  await expect(studio(page)).toBeVisible();
  const kept = await item(page, sign.id);
  expect([kept.x, kept.y]).toEqual([dragged.x, dragged.y]);

  // arrow keys move it 20 mm (Shift: 5 mm); R turns it 15° right
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowUp");
  await page.keyboard.press("r");
  const nudged = await item(page, sign.id);
  expect(nudged.x).toBeCloseTo(dragged.x + 20, 0);
  expect(nudged.y).toBeCloseTo(dragged.y + 5, 0);
  expect(Math.atan2(Math.sin(nudged.h - dragged.h), Math.cos(nudged.h - dragged.h))).toBeCloseTo(-Math.PI / 12, 3);

  // a grandstand with words and a medium podium, both closed solids in the print list
  await page.evaluate(() => { const u = window.__app.marble._ui(); u.sel = null; u.signSel = null; });
  await page.locator("#mr-deco-stand").click();
  await page.locator("#mr-standtext").fill("GO TEAM!");
  await page.locator("#mr-standtext").press("Tab");
  await page.evaluate(() => { const u = window.__app.marble._ui(); u.sel = null; u.signSel = null; });
  await page.locator("#mr-deco-podium").click();
  await page.locator('#mr-psize button[data-v="2"]').click();
  const decor = (await run(page)).decor.filter((d) => d.piece === null);
  expect(decor).toEqual([expect.objectContaining({ kind: "stand", text: "GO TEAM!" }), expect.objectContaining({ kind: "podium", size: 2 })]);
  const leaks = await page.evaluate(() => {
    const { _print, _lib } = window.__app.marble;
    return _print().list.filter((q) => q.kind === "decor" || q.kind === "sign").map((q) => [q.name, _lib.isWatertight(q.mesh)]);
  });
  expect(leaks.length).toBeGreaterThanOrEqual(4);
  expect(leaks.filter(([, closed]) => !closed)).toEqual([]);

  // closing and reopening runs the saved run through the safety cleaner: every new field comes back
  const saved = await run(page);
  await page.locator("#mr-close").click();
  await expect(studio(page)).toBeHidden();
  await openStudio(page);
  const back = await run(page);
  expect(back.signs).toEqual(saved.signs);
  expect(back.decor).toEqual(saved.decor);
  expect(errors).toEqual([]);
});

test("a grandstand moved off its piece stays when that piece is removed; one still on it goes with it", async ({ page }) => {
  const errors = watchErrors(page);
  await loadDoc(page, newDoc("Removing pieces", "beginner"));
  await openStudio(page);
  // the example run: grandstand d1 beside straight m6, podium d2 beside the finish m7
  expect(await item(page, "d1")).toMatchObject({ piece: "m6" });
  await page.evaluate(() => { const u = window.__app.marble._ui(); u.sel = null; u.signSel = "d1"; document.activeElement?.blur(); });
  await page.keyboard.press("ArrowLeft");
  expect(await item(page, "d1")).toMatchObject({ piece: null });

  for (const pid of ["m6", "m7"]) {
    await page.evaluate((pid) => { const u = window.__app.marble._ui(); u.signSel = null; u.sel = pid; }, pid);
    await page.keyboard.press("Delete");
  }
  const after = await run(page);
  expect(after.pieces.map((p) => p.id)).not.toEqual(expect.arrayContaining(["m6", "m7"]));
  expect(after.decor.map((d) => d.id)).toEqual(["d1"]);
  expect(errors).toEqual([]);
});

// ---- found in review (GPT 6.2 Sol, Gemini 4 Neon, Cursor Composer), each failing before its fix
const stepOf = (page, id, title) => page.evaluate(({ id, title }) => {
  const { T, list } = window.__app.tutorials;
  return !!list.find((t) => t.id === id).steps.find((s) => s.title === title).check(T);
}, { id, title });

test("review: steps tick only after the work: printer and problems need the studio, Move it needs a real move, Send ticks after Send", async ({ page }) => {
  const errors = watchErrors(page);
  await loadDoc(page, newDoc("Checks", "beginner"));
  // nothing saved, studio closed: these steps are not done yet
  expect(await stepOf(page, "m-print", "Pick your printer")).toBe(false);
  expect(await stepOf(page, "m-grand", "Fix any problems")).toBe(false);

  await openStudio(page);
  expect(await stepOf(page, "m-grand", "Fix any problems")).toBe(true); // the example run has none
  // a new sign lands on the floor by itself: Move it waits until it is moved
  await page.locator("#mr-deco-sign").click();
  expect(await stepOf(page, "m-stadium", "Move it")).toBe(false);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("ArrowRight");
  expect(await stepOf(page, "m-stadium", "Move it")).toBe(true);
  // a new grandstand with words still waits for its move
  await page.locator("#mr-deco-stand").click();
  await page.locator("#mr-standtext").fill("GO TEAM!");
  await page.locator("#mr-standtext").press("Tab");
  expect(await stepOf(page, "m-stadium", "Words on the stand")).toBe(false);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("ArrowLeft");
  expect(await stepOf(page, "m-stadium", "Words on the stand")).toBe(true);

  // Send to design ticks "Send it into your design"
  expect(await stepOf(page, "m-grand", "Send it into your design")).toBe(false);
  page.on("dialog", (dialog) => dialog.type() === "confirm" ? dialog.accept() : dialog.dismiss());
  await page.locator("#mr-send").click();
  await page.locator('#mr-send-mode [data-v="advanced"]').click();
  await page.locator("#mr-send-go").click();
  await expect(studio(page)).toBeHidden();
  expect(await stepOf(page, "m-grand", "Send it into your design")).toBe(true);
  expect(errors).toEqual([]);
});

test("review: Show me finds the More menu in Advanced too; a step with no 'when' shows no empty label", async ({ page }) => {
  await loadDoc(page, newDoc("Advanced start", "advanced"));
  await page.evaluate(() => window.__app.tutorials.start("m-first"));
  await expect(page.locator("#tut-panel")).toBeVisible();
  expect(await page.evaluate(() => window.__app.mode)).toBe("advanced");
  await page.fill("#tut-last", "Lopez"); await page.fill("#tut-first", "Maria"); await page.fill("#tut-item", "First Marble Run");
  await page.click("#tut-name-apply");
  await page.locator("#tut-next").click();
  await expect(page.locator("#tut-panel h3")).toHaveText("Open the Marble Run Maker");
  await page.locator("#tut-show").click();
  await expect(page.locator(".tut-spot")).toHaveId(/-more-makers$/);
  await openStudio(page);
  await page.locator("#tut-next").click();
  await expect(page.locator("#tut-panel h3")).toHaveText("Add a Start gate");
  await expect(page.locator("#tut-panel .tut-when")).toHaveCount(0);
});

test("review: Undo during a drag keeps Redo; Escape after dragging another sign leaves the first one picked", async ({ page }) => {
  const errors = watchErrors(page);
  await loadDoc(page, newDoc("Drag and undo", "beginner"));
  await openStudio(page);
  await page.locator("#mr-deco-sign").click();
  const a = (await run(page)).signs.at(-1).id;
  await page.evaluate(() => document.activeElement?.blur());
  const start = await item(page, a);
  await page.keyboard.press("ArrowRight"); // one edit: +20 mm
  // Undo while holding the sign: the drag is dropped, the undo stands, Redo still works
  const p = await onScreen(page, a);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 60, p.y + 20, { steps: 5 });
  await page.keyboard.press("Control+z");
  await page.mouse.move(p.x + 90, p.y + 30, { steps: 3 });
  await page.mouse.up();
  expect((await item(page, a)).x).toBeCloseTo(start.x, 1);
  await page.keyboard.press("Control+Shift+z");
  expect((await item(page, a)).x).toBeCloseTo(start.x + 20, 1);

  // a second free sign B; pick sign A by tapping it, start dragging B, then Escape: A is still the picked one
  await page.locator("#mr-deco-sign").click();
  const b = (await run(page)).signs.at(-1).id;
  const pa = await onScreen(page, a);
  await page.mouse.click(pa.x, pa.y);
  await expect.poll(() => page.evaluate(() => window.__app.marble._ui().signSel)).toBe(a);
  const pg = await onScreen(page, b);
  await page.mouse.move(pg.x, pg.y);
  await page.mouse.down();
  await page.mouse.move(pg.x + 70, pg.y + 20, { steps: 5 });
  expect(await page.evaluate(() => window.__app.marble._ui().drag?.id)).toBe(b);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(studio(page)).toBeVisible();
  expect(await page.evaluate(() => window.__app.marble._ui().signSel)).toBe(a);
  await expect(page.locator("#mr-signtext")).toHaveValue("My sign");
  expect(errors).toEqual([]);
});
