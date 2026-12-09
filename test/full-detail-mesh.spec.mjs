import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { boot, body, buildOf, IDENTITY, loadDoc, newDoc, prim, waitIdle } from "./helpers.mjs";
import { makeFullDetailIndexed, shallowBox } from "./fixtures/full-detail-mesh.mjs";
import { packMesh } from "../src/meshimport.js";

const placement = (z) => [...IDENTITY.slice(0, 14), z, 1];
function design(name, mesh, mode = "advanced") {
  const [w, d, h] = shallowBox.max.map((max, i) => max - shallowBox.min[i]);
  return newDoc(name, mode, {
    seq: 2,
    assets: { sphere: { name: "Sphere mesh", kind: "mesh", data: Buffer.from(packMesh(mesh)).toString("base64") } },
    bodies: [
      body("sphere-body", "Sphere", { t: "mesh", asset: "sphere", fullDetail: true, keepPos: true, mods: [] }),
      { ...body("shallow-box", "Shallow box", prim("box", { w, d, h }), placement(shallowBox.min[2])), seq: 2 },
    ],
  });
}

function snapshot(page) {
  return page.evaluate(() => {
    const app = window.__app;
    return window.__store.doc.bodies.map(body => {
      const mesh = app.scene.views.get(body.id)?.data;
      return {
        id: body.id, error: app.scene.errors.get(body.id) || null, engine: mesh?.meshEngine,
        solids: mesh?.solidCount, volume: mesh?.volume, triangles: mesh?.triangles.length / 3,
        vertices: mesh?.vertices.length / 3,
      };
    });
  });
}

async function openCombine(page, op) {
  await page.evaluate(() => {
    document.activeElement?.blur();
    window.__app.select(["sphere-body", "shallow-box"]);
  });
  await page.keyboard.press("b");
  await expect(page.getByRole("heading", { name: "Combine", exact: true })).toBeVisible();
  await page.getByRole("button", { name: op, exact: true }).click();
  await expect(page.getByText("Full-detail mesh · 960 triangles", { exact: true })).toBeVisible();
}

async function closedExport(page) {
  return page.evaluate(async () => {
    const app = window.__app;
    const requests = window.__store.doc.bodies.map(b => ({ id: b.id, node: b.node }));
    const [result] = await app.kernel.exportMesh(requests, "fine");
    if (!result.ok) throw new Error(result.error);
    const { vertices, triangles } = result.mesh;
    const nv = vertices.length / 3, ids = new Uint32Array(nv), positions = new Map();
    for (let i = 0; i < nv; i++) {
      const key = vertices[3 * i] + "," + vertices[3 * i + 1] + "," + vertices[3 * i + 2];
      if (!positions.has(key)) positions.set(key, i);
      ids[i] = positions.get(key);
    }
    const edges = new Float64Array(triangles.length);
    for (let t = 0; t < triangles.length; t += 3) {
      for (let i = 0; i < 3; i++) {
        const a = ids[triangles[t + i]], b = ids[triangles[t + (i + 1) % 3]];
        if (a === b) return { closed: false, triangles: triangles.length / 3 };
        edges[t + i] = a < b ? 2 * (a * nv + b) : 2 * (b * nv + a) + 1;
      }
    }
    edges.sort();
    for (let i = 0; i < edges.length; i += 2) {
      if (edges[i] % 2 || edges[i + 1] !== edges[i] + 1 || edges[i + 2] === edges[i])
        return { closed: false, triangles: triangles.length / 3 };
    }
    return { closed: true, triangles: triangles.length / 3 };
  });
}

