// jumpstart-3d: the Bender (the JumpStart original 3.0.8.5) against hostile saved steps, on full-detail bodies, and the kernel's multicolour
// faceKidsOf. Pure maths runs straight from src/bendmath.js; the Bender gate and the kernel run bundled with esbuild, as other node tests do.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { axisIndex, bendSetup, bendMesh, checkBendStep, refineForBend } from "../src/bendmath.js"; // jumpstart-3d: refineForBend

const root = fileURLToPath(new URL("../", import.meta.url));
const thirdParty = root + "third_party/";
const alias = { replicad: thirdParty + "replicad/src/index.ts", "replicad/shape-functions": thirdParty + "replicad/src/shapeFunctions/index.ts", "opentype.js": thirdParty + "opentype.js/dist/opentype.module.js", flatbush: thirdParty + "flatbush/index.js", flatqueue: thirdParty + "flatqueue/index.js", three: thirdParty + "three/build/three.module.js" };
const load = async (contents, plugins = []) => {
  const out = await build({ stdin: { contents, resolveDir: root }, bundle: true, write: false, format: "esm", platform: "node", logLevel: "silent", alias, plugins });
  return import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
};

// a 60 x 20 x 2 strip (12 triangles), x -30..30, y -10..10, z 0..2
const strip = () => {
  const V = new Float32Array([-30, -10, 0, 30, -10, 0, 30, 10, 0, -30, 10, 0, -30, -10, 2, 30, -10, 2, 30, 10, 2, -30, 10, 2]);
  const I = new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  return { V, I };
};
// what the Bender itself writes (bender.js params + apply)
const FOLD = { id: "f1", seq: 3, t: "bend", kind: "fold", u: 0, n: 2, sgn: 1, angle: 90, r: 1, f: 0.5, side: 1, dirName: "up" };
const CURVE = { id: "f2", seq: 4, t: "bend", kind: "curve", u: 0, n: 2, sgn: -1, angle: 180, dirName: "down" };

test("axisIndex takes only 0, 1, 2 or x, y, z", () => {
  for (const [a, want] of [[0, 0], [1, 1], [2, 2], ["x", 0], ["y", 1], ["z", 2], [-1e12, 0], [3, 0], [1.5, 0], [NaN, 0], ["constructor", 0], ["__proto__", 0], ["toString", 0], [null, 0], [undefined, 0], [{}, 0]]) {
    assert.equal(axisIndex(a), want, String(a));
  }
});

test("a hostile axis on the shape's own bend setup gives a real axis, quickly", () => {
  const { V } = strip();
  for (const u of [-1e12, 5, "constructor"]) {
    const t0 = Date.now(), S = bendSetup(V, { kind: "fold", u, n: 2, angle: 90 });
    assert.equal(S.u, 0, String(u));
    assert.ok(Number.isFinite(S.u0) && Number.isFinite(S.u1));
    assert.ok(Date.now() - t0 < 1000);
  }
});

test("checkBendStep passes every step the Bender writes, and the JumpStart original's field forms", () => {
  for (const m of [FOLD, CURVE, { ...FOLD, side: -1, r: 0 }, { ...FOLD, q: "standard" }, { ...FOLD, q: "fine" }, { ...FOLD, q: "extra" },
    { ...FOLD, u: "y", n: "z" }]) {
    assert.equal(checkBendStep(m), m);
  }
  assert.throws(() => checkBendStep({ t: "bend", kind: "fold", angle: 90 }), /direction/, "u and n both default to x: no way to bend");
  assert.equal(checkBendStep({ t: "bend", kind: "curve", n: 2, angle: 45, a: -10, b: 10 }).angle, 45);
  assert.equal(checkBendStep({ ...FOLD, pos: 12, f: undefined }).pos, 12);
});

