// Review round 40: import repair says what it closed (size, never "small hole") and asks first; Simple's Find a tool ranks exact names first;
// an OBJ keeps its size through export and re-import.
import { test, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { boot, watchErrors, loadDoc, newDoc, waitIdle, exportBytes } from "./helpers.mjs";

const fx = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
let page, errors;
test.beforeAll(async ({ browser }, info) => {
  page = await browser.newPage();
  errors = watchErrors(page);
  await boot(page, info);
});
test.afterAll(async () => { await page?.close(); });
test.afterEach(() => { expect(errors, "console or page errors").toEqual([]); });

async function fresh(face = "beginner") {
  await loadDoc(page, newDoc("Review 40", "beginner"));
  await page.evaluate((f) => { document.getElementById("toasts").replaceChildren(); window.__app.setFace(f === "simple" ? "simple" : "original", true); }, face);
}
async function pick(f) {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click("#bb-import")]);
  await chooser.setFiles(f);
}
const count = () => page.evaluate(() => window.__store.doc.bodies.length);
const dialog = () => page.locator("#cmd");
const cancel = () => page.locator("#cmd footer").getByRole("button", { name: "Cancel", exact: true }).click();

test("open-top STL: asks first, names the size, cancel adds nothing, OK adds one body, one undo removes it", async () => {
  await fresh("beginner");
  await pick(fx("open-box-missing-top.stl"));
  await expect(dialog()).toBeVisible();
  await expect(dialog()).toContainText("30 × 30");
  await expect(dialog()).toContainText("900");
  await expect(dialog()).not.toContainText("small hole");
  expect(await count(), "nothing on the plate before OK").toBe(0);
  await cancel();
  await expect(dialog()).toBeHidden();
  await waitIdle(page);
  expect(await count()).toBe(0);
  await pick(fx("open-box-missing-top.stl"));
  await expect(dialog()).toBeVisible();
  await page.click("#cmd-ok");
  await expect(dialog()).toBeHidden();
  await waitIdle(page);
  expect(await count()).toBe(1);
  await page.evaluate(() => window.JS3D.undo());
  await waitIdle(page);
  expect(await count(), "one Undo takes the import back").toBe(0);
});

test("closed 40 x 30 x 20 STL imports at once with a toast", async () => {
  await fresh("beginner");
  await pick(fx("box-40x30x20mm.stl"));
  await expect(page.locator("#toasts .imp-toast")).toBeVisible();
  await expect(dialog()).toBeHidden();
  await waitIdle(page);
  expect(await count()).toBe(1);
});

test.describe("Simple: Find a tool", () => {
  const results = () => page.locator("#simple-more button[data-for]:visible");
  async function find(q) {
    await fresh("simple");
    await page.click("#sr-more");
    await page.fill("#simple-find", q);
  }
  const firstLabel = async () => ((await results().first().textContent()) || "").trim();

  test("text finds the Text shape first, Enter places it, and Search every tool is last", async () => {
    await find("text");
    await expect.poll(firstLabel).toBe("Text");
    await expect(page.locator("#simple-find-all")).toBeVisible();
    await expect(page.locator("#simple-find-all")).toContainText("Search every tool");
    const last = await page.evaluate(() => [...document.querySelectorAll("#simple-more button")].filter((b) => b.getClientRects().length).slice(-2).map((b) => b.id));
    expect(last).toContain("simple-find-all");
    expect(await count()).toBe(0);
    await page.keyboard.press("Enter");
    await expect.poll(count).toBe(1);
    await waitIdle(page);
    expect(await page.evaluate(() => window.__store.doc.bodies[0].node.kind)).toBe("text");
  });

  for (const [q, want] of [["gear", "Gear"], ["hinge", "Hinge"], ["texture", "Texture"]]) {
    test(`${q} puts ${want} first`, async () => {
      await find(q);
      await expect.poll(firstLabel).toBe(want);
      await expect(page.locator("#simple-find-all")).toBeVisible();
    });
  }
});

test("OBJ round trip: 20 mm cube out and back in stays 20 x 20 x 20", async () => {
  await fresh("beginner");
  await pick(fx("obj/cube-quads.obj"));
  await expect.poll(count).toBe(1);
  await waitIdle(page);
  const out = await exportBytes(page, "obj");
  expect(out.name.toLowerCase()).toMatch(/\.obj$/);
  await page.evaluate(() => { document.getElementById("menu-export").hidden = true; });
  await fresh("beginner");
  await pick({ name: "roundtrip.obj", mimeType: "model/obj", buffer: out.bytes });
  await expect.poll(count).toBe(1);
  await waitIdle(page);
  const size = await page.evaluate(() => { const b = window.JS3D.list()[0]; return [0, 1, 2].map((a) => b.bbox.max[a] - b.bbox.min[a]); });
  size.forEach((v) => expect(Math.abs(v - 20)).toBeLessThan(0.01));
});
