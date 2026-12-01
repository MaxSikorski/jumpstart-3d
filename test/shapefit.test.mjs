import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { build } from "esbuild";
import { Matrix4, Vector3 } from "../third_party/three/build/three.module.js";
import { packMesh, parseSTL, repairMesh } from "../src/meshimport.js";
import { fitShape, keepsRoundBounds } from "../src/shapefit.js";
import { makeSTL } from "../src/simexport.js";
import { denseBox } from "./fixtures/shape-fit.mjs";

const TAU = 2 * Math.PI;
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const close = (a, b) => Math.abs(a - b) <= 0.01;

function transform(m, [x, y, z]) {
  return [0, 1, 2].map(i => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12]);
}

function rotation(angle, tilt = angle, origin = [0, 0, 0]) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const a = Math.cos(tilt);
  const b = Math.sin(tilt);
  return [c, a * s, b * s, 0, -s, a * c, b * c, 0, 0, -b, a, 0, ...origin, 1];
}

const TILTED = rotation(Math.PI / 6, Math.PI / 6, [17, -29, 11]);

function moved(mesh, matrix) {
  const vertices = [];
  for (let i = 0; i < mesh.vertices.length; i += 3) {
    vertices.push(...transform(matrix, mesh.vertices.slice(i, i + 3)));
  }
  return { vertices, triangles: [...mesh.triangles] };
}

function assertParams(fit, kind, p) {
  assert.equal(fit?.kind, kind);
  for (const [key, value] of Object.entries(p)) {
    assert.ok(close(fit.p[key], value), `${key}: expected ${value}, got ${fit.p[key]}`);
  }
  assert.ok(fit.err >= 0);
}

function assertMatrix(actual, expected) {
  assert.equal(actual.length, 16);
  actual.forEach((n, i) => assert.ok(close(n, expected[i]), `matrix entry ${i}: ${n} vs ${expected[i]}`));
}

function assertCorners(fit, local, mesh) {
  const corners = [];
  for (let i = 0; i < mesh.vertices.length; i += 3) corners.push(mesh.vertices.slice(i, i + 3));
  for (const p of local) {
    const q = transform(fit.m, p);
    assert.ok(corners.some(c => Math.hypot(...q.map((v, i) => v - c[i])) <= 0.01), `missing corner ${q}`);
  }
}

function section(base, lid) {
  const n = base.length;
  const vertices = [...base.flat(), ...lid.flat()];
  const triangles = [];
  for (let i = 1; i < n - 1; i++) triangles.push(0, i + 1, i);
  if (lid.length === 1) {
    for (let i = 0; i < n; i++) triangles.push(i, (i + 1) % n, n);
  } else {
    for (let i = 1; i < n - 1; i++) triangles.push(n, n + i, n + i + 1);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      triangles.push(i, j, n + j, i, n + j, n + i);
    }
  }
  return { vertices, triangles };
}

function boxCorners(w, d, h) {
  const base = [[-w / 2, -d / 2, 0], [w / 2, -d / 2, 0], [w / 2, d / 2, 0], [-w / 2, d / 2, 0]];
  return [base, base.map(([x, y]) => [x, y, h])];
}

function box(w = 20, d = 24, h = 30) {
  return section(...boxCorners(w, d, h));
}

for (const [name, matrix] of [["an axis-aligned box", IDENTITY], ["a box rotated 30° about two axes", TILTED]]) {
  test(`fits ${name} in the kernel frame`, () => {
    const mesh = moved(box(), matrix);
    mesh.vertices = Float32Array.from(mesh.vertices);
    mesh.triangles = Uint32Array.from(mesh.triangles);
    const fit = fitShape(mesh);
    assertParams(fit, "box", { w: 20, d: 24, h: 30, r: 0, c: 0 });
    assertMatrix(fit.m, matrix);
    assertCorners(fit, boxCorners(fit.p.w, fit.p.d, fit.p.h).flat(), mesh);
  });
}

function ring(n, w, d, z, phase = Math.PI / 2) {
  return Array.from({ length: n }, (_, i) => {
    const angle = phase + TAU * i / n;
    return [w * Math.cos(angle) / 2, d * Math.sin(angle) / 2, z];
  });
}

function ringMesh(n, w, d, h, top = 1, phase) {
  return section(ring(n, w, d, 0, phase), top ? ring(n, w * top, d * top, h, phase) : [[0, 0, h]]);
}

function bandedRings(rings, apex) {
  const n = rings[0].length;
  const vertices = rings.flat(2);
  const triangles = [];
  const top = (rings.length - 1) * n;
  for (let i = 1; i < n - 1; i++) triangles.push(0, i + 1, i);
  if (apex) {
    vertices.push(...apex);
    for (let i = 0; i < n; i++) triangles.push(top + i, top + (i + 1) % n, top + n);
  } else {
    for (let i = 1; i < n - 1; i++) triangles.push(top, top + i, top + i + 1);
  }
  for (let a = 0; a < top; a += n) {
    for (let i = 0; i < n; i++) {
      const j = a + (i + 1) % n;
      triangles.push(a + i, j, j + n, a + i, j + n, a + i + n);
    }
  }
  return { vertices, triangles };
}

function meshBounds(mesh) {
  return [0, 1, 2].map(axis => {
    const values = mesh.vertices.filter((_, i) => i % 3 === axis);
    return [Math.min(...values), Math.max(...values)];
  });
}

function assertSmoothBounds(fit, mesh) {
  const { m, p: { w, d, h, top = 1 } } = fit;
  meshBounds(mesh).forEach(([min, max], axis) => {
    const radius = Math.hypot(m[axis] * w / 2, m[axis + 4] * d / 2);
    const rise = m[axis + 8] * h;
    const low = m[axis + 12] + Math.min(-radius, rise - top * radius);
    const high = m[axis + 12] + Math.max(radius, rise + top * radius);
    assert.ok(Math.abs(low - min) <= 0.05, `axis ${axis} min: ${low} vs ${min}`);
    assert.ok(Math.abs(high - max) <= 0.05, `axis ${axis} max: ${high} vs ${max}`);
  });
}

for (const [kind, top] of [["cylinder", 1], ["cone", 0.5]]) {
  test(`keeps the 772.74 mm X extent of a phased 800 × 20 mm oval ${kind}`, () => {
    const mesh = ringMesh(12, 800, 20, 30, top, Math.PI / 12);
    const fit = fitShape(mesh);
    assert.equal(fit?.kind, kind);
    const [min, max] = meshBounds(mesh)[0];
    assert.ok(Math.abs(max - min - 772.74) <= 0.05);
    assertSmoothBounds(fit, mesh);
  });
}

