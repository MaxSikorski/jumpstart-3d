// Replace through the real picker on both builds.
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { packMesh, readMeshFile, toB64 } from "../src/meshimport.js";
import { boot, body, loadDoc, newDoc, prim, waitIdle, watchErrors } from "./helpers.mjs";

const fixture = name => fileURLToPath(new URL("./fixtures/" + name, import.meta.url));
const picker = { beginner: "#insp-replace", advanced: "#prop-replace" };
const box = prim("box", { w: 32, d: 26, h: 14 });
let page, errors, cylinder;

test.beforeAll(async ({ browser }, info) => {
  page = await browser.newPage();
  errors = watchErrors(page);
  await boot(page, info);
  await loadDoc(page, newDoc("Cylinder for Replace", "beginner"));
  const id = await page.evaluate(() => window.JS3D.add("cylinder", { size: [20, 20, 30], at: [24, -17, 11] }));
  await waitIdle(page);
  // As in shapefit.spec, feed an actual fine STL export back through the picker.
  const bytes = await page.evaluate(async id => {
    const setting = "jumpstart.exportQuality", previous = localStorage.getItem(setting);
    localStorage.setItem(setting, "fine");
    try {
      return Array.from(await window.JS3D.export("stl", { ids: [id] }));
    } finally {
      if (previous === null) localStorage.removeItem(setting);
      else localStorage.setItem(setting, previous);
    }
  }, id);
  cylinder = { name: "off-origin cylinder.stl", mimeType: "model/stl", buffer: Buffer.from(bytes) };
});
test.afterAll(async () => { await page?.close(); });
test.afterEach(() => { expect(errors, "console or page errors").toEqual([]); });

async function pick(mode, file) {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator(picker[mode]).click()]);
  await chooser.setFiles(file);
}

async function snapshot(id) {
  return page.evaluate(id => {
    const { _key, ...body } = window.__store.doc.bodies.find(b => b.id === id);
    const { scene, kernel } = window.__app;
    const result = kernel.get(_key);
    if (!result?.ok) throw new Error(result?.error || "Body mesh is missing");
    const { min, max } = result.mesh.bbox;
    const group = scene.views.get(id).group;
    const bottom = group.position.clone().set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]).applyMatrix4(group.matrix);
    return { body, bottom: bottom.toArray(), size: max.map((v, i) => v - min[i]), volume: result.mesh.volume };
  }, id);
}

async function waitForSwap(id, type = "mesh") {
  await expect.poll(() => page.evaluate(id => window.JS3D.get(id).node.t, id)).toBe(type);
  await waitIdle(page);
}

const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

for (const mode of ["beginner", "advanced"]) {
  test(`${mode}: Replace preserves the box's identity and placement, with one Undo`, async () => {
    await loadDoc(page, newDoc(`Replace ${mode}`, mode));
    const id = await page.evaluate(() => {
      const id = window.JS3D.add("box", { name: "Housing", size: [32, 26, 14], at: [37, -8, 12], color: "#3b82c4" });
      window.JS3D.select(id);
      return id;
    });
    await waitIdle(page);
    const before = await snapshot(id);
    await expect(page.locator(picker[mode])).toHaveText("Replace…");
    await pick(mode, cylinder);
    await waitForSwap(id);
    const after = await snapshot(id);
    expect(after.body).toMatchObject({ id, name: "Housing", color: "#3b82c4", seq: before.body.seq, m: before.body.m });
    expect(distance(after.bottom, before.bottom)).toBeLessThanOrEqual(0.05);
    expect(distance(after.size, [20, 20, 30])).toBeLessThanOrEqual(0.05);
    expect(after.volume).toBeGreaterThan(9000);
    expect(after.volume).toBeLessThan(9500);
    expect(await page.evaluate(() => window.JS3D.list().map(b => b.id))).toEqual([id]);
    expect(await page.evaluate(() => window.JS3D.selection())).toEqual([id]);
    await page.click("#btn-undo");
    await waitForSwap(id, "prim");
    expect(await snapshot(id)).toEqual(before);
    expect(await page.evaluate(() => Object.keys(window.__store.doc.assets || {}))).toEqual([]);
  });
}

test("Simple uses Beginner's Replace button", async () => {
  const id = "b_simple";
  await loadDoc(page, newDoc("Simple replacement", "beginner", { seq: 1, bodies: [body(id, "Box", box)] }));
  await page.evaluate(id => {
    window.__app.setFace("simple", true);
    window.JS3D.select(id);
  }, id);
  try {
    await expect(page.locator("#simple-panel #insp-replace")).toBeVisible();
    await pick("beginner", cylinder);
    await waitForSwap(id);
  } finally {
    await page.evaluate(() => window.__app.setFace("original", true));
  }
});

