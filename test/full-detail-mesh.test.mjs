import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { CAD_TRIANGLE_TARGET } from "../src/meshimport.js";
import { makeFullDetailStl, shallowBox } from "./fixtures/full-detail-mesh.mjs";

test("the full binary STL declares one million 50-byte facets", () => {
  const bytes = makeFullDetailStl();
  assert.equal(bytes.subarray(0, 80).toString("ascii").replace(/\0+$/, ""), "jumpstart-3d staggered sphere");
  assert.equal(bytes.readUInt32LE(80), 1_000_000);
  assert.equal(bytes.length, 50_000_084);
});

test("the small STL is deterministic with closed, outward, non-coplanar facets", () => {
  const bytes = makeFullDetailStl({ small: true });
  assert.deepEqual(bytes, makeFullDetailStl({ small: true }));
  assert.equal(bytes.readUInt32LE(80), 960);
  assert.equal(bytes.length, 84 + 960 * 50);
  const vector = (offset) => [0, 4, 8].map(i => bytes.readFloatLE(offset + i));
  const edges = new Map(), equator = new Set();
  for (let offset = 84; offset < bytes.length; offset += 50) {
    const normal = vector(offset);
    const vertices = [12, 24, 36].map(i => vector(offset + i));
    const [x, y, z] = vertices[0];
    assert.ok(normal[0] * x + normal[1] * y + normal[2] * (z - 20) > 0);
    assert.ok(Math.abs(Math.hypot(...normal) - 1) < 1e-6);
    for (let i = 0; i < 3; i++) {
      const a = vertices[i], b = vertices[(i + 1) % 3];
      if (a[2] === 20) {
        assert.ok(Math.abs(Math.hypot(a[0], a[1]) - 20) < 1e-5);
        equator.add(a.join());
      }
      const start = a.join(), end = b.join();
      const key = [start, end].sort().join("|");
      const other = edges.get(key);
      if (other) {
        assert.equal(other.count, 1);
        assert.equal(other.start, end, "opposite winding on shared edge");
        assert.ok(normal.some((v, k) => Math.abs(v - other.normal[k]) > 1e-6), "distinct facet planes");
        other.count++;
      } else {
        edges.set(key, { start, count: 1, normal });
      }
    }
  }
  assert.equal(edges.size, 960 * 3 / 2);
  assert.ok([...edges.values()].every(edge => edge.count === 2));
  assert.equal(equator.size, 32);
});

test("the join box surrounds the tip and clears the last ring of both fixtures", () => {
  const { min, max } = shallowBox;
  assert.ok(min[2] < 40 && max[2] > 40);
  for (const rings of [15, 625]) {
    const lastZ = 40 * rings / (rings + 1);
    assert.ok(min[2] > lastZ);
    const cutRadius = Math.sqrt(lastZ * (40 - lastZ)) * (40 - min[2]) / (40 - lastZ);
    for (const axis of [0, 1]) assert.ok(min[axis] < -cutRadius && max[axis] > cutRadius);
  }
});

test("the CAD simplification target stays at 20,000", () => {
  assert.equal(CAD_TRIANGLE_TARGET, 20_000);
});

// Each fresh module graph observes its own navigator, just as it would on a new device.
for (const [device, navigator, expected] of [
  ["desktop", { platform: "MacIntel", maxTouchPoints: 0 }, 1_500_000],
  ["Android tablet", { userAgent: "Mozilla/5.0 (Linux; Android 13)", deviceMemory: 8 }, 300_000],
  ["desktop-mode iPad", { platform: "MacIntel", maxTouchPoints: 5 }, 300_000],
  ["4 GB desktop", { deviceMemory: 4 }, 300_000],
  ["8 GB desktop", { deviceMemory: 8 }, 1_500_000],
  ["desktop-mode Android tablet", { userAgent: "Mozilla/5.0 (X11; Linux x86_64)", userAgentData: { platform: "Android" }, deviceMemory: 8 }, 300_000],
]) {
  test(device + " counts every placed part and accepts exactly the ceiling", () => {
    const meshImport = new URL("../src/meshimport.js", import.meta.url).href;
    execFileSync(process.execPath, ["--input-type=module", "-e", `
      import assert from "node:assert/strict";
      Object.defineProperty(globalThis, "navigator", { value: ${JSON.stringify(navigator)} });
      const { FULL_DETAIL_IMPORT_LIMIT, fitsFullDetailImport } = await import(${JSON.stringify(meshImport)});
      assert.equal(FULL_DETAIL_IMPORT_LIMIT, ${expected});
      assert.ok(fitsFullDetailImport([${expected} / 2, ${expected} / 2]));
      assert.ok(!fitsFullDetailImport([${expected} / 2, ${expected} / 2, 1]));
    `]);
  });
}

test("a broken triangle count never fits the full-detail ceiling", async () => {
  const { fitsFullDetailImport } = await import("../src/meshimport.js");
  for (const bad of [-1, 1.5, NaN, Infinity]) assert.ok(!fitsFullDetailImport([bad]), String(bad));
});
