import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bottomCentre, bottomCentreOffset } from "../src/bodyplacement.js";
import { meshBounds, packMesh, readMeshFile } from "../src/meshimport.js";
import { readReplacement } from "../src/replacebody.js";
import { loadKernel } from "./stepspeed-kernel.mjs";

const fixture = name => readFileSync(new URL("./fixtures/" + name, import.meta.url));

test("an off-origin part aligns to the old local bottom-centre", () => {
  const bounds = { min: [20, -50, 15], max: [30, -30, 25] };
  assert.deepEqual(bottomCentre(bounds), [25, -40, 15]);
  assert.deepEqual(bottomCentreOffset(bounds), [-25, 40, -15]);
  assert.deepEqual(bottomCentreOffset(bounds, [8, -6, 11]), [-17, 34, -4]);
});

test("only Replace takes the first named solid of an ASCII STL", async () => {
  const first = fixture("box-40x30x20mm.stl").toString("utf8");
  const second = first.replace(/vertex ([\d.-]+)/g, (_, x) => "vertex " + (Number(x) + 70));
  const bytes = Buffer.from(first + "\n" + second);
  const replacement = await readReplacement({ name: "parts.stl", arrayBuffer: async () => bytes });
  assert.equal(replacement.parts, 2);
  assert.deepEqual(meshBounds(replacement.mesh).size, [40, 30, 20]);
  const full = await readMeshFile(bytes, "parts.stl");
  assert.deepEqual(meshBounds(full.mesh).size, [110, 30, 20]);
});

test("Replace uses the first OBJ part and preserves file units for 3MF", async () => {
  const obj = await readReplacement({ name: "parts.obj", arrayBuffer: async () => fixture("tinkercad/two-objects.obj") });
  assert.equal(obj.parts, 2);
  assert.equal(obj.multipartObj, true);
  assert.equal(obj.info.unitFromFile, null);
  const name = "cube.3mf", bytes = fixture("judge/" + name);
  const saved = await readReplacement({ name, arrayBuffer: async () => bytes });
  const imported = await readMeshFile(bytes, name);
  assert.equal(saved.info.unitFromFile, imported.unitFromFile);
  assert.deepEqual(meshBounds(saved.mesh), meshBounds(imported.mesh));
});

test("the kernel places the first STEP solid and a scaled mesh at the old local anchor", async () => {
  const kernel = await loadKernel(), bottom = [4, -7, 9];
  kernel.setAsset("assembly", "step", fixture("step-2-touching-cubes.step"));
  const mesh = await readMeshFile(fixture("box-40x30x20mm.stl"), "box.stl");
  kernel.setAsset("box", "mesh", packMesh(mesh.mesh));
  const results = kernel.buildBodies([
    { id: "step", rev: "step", node: { t: "step", asset: "assembly", bottom, firstPart: true, mods: [] } },
    { id: "mesh", rev: "mesh", node: { t: "mesh", asset: "box", bottom, k: 10, mods: [] } },
  ]);
  for (const result of results) {
    assert.equal(result.ok, true, result.error);
    const at = bottomCentre(result.mesh.bbox);
    assert.ok(Math.hypot(...at.map((v, i) => v - bottom[i])) <= 0.05);
  }
  assert.equal(results[0].mesh.stepParts, 2);
  assert.equal(results[0].mesh.solidCount, 1);
  assert.ok(Math.abs(results[0].mesh.volume - 1000) < 0.01);
  assert.ok(Math.abs(results[1].mesh.volume - 24_000_000) < 0.01);
});