test("checkBendStep refuses damaged steps with a friendly message", () => {
  const bad = [
    { u: -1e12 }, { n: -3e8 }, { u: "constructor" }, { n: "__proto__" }, { u: 3 }, { u: 1.5 }, { u: 2, n: 2 }, { u: "z", n: 2 },
    { angle: NaN }, { angle: Infinity }, { angle: "90" }, { angle: 1e9 }, { angle: {} },
    { r: -Infinity }, { r: 1e300 }, { r: "1" }, { f: NaN }, { pos: 1e12 }, { a: NaN }, { b: "x" },
    { q: "constructor" }, { q: "toString" }, { q: "__proto__" }, { q: 5 }, { kind: "twist", taper: -1 }, { kind: "twist", taper: 101 }, { kind: "twist", angle: 3601 }, { kind: {} }, { sgn: 2 }, { sgn: "1" }, { side: 0 },
  ];
  for (const b of bad) {
    const m = { ...FOLD, ...b };
    assert.throws(() => checkBendStep(m), (e) => /^Bend: this step's .+ is damaged\. Edit the bend, or delete it\.$/.test(e.message), JSON.stringify(b, (k, v) => (typeof v === "number" && !Number.isFinite(v) ? String(v) : v)));
  }
  assert.doesNotThrow(() => checkBendStep({ ...FOLD, kind: "twist", angle: 3600, taper: 95 })); // the twist of the JumpStart original 3.0.8.73
  assert.throws(() => checkBendStep(null), /damaged/);
  assert.throws(() => checkBendStep("bend"), /damaged/);
});

test("a fold of the strip moves the far end up and cuts the bend zone finer", () => {
  const { V, I } = strip(), out = bendMesh(V, I, FOLD);
  let zMax = -Infinity;
  for (let i = 2; i < out.V.length; i += 3) zMax = Math.max(zMax, out.V[i]);
  assert.ok(zMax > 25, "the moving half stands up: " + zMax);
  assert.ok(out.I.length > I.length, "the bend zone was cut finer");
});

// jumpstart-3d: every edge of a closed mesh is used once each way; a triangle cut on one side of an edge and not the other leaves a crack
const openEdges = (I) => {
  const n = new Map(), key = (a, b) => a + "," + b;
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const k = key(I[t + e], I[t + (e + 1) % 3]); n.set(k, (n.get(k) || 0) + 1); }
  let bad = 0;
  for (const [k, c] of n) { const [a, b] = k.split(","); if ((n.get(key(b, a)) || 0) !== c) bad++; }
  return bad;
};
// a finer strip: 60 x 20 x 2 with every long face cut into 2 mm columns (so many triangles cross the bend zone)
const fineStrip = (cols = 30) => {
  const V = [], I = [], at = (x, y, z) => { V.push(x, y, z); return V.length / 3 - 1; };
  const xs = Array.from({ length: cols + 1 }, (_, i) => -30 + (60 * i) / cols);
  const bot0 = xs.map((x) => at(x, -10, 0)), bot1 = xs.map((x) => at(x, 10, 0)), top0 = xs.map((x) => at(x, -10, 2)), top1 = xs.map((x) => at(x, 10, 2));
  for (let i = 0; i < cols; i++) {
    I.push(bot0[i], bot1[i + 1], bot0[i + 1], bot0[i], bot1[i], bot1[i + 1]); // bottom (down)
    I.push(top0[i], top0[i + 1], top1[i + 1], top0[i], top1[i + 1], top1[i]); // top (up)
    I.push(bot0[i], bot0[i + 1], top0[i + 1], bot0[i], top0[i + 1], top0[i]); // front (y -10)
    I.push(bot1[i + 1], bot1[i], top1[i], bot1[i + 1], top1[i], top1[i + 1]); // back (y +10)
  }
  I.push(bot0[0], top0[0], top1[0], bot0[0], top1[0], bot1[0]); // x -30 end
  I.push(bot0[cols], bot1[cols], top1[cols], bot0[cols], top1[cols], top0[cols]); // x +30 end
  return { V: new Float32Array(V), I: new Uint32Array(I) };
};

test("the test meshes are closed, and a bend with room for every cut stays closed", () => {
  assert.equal(openEdges(strip().I), 0);
  assert.equal(openEdges(fineStrip().I), 0);
  for (const P of [FOLD, CURVE]) {
    const { V, I } = fineStrip(), S = bendSetup(V, P), out = refineForBend(V, I, S);
    assert.equal(openEdges(out.I), 0, P.kind);
    assert.ok(out.I.length > I.length * 2, P.kind + " was cut finer");
  }
});