for (const phase of [0, Math.PI / 12]) {
  test(`keeps the world bounds of a circular 12-gon at ${Math.round(phase * 180 / Math.PI)}° phase`, () => {
    const mesh = ringMesh(12, 20, 20, 30, 1, phase);
    const fit = fitShape(mesh);
    assert.equal(fit?.kind, "cylinder");
    assertSmoothBounds(fit, mesh);
  });
}

let kernelReady;

async function loadKernel() {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const vendor = `${root}third_party/`;
  const { outputFiles: [kernel] } = await build({
    entryPoints: [`${root}src/kernel.js`], bundle: true, write: false, format: "esm", platform: "node",
    alias: {
      replicad: `${vendor}replicad/src/index.ts`,
      "replicad/shape-functions": `${vendor}replicad/src/shapeFunctions/index.ts`,
      "opentype.js": `${vendor}opentype.js/dist/opentype.module.js`,
      flatbush: `${vendor}flatbush/index.js`, flatqueue: `${vendor}flatqueue/index.js`,
    },
  });
  const api = await import(`data:text/javascript;base64,${Buffer.from(kernel.text).toString("base64")}`);
  const { default: opencascade } = await import("../third_party/replicad-opencascadejs/dist/replicad_single.js");
  await api.initKernel(opencascade, gunzipSync(readFileSync(`${root}src/occt-gz.wasm`)));
  return api;
}

const STL_PLACEMENT = new Matrix4().makeRotationAxis(new Vector3(1, 2, 3).normalize(), 37 * Math.PI / 180)
  .setPosition(12, 6, 8);

for (const [name, kind, p] of [
  ["cone", "cone", { w: 19.25, d: 19.25, h: 27.35, top: 0 }],
  ["cylinder", "cylinder", { w: 19.25, d: 19.25, h: 27.35 }],
  ["oval cylinder", "cylinder", { w: 27.35, d: 19.25, h: 27.35 }],
]) {
  test(`fits the rotated kernel ${name} from Fine STL`, async () => {
    const { buildBodies, exportMeshes, setAsset } = await (kernelReady ??= loadKernel());
    const node = { t: "prim", kind, p, mods: [] };
    const body = { id: name, rev: name, node };
    const [built] = buildBodies([body]);
    assert.ok(built.ok, built.error);
    const [exported] = exportMeshes([body], "fine");
    assert.ok(exported.ok, exported.error);

    const { vertices, triangles } = moved(exported.mesh, STL_PLACEMENT.elements);
    const bytes = makeSTL([{ V: vertices, I: triangles }], { w: 0, d: 0 });
    const asset = `${name}-stl`;
    setAsset(asset, "mesh", packMesh(parseSTL(bytes.buffer)));
    const [imported] = buildBodies([{ id: asset, rev: asset, node: { t: "mesh", asset, mods: [] } }]);
    assert.ok(imported.ok, imported.error);
    const { mesh } = imported;
    const fit = fitShape(mesh);
    assertParams(fit, kind, p);
    assert.ok(keepsRoundBounds(fit, mesh, rotation(0, 21 * Math.PI / 180)));
  });
}

test("kernel-built smooth replacements preserve the phased mesh bounds", async () => {
  const { buildBodies } = await (kernelReady ??= loadKernel());
  for (const [kind, w, d, top, phase] of [
    ["cylinder", 800, 20, 1, Math.PI / 12], ["cone", 800, 20, 0.5, Math.PI / 12],
    ["cylinder", 20, 20, 1, 0], ["cylinder", 20, 20, 1, Math.PI / 12],
  ]) {
    const mesh = ringMesh(12, w, d, 30, top, phase);
    const fit = fitShape(mesh);
    assert.equal(fit?.kind, kind);
    assertSmoothBounds(fit, mesh);
    const node = { t: "prim", kind, p: fit.p, mods: [] };
    const [built] = buildBodies([{ id: kind, rev: `${w},${d},${phase}`, node }]);
    assert.ok(built.ok, built.error);
    const { min, max } = built.mesh.bbox;
    const chord = Math.max(0.005, 0.0006 * Math.hypot(...max.map((value, axis) => value - min[axis])));
    const after = meshBounds(moved(built.mesh, fit.m));
    meshBounds(mesh).forEach((bounds, axis) => bounds.forEach((value, end) => {
      assert.ok(Math.abs(value - after[axis][end]) <= 0.05 + chord,
        `${kind} ${w} × ${d} at ${phase}, axis ${axis}: ${value} vs ${after[axis][end]}`);
    }));
  }
});

test("keeps the rebuilt apex of a pointed 800 × 20 × 30 mm cone with a 13-sided base", async () => {
  const mesh = ringMesh(13, 800, 20, 30, 0, 0);
  const fit = fitShape(mesh);
  assertParams(fit, "cone", { h: 30, top: 0 });
  const { buildBodies } = await (kernelReady ??= loadKernel());
  const node = { t: "prim", kind: "cone", p: fit.p, mods: [] };
  const [built] = buildBodies([{ id: "odd-cone", rev: "odd-cone", node }]);
  assert.ok(built.ok, built.error);
  const expected = mesh.vertices.slice(-3);
  const rebuilt = moved(built.mesh, fit.m).vertices;
  let apex = rebuilt.slice(0, 3);
  for (let i = 0; i < rebuilt.length; i += 3) {
    if (rebuilt[i + 2] > apex[2]) apex = rebuilt.slice(i, i + 3);
  }
  const apexError = Math.hypot(...expected.map((v, i) => apex[i] - v));
  assert.ok(apexError <= 0.05, `apex moved ${apexError} mm`);
  assertParams(fit, "cone", { w: 800, d: 20 * Math.cos(Math.PI / 26) });
  assert.ok(keepsRoundBounds(fit, mesh, IDENTITY));
});

for (const [kind, top] of [["cylinder", 1], ["cone", 0.5]]) {
  for (const [w, d] of [[800, 20], [100, 100]]) {
    test(`keeps the rebuilt lid of a 13-sided ${w} × ${d} mm ${kind} on axis`, async () => {
      const mesh = ringMesh(13, w, d, 30, top, 0);
      const fit = fitShape(mesh);
      assert.equal(fit?.kind, kind);
      const { buildBodies } = await (kernelReady ??= loadKernel());
      const id = `odd-lid-${kind}-${w}`;
      const node = { t: "prim", kind, p: fit.p, mods: [] };
      const [built] = buildBodies([{ id, rev: id, node }]);
      assert.ok(built.ok, built.error);
      const lidX = ({ vertices }) => vertices.filter((_, i) => i % 3 === 0 && close(vertices[i + 2], 30));
      const original = lidX(mesh);
      const lid = lidX(moved(built.mesh, fit.m));
      const lo = Math.min(...lid);
      const hi = Math.max(...lid);
      // Compare the smooth cap at the source ring's two X supports. The
      // negative support falls between two vertices of the 13-sided ring.
      const ringLo = lo + (hi - lo) / 2 * (1 - Math.cos(Math.PI / 13));
      assert.ok(Math.abs(ringLo - Math.min(...original)) <= 0.05,
        `lid min X: ${ringLo} vs ${Math.min(...original)}`);
      assert.ok(Math.abs(hi - Math.max(...original)) <= 0.05,
        `lid max X: ${hi} vs ${Math.max(...original)}`);
      assert.equal(fit.baseSides, 13);
      assert.ok(keepsRoundBounds(fit, mesh, IDENTITY));
    });
  }
}