test("a tilted body with an offset local bottom keeps its whole transform", async () => {
  const id = "b_tilt";
  const name = "box-40x30x20mm.stl", asset = "offsetBox";
  const { mesh } = await readMeshFile(readFileSync(fixture(name)), name);
  const assets = { [asset]: { kind: "mesh", name, data: toB64(packMesh(mesh)) } };
  const offsetBox = { t: "mesh", asset, keepPos: true, mods: [] };
  await loadDoc(page, newDoc("Tilted replacement", "advanced", { seq: 1, assets, bodies: [body(id, "Tilted box", offsetBox)] }));
  await page.evaluate(id => {
    window.JS3D.rotate(id, [1, 2, 3], 39, { about: [0, 0, 0] });
    window.JS3D.move(id, [29, -13, 7]);
    window.JS3D.select(id);
  }, id);
  await waitIdle(page);
  const before = await snapshot(id);
  expect(distance(before.bottom, before.body.m.slice(12, 15))).toBeGreaterThan(5);
  await pick("advanced", cylinder);
  await expect.poll(() => page.evaluate(id => window.JS3D.get(id).node.asset, id)).not.toBe(asset);
  await waitForSwap(id);
  const after = await snapshot(id);
  expect(after.body.m).toEqual(before.body.m);
  expect(distance(after.bottom, before.bottom)).toBeLessThanOrEqual(0.05);
});

test("a hole keeps its folder and body order and still cuts when grouped", async () => {
  const id = "b_hole";
  const hole = body(id, "Bore", box, undefined, { hole: true, folder: "f_parts" });
  const block = body("b_block", "Block", prim("box", { w: 50, d: 50, h: 20 }), undefined, { folder: "f_parts", seq: 2 });
  await loadDoc(page, newDoc("Grouped hole replacement", "advanced", {
    seq: 2, bodies: [block, hole], folders: [{ id: "f_parts", name: "Parts" }],
  }));
  await page.evaluate(id => window.JS3D.select(id), id);
  await pick("advanced", cylinder);
  await waitForSwap(id);
  expect((await snapshot(id)).body).toMatchObject({ id, hole: true, folder: "f_parts", seq: 1 });
  expect(await page.evaluate(() => window.__store.doc.bodies.map(b => b.id))).toEqual([block.id, id]);
  const group = await page.evaluate(ids => window.JS3D.group(ids), [block.id, id]);
  await waitIdle(page);
  const combined = await snapshot(group);
  expect(combined.body.node.children[1]).toMatchObject({ name: "Bore", hole: true, node: { t: "mesh" } });
  expect(combined.volume).toBeGreaterThan(43_600);
  expect(combined.volume).toBeLessThan(43_850);
});

for (const [name, props, message] of [
  ["face-painted body", { appearance: { faces: [{ t: "PLANE", c: [0, 0, 14], n: [0, 0, 1], mat: "paint", color: "#a34222" }] } }, /face paint or textures/],
  ["locked body", { locked: true }, /body is locked/],
]) {
  test(`a ${name} is refused before the picker opens`, async () => {
    const id = "b_refused";
    await loadDoc(page, newDoc("Refused " + name, "beginner", { seq: 1, bodies: [body(id, name, box, undefined, props)] }));
    await page.evaluate(id => window.JS3D.select(id), id);
    const before = await snapshot(id);
    let opened = false;
    const openedPicker = () => { opened = true; };
    page.on("filechooser", openedPicker);
    try {
      await page.locator(picker.beginner).click();
      await expect(page.locator("#toasts .toast").filter({ hasText: message })).toBeVisible();
      expect(opened).toBe(false);
    } finally {
      page.off("filechooser", openedPicker);
    }
    expect(await snapshot(id)).toEqual(before);
    expect(await page.evaluate(() => window.__store.undoStack.length)).toBe(0);
  });
}

test("a later face sketch blocks Replace", async () => {
  await loadDoc(page, newDoc("Replacement with a face sketch", "advanced"));
  const id = await page.evaluate(() => {
    const id = window.JS3D.add("box");
    window.JS3D.select(id);
    return id;
  });
  await waitIdle(page);
  await page.evaluate(id => window.JS3D.sketch({ on: { body: id, face: "top" }, shapes: [{ type: "circle", diameter: 6 }] }), id);
  await page.evaluate(id => window.JS3D.select(id), id);
  const before = await snapshot(id);
  await page.locator(picker.advanced).click();
  await expect(page.locator("#toasts .toast").filter({ hasText: "A later feature uses this body's faces or edges" })).toBeVisible();
  expect(await snapshot(id)).toEqual(before);
});