test("Group joins the one-million-triangle fixture to a box and exports one closed full-detail solid", async ({ page }, info) => {
  test.setTimeout(240_000);
  await boot(page, info);
  await loadDoc(page, design("Full-detail join", makeFullDetailIndexed(), "beginner"));
  const [before] = await snapshot(page);
  expect(before).toMatchObject({ error: null, engine: "indexed", solids: 1, triangles: 1_000_000, vertices: 500_002 });
  await page.evaluate(() => {
    document.activeElement?.blur();
    window.__app.select(["sphere-body", "shallow-box"]);
  });
  const confirmation = page.waitForEvent("dialog").then(async dialog => {
    const text = dialog.message();
    await dialog.accept();
    return text;
  });
  await page.keyboard.press("Control+g");
  expect(await confirmation).toMatch(/Full-detail mesh.*1[,.\s]000[,.\s]000 triangles/);
  await expect.poll(async () => (await snapshot(page)).length, { timeout: 130_000 }).toBe(1);
  await waitIdle(page);
  const [joined] = await snapshot(page);
  expect(joined).toMatchObject({ error: null, engine: "manifold", solids: 1 });
  expect(joined.volume).toBeGreaterThan(before.volume);
  expect(joined.triangles).toBeGreaterThan(1_000_000);
  expect(await closedExport(page)).toEqual({ closed: true, triangles: joined.triangles });
});

for (const op of ["Cut", "Intersect"]) {
  test(`Combine ${op} stays indexed and closed after a worker restart`, async ({ page }, info) => {
    test.setTimeout(150_000);
    await boot(page, info);
    await loadDoc(page, design(`Full-detail ${op}`, makeFullDetailIndexed({ small: true })));
    const [before] = await snapshot(page);
    await openCombine(page, op);
    await page.locator("#cmd-ok").click();
    await expect.poll(async () => (await snapshot(page)).length, { timeout: 90_000 }).toBe(1);
    await waitIdle(page);
    const [combined] = await snapshot(page);
    expect(combined).toMatchObject({ error: null, engine: "manifold", solids: 1 });
    expect(combined.volume).toBeGreaterThan(0);
    expect(combined.volume).toBeLessThan(before.volume);
    if (op === "Intersect") expect(combined.volume).toBeLessThan(33);

    await page.evaluate(() => {
      const { kernel, scene } = window.__app;
      kernel.worker.terminate();
      kernel.start();
      kernel.meshes.clear();
      scene.sync(window.__store.view);
    });
    await waitIdle(page);
    const [rebuilt] = await snapshot(page);
    expect(rebuilt).toMatchObject({ ...combined, volume: expect.any(Number) });
    expect(rebuilt.volume).toBeCloseTo(combined.volume, 6);
    expect(await closedExport(page)).toEqual({ closed: true, triangles: rebuilt.triangles });
  });
}

test("a forced Manifold startup failure reports why and leaves both Combine inputs available", async ({ browser }, info) => {
  test.setTimeout(150_000);
  const encoded = /export default "([^"]+)"/.exec(readFileSync(new URL("../third_party/manifold-3d/wasm.js", import.meta.url), "utf8"))[1];
  const manifoldBytes = gunzipSync(Buffer.from(encoded, "base64")).length;
  const prefix = `{
    const nativeInstantiate = WebAssembly.instantiate;
    WebAssembly.instantiate = function (source, imports) {
      if (source?.byteLength === ${manifoldBytes}) return Promise.reject(new Error("Forced Manifold startup failure"));
      return nativeInstantiate.call(this, source, imports);
    };
  }\n`;
  const context = await browser.newContext({ serviceWorkers: "block" });
  try {
    const page = await context.newPage();
    if (buildOf(info) === "single") {
      await page.addInitScript(prefix => {
        window.Blob = class extends Blob {
          constructor(parts, options) {
            if (parts?.length === 1 && typeof parts[0] === "string" && parts[0].includes("Manifold did not start within"))
              parts = [prefix, ...parts];
            super(parts, options);
          }
        };
      }, prefix);
    } else {
      await page.route("**/worker.js", async route => {
        const response = await route.fetch();
        await route.fulfill({ response, body: prefix + await response.text() });
      });
    }
    await boot(page, info);
    await loadDoc(page, design("Full-detail startup failure", makeFullDetailIndexed({ small: true })));
    const before = await snapshot(page);
    expect(before[0]).toMatchObject({ engine: "indexed", error: null });
    await openCombine(page, "Join");
    await page.locator("#cmd-ok").click();
    await expect(page.locator("#toasts")).toContainText(/Full-detail mesh.*Forced Manifold startup failure/i);
    await waitIdle(page);
    expect(await snapshot(page)).toEqual(before);
    expect(await page.evaluate(() => window.__store.doc.bodies[0].node.mods)).toEqual([]);
  } finally {
    await context.close();
  }
});