test("allows one side of the world box to grow by one facet sagitta for an odd pointed cone", () => {
  const mesh = ringMesh(13, 800, 20, 30, 0, 0);
  const fit = fitShape(mesh);
  const [[xMin, xMax], [yMin, yMax]] = meshBounds(mesh);
  const sagitta = 400 * (1 - Math.cos(Math.PI / 13));
  assert.ok(close(xMin + 400, sagitta));
  assert.ok(keepsRoundBounds(fit, mesh, rotation(Math.PI, 0)));
  const keepsBounds = (lo, hi) => keepsRoundBounds(fit, { vertices: [lo, yMin, 0, hi, yMax, 30] }, IDENTITY);
  assert.ok(keepsBounds(xMin, xMax));
  assert.equal(keepsBounds(xMin + 0.001, xMax), false);
  assert.equal(keepsBounds(xMin, xMax - 0.06), false);
  assert.equal(keepsBounds(xMin, xMax + 0.06), false);
});

test("fits a pointed cone with fine side rings at differing angles", () => {
  const n = 64;
  const w = 19.25;
  const h = 27.35;
  const makeCone = twist => {
    const rings = Array.from({ length: 8 }, (_, i) => ring(n, w * (1 - i / 8), w * (1 - i / 8), h * i / 8, i * twist));
    return moved(bandedRings(rings, [0, 0, h]), TILTED);
  };
  const mesh = makeCone(0.008 * TAU / n);
  const fit = fitShape(mesh);
  assertParams(fit, "cone", { h, top: 0 });
  assertRoundFrame(fit, mesh);
  assertSmoothBounds(fit, mesh);
  assert.equal(fitShape(makeCone(0.012 * TAU / n)), null);
});

test("rejects a 100 mm cylinder with a 120° gap in its middle ring", () => {
  const rings = [0, 14.9, 15, 15.1, 30].map(z => ring(24, 100, 100, z));
  // Weld the missing corners to the first one, leaving a chord across the gap.
  rings[2].fill(rings[2][0], 1, 8);
  const mesh = bandedRings(rings);
  assert.equal(fitShape(mesh), null);
});

test("rejects a staggered notch in the middle ring of a 1000 mm cylinder", () => {
  const rings = [0, 14.8, 15, 15.2, 30].map(z => ring(24, 1000, 1000, z));
  const middle = rings[2];
  // The −X corner is index 6. Weld it to index 5 and stagger the flanks.
  middle[6] = middle[5];
  middle[5][2] -= 0.03;
  middle[7][2] += 0.03;
  assert.equal(fitShape(bandedRings(rings)), null);
});

test("rejects a point inserted into a phased 1000 mm cylinder's middle ring", () => {
  const mesh = bandedRings([0, 15, 30].map(z => ring(12, 1000, 1000, z, Math.PI / 12)));
  const inserted = mesh.vertices.length / 3;
  mesh.vertices.push(500, 0, 15);
  // The +X edge wraps from the last middle-ring vertex (23) to the first (12).
  // Preserve each adjacent triangle's winding when splitting the edge.
  for (let i = 0, end = mesh.triangles.length; i < end; i += 3) {
    const face = mesh.triangles.slice(i, i + 3);
    for (let j = 0; j < 3; j++) {
      const a = face[j], b = face[(j + 1) % 3], c = face[(j + 2) % 3];
      if ((a === 23 && b === 12) || (a === 12 && b === 23)) {
        mesh.triangles.splice(i, 3, a, inserted, c);
        mesh.triangles.push(inserted, b, c);
      }
    }
  }
  assert.equal(fitShape(mesh), null);
});

test("rejects the mid-wall groove in a thin 800 mm oval cylinder", () => {
  const rings = [[20, 0], [20, 14.9], [2, 15], [20, 15.1], [20, 30]];
  const mesh = bandedRings(rings.map(([d, z]) => ring(12, 800, d, z)));
  assert.equal(fitShape(mesh), null);
});

test("rejects a cylinder with a 1 mm top chamfer", () => {
  const mesh = bandedRings([[100, 0], [100, 29], [98, 30]].map(([d, z]) => ring(12, d, d, z)));
  assert.equal(fitShape(mesh), null);
});

test("rejects a ring with unevenly spaced vertices", () => {
  const base = Array.from({ length: 12 }, (_, i) => {
    const a = (16 + (344 - 16) * i / 11) * Math.PI / 180;
    return [50 * Math.cos(a), 50 * Math.sin(a), 0];
  });
  assert.equal(fitShape(section(base, base.map(([x, y]) => [x, y, 30]))), null);
});

test("finds the cap axis of a rotated 40 × 10 × 39 mm oval by triangle count", () => {
  const mesh = moved(ringMesh(12, 40, 10, 39), TILTED);
  const fit = fitShape(mesh);
  assertParams(fit, "cylinder", { w: 40, d: 10, h: 39 });
  assertRoundFrame(fit, mesh);
});

test("finds the oval's cap axis even when Float32 rounding rotates the tied PCA axes", () => {
  const mesh = moved(ringMesh(12, 40, 10, 34.78175453659824, 1, Math.PI / 12), TILTED);
  mesh.vertices = Float32Array.from(mesh.vertices);
  const fit = fitShape(mesh);
  const scale = Math.cos(Math.PI / 12);
  assertParams(fit, "cylinder", { w: 40 * scale, d: 10 * scale, h: 34.782 });
  assertRoundFrame(fit, mesh);
});

test("preserves a 5.4 mm cone lid at a 1000 mm base diameter", () => {
  const mesh = moved(ringMesh(32, 1000, 1000, 250, 0.0054), rotation(0, Math.PI / 6, [17, -29, 11]));
  mesh.vertices = Float32Array.from(mesh.vertices);
  const fit = fitShape(mesh);
  assertParams(fit, "cone", { w: 1000, d: 1000, h: 250 });
  assert.ok(close(fit.p.w * fit.p.top, 5.4), `lid diameter: ${fit.p.w * fit.p.top}`);
});

for (const n of [3, 5, 6, 7, 8, 9, 10, 11]) {
  test(`fits a regular ${n}-gon as a prism`, () => {
    const mesh = moved(ringMesh(n, 20, 20, 30), TILTED);
    const fit = fitShape(mesh);
    assertParams(fit, "prism", { w: 20, d: 20, h: 30, sides: n, r: 0, c: 0 });
    assertCorners(fit, [...ring(n, 20, 20, 0), ...ring(n, 20, 20, 30)], mesh);
  });
}

