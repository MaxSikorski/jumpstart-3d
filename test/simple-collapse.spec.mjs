// Simple panel controls run on both builds and the mobile project.
import { test, expect } from "@playwright/test";
import { boot, reload, waitIdle, watchErrors } from "./helpers.mjs";

let errors;
test.beforeEach(async ({ page }, info) => { errors = watchErrors(page); await boot(page, info); await page.evaluate(() => window.__app.setFace("simple", true)); });
test.afterEach(() => expect(errors).toEqual([]));

for (const part of ["rail", "panel", "top", "bottom"]) {
  test(`${part} hides and its handle brings it back`, async ({ page }, info) => {
    if (part === "panel" && info.project.name === "mobile") {
      await page.evaluate(() => { const id = JS3D.add("box", { size: [20, 20, 20] }); JS3D.select([id]); }); await waitIdle(page);
    }
    const button = page.locator(`#simple-collapse-${part}`);
    const size = () => page.locator("#viewport").evaluate(e => ({ width: e.clientWidth, height: e.clientHeight }));
    const initial = await size();
    await button.click(); await expect(button).toBeVisible(); await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("html")).toHaveAttribute("data-simple-hide", new RegExp(`\\b${part}\\b`));
    const closed = await size();
    if (part === "top" || part === "bottom" || (part === "rail" && info.project.name === "mobile")) expect(closed.height).toBeGreaterThan(initial.height);
    if (info.project.name !== "mobile" && (part === "rail" || part === "panel")) expect(closed.width).toBeGreaterThan(initial.width);
    await button.click(); await expect(button).toHaveAttribute("aria-expanded", "true");
  });
}

test("whole plate restores the previous mix across reload and uses Home framing", async ({ page }) => {
  await page.click("#simple-collapse-rail");
  await page.evaluate(() => { const vp = window.__app.vp, original = vp.setView; window.__homeCalls = []; vp.setView = function (...args) { window.__homeCalls.push(args[0]); return original.apply(this, args); }; });
  await page.click("#simple-whole-plate");
  await expect(page.locator("#simple-whole-plate")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("data-simple-hide", "rail panel top bottom");
  await expect.poll(() => page.evaluate(() => window.__homeCalls.includes("home"))).toBe(true);
  await reload(page);
  await expect(page.locator("#simple-whole-plate")).toHaveAttribute("aria-pressed", "true");
  await page.click("#simple-whole-plate");
  await expect(page.locator("html")).toHaveAttribute("data-simple-hide", "rail");
  await reload(page); await expect(page.locator("html")).toHaveAttribute("data-simple-hide", "rail");
  await page.keyboard.press("Shift+Alt+P"); await expect(page.locator("#simple-whole-plate")).toHaveAttribute("aria-pressed", "true");
});

test("Original hides controls and layouts have no horizontal overflow", async ({ page }, info) => {
  if (info.project.name !== "mobile") await page.setViewportSize({ width: 1366, height: 768 });
  await page.click("#simple-whole-plate");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.evaluate(() => window.__app.setFace("original", true));
  for (const id of ["rail", "panel", "top", "bottom"]) await expect(page.locator(`#simple-collapse-${id}`)).toBeHidden();
  await expect(page.locator("#simple-whole-plate")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("Show the whole plate puts every corner of the printer plate on screen", async ({ page }) => {
  await page.evaluate(() => { const id = JS3D.add("box", { size: [20, 20, 20] }); JS3D.select([id]); }); await waitIdle(page);
  await page.click("#nav-fit"); // start zoomed in on the shape
  await page.waitForTimeout(800);
  await page.click("#simple-whole-plate");
  await expect.poll(() => page.evaluate(() => {
    const vp = window.__app.vp, cam = vp.camera, c = document.querySelector("#viewport canvas").getBoundingClientRect(), V = cam.position.constructor;
    return [[-128, -128], [128, -128], [128, 128], [-128, 128]].every(([x, y]) => { const p = new V(x, y, 0).project(cam); return Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && c.width > 0; });
  }), { timeout: 5000 }).toBe(true);
});

// jumpstart-3d: hiding or showing a Simple panel keeps the view exactly as it was (Max, 2026-11-30: it used to snap back to the start view).
const camera = page => page.evaluate(() => { const v = window.__app.vp.view; return { az: v.az, el: v.el, dist: v.dist, roll: v.roll, target: [v.target.x, v.target.y, v.target.z] }; });
const sameCamera = (got, want, label, keepTarget = true) => {
  for (const key of ["az", "el", "dist", "roll"]) expect(Math.abs(got[key] - want[key]), `${label}: ${key} ${got[key]} vs ${want[key]}`).toBeLessThan(key === "dist" ? 0.05 : 1e-4);
  if (keepTarget) got.target.forEach((n, i) => expect(Math.abs(n - want.target[i]), `${label}: target ${got.target} vs ${want.target}`).toBeLessThan(0.05));
};
async function zoomAndOrbit(page) {
  await page.evaluate(() => { const vp = window.__app.vp, v = vp.view; vp.anim = null; v.az = 0.7; v.el = 0.45; v.dist = 38; v.roll = 0.2; v.target.set(12, -7, 4); vp.updateCamera?.(); /* no running move may overwrite it */ });
  await page.waitForTimeout(300);
}
for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`hiding and showing each panel keeps the zoom, focus point and angle at ${size.width} x ${size.height}`, async ({ page }, info) => {
    test.skip(info.project.name === "mobile" && size.width > 640, "The phone project runs the phone size.");
    await page.setViewportSize(size);
    await page.evaluate(() => { const id = JS3D.add("box", { size: [20, 20, 20] }); JS3D.select([id]); }); await waitIdle(page); // a selection shows the shape panel handle on a phone
    await page.waitForTimeout(600); // let the add settle before the camera is set
    await zoomAndOrbit(page);
    const start = await camera(page), ran = [];
    for (const part of ["panel", "bottom", "rail", "top"]) {
      const button = page.locator(`#simple-collapse-${part}`);
      if (!(await button.isVisible())) continue;
      ran.push(part);
      for (const step of ["hide", "show"]) {
        await button.click(); await expect(button).toHaveAttribute("aria-expanded", String(step === "show"));
        await page.waitForTimeout(500); // the old reset ran two frames later
        sameCamera(await camera(page), start, `${part} ${step}`);
      }
    }
    expect(ran, "every handle shown at this size was tried").toEqual(size.width > 640 ? ["panel", "bottom", "rail", "top"] : ran);
    expect(ran.length).toBeGreaterThanOrEqual(size.width > 640 ? 4 : 2);
    // the whole-plate button still reframes on purpose
    await page.click("#simple-whole-plate");
    await expect.poll(async () => Math.abs((await camera(page)).dist - start.dist) > 1).toBe(true);
  });
}

test("the phone Browser and Timeline sheet keeps the zoom and angle", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { JS3D.add("box", { size: [20, 20, 20] }); window.__app.setMode("advanced"); }); await waitIdle(page);
  await page.waitForTimeout(600);
  const sheet = page.locator("#sap-sheet"); await expect(sheet).toBeVisible();
  await zoomAndOrbit(page);
  const start = await camera(page);
  await sheet.click(); await expect(sheet).toHaveAttribute("aria-expanded", "true"); await page.waitForTimeout(600);
  sameCamera(await camera(page), start, "sheet open", false); // it may slide the view up so the sheet does not cover the shape
  await sheet.click(); await expect(sheet).toHaveAttribute("aria-expanded", "false"); await page.waitForTimeout(600);
  sameCamera(await camera(page), start, "sheet closed", false);
});