test("a bend that would pass the triangle cap is cut coarser everywhere, not part-way (no cracks)", () => {
  for (const [name, mesh, P] of [["strip fold", strip(), FOLD], ["fine strip fold", fineStrip(), FOLD], ["fine strip curve", fineStrip(), CURVE], ["fine strip 180 fold", fineStrip(), { ...FOLD, angle: 180, r: 3 }]]) {
    const { V, I } = mesh, S = bendSetup(V, P), full = refineForBend(V, I, S).I.length / 3;
    for (const cap of [Math.floor(full / 2), Math.floor(full / 5), I.length / 3 + 20]) {
      const out = refineForBend(V, I, S, cap);
      assert.equal(openEdges(out.I), 0, `${name}, cap ${cap}: no cracks`);
      if (out.capped) assert.equal(out.I.length, I.length, `${name}, cap ${cap}: too tight for any cut, the mesh is left as it was`);
      else assert.ok(out.I.length / 3 <= cap, `${name}, cap ${cap}: ${out.I.length / 3} triangles`);
    }
    const some = refineForBend(V, I, S, Math.floor(full / 2));
    assert.equal(some.capped, false, name + ": half the triangles still bends");
    // a fold's zone (about 3 mm) falls inside the 2 mm columns, so it must be cut; a curve's planes may land on the columns' own edges
    if (P.kind === "fold") assert.ok(some.I.length > I.length, name + ": half the triangles still cuts the bend zone");
  }
});

test("a mesh too detailed to cut at all is reported (capped), and bendMesh passes it on", () => {
  const { V, I } = fineStrip(), S = bendSetup(V, FOLD);
  const out = refineForBend(V, I, S, I.length / 3 + 1);
  assert.equal(out.capped, true);
  assert.equal(openEdges(out.I), 0);
  assert.equal(bendMesh(V, I, FOLD).capped, false, "the normal cap has room");
});