test("uses the box frame for a square prism", () => {
  const square = ringMesh(4, 20 * Math.SQRT2, 20 * Math.SQRT2, 30, 1, Math.PI / 4);
  const fit = fitShape(square);
  assertParams(fit, "box", { w: 20, d: 20, h: 30 });
  assertCorners(fit, boxCorners(20, 20, 30).flat(), square);
});

function assertRoundFrame(fit, mesh) {
  const { m, p: { w, d, h } } = fit;
  const local = [];
  for (let i = 0; i < mesh.vertices.length; i += 3) {
    const offset = mesh.vertices.slice(i, i + 3).map((v, j) => v - m[12 + j]);
    for (const j of [0, 4, 8]) local.push(offset.reduce((sum, v, k) => sum + v * m[j + k], 0));
  }
  const expected = [[-w / 2, w / 2], [-d / 2, d / 2], [0, h]];
  meshBounds({ vertices: local }).forEach(([min, max], axis) => {
    assert.ok(close(min, expected[axis][0]) && close(max, expected[axis][1]), `axis ${axis}: ${min} to ${max}`);
  });
}

for (const n of [12, 16, 20, 64]) {
  test(`fits a faceted ${n}-gon as a cylinder`, () => {
    const mesh = moved(ringMesh(n, 20, 20, 30), TILTED);
    const fit = fitShape(mesh);
    assertParams(fit, "cylinder", { h: 30, r: 0, c: 0 });
    assertRoundFrame(fit, mesh);
  });
}

test("fits an oval cylinder whose ring misses the axial extrema", () => {
  const mesh = moved(ringMesh(20, 26, 16, 30, 1, 0.09), TILTED);
  const fit = fitShape(mesh);
  assertParams(fit, "cylinder", { w: 26 * Math.cos(0.09), d: 16 * Math.cos(0.09), h: 30, r: 0, c: 0 });
  assertRoundFrame(fit, mesh);
});

for (const [top, d] of [[0, 20], [0.5, 20], [0.5, 14]]) {
  test(`fits a ${top ? "truncated" : "pointed"} ${d === 20 ? "round" : "oval"} cone`, () => {
    const matrix = top === 0 ? rotation(Math.PI / 6, 5 * Math.PI / 6, [17, -29, 11]) : TILTED;
    const mesh = moved(ringMesh(20, 20, d, 30, top), matrix);
    const fit = fitShape(mesh);
    assertParams(fit, "cone", { h: 30, top });
    assertRoundFrame(fit, mesh);
  });
}

function uvSphere(w, d, h, cut, bands = 12, {
  n = 24, latitudeOffset = () => 0, longitudeOffset = () => 0, forwardDiagonal = false, northFanBands = 1,
} = {}) {
  const vertices = [0, 0, 0];
  const triangles = [];
  const at = (row, col) => 1 + row * n + col % n;
  const lastRow = cut ? Math.ceil(cut * bands / Math.PI) : bands - northFanBands;
  for (let row = 1; row <= lastRow; row++) {
    const phi = Math.min(Math.PI * row / bands, cut ?? Math.PI);
    for (let i = 0; i < n; i++) {
      const latitude = phi === cut ? phi : phi + latitudeOffset(i);
      const theta = TAU * i / n + longitudeOffset(row, i);
      vertices.push(w * Math.sin(latitude) * Math.cos(theta) / 2, d * Math.sin(latitude) * Math.sin(theta) / 2, h * (1 - Math.cos(latitude)) / 2);
    }
    if (phi === cut) break;
  }
  const top = vertices.length / 3;
  const last = (top - 1) / n - 1;
  if (!cut) vertices.push(0, 0, h);
  for (let i = 0; i < n; i++) {
    triangles.push(0, at(0, i + 1), at(0, i));
    for (let row = 0; row < last; row++) {
      const a = at(row, i), b = at(row, i + 1), c = at(row + 1, i + 1), d = at(row + 1, i);
      if (forwardDiagonal) triangles.push(a, b, c, a, c, d);
      else triangles.push(a, b, d, b, c, d);
    }
    if (!cut) triangles.push(at(last, i), at(last, i + 1), top);
  }
  if (cut) for (let i = 1; i < n - 1; i++) triangles.push(at(last, 0), at(last, i), at(last, i + 1));
  return { vertices, triangles };
}

async function importThroughKernel(mesh, name) {
  const { buildBodies, setAsset } = await (kernelReady ??= loadKernel());
  const bytes = makeSTL([{ V: mesh.vertices, I: mesh.triangles }], { w: 0, d: 0 });
  setAsset(name, "mesh", packMesh(parseSTL(bytes.buffer)));
  const [imported] = buildBodies([{ id: name, rev: name, node: { t: "mesh", asset: name, mods: [] } }]);
  assert.ok(imported.ok, imported.error);
  return imported.mesh;
}

test("rejects a staggered notch after kernel import", async () => {
  const rings = [0, 14.8, 15, 15.2, 30].map(z => ring(24, 1000, 1000, z));
  rings[2][6] = rings[2][5];
  rings[2][5][2] -= 0.03;
  rings[2][7][2] += 0.03;
  assert.equal(fitShape(await importThroughKernel(bandedRings(rings), "notch-gate")), null);
});

test("rejects an off-ring corner after kernel import", async () => {
  const mesh = bandedRings([0, 15, 30].map(z => ring(12, 1000, 1000, z, Math.PI / 12)));
  const inserted = mesh.vertices.length / 3;
  mesh.vertices.push(499.695, 17.450, 15);
  for (let i = 0, end = mesh.triangles.length; i < end; i += 3) {
    const face = mesh.triangles.slice(i, i + 3);
    for (let j = 0; j < 3; j++) {
      const a = face[j], b = face[(j + 1) % 3], c = face[(j + 2) % 3];
      if ((a === 23 && b === 12) || (a === 12 && b === 23)) {
        mesh.triangles.splice(i, 3, a, inserted, c);
        mesh.triangles.push(inserted, b, c);
      }
    }
  }
  const fit = fitShape(await importThroughKernel(mesh, "off-ring-gate"));
  assert.ok(!fit || Math.hypot(fit.m[12], fit.m[13]) <= 0.05);
});

function flatRimSphere(options) {
  const mesh = uvSphere(500, 500, 500, 5 * Math.PI / 6, 60, options);
  const last = mesh.vertices.length / 3 - 24;
  for (let i = 0; i < 24; i++) {
    const source = last + 3 * Math.floor(i / 3);
    mesh.vertices.splice(3 * (last + i), 3, ...mesh.vertices.slice(3 * source, 3 * source + 3));
  }
  return mesh;
}

