import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadKernel, root } from "./stepspeed-kernel.mjs";

const results = join(root, "test-results");
mkdirSync(results, { recursive: true });
const dir = mkdtempSync(join(results, "port-fix1-kernel-"));
const source = join(dir, "kernel.js");
writeFileSync(source, readFileSync(root + "src/kernel.js", "utf8") + "\nexport { applyMod, bboxOf, edgeSig, sectionDrawing };\n");
const kernel = loadKernel(source).finally(() => rmSync(dir, { recursive: true, force: true }));

test("kernel section drawings ignore inherited names", async () => {
  const { sectionDrawing } = await kernel;
  const bounds = sectionDrawing("circle", 10).boundingBox.bounds;
  for (const section of ["constructor", "toString", "__proto__", ["hexagon"]]) {
    assert.deepEqual(sectionDrawing(section, 10).boundingBox.bounds, bounds);
  }
});

test("smart chamfer fallback honors both distances", async () => {
  const { __R: R, applyMod, bboxOf, edgeSig } = await kernel;
  function chamfer(r2) {
    const shape = R.makeBox([0, 0, 0], [40, 30, 4]);
    const bb = bboxOf(shape);
    const edges = shape.edges.map((edge) => {
      const sig = edgeSig(edge, bb);
      edge.delete();
      return sig;
    });
    const out = applyMod(shape, { t: "chamfer", smart: true, sets: [{ edges, ct: "two", r: 8, r2 }] });
    try {
      return R.measureVolume(out);
    } finally {
      out.delete();
    }
  }
  const asymmetric = chamfer(2);
  const equal = chamfer(8);
  assert.ok(Math.abs(asymmetric - equal) > 1, `8 × 2: ${asymmetric}; 8 × 8: ${equal}`);
});
