// Round-trip the kernel's display triangles through the real STL picker.
import { test, expect } from "@playwright/test";
import { boot, watchErrors, loadDoc, newDoc, waitIdle } from "./helpers.mjs";

let page, errors;
test.beforeAll(async ({ browser }, info) => {
  page = await browser.newPage();
  errors = watchErrors(page);
  await boot(page, info);
});
test.afterAll(async () => { await page?.close(); });
test.afterEach(() => { expect(errors, "console or page errors").toEqual([]); });

async function addRotated(kind, size, degrees = 37) {
  return page.evaluate(({ kind, size, degrees }) => {
    const at = [12, 6, 8];
    const id = window.JS3D.add(kind, { size, at });
    window.JS3D.rotate(id, [1, 2, 3], degrees, { about: at });
    return id;
  }, { kind, size, degrees });
}

async function builtStl(id) {
  await waitIdle(page);
  const { vertices, triangles } = await page.evaluate((id) => {
    const { kernel, scene } = window.__app;
    const body = window.__store.doc.bodies.find((b) => b.id === id);
    const res = kernel.get(body._key);
    if (!res?.ok) throw new Error(res?.error || `Missing kernel mesh for ${body.name}`);
    const { vertices, triangles } = res.mesh;
    const group = scene.views.get(id).group;
    const point = group.position.clone();
    const world = new Float32Array(vertices.length);
    // Bake the body's rotation and placement into the STL's triangle corners.
    for (let i = 0; i < vertices.length; i += 3) {
      point.fromArray(vertices, i).applyMatrix4(group.matrix).toArray(world, i);
    }
    return { vertices: Array.from(world), triangles: Array.from(triangles) };
  }, id);
  const count = triangles.length / 3;
  const bytes = Buffer.alloc(84 + 50 * count);
  bytes.writeUInt32LE(count, 80);
  for (let i = 0; i < count; i++) {
    const start = 84 + 50 * i + 12; // The import uses triangle winding for normals.
    for (let j = 0; j < 3; j++) {
      const vertex = 3 * triangles[3 * i + j];
      for (let k = 0; k < 3; k++) bytes.writeFloatLE(vertices[vertex + k], start + 12 * j + 4 * k);
    }
  }
  return bytes;
}

async function importStl(mode, name, buffer) {
  const count = await page.evaluate(() => window.JS3D.list().length);
  if (mode === "advanced") await page.click("#ad-insert");
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.click(mode === "beginner" ? "#bb-import" : "#ad-ins-model"),
  ]);
  await chooser.setFiles({ name, mimeType: "model/stl", buffer });
  await expect.poll(() => page.evaluate(() => window.JS3D.list().length)).toBe(count + 1);
  await waitIdle(page);
  const selection = await page.evaluate(() => window.JS3D.selection());
  expect(selection).toHaveLength(1);
  const imported = await page.evaluate((id) => window.JS3D.get(id), selection[0]);
  expect(imported.error).toBeNull();
  expect(imported.node.t).toBe("mesh");
  return imported;
}

for (const [kind, size] of [
  ["box", { w: 19.25, d: 27.35, h: 13.45 }],
  ["cylinder", { w: 19.25, d: 19.25, h: 27.35 }],
  ["cone", { w: 19.25, d: 19.25, h: 27.35, top: 0 }],
  ["sphere", { w: 19.25, d: 27.35, h: 13.45 }],
  ["wedge", { w: 19.25, d: 27.35, h: 13.45 }],
  ["prism", { w: 19.25, d: 19.25, h: 27.35, sides: 6 }],
]) {
  test(`fits a rotated ${kind} made by the kernel`, async () => {
    await loadDoc(page, newDoc(`Fit ${kind}`, "beginner"));
    const source = await addRotated(kind, size);
    const mesh = await importStl("beginner", `${kind}.stl`, await builtStl(source));
    const fit = await page.evaluate((id) => window.__app.advanced.fitBody(id), mesh.id);
    expect(fit?.kind).toBe(kind);
    // Use the kernel's Normal mesh chord tolerance for curved shapes.
    const curved = ["cylinder", "cone", "sphere"].includes(kind);
    const sagitta = Math.max(0.005, Math.hypot(size.w, size.d, size.h) * 0.0006);
    const tolerance = curved ? Math.min(0.05, sagitta) : 0.05;
    for (const key of ["w", "d", "h"]) {
      expect(Math.abs(fit.p[key] - size[key]), `${kind} ${key}`).toBeLessThanOrEqual(tolerance);
    }
    if (kind === "prism") expect(fit.p.sides).toBe(6);
    if (kind === "cone") expect(fit.p.top).toBe(0);
  });
}

for (const [mode, selector] of [["beginner", "#insp-makeeditable"], ["advanced", "#prop-makeeditable"]]) {
  test(`${mode}: Make editable preserves the imported box and one Undo restores the mesh`, async () => {
    await loadDoc(page, newDoc(`Swap box ${mode}`, mode));
    // Use distinct meshes so each panel has to handle a fresh kernel result.
    const source = await addRotated("box", { w: 20, d: 20, h: 20 }, mode === "beginner" ? 37 : 29);
    const stl = await builtStl(source);
    await page.evaluate((id) => window.JS3D.remove(id), source);
    const { id } = await importStl(mode, "20 mm box.stl", stl);
    const button = page.locator(selector);
    await expect(button).toBeVisible();
    await expect(button).toHaveText("Make editable");
    if (mode === "beginner") await expect(page.locator("#inspector")).toContainText("Looks like a box, 20 × 20 × 20 mm");
    const before = await page.evaluate((id) => {
      window.JS3D.rotate(id, "x", 21, { about: [0, 0, 0] });
      window.JS3D.move(id, [16, -7, 4]);
      window.JS3D.setColor(id, "#3b82c4");
      return window.JS3D.get(id);
    }, id);
    expect(before.bbox).not.toBeNull();
    await button.click();
    await waitIdle(page);
    const after = await page.evaluate((id) => window.JS3D.get(id), id);
    expect(after).toMatchObject({ id, name: before.name, color: before.color, error: null, node: { t: "prim", kind: "box", p: { w: 20, d: 20, h: 20, r: 0, c: 0 }, mods: [] } });
    expect(after.bbox).not.toBeNull();
    for (const bound of ["min", "max"]) for (let axis = 0; axis < 3; axis++) {
      expect(Math.abs(after.bbox[bound][axis] - before.bbox[bound][axis]), `${bound} axis ${axis}`).toBeLessThanOrEqual(0.01);
    }
    await page.click("#btn-undo");
    await waitIdle(page);
    expect(await page.evaluate((id) => window.JS3D.get(id), id)).toEqual(before);
  });

  test(`${mode}: a box STL with a through hole has no Make editable button`, async () => {
    await loadDoc(page, newDoc(`Through hole ${mode}`, mode));
    const source = await page.evaluate(() => {
      const box = window.JS3D.add("box", { size: [20, 20, 20] });
      const hole = window.JS3D.add("box", { size: [8, 8, 22], at: [0, 0, -1] });
      return window.JS3D.group([box, hole], { op: "cut" });
    });
    const mesh = await importStl(mode, "box with hole.stl", await builtStl(source));
    expect(mesh.volume).toBeCloseTo((20 ** 2 - 8 ** 2) * 20, 3);
    expect(await page.evaluate((id) => window.__app.advanced.fitBody(id), mesh.id)).toBeNull();
    await expect(page.locator(mode === "beginner" ? "#inspector" : "#browser .props")).toBeVisible();
    await expect(page.locator(selector)).toHaveCount(0);
  });
}
