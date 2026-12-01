import { test } from "node:test";
import assert from "node:assert/strict";
import { fitShape } from "../src/shapefit.js";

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
  assert.equal(fit.label, `${kind}, ${fit.p.w} × ${fit.p.d} × ${fit.p.h} mm`);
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

function assertRoundFrame(fit, mesh, n, top = 1) {
  const origin = fit.m.slice(12, 15);
  const first = mesh.vertices.slice(0, 3).map((x, i) => x - origin[i]);
  const x = first.reduce((sum, v, i) => sum + v * fit.m[i], 0);
  const y = first.reduce((sum, v, i) => sum + v * fit.m[i + 4], 0);
  const phase = Math.atan2(y / fit.p.d, x / fit.p.w);
  const { w, d, h } = fit.p;
  const local = ring(n, w, d, 0, phase);
  const lid = top ? ring(n, w * top, d * top, h, phase) : [[0, 0, h]];
  assertCorners(fit, [...local, ...lid], mesh);
}

for (const n of [12, 16, 20, 64]) {
  test(`fits a faceted ${n}-gon as a cylinder`, () => {
    const mesh = moved(ringMesh(n, 20, 20, 30), TILTED);
    const fit = fitShape(mesh);
    assertParams(fit, "cylinder", { w: 20, d: 20, h: 30, r: 0, c: 0 });
    assertRoundFrame(fit, mesh, n);
  });
}

test("fits an oval cylinder whose ring misses the axial extrema", () => {
  const mesh = moved(ringMesh(20, 26, 16, 30, 1, 0.09), TILTED);
  const fit = fitShape(mesh);
  assertParams(fit, "cylinder", { w: 26, d: 16, h: 30, r: 0, c: 0 });
  assertRoundFrame(fit, mesh, 20);
});

for (const [top, d] of [[0, 20], [0.5, 20], [0.5, 14]]) {
  test(`fits a ${top ? "truncated" : "pointed"} ${d === 20 ? "round" : "oval"} cone`, () => {
    const matrix = top === 0 ? rotation(Math.PI / 6, 5 * Math.PI / 6, [17, -29, 11]) : TILTED;
    const mesh = moved(ringMesh(20, 20, d, 30, top), matrix);
    const fit = fitShape(mesh);
    assertParams(fit, "cone", { w: 20, d, h: 30, top });
    assertRoundFrame(fit, mesh, 20, top);
  });
}

function uvSphere(w, d, h) {
  const n = 24;
  const bands = 12;
  const vertices = [0, 0, 0];
  const triangles = [];
  const at = (row, col) => 1 + row * n + col % n;
  for (let row = 1; row < bands; row++) {
    const phi = Math.PI * row / bands;
    for (let i = 0; i < n; i++) {
      const theta = TAU * i / n;
      vertices.push(w * Math.sin(phi) * Math.cos(theta) / 2, d * Math.sin(phi) * Math.sin(theta) / 2, h * (1 - Math.cos(phi)) / 2);
    }
  }
  const top = vertices.length / 3;
  vertices.push(0, 0, h);
  for (let i = 0; i < n; i++) {
    triangles.push(0, at(0, i + 1), at(0, i));
    for (let row = 0; row < bands - 2; row++) {
      triangles.push(at(row, i), at(row, i + 1), at(row + 1, i), at(row, i + 1), at(row + 1, i + 1), at(row + 1, i));
    }
    triangles.push(at(bands - 2, i), at(bands - 2, i + 1), top);
  }
  return { vertices, triangles };
}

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

test("uses the caller's tolerance for a slightly uneven box", () => {
  const mesh = box();
  mesh.vertices[mesh.vertices.length - 1] += 0.02;
  assert.equal(fitShape(mesh)?.kind, "box");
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

function denseBox() {
  const vertices = [];
  const triangles = [];
  const n = 40;
  const faces = [
    (a, b) => [b, a, 0], (a, b) => [a, b, 30],
    (a, b) => [a, -10, b], (a, b) => [a, 10, 30 - b],
    (a, b) => [-10, a, 30 - b], (a, b) => [10, a, b],
  ];
  for (let side = 0; side < faces.length; side++) {
    const start = vertices.length / 3;
    for (let i = 0; i <= n; i++) {
      const a = -10 + 20 * i / n;
      for (let j = 0; j <= n; j++) {
        const b = side < 2 ? -10 + 20 * j / n : 30 * j / n;
        vertices.push(...faces[side](a, b));
      }
    }
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const a = start + i * (n + 1) + j;
        const b = a + n + 1;
        triangles.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  // Add 800 triangles without changing any shared face boundaries.
  for (let i = 0; i < 400 * 3; i += 3) {
    const [a, b, c] = triangles.slice(i, i + 3);
    const center = vertices.length / 3;
    for (let j = 0; j < 3; j++) vertices.push((vertices[3 * a + j] + vertices[3 * b + j] + vertices[3 * c + j]) / 3);
    triangles[i + 2] = center;
    triangles.push(b, c, center, c, a, center);
  }
  return { vertices, triangles };
}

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
