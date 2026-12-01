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

async function builtStl(id, facetedCone = false) {
  await waitIdle(page);
  const { vertices, triangles } = await page.evaluate(({ id, facetedCone }) => {
    const { kernel, scene } = window.__app;
    const body = window.__store.doc.bodies.find((b) => b.id === id);
    const res = kernel.get(body._key);
    if (!res?.ok) throw new Error(res?.error || `Missing kernel mesh for ${body.name}`);
    let { vertices, triangles } = res.mesh;
    if (facetedCone) {
      // The display tessellator inserts bands on the smooth cone. Emit a
      // regular cap-only STL of the same cone for the strict fitting path.
      const { w, d, h } = body.node.p;
      const sides = 64;
      vertices = [];
      triangles = [];
      for (let i = 0; i < sides; i++) {
        const a = 2 * Math.PI * i / sides;
        vertices.push(w * Math.cos(a) / 2, d * Math.sin(a) / 2, 0);
        triangles.push(i, (i + 1) % sides, sides);
      }
      vertices.push(0, 0, h);
      for (let i = 1; i < sides - 1; i++) triangles.push(0, i + 1, i);
    }
    const group = scene.views.get(id).group;
    const point = group.position.clone();
    const world = new Float32Array(vertices.length);
    // Bake the body's rotation and placement into the STL's triangle corners.
    for (let i = 0; i < vertices.length; i += 3) {
      point.fromArray(vertices, i).applyMatrix4(group.matrix).toArray(world, i);
    }
    return { vertices: Array.from(world), triangles: Array.from(triangles) };
  }, { id, facetedCone });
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

async function fittedPlacement(id, fit) {
  return page.evaluate(({ id, fit }) => {
    const { kernel, scene } = window.__app;
    const body = window.__store.doc.bodies.find(b => b.id === id);
    const { vertices } = kernel.get(body._key).mesh;
    const bodyMatrix = scene.views.get(id).group.matrix.clone().fromArray(body.m);
    const fittedMatrix = bodyMatrix.clone().multiply(bodyMatrix.clone().fromArray(fit.m));
    const inverse = fittedMatrix.clone().invert();
    const point = scene.views.get(id).group.position.clone();
    const world = [];
    for (let i = 0; i < vertices.length; i += 3) {
      world.push(point.clone().fromArray(vertices, i).applyMatrix4(bodyMatrix));
    }
    const { w, d, h, sides } = fit.p;
    const bounds = [-d / 2, d / 2].flatMap(y => [-w / 2, w / 2].flatMap(x => [[x, y, 0], [x, y, h]]));
    let corners = bounds;
    let observed = world;
    if (fit.kind === "wedge") corners = bounds.filter(([x, , z]) => z === 0 || x < 0);
    else if (fit.kind === "prism") {
      corners = Array.from({ length: sides }, (_, i) => {
        const angle = Math.PI / 2 + 2 * Math.PI * i / sides;
        return [w * Math.cos(angle) / 2, d * Math.sin(angle) / 2];
      }).flatMap(([x, y]) => [[x, y, 0], [x, y, h]]);
    } else if (fit.kind !== "box") {
      const local = world.map(p => p.clone().applyMatrix4(inverse));
      const range = ["x", "y", "z"].map(axis => [Math.min(...local.map(p => p[axis])), Math.max(...local.map(p => p[axis]))]);
      observed = range[0].flatMap(x => range[1].flatMap(y => range[2].map(z => point.clone().set(x, y, z).applyMatrix4(fittedMatrix))));
    }
    const errors = corners.map(c => {
      const expected = point.clone().fromArray(c).applyMatrix4(fittedMatrix);
      return Math.min(...observed.map(p => p.distanceTo(expected)));
    });
    return { errors, matrix: fittedMatrix.toArray(), bbox: window.JS3D.get(id).bbox };
  }, { id, fit });
}

for (const [kind, size] of [
  ["box", { w: 19.25, d: 27.35, h: 13.45 }],
  ["cylinder", { w: 19.25, d: 19.25, h: 27.35 }],
  ["cone", { w: 19.25, d: 19.25, h: 27.35, top: 0 }],
  ["sphere", { w: 19.25, d: 27.35, h: 13.45 }],
  ["wedge", { w: 19.25, d: 27.35, h: 13.45 }],
  ["prism", { w: 19.25, d: 19.25, h: 27.35, sides: 6 }],
]) {
  test(`fits and replaces a rotated ${kind} STL in place`, async () => {
    await loadDoc(page, newDoc(`Fit ${kind}`, "beginner"));
    const source = await addRotated(kind, size);
    const mesh = await importStl("beginner", `${kind}.stl`, await builtStl(source, kind === "cone"));
    await page.evaluate(id => {
      window.JS3D.rotate(id, "x", 21, { about: [0, 0, 0] });
      window.JS3D.move(id, [16, -7, 4]);
    }, mesh.id);
    await waitIdle(page);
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
    const before = await fittedPlacement(mesh.id, fit);
    expect(Math.max(...before.errors), `${kind} placement`).toBeLessThanOrEqual(0.05);
    if (kind === "wedge") {
      const flipped = { ...fit, m: fit.m.map((v, i) => i < 8 ? -v : v) };
      const reversed = await fittedPlacement(mesh.id, flipped);
      expect(Math.max(...reversed.errors), "reversed high edge").toBeGreaterThan(0.05);
    }
    await page.locator("#insp-makeeditable").click();
    await waitIdle(page);
    const after = await page.evaluate(id => window.JS3D.get(id), mesh.id);
    expect(after).toMatchObject({ node: { t: "prim", kind }, error: null });
    after.m.forEach((n, i) => expect(n).toBeCloseTo(before.matrix[i], 8));
    for (const bound of ["min", "max"]) for (let axis = 0; axis < 3; axis++) {
      expect(Math.abs(after.bbox[bound][axis] - before.bbox[bound][axis]), `${kind} ${bound} axis ${axis}`).toBeLessThanOrEqual(0.05);
    }
  });
}

test("a textured box import has no Make editable button", async () => {
  await loadDoc(page, newDoc("Textured import", "beginner"));
  const source = await addRotated("box", { w: 20, d: 24, h: 30 });
  const { id } = await importStl("beginner", "textured box.stl", await builtStl(source));
  await expect(page.locator("#insp-makeeditable")).toBeVisible();
  await page.evaluate(id => window.JS3D.texture(id, { texture: "ribs", faces: "top" }), id);
  await waitIdle(page);
  expect(await page.evaluate(id => window.__store.doc.bodies.find(b => b.id === id).textures.length, id)).toBe(1);
  await expect(page.locator("#inspector")).toBeVisible();
  await expect(page.locator("#insp-makeeditable")).toHaveCount(0);
});

test("Beginner: mixed selection converts only the unlocked box and one Undo restores it", async () => {
  await loadDoc(page, newDoc("Mixed imports", "beginner"));
  const source = await addRotated("box", { w: 20, d: 20, h: 20 });
  const boxStl = await builtStl(source);
  const cut = await page.evaluate(() => {
    const box = window.JS3D.add("box", { size: [20, 20, 20] });
    const tool = window.JS3D.add("box", { size: [8, 8, 22], at: [0, 0, -1] });
    return window.JS3D.group([box, tool], { op: "cut" });
  });
  const cutStl = await builtStl(cut);
  await page.evaluate(ids => window.JS3D.remove(ids), [source, cut]);
  const plain = await importStl("beginner", "plain.stl", boxStl);
  const hole = await importStl("beginner", "through hole.stl", cutStl);
  const locked = await importStl("beginner", "locked.stl", boxStl);
  await page.click("#bb-lock");
  const ids = [plain.id, hole.id, locked.id];
  const snapshots = () => page.evaluate(ids => ids.map(id => window.JS3D.get(id)), ids);
  const before = await snapshots();
  expect(await page.evaluate(id => window.__store.doc.bodies.find(b => b.id === id).locked, locked.id)).toBe(true);
  await page.evaluate(ids => window.JS3D.select(ids), ids);
  const button = page.locator("#insp-makeeditable");
  await expect(button).toHaveText("Make editable");
  await button.click();
  await expect(page.locator("#toasts .toast", { hasText: "Made 1 of 3 shapes editable as a box" })).toContainText("Locked shapes were kept.");
  await waitIdle(page);
  const after = await snapshots();
  expect(after[0].node).toMatchObject({ t: "prim", kind: "box" });
  expect(after.slice(1)).toEqual(before.slice(1));
  await page.click("#btn-undo");
  await waitIdle(page);
  expect(await snapshots()).toEqual(before);
});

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