test("multipart STEP uses one part and reports the skipped part", async () => {
  const id = "b_replace_step";
  await loadDoc(page, newDoc("Replace with STEP", "advanced", { seq: 1, bodies: [body(id, "Box", box)] }));
  await page.evaluate(id => window.JS3D.select(id), id);
  await pick("advanced", fixture("step-2-touching-cubes.step"));
  await waitForSwap(id, "step");
  await expect(page.locator("#toasts .toast", { hasText: "skipped 1 other part" })).toBeVisible();
  expect(distance((await snapshot(id)).size, [10, 10, 10])).toBeLessThanOrEqual(0.05);
});

test("a replaced Gear has the Mesh type and Edit explains the imported model", async () => {
  await loadDoc(page, newDoc("Replace a Gear", "advanced"));
  const id = await page.evaluate(() => {
    const { id } = window.JS3D.gearSet({ type: "pair", teeth: 12, teeth2: 16, joints: false });
    window.JS3D.select(id);
    return id;
  });
  await waitIdle(page);
  expect((await snapshot(id)).body.gear).toBeTruthy();
  await pick("advanced", cylinder);
  await waitForSwap(id);
  const props = page.locator("#browser .props");
  await expect(props.locator("dt:has-text('Type') + dd")).toHaveText("Mesh");
  expect((await snapshot(id)).body.gear).toBeUndefined();
  await props.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.locator("#toasts .toast", { hasText: "This is an imported model" })).toBeVisible();
  await expect(page.locator("#cmd")).toBeHidden();
});

test("a unitless multipart OBJ can be cancelled and retried in inches", async () => {
  const id = "b_replace_units";
  const name = "tiny-parts.obj";
  const obj = readFileSync(fixture("tinkercad/two-objects.obj"), "utf8");
  const buffer = Buffer.from(obj.replace(/^v (.+)$/gm, (_, coords) => "v " + coords.split(" ").map(v => Number(v) / 10).join(" ")));
  const small = { name, mimeType: "model/obj", buffer };
  await loadDoc(page, newDoc("Replace with file units", "advanced", { seq: 1, bodies: [body(id, "Box", box)] }));
  await page.evaluate(id => window.JS3D.select(id), id);
  const before = await snapshot(id);
  const dialog = page.locator("#cmd");
  await pick("advanced", small);
  await expect(dialog.getByRole("heading", { name: "Replace from OBJ" })).toBeVisible();
  await dialog.locator("footer").getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  expect(await snapshot(id)).toEqual(before);
  expect(await page.evaluate(() => window.JS3D.selection())).toEqual([id]);
  expect(await page.evaluate(() => window.__store.undoStack.length)).toBe(0);

  await pick("advanced", small);
  await dialog.locator("#imp-unit").getByRole("button", { name: "inches" }).click();
  await dialog.getByRole("button", { name: "OK", exact: true }).click();
  await waitForSwap(id);
  const after = await snapshot(id);
  expect(after.body.node.k).toBe(25.4);
  expect(distance(after.size, [50.8, 50.8, 50.8])).toBeLessThanOrEqual(0.05);
  expect(distance(after.bottom, before.bottom)).toBeLessThanOrEqual(0.05);
  await expect(page.locator("#toasts .toast", { hasText: "skipped 1 other part" })).toBeVisible();
});

test("the units toast for multipart OBJ rescales around the preserved bottom", async () => {
  const id = "b_replace_toast";
  await loadDoc(page, newDoc("Replace and switch units", "advanced", { seq: 1, bodies: [body(id, "Box", box)] }));
  await page.evaluate(id => window.JS3D.select(id), id);
  const before = await snapshot(id);
  await pick("advanced", fixture("tinkercad/two-objects.obj"));
  await waitForSwap(id);
  const toast = page.locator("#toasts .imp-toast", { hasText: "Replaced from two-objects.obj" });
  await toast.locator('button[data-unit="cm"]').click();
  await waitIdle(page);
  const after = await snapshot(id);
  expect(after.body.node.k).toBe(10);
  expect(distance(after.size, [200, 200, 200])).toBeLessThanOrEqual(0.05);
  expect(distance(after.bottom, before.bottom)).toBeLessThanOrEqual(0.05);
});