test("rejects a 500 mm sphere with a flat eight-point rim", () => {
  assert.equal(fitShape(flatRimSphere()), null);
});

test("rejects a flat eight-point sphere rim with jittered latitudes", () => {
  assert.equal(fitShape(flatRimSphere({ latitudeOffset: i => 0.01 * (i / 24 - 0.5) })), null);
});

function splitVerticalEdge(mesh, n, column, z) {
  const lo = column, hi = n + column;
  const midpoint = mesh.vertices.length / 3;
  mesh.vertices.push(...mesh.vertices.slice(3 * lo, 3 * lo + 2), z);
  const triangles = [];
  for (let i = 0; i < mesh.triangles.length; i += 3) {
    const face = mesh.triangles.slice(i, i + 3);
    if (face.includes(lo) && face.includes(hi)) {
      const edge = face.findIndex((a, j) => (a === lo && face[(j + 1) % 3] === hi)
        || (a === hi && face[(j + 1) % 3] === lo));
      const [a, b, c] = [0, 1, 2].map(j => face[(edge + j) % 3]);
      triangles.push(a, midpoint, c, midpoint, b, c);
    } else {
      triangles.push(...face);
    }
  }
  mesh.triangles = triangles;
  return midpoint;
}

test("fits a cylinder with three adjacent vertical edges split at mid-height", () => {
  const mesh = ringMesh(12, 100, 100, 30);
  for (const column of [0, 1, 2]) splitVerticalEdge(mesh, 12, column, 15);
  assertParams(fitShape(mesh), "cylinder", { w: 100, d: 100, h: 30 });
});

test("fits a phase-advanced UV sphere with forward quad diagonals", () => {
  const mesh = uvSphere(200, 200, 200, undefined, 24, {
    longitudeOffset: row => 0.02 * row, forwardDiagonal: true,
  });
  assertParams(fitShape(mesh), "sphere", { w: 200, d: 200, h: 200 });
});

test("fits a cube with a 30 × 30 grid in a 0.02 mm patch in under 500 ms", t => {
  const mesh = box(20, 20, 20);
  mesh.triangles.splice(6, 6);
  const n = 30;
  const at = (i, j) => 8 + j * (n + 1) + i;
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) mesh.vertices.push(0.02 * (i / n - 0.5), 0.02 * (j / n - 0.5), 20);
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
      mesh.triangles.push(a, b, c, a, c, d);
    }
  }
  const boundaries = [i => at(i, 0), i => at(n, i), i => at(n - i, n), i => at(0, n - i)];
  boundaries.forEach((inner, side) => {
    const a = 4 + side, b = 4 + (side + 1) % 4;
    mesh.triangles.push(a, b, inner(n));
    for (let i = n; i > 0; i--) mesh.triangles.push(a, inner(i), inner(i - 1));
  });
  const start = performance.now();
  const fit = fitShape(mesh);
  const elapsed = performance.now() - start;
  t.diagnostic(`patch fit took ${elapsed.toFixed(1)} ms`);
  assertParams(fit, "box", { w: 20, d: 20, h: 20 });
  assert.ok(elapsed < 500, `fit took ${elapsed.toFixed(1)} ms`);
});

test("rejects a 144-column UV sphere with one column shifted 1.25°", () => {
  const mesh = uvSphere(43, 43, 43, undefined, 12, {
    n: 144, longitudeOffset: (_row, i) => i === 2 ? 1.25 * Math.PI / 180 : 0,
  });
  assert.equal(fitShape(mesh), null);
});

function diamondNotchCylinder(n, diameter, z, height, inset = 0) {
  const mesh = ringMesh(n, diameter, diameter, 30);
  const walls = 6 * (n - 2);
  mesh.triangles.splice(walls + 6 * (n - 1), 6);
  mesh.triangles.splice(walls, 6);
  const left = splitVerticalEdge(mesh, n, n - 1, z);
  const right = splitVerticalEdge(mesh, n, 1, z);
  for (const flank of [left, right]) {
    mesh.vertices[3 * flank] *= 1 - 2 * inset / diameter;
    mesh.vertices[3 * flank + 1] *= 1 - 2 * inset / diameter;
  }
  const low = mesh.vertices.length / 3, high = low + 1;
  const [x, y] = mesh.vertices;
  mesh.vertices.push(x, y, z - height / 2, x, y, z + height / 2);
  mesh.triangles.push(
    n - 1, 0, low, n - 1, low, left, left, high, n, left, n, 2 * n - 1,
    0, 1, right, 0, right, low, high, right, n + 1, high, n + 1, n,
    left, low, right, left, right, high,
  );
  return mesh;
}

test("rejects a diamond notch across one edge of a 270-sided cylinder", () => {
  assert.equal(fitShape(diamondNotchCylinder(270, 100, 15, 0.07)), null);
});

test("round 3 rejects a diamond notch after STL import of a 680-sided cylinder", async () => {
  const mesh = diamondNotchCylinder(680, 500, 10, 0.4, 0.004);
  assert.equal(fitShape(await importThroughKernel(mesh, "dense-notch-gate")), null);
});

test("round 3 rejects a 200 mm sphere with a 4° flat polar rim after STL import", async () => {
  const mesh = uvSphere(200, 200, 200, 176 * Math.PI / 180);
  assert.equal(fitShape(await importThroughKernel(mesh, "polar-rim-gate")), null);
});

test("round 3 fits an STL sphere with alternating ring phases", async () => {
  const mesh = uvSphere(20, 20, 20, undefined, 24, { longitudeOffset: row => row % 2 * 0.04 });
  assertParams(fitShape(await importThroughKernel(mesh, "alternating-phase-gate")), "sphere", { w: 20, d: 20, h: 20 });
});

test("round 3 fits a sphere with jittered latitudes and a 15° north fan", () => {
  const mesh = uvSphere(200, 200, 200, undefined, 24, {
    n: 48, latitudeOffset: i => i % 2 ? 0.0001 : -0.0001, northFanBands: 2,
  });
  assertParams(fitShape(mesh), "sphere", { w: 200, d: 200, h: 200 });
});

test("round 3 fits a 144 × 72 UV sphere in under 300 ms", t => {
  const mesh = uvSphere(200, 200, 200, undefined, 72, { n: 144 });
  const start = performance.now();
  const fit = fitShape(mesh);
  const elapsed = performance.now() - start;
  t.diagnostic(`144 × 72 sphere fit took ${elapsed.toFixed(1)} ms`);
  assertParams(fit, "sphere", { w: 200, d: 200, h: 200 });
  assert.ok(elapsed < 300, `fit took ${elapsed.toFixed(1)} ms`);
});