// ---------------------------------------------------------------- the Bender tool: full-detail bodies are refused up front
test("the Bender refuses a full-detail mesh body with the kernel's words, and takes a CAD body", async () => {
  const B = await load('export { bendBlocked, FULL_DETAIL_BEND } from "./src/bender.js"; export { newDoc } from "./src/store.js";');
  const doc = B.newDoc("Bend", "advanced");
  doc.bodies.push(
    { id: "box", name: "Box", node: { t: "prim", kind: "box", p: { w: 60, d: 20, h: 2 }, mods: [] }, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
    { id: "full", name: "Scan", node: { t: "mesh", asset: "a1", fullDetail: true, mods: [] }, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
    { id: "legacy", name: "Formed sheet", node: { t: "mesh", asset: "a2", keepPos: true, mods: [] }, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
    { id: "grp", name: "Group", node: { t: "group", children: [{ node: { t: "mesh", asset: "a1", fullDetail: true, mods: [] }, m: null, hole: false }], mods: [] }, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
  );
  assert.equal(B.FULL_DETAIL_BEND, "Full-detail mesh requires a CAD copy for this tool.");
  assert.equal(B.bendBlocked(doc, "full"), true);
  assert.equal(B.bendBlocked(doc, "grp"), true, "a group holding a full-detail mesh");
  assert.equal(B.bendBlocked(doc, "box"), false);
  assert.equal(B.bendBlocked(doc, "legacy"), false, "an Autoform sheet (a plain mesh asset) can still be bent");
  assert.equal(B.bendBlocked(doc, "nope"), false);
  assert.equal(B.bendBlocked(doc, null), false);
  // the kernel's own message is the same text (kernel.js evalNodeIn)
  assert.ok(readFileSync(root + "src/kernel.js", "utf8").includes(`throw new Error("${B.FULL_DETAIL_BEND}")`));
});

// ---------------------------------------------------------------- the real kernel (OpenCascade in node)
// faceKidsOf's parts are recorded as they are made, to check they are all freed when a later child throws
const recordParts = {
  name: "record-facekids-parts",
  setup(b) {
    b.onLoad({ filter: /\/src\/kernel\.js$/ }, ({ path }) => {
      const src = readFileSync(path, "utf8"), hook = "parts.push(part);";
      assert.equal(src.split(hook).length, 2, "faceKidsOf keeps each part as it is made");
      return { contents: src.replace(hook, hook + " globalThis.__faceKidsParts?.push(part.sh);"), loader: "js" };
    });
  },
};
// jumpstart-3d: the bend's triangle cap can be lowered by a test (globalThis.__bendCap), to reach it without a 600,000-triangle part
const bendCap = {
  name: "test-bend-cap",
  setup(b) {
    b.onLoad({ filter: /\/src\/bendmath\.js$/ }, ({ path }) => {
      const src = readFileSync(path, "utf8"), cap = "maxTris = 600000";
      assert.equal(src.split(cap).length, 2, "refineForBend's default cap");
      return { contents: src.replace(cap, "maxTris = globalThis.__bendCap ?? 600000"), loader: "js" };
    });
  },
};
const K = await load('export { initKernel, buildBodies, setAsset, exportTolerance, EXPORT_LEVELS, _test } from "./src/kernel.js"; export { autoformMesh } from "./src/autoform.js"; export { packMesh, simplify } from "./src/meshimport.js";', [recordParts, bendCap]);
const { default: opencascade } = await import(thirdParty + "replicad-opencascadejs/dist/replicad_single.js");
await K.initKernel(opencascade, gunzipSync(readFileSync(root + "src/occt-gz.wasm")));
const box = (w, d, h) => ({ t: "prim", kind: "box", p: { w, d, h }, mods: [] });
const shift = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

test("kernel: a fold the Bender wrote still builds", () => {
  const [r] = K.buildBodies([{ id: "ok", node: { ...box(60, 20, 2), mods: [FOLD] } }]);
  assert.equal(r.ok, true, r.error);
  assert.ok(r.mesh.bbox.max[2] > 25, "folded up: " + r.mesh.bbox.max[2]);
});

test("kernel: a bend past the triangle cap is a friendly body error, never a cracked solid", () => {
  globalThis.__bendCap = 13; // the box's own 12 triangles fit; no cut of the bend zone does (angles 77 and 78: not the cached fold above)
  try {
    const [r] = K.buildBodies([{ id: "capped", node: { ...box(60, 20, 2), mods: [{ ...FOLD, id: "cap1", angle: 77 }] } }]);
    const skipped = r.ok && (r.notes || []).some((n) => n === "ℹskip:cap1");
    assert.ok(!r.ok || skipped, "not built as a coarse bend: " + JSON.stringify(r.notes));
    if (!r.ok) assert.match(r.error, /^Bend: this shape has too many triangles to bend smoothly\./);
    globalThis.__bendCap = 200; // room for a coarser cut: it builds, and closed
    const [c] = K.buildBodies([{ id: "coarse", node: { ...box(60, 20, 2), mods: [{ ...FOLD, id: "cap2", angle: 78 }] } }]);
    assert.equal(c.ok, true, c.error);
    assert.ok(c.mesh.bbox.max[2] > 25, "folded up: " + c.mesh.bbox.max[2]);
  } finally { delete globalThis.__bendCap; }
});

test("kernel: a saved bend with u -1e12 is a friendly body error at once, not an hours-long build", () => {
  for (const bad of [{ u: -1e12 }, { u: "constructor" }, { q: "constructor" }, { angle: "90" }, { u: 2, n: 2 }]) {
    const t0 = Date.now();
    const [r] = K.buildBodies([{ id: "bad", node: { ...box(60, 20, 2), mods: [{ ...FOLD, ...bad }] } }]);
    const ms = Date.now() - t0;
    assert.ok(ms < 5000, JSON.stringify(bad) + " took " + ms + " ms");
    const skipped = r.ok && (r.notes || []).some((n) => n === "ℹskip:" + FOLD.id);
    assert.ok(!r.ok || skipped, JSON.stringify(bad) + " must not build as a bend");
    if (!r.ok) assert.match(r.error, /^Bend: this step's .+ is damaged/);
  }
});

test("kernel: exportTolerance never reads the object prototype", () => {
  const fine = K.exportTolerance(100, "fine");
  for (const level of ["constructor", "toString", "__proto__", "hasOwnProperty", undefined]) {
    const t = K.exportTolerance(100, level);
    assert.deepEqual(t, fine, String(level));
    assert.ok(Number.isFinite(t.tol) && Number.isFinite(t.ang));
  }
  assert.deepEqual(K.exportTolerance(100, "extra").ang, K.EXPORT_LEVELS.extra.ang);
});

test("kernel: faceKidsOf frees the parts already made when a later child throws", () => {
  const node = { t: "group", multi: true, mods: [], children: [
    { node: box(10, 10, 10), m: shift(5, 0, 0), hole: false },
    { node: box(4, 4, 4), m: shift(0, 9, 0), hole: false },
    { node: { t: "mesh", asset: "missing", fullDetail: true, mods: [] }, m: null, hole: false }, // evalNode throws: "requires a CAD copy"
  ] };
  const mesh = { vertices: new Float32Array(9), triangles: new Uint32Array([0, 1, 2]), faceGroups: [[0, 3]], bbox: { min: [0, 0, 0], max: [1, 1, 1] } };
  globalThis.__faceKidsParts = [];
  try {
    assert.throws(() => K._test.faceKidsOf(node, mesh), /CAD copy/);
    assert.equal(globalThis.__faceKidsParts.length, 2, "both good parts were made before the throw");
    for (const sh of globalThis.__faceKidsParts) assert.throws(() => sh.wrapped, /deleted/, "the part's shape was freed");
  } finally { delete globalThis.__faceKidsParts; }
});

test("kernel: a group of more than 32767 parts gets no faceKids (one colour) instead of wrapped indexes", () => {
  const children = Array.from({ length: 32768 }, () => ({ node: box(1, 1, 1), m: null, hole: true }));
  const mesh = { vertices: new Float32Array(9), triangles: new Uint32Array([0, 1, 2]), faceGroups: [[0, 3]], bbox: { min: [0, 0, 0], max: [1, 1, 1] } };
  assert.equal(K._test.faceKidsOf({ t: "group", multi: true, children, mods: [] }, mesh), undefined);
  const few = K._test.faceKidsOf({ t: "group", multi: true, children: children.slice(0, 3), mods: [] }, mesh);
  assert.ok(few instanceof Int16Array && few.length === 1, "a small group still gets its faceKids");
});

test("kernel: a multicolour group still gets per-part faceKids", () => {
  const node = { t: "group", multi: true, mods: [], children: [
    { node: box(10, 10, 10), m: null, hole: false },
    { node: box(10, 10, 10), m: shift(0, 0, 10), hole: false },
  ] };
  const [r] = K.buildBodies([{ id: "multi", node }]);
  assert.equal(r.ok, true, r.error);
  assert.ok(r.mesh.faceKids instanceof Int16Array);
  assert.equal(r.mesh.faceKids.length, r.mesh.faceGroups.length);
  assert.deepEqual([...new Set(r.mesh.faceKids)].sort(), [0, 1]);
});

test("kernel: an Autoform sheet is a plain mesh asset in place (keepPos), and a later bend on it builds", () => {
  // what bender.js makeAutoform stores: simplify, then meshimport packMesh into doc.assets (the same path as Lathe and Chip carving),
  // which scene.js hands to the worker (setAsset) like every imported mesh; the node is { t: "mesh", asset, keepPos: true }
  const V = new Float32Array([-15, -10, 0, 15, -10, 0, 15, 10, 0, -15, 10, 0, -15, -10, 8, 15, -10, 8, 15, 10, 8, -15, 10, 8]);
  const I = strip().I, r = K.autoformMesh([{ V, I }], { t: 1.5, gap: 0.3, margin: 5, cells: 40 });
  const sm = K.simplify({ V: r.V, I: r.I }, 9000).mesh;
  K.setAsset("autoform-sheet", "mesh", K.packMesh({ V: sm.V, I: sm.I }));
  const node = (mods) => ({ t: "mesh", asset: "autoform-sheet", keepPos: true, mods });
  const [flat] = K.buildBodies([{ id: "sheet", node: node([]) }]);
  assert.equal(flat.ok, true, flat.error);
  assert.ok(Math.abs(flat.mesh.bbox.min[0] + 21.8) < 0.01 && Math.abs(flat.mesh.bbox.min[2]) < 1e-6, "kept where it was formed, on the table");
  assert.ok(Math.abs(flat.mesh.bbox.max[2] - 9.8) < 0.01, "8 mm mold + 0.3 gap + 1.5 sheet");
  const [bent] = K.buildBodies([{ id: "sheet-bent", node: node([{ ...FOLD, angle: 30 }]) }]);
  assert.equal(bent.ok, true, bent.error);
  assert.ok(!(bent.notes || []).some((n) => n.startsWith("ℹskip:")), "the bend was made, not skipped");
  assert.ok(bent.mesh.bbox.max[2] > flat.mesh.bbox.max[2] + 3, "the moving half lifts: " + bent.mesh.bbox.max[2]);
});