test("fits a cylinder with 5001-point rings in under 500 ms", t => {
  const mesh = ringMesh(5001, 1000, 1000, 30);
  const start = performance.now();
  const fit = fitShape(mesh);
  const elapsed = performance.now() - start;
  t.diagnostic(`5001-point fit took ${elapsed.toFixed(1)} ms`);
  assert.equal(fit?.kind, "cylinder");
  assert.ok(elapsed < 500, `fit took ${elapsed.toFixed(1)} ms`);
});

for (const [clip, bands] of [[35, 24], [5, 48]]) {
  test(`rejects a 100 mm sphere clipped ${clip}° from the pole`, () => {
    const mesh = uvSphere(100, 100, 100, Math.PI * (180 - clip) / 180, bands);
    assert.equal(fitShape(mesh), null);
  });
}

test("rejects a dented UV ellipsoid", () => {
  const mesh = uvSphere(20, 16, 30);
  const i = 3 * (1 + 4 * 24 + 10); // 75° from the bottom pole, longitude 150°.
  mesh.vertices[i] *= 0.95;
  mesh.vertices[i + 1] *= 0.95;
  assert.equal(fitShape(mesh), null);
});

test("fits the rotated kernel sphere tessellation from STL", async () => {
  const { buildBodies } = await (kernelReady ??= loadKernel());
  const p = { w: 19.25, d: 27.35, h: 13.45 };
  const node = { t: "prim", kind: "sphere", p, mods: [] };
  const [built] = buildBodies([{ id: "sphere", rev: "sphere", node }]);
  assert.ok(built.ok, built.error);
  const { vertices, triangles } = moved(built.mesh, STL_PLACEMENT.elements);
  const corners = Float32Array.from(triangles.flatMap(i => vertices.slice(3 * i, 3 * i + 3)));
  const { mesh: { V, I } } = repairMesh(corners);
  assertParams(fitShape({ vertices: V, triangles: I }), "sphere", p);
});

for (const [name, w, d, h, matrix] of [["UV sphere", 20, 20, 20, IDENTITY], ["rotated UV ellipsoid", 20, 16, 30, TILTED]]) {
  test(`fits a ${name}`, () => {
    const mesh = moved(uvSphere(w, d, h), matrix);
    const fit = fitShape(mesh);
    assertParams(fit, "sphere", { w, d, h });
    assertMatrix(fit.m, matrix);
    assertCorners(fit, [[0, 0, 0], [0, 0, h], [-w / 2, 0, h / 2], [w / 2, 0, h / 2], [0, -d / 2, h / 2], [0, d / 2, h / 2]], mesh);
  });
}

function geodesic(radius) {
  const t = (1 + Math.sqrt(5)) / 2;
  const points = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
    [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2],
    [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const unit = p => p.map(x => x / Math.hypot(...p));
  points.forEach((p, i) => points[i] = unit(p));
  for (let pass = 0; pass < 2; pass++) {
    const midpoint = (a, b) => points.push(unit(points[a].map((v, k) => v + points[b][k]))) - 1;
    faces = faces.flatMap(([a, b, c]) => {
      const ab = midpoint(a, b);
      const bc = midpoint(b, c);
      const ca = midpoint(c, a);
      return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]];
    });
  }
  return { vertices: points.flatMap(([x, y, z]) => [x * radius, y * radius, (z + 1) * radius]), triangles: faces.flat() };
}

test("fits a rotated geodesic sphere with unsampled extrema", () => {
  const mesh = moved(geodesic(11), TILTED);
  const fit = fitShape(mesh);
  assertParams(fit, "sphere", { w: 22, d: 22, h: 22 });
  const center = transform(fit.m, [0, 0, fit.p.h / 2]);
  const expected = transform(TILTED, [0, 0, 11]);
  assert.ok(Math.hypot(...center.map((x, i) => x - expected[i])) <= 0.01);
});

for (let turn = 0; turn < 4; turn++) {
  test(`fits a wedge after ${turn} quarter turns`, () => {
    const base = [[-10, -12, 0], [10, -12, 0], [-10, -12, 30]];
    const lid = base.map(([x, , z]) => [x, 12, z]);
    const mesh = moved(section(base, lid), rotation(turn * Math.PI / 2, 0, [17, -29, 11]));
    const fit = fitShape(mesh);
    assertParams(fit, "wedge", { w: 20, d: 24, h: 30, r: 0, c: 0 });
    assertCorners(fit, [...base, ...lid], mesh);
  });
}

test("keeps the wedge's kernel axes after a two-axis rotation and Float32 rounding", () => {
  const base = [[-11.55, -9.6, 0], [11.55, -9.6, 0], [-11.55, -9.6, 27.3]];
  const lid = base.map(([x, , z]) => [x, 9.6, z]);
  const mesh = moved(section(base, lid), TILTED);
  mesh.vertices = Float32Array.from(mesh.vertices);
  const fit = fitShape(mesh);
  assertParams(fit, "wedge", { w: 23.1, d: 19.2, h: 27.3 });
  assertMatrix(fit.m, TILTED);
  assertCorners(fit, [...base, ...lid], mesh);
});

test("fits an upside-down wedge", () => {
  const base = [[-10, -12, 0], [10, -12, 0], [-10, -12, 30]];
  const lid = base.map(([x, , z]) => [x, 12, z]);
  const mesh = moved(section(base, lid), rotation(0, Math.PI));
  const fit = fitShape(mesh);
  assertParams(fit, "wedge", { w: 20, d: 24, h: 30 });
  assertCorners(fit, [...base, ...lid], mesh);
});

function cellSolid(rows) {
  const vertices = [];
  const triangles = [];
  const quads = [
    [-1, 0, [0, 4, 7, 3]], [1, 0, [1, 2, 6, 5]], [0, -1, [0, 1, 5, 4]], [0, 1, [3, 7, 6, 2]],
  ];
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      if (rows[y][x] !== "#") continue;
      const start = vertices.length / 3;
      vertices.push(...boxCorners(10, 10, 10).flat().flatMap(([a, b, z]) => [x * 10 + a, y * 10 + b, z]));
      const faces = [[0, 3, 2, 1], [4, 5, 6, 7]];
      for (const [dx, dy, quad] of quads) {
        if (rows[y + dy]?.[x + dx] !== "#") faces.push(quad);
      }
      for (const [a, b, c, d] of faces) triangles.push(start + a, start + b, start + c, start + a, start + c, start + d);
    }
  }
  return { vertices, triangles };
}

test("rejects a closed box with a through hole", () => {
  assert.equal(fitShape(cellSolid(["###", "#.#", "###"])), null);
});

test("rejects the closed union of two overlapping boxes", () => {
  assert.equal(fitShape(cellSolid(["##.", "###", ".##"])), null);
});

test("rejects an open box", () => {
  const mesh = box();
  mesh.triangles.splice(0, 6);
  assert.equal(fitShape(mesh), null);
});

test("rejects two separate boxes in one mesh", () => {
  assert.equal(fitShape(cellSolid(["#.#"])), null);
});

test("rejects a box with a corner shifted 0.5 mm", () => {
  const mesh = box();
  mesh.vertices[mesh.vertices.length - 1] += 0.5;
  assert.equal(fitShape(mesh), null);
});

test("rejects a square frustum with a 20 mm base and a 19.9 mm lid", () => {
  assert.equal(fitShape(section(boxCorners(20, 20, 30)[0], boxCorners(19.9, 19.9, 30)[1])), null);
});

test("rejects a box with a 0.03 mm edge chamfer", () => {
  const base = [[-10, -12, 0], [10, -12, 0], [10, 11.97, 0], [9.97, 12, 0], [-10, 12, 0]];
  assert.equal(fitShape(section(base, base.map(([x, y]) => [x, y, 30]))), null);
});

test("rejects a 0.03 mm shallow bevel even when its triangles cluster into the top face", () => {
  const end = [[-12, 0], [12, 0], [12, 29.97], [9, 30], [-12, 30]];
  const base = end.map(([y, z]) => [-10, y, z]);
  const lid = end.map(([y, z]) => [10, y, z]);
  assert.equal(fitShape(section(base, lid)), null);
});

test("uses the caller's tolerance for a slightly uneven box", () => {
  const mesh = box();
  mesh.vertices[mesh.vertices.length - 1] += 0.02;
  assert.equal(fitShape(mesh, { tol: 0.05 })?.kind, "box");
  assert.equal(fitShape(mesh), null);
  assert.equal(fitShape(mesh, { tol: 0.001 }), null);
});

test("welds an apex seam with a collapsed tessellation triangle", () => {
  const mesh = ringMesh(20, 20, 20, 30, 0);
  mesh.vertices.push(0, 0.00004, 30);
  mesh.triangles[mesh.triangles.length - 1] = 21;
  mesh.triangles.push(20, 21, 0);
  const fit = fitShape(mesh);
  assertParams(fit, "cone", { w: 20, d: 20, h: 30, top: 0 });
});

test("rejects a filleted box and a solid letter", () => {
  const base = [[9, 11], [-9, 11], [-9, -11], [9, -11]].flatMap(([x, y], k) =>
    Array.from({ length: 5 }, (_, i) => {
      const a = k * Math.PI / 2 + i * Math.PI / 8;
      return [x + Math.cos(a), y + Math.sin(a), 0];
    }));
  const filleted = section(base, base.map(([x, y]) => [x, y, 30]));
  assert.equal(fitShape(filleted), null);
  assert.equal(fitShape(cellSolid(["###", "#..", "##.", "#..", "#.."])), null);
});

test("rejects pointed and truncated cones with fewer than 12 sides", () => {
  assert.equal(fitShape(ringMesh(11, 20, 20, 30, 0)), null);
  assert.equal(fitShape(ringMesh(11, 20, 20, 30, 0.5)), null);
});

test("fits a 20,000-triangle box in under 500 ms", t => {
  const mesh = denseBox();
  assert.equal(mesh.triangles.length / 3, 20_000);
  const start = performance.now();
  const fit = fitShape(mesh);
  const elapsed = performance.now() - start;
  t.diagnostic(`fit took ${elapsed.toFixed(1)} ms`);
  assertParams(fit, "box", { w: 20, d: 20, h: 30 });
  assert.ok(elapsed < 500, `fit took ${elapsed.toFixed(1)} ms`);
});

test("rejects a 19,996-triangle oval frustum with a groove in under 500 ms", t => {
  const rings = Array.from({ length: 200 }, (_, i) => {
    const t = i / 199;
    return ring(50, 40 * (1 - t / 2), 20 * (1 - t / 2) - (i === 100 ? 1 : 0), 30 * t);
  });
  const mesh = bandedRings(rings);
  assert.equal(mesh.triangles.length / 3, 19_996);
  const start = performance.now();
  const fit = fitShape(mesh);
  const elapsed = performance.now() - start;
  t.diagnostic(`rejection took ${elapsed.toFixed(1)} ms`);
  assert.equal(fit, null);
  assert.ok(elapsed < 500, `rejection took ${elapsed.toFixed(1)} ms`);
});

// Exercise the app callbacks with a small store and a counted kernel lookup.
const advanced = readFileSync(new URL("../src/advanced.js", import.meta.url), "utf8");
const beginner = readFileSync(new URL("../src/beginner.js", import.meta.url), "utf8");

function appFixture() {
  const doc = { bodies: [], assets: {} };
  const store = { doc, get view() { return this.preview ?? this.doc; }, on(fn) { this.listener = fn; }, update(fn) { fn(this.doc); } };
  const lookups = [];
  const fits = [];
  const toasts = [];
  const frames = [];
  const idle = [];
  const refreshes = [];
  const results = new Map([["built", { ok: true, mesh: box() }]]);
  const app = {
    sel: [], mode: "beginner", sketcher: {},
    selected: () => app.sel.map(id => store.doc.bodies.find(b => b.id === id)),
    isLocked: id => store.doc.bodies.find(b => b.id === id)?.locked,
    kernel: { get(key) { lookups.push(key); return results.get(key); } },
    refreshUI: kind => refreshes.push(kind), toast: message => toasts.push(message),
  };
  const start = advanced.indexOf("  // Cache both matches");
  const end = advanced.indexOf("  // ------------------------------------------------------------------ edit / delete features", start);
  app.advanced = new Function("store", "app", "findBody", "fitShape", "keepsRoundBounds", "showLen", "getUnit",
    "PRIM_DEFAULTS", "M4", "arr", "requestAnimationFrame", "requestIdleCallback", `
    ${advanced.slice(start, end)}
    return { fitBody, previewFitBody, makeEditable, canFitBody: typeof canFitBody === "function" && canFitBody,
      fitLabel: typeof fitLabel === "function" && fitLabel };
  `)(store, app, (d, id) => d.bodies.find(b => b.id === id), mesh => {
    fits.push(mesh);
    return fitShape(mesh);
  }, keepsRoundBounds, mm => (mm / 25.4).toFixed(3), () => "in",
  {}, m => new Matrix4().fromArray(m), m => m.toArray(), fn => frames.push(fn), fn => idle.push(fn));
  const add = (id, asset = id, _key = "built") => {
    const b = { id, _key, m: IDENTITY, node: { t: "mesh", asset, mods: [] } };
    store.doc.bodies.push(b);
    return b;
  };
  return { app, store, lookups, fits, results, toasts, add, frames, idle, refreshes };
}

test("conversion counts only imported bodies in a mixed selection", () => {
  const { app, results, toasts, add } = appFixture();
  const cylinder = add("cylinder");
  results.set(cylinder._key, { ok: true, mesh: ringMesh(12, 20, 20, 30) });
  const box = add("box");
  box.node = { t: "prim", kind: "box", p: { w: 10 } };
  box.locked = true;
  const before = box.node;
  app.advanced.makeEditable([box.id, cylinder.id]);
  assert.equal(cylinder.node.kind, "cylinder");
  assert.strictEqual(box.node, before);
  assert.deepEqual(toasts, ["Made 1 of 1 shape editable as a cylinder."]);
});

test("Make editable is unavailable in the print sim and previews", () => {
  const { app, store, add } = appFixture();
  const b = add("imported");
  assert.equal(app.advanced.canFitBody(b), true);
  app.simLock = true;
  assert.equal(app.advanced.canFitBody(b), false);
  app.simLock = false;
  store.preview = { ...store.doc };
  assert.equal(app.advanced.canFitBody(b), false);
});

test("shares a cached fit for the same result and caches rejections", () => {
  const { app, fits, results, add } = appFixture();
  add("a");
  add("b");
  add("hole", "hole", "rejected");
  results.set("rejected", { ok: true, mesh: cellSolid(["###", "#.#", "###"]) });
  const fit = id => app.advanced.fitBody(id);
  assert.strictEqual(fit("a"), fit("b"));
  assert.equal(fits.length, 1);
  assert.equal(fit("hole"), null);
  assert.equal(fit("hole"), null);
  assert.equal(fits.length, 2);
});

test("only fits plain imported meshes and STEP bodies with no dedicated editor or face data", () => {
  const { app, add } = appFixture();
  const b = add("imported");
  const fit = () => app.advanced.fitBody(b.id);
  for (const type of ["mesh", "step"]) {
    b.node.t = type;
    assert.equal(fit()?.kind, "box");
    for (const data of [
      { codeCad: {} }, { sculpt: {} }, { turned: {} }, { textures: [{ faces: "all" }] },
      { appearance: { faces: [{}] } },
    ]) {
      Object.assign(b, data);
      assert.equal(fit(), null, Object.keys(data)[0]);
      delete b[Object.keys(data)[0]];
    }
    b.node.mods = [{ t: "facepat" }];
    assert.equal(fit(), null);
    b.node.mods = [];
  }
  b.node.t = "prim";
  assert.equal(fit(), null);
});

test("rejects filament and face paint only on the painted body", () => {
  const { app, store, add } = appFixture();
  const face = add("face");
  const filament = add("filament");
  const plain = add("plain");
  store.doc.printPaint = {
    slots: ["#000000", "#ffffff"], of: { face: 0, filament: 1, plain: 0 },
    faces: { face: { n: 6, f: { 0: 1 } } },
  };
  assert.equal(app.advanced.fitBody(plain.id)?.kind, "box");
  assert.equal(app.advanced.fitBody(face.id), null);
  assert.equal(app.advanced.fitBody(filament.id), null);
});

test("refits a replacement kernel result under the same body, build key and asset", () => {
  const { app, store, add } = appFixture();
  const b = add("replacement");
  let result = { ok: true, mesh: box() };
  app.kernel.get = key => key === b._key ? result : undefined;
  const fit = () => app.advanced.fitBody(b.id);
  const first = fit();
  assert.equal(first.p.w, 20);
  assert.strictEqual(fit(), first);
  result = { ok: true, mesh: box(120) };
  const refreshed = fit();
  assert.equal(refreshed.p.w, 120);
  assert.strictEqual(fit(), refreshed);
  store.listener("load");
  assert.notStrictEqual(fit(), refreshed);
});

test("declines a smooth swap when the placed mesh would grow more than 0.05 mm", () => {
  const { app, add } = appFixture();
  const b = add("coarse-round");
  const built = { ok: true, mesh: ringMesh(12, 40, 20, 30, 1, 0) };
  app.kernel.get = () => built;
  b.m = IDENTITY;
  const fit = app.advanced.fitBody(b.id);
  assert.equal(fit?.kind, "cylinder");
  b.m = rotation(Math.atan(2 * Math.tan(Math.PI / 12)), 0);
  assert.equal(app.advanced.fitBody(b.id), null);
  b.m = IDENTITY;
  assert.strictEqual(app.advanced.fitBody(b.id), fit);
});

function inspectorFitControls(app) {
  const buttons = [];
  const start = beginner.indexOf("  function makeEditableControls(");
  const end = beginner.indexOf("  // fillets, chamfers", start);
  const controls = new Function("app", "el", `${beginner.slice(start, end)}\nreturn makeEditableControls;`)(app,
    (tag, attrs, label) => { if (tag === "button") buttons.push({ label, disabled: !!attrs.disabled }); });
  return sel => {
    buttons.length = 0;
    controls({ append() {} }, sel);
    return [...buttons];
  };
}

test("single selection paints a disabled Checking… button before fitting in idle", () => {
  const { app, fits, add, frames, idle, refreshes } = appFixture();
  const b = add("imported");
  app.sel = [b.id];
  const render = inspectorFitControls(app);
  assert.deepEqual(render([b]), [{ label: "Checking…", disabled: true }]);
  assert.equal(fits.length, 0);
  assert.deepEqual(render([b]), [{ label: "Checking…", disabled: true }]);
  app.onBuilt();
  assert.equal(frames.length, 1);
  frames.shift()();
  assert.equal(fits.length, 0);
  assert.equal(idle.length, 1);
  idle.shift()();
  assert.equal(fits.length, 1);
  assert.equal(refreshes.length, 1);
  assert.deepEqual(render([b]), [{ label: "Make editable", disabled: false }]);
});

test("single-selection build warm-up queues the fit without blocking on geometry", () => {
  const { app, fits, add, frames, idle } = appFixture();
  app.sel = [add("imported").id];
  app.onBuilt();
  assert.equal(fits.length, 0);
  frames.shift()();
  idle.shift()();
  assert.equal(fits.length, 1);
});

test("multi-select inspector and built callback defer all fitting", () => {
  const { app, lookups, add } = appFixture();
  const a = add("a");
  const b = add("b");
  app.sel = [a.id, b.id];
  const buttons = inspectorFitControls(app)([a, b]);
  app.onBuilt();
  assert.deepEqual(lookups, []);
  assert.deepEqual(buttons, [{ label: "Make editable", disabled: false }]);
});

test("formats fit dimensions in UI units and uses neutral rejection copy for STEP", () => {
  const { app, toasts, add } = appFixture();
  add("step").node.t = "step";
  app.kernel.get = () => ({ ok: true, mesh: cellSolid(["###", "#.#", "###"]) });
  app.advanced.makeEditable(["step"]);
  assert.match(toasts[0], /box, cylinder, prism, cone, sphere or wedge.*so it stays as it is/);
  const fit = fitShape(ringMesh(12, 20, 20, 30));
  assert.equal(fit.label, undefined);
  assert.equal(app.advanced.fitLabel(fit), "Looks like a cylinder, 0.787 × 0.787 × 1.181 in");
});
