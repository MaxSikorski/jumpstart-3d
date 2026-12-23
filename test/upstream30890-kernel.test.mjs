// The geometry the JumpStart original added from 3.0.8.63 to 3.0.8.90, on the real engine (OpenCascade in Node, loaded once):
// straight-sided shells, Storage from Shape, cuts that leave pieces or slivers, Paper Honeycomb, Sketch > Shapes, Twist, text
// from font outlines, revolve axes, and the parts of the Fitted Case, Lamp, Gameboard and Trophy makers.
// Ported from his own engine checks (kshell69/77, kstore72/75, kknob74, kpieces83, kcrumbs85, khoney79, kshapes86/87, ktwist73,
// ktext71, kfit81/82, klamp88, kgame90, ktrophy72): a sample of each, with volumes, piece counts and, added here, closed meshes.
// The full lists (every font, every topper, every lamp) take minutes, so they stay in his scripts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build as bundle } from "esbuild";
import { meshReport } from "./fuzz-checks.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const tp = root + "third_party/", src = root + "src/";
const alias = { replicad: tp + "replicad/src/index.ts", "replicad/shape-functions": tp + "replicad/src/shapeFunctions/index.ts", "opentype.js": tp + "opentype.js/dist/opentype.module.js", flatbush: tp + "flatbush/index.js", flatqueue: tp + "flatqueue/index.js", "manifold-3d": tp + "manifold-3d/index.js", "replicad-opencascadejs": tp + "replicad-opencascadejs/dist/replicad_single.js", three: tp + "three/build/three.module.js" };
const out = await bundle({
  stdin: { contents: `export * as K from "./kernel.js"; export { regionsFor, resolveNode } from "./store.js"; export { FONT_DATA } from "./fonts.js"; export { default as opentype } from "opentype.js";
    export * as revolve from "./revolveaxis.js"; export * as fit from "./fitbox.js"; export * as lamp from "./lampmaker.js"; export * as board from "./gameboard.js"; export * as trophy from "./trophy.js"; export * as shapes from "./sketchshapes.js";
    export { applyTextures } from "./texture.js"; export { textContours } from "./textgeo.js"; export { registerFont, dropFont } from "./fonts.js";`, resolveDir: src },
  bundle: true, write: false, format: "esm", platform: "node", logLevel: "silent", alias,
  define: { "import.meta.url": JSON.stringify(pathToFileURL(src + "kernel.js").href) }, // Manifold's Node branch calls createRequire(import.meta.url)
});
const { K, regionsFor, resolveNode, FONT_DATA, opentype, revolve, fit, lamp, board, trophy, shapes, applyTextures, textContours, registerFont } = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const { default: opencascade } = await import(tp + "replicad-opencascadejs/dist/replicad_single.js");
await K.initKernel(opencascade, gunzipSync(readFileSync(root + "src/occt-gz.wasm")));

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], at = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const ground = { o: [0, 0, 0], x: [1, 0, 0], n: [0, 0, 1] };
const L = (a, b) => ({ t: "line", a, b });
const prim = (kind, p, mods = []) => ({ t: "prim", kind, p, mods });
const extrude = (outer, dist, plane = ground, holes = []) => ({ t: "extrude", plane, regions: [{ outer, holes }], dist, mode: "one", dist2: 5, mods: [] });
const near = (got, want, tol, what = "volume") => assert.ok(Math.abs(got - want) <= tol, `${what} ${got}, expected ${want} ± ${tol}`);
// build one node: no error, and a mesh
function mesh(node, what = "body") {
  const [r] = K.buildBodies([{ id: "b", node }]);
  assert.ok(r.ok && !r.error, `${what}: ${r.error}`);
  assert.ok(r.mesh.volume > 0, `${what} has no volume`);
  return r.mesh;
}
const tris = (m) => { const o = []; for (let i = 0; i < m.triangles.length; i += 3) o.push([0, 1, 2].map((j) => [0, 1, 2].map((c) => m.vertices[3 * m.triangles[i + j] + c]))); return o; };
// open edges with the corners rounded to 0.1 µm: quick, and only a mesh that fails it gets meshReport's slower nearest-corner search
function quickOpen(m) {
  const V = m.vertices, T = m.triangles, ids = new Map(), id = new Int32Array(V.length / 3), edges = new Map();
  for (let i = 0; i < id.length; i++) { const k = [0, 1, 2].map((c) => Math.round(V[3 * i + c] * 1e4)).join(); if (!ids.has(k)) ids.set(k, ids.size); id[i] = ids.get(k); }
  for (let i = 0; i < T.length; i += 3) {
    const t = [id[T[i]], id[T[i + 1]], id[T[i + 2]]];
    if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue;
    t.forEach((a, k) => { const b = t[(k + 1) % 3], key = a < b ? a * 0x4000000 + b : b * 0x4000000 + a; edges.set(key, (edges.get(key) || 0) + (a < b ? 1 : -1)); });
  }
  let open = 0;
  for (const n of edges.values()) if (n) open++;
  return open;
}
// the volume the drawn triangles hold
function held(m) {
  const V = m.vertices, T = m.triangles;
  let s = 0;
  for (let i = 0; i < T.length; i += 3) { const [a, b, c] = [3 * T[i], 3 * T[i + 1], 3 * T[i + 2]]; s += V[a] * (V[b + 1] * V[c + 2] - V[b + 2] * V[c + 1]) - V[a + 1] * (V[b] * V[c + 2] - V[b + 2] * V[c]) + V[a + 2] * (V[b] * V[c + 1] - V[b + 1] * V[c]); }
  return s / 6;
}
// closed (no open edge), and the drawn triangles hold the volume the engine reports
function closed(m, what = "body", tol = 0.02) {
  const open = quickOpen(m) && meshReport(tris(m)).open;
  assert.equal(open, 0, `${what}: ${open} open edges`);
  near(held(m), m.volume, m.volume * tol, `${what}: mesh volume`);
  return m;
}
const pieces = (m) => (m.pieces ? m.pieces.length : 1);
const box = (m) => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], V = m.vertices; for (let i = 0; i < V.length; i++) { lo[i % 3] = Math.min(lo[i % 3], V[i]); hi[i % 3] = Math.max(hi[i % 3], V[i]); } return { lo, hi, size: hi.map((h, k) => h - lo[k]) }; };

// a long free-form curve through n spans of a closed outline P(angle), as a traced or hand-drawn outline is stored
const curve = (P, a0, a1, n = 60) => {
  const spans = [], pt = (k) => P(a0 + ((a1 - a0) * k) / n);
  for (let k = 0; k < n; k++) { const [p0, p1, p2, p3] = [pt(k - 1), pt(k), pt(k + 1), pt(k + 2)]; spans.push([p1, [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6], p2]); }
  return { t: "bez", a: pt(0), b: pt(n), spans };
};
// a rounded outline of arcs and lines, 75 mm tall (the shape of the divider reported to him)
const pebble = extrude([{ t: "arc", a: [-40, 0], b: [40, 0], m: [0, -42] }, L([40, 0], [40, 18]), { t: "arc", a: [40, 18], b: [14, 30], m: [24, 20] }, { t: "arc", a: [14, 30], b: [-40, 0], m: [-30, 36] }], 75);

test("shell of plain shapes keeps the exact wall volumes", () => {
  const block = { w: 40, d: 30, h: 20, r: 0, c: 0 };
  for (const [name, node, want] of [
    ["hollow box", prim("box", block, [{ t: "shell", th: 2, faces: [] }]), 40 * 30 * 20 - 36 * 26 * 16],
    ["box with an open top", prim("box", block, [{ t: "shell", th: 2, faces: [{ c: [0, 0, 20] }] }]), 40 * 30 * 20 - 36 * 26 * 18],
    ["cylinder with an open top", prim("cylinder", { w: 30, d: 30, h: 40 }, [{ t: "shell", th: 2, faces: [{ c: [0, 0, 40] }] }]), Math.PI * (56 * 40 + 169 * 2)],
    ["hollow ball", prim("sphere", { w: 30, d: 30, h: 30 }, [{ t: "shell", th: 2, faces: [] }]), 4 / 3 * Math.PI * (15 ** 3 - 13 ** 3)],
  ]) near(closed(mesh(node, name), name).volume, want, want * 0.005, name);
});

test("shell of a free-form outline: a clean wall of the right thickness, not steps", () => {
  const R = (a) => 50 + 9 * Math.sin(5 * a), P = (a) => [R(a) * Math.cos(a), R(a) * Math.sin(a)];
  let per = 0, area = 0;
  for (let i = 0; i < 4000; i++) { const a = P(2 * Math.PI * i / 4000), b = P(2 * Math.PI * (i + 1) / 4000); per += Math.hypot(b[0] - a[0], b[1] - a[1]); area += (a[0] * b[1] - b[0] * a[1]) / 2; }
  const H = 60, t = 2, side = { o: [0, 0, 0], x: [0, 1, 0], n: [1, 0, 0] };
  for (const [name, plane, faces, dir, want] of [
    ["open top", ground, [{ c: [0, 0, H] }], "in", per * t * H + area * t - per * t * t],
    ["lying on its side", side, [{ c: [H, 0, 0] }], "in", per * t * H + area * t - per * t * t],
  ]) {
    const node = extrude([curve(P, 0, Math.PI, 30), curve(P, Math.PI, 2 * Math.PI, 30)], H, plane), up = plane === side ? 0 : 2;
    node.mods = [{ id: "s", t: "shell", th: t, dir, faces, g: 90 }];
    const m = closed(mesh(node, name), name);
    near(m.volume, want, want * 0.04, name);
    // every triangle is level or upright: a stepped or grid wall has slanted ones
    const slanted = tris(m).filter(([a, b, c]) => {
      const u = b.map((q, k) => q - a[k]), w = c.map((q, k) => q - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n), k = Math.abs(n[up] / l);
      return l > 1e-9 && k > 0.02 && k < 0.98;
    });
    assert.equal(slanted.length, 0, name + ": slanted triangles");
    const joins = m.edgeGroups.filter((g, i) => g[1] && Math.abs(m.edgeInfo[i].a[up] - m.edgeInfo[i].b[up]) > 1);
    assert.equal(joins.length, 0, name + ": lines drawn up the smooth side");
  }
});

// every part of a storage set: its name, volume and mesh
function storage(source, p) {
  const info = K.storageInfo({ src: source, p });
  return { info, parts: info.parts.map((q, i) => ({ ...q, mesh: closed(mesh({ t: "storage", src: source, p, idx: i, mods: [] }, q.name), q.name) })) };
}
const named = (parts, re) => parts.filter((q) => re.test(q.name));

test("Storage from Shape: a case with drawers and stacked bins, one exact solid each, smaller together than the shape", () => {
  const whole = mesh(pebble).volume;
  for (const style of ["drawers", "bins"]) {
    const { info, parts } = storage(pebble, { style, n: 3, wall: 2.4, floor: 2, clear: 0.3, lip: 5, lid: true, finger: true });
    assert.equal(info.how, "exact", style);
    assert.ok(named(parts, style === "drawers" ? /^Drawer/ : /^Bin/).length >= 2, `${style}: ${parts.map((q) => q.name)}`);
    assert.deepEqual(parts.map((q) => q.solids), parts.map(() => 1), style);
    const sum = parts.reduce((s, q) => s + q.mesh.volume, 0);
    assert.ok(sum < whole && sum > whole * 0.1, `${style}: ${sum} of ${whole}`);
  }
});

test("Storage from Shape: drawers out of the top and the bottom slide free, and knobs sit in the middle of a ball's drawers", () => {
  for (const side of ["top", "bottom"]) {
    const { info, parts } = storage(prim("box", { w: 120, d: 90, h: 60 }), { style: "drawers", n: 3, side, pull: "knob" });
    assert.equal(info.how, "exact");
    assert.match(info.info, new RegExp(side));
    const drawers = named(parts, /^Drawer/), shell = named(parts, /^Case$/)[0].mesh;
    assert.ok(drawers.length >= 2, parts.map((q) => q.name).join());
    for (const d of drawers) {
      const b = box(d.mesh), mid = (b.lo[2] + b.hi[2]) / 2;
      const inTheWay = tris(shell).filter((t) => {
        const c = [0, 1, 2].map((k) => (t[0][k] + t[1][k] + t[2][k]) / 3);
        return c[0] > b.lo[0] + 3 && c[0] < b.hi[0] - 3 && c[1] > b.lo[1] + 3 && c[1] < b.hi[1] - 3 && (side === "top" ? c[2] > mid : c[2] < mid);
      });
      assert.equal(inTheWay.length, 0, `${d.name} cannot leave through the ${side}`);
    }
  }
  const { parts } = storage(prim("sphere", { w: 160, d: 160, h: 160 }), { style: "drawers", n: 2, pull: "knobOff" });
  const drawers = named(parts, /^Drawer/), knobs = named(parts, /^Knob/);
  assert.equal(drawers.length, 2);
  assert.equal(knobs.length, 2);
  for (const k of knobs) { const b = box(k.mesh); near((b.lo[0] + b.hi[0]) / 2, 0, 1.5, k.name + " middle"); }
});

const block = (...mods) => prim("box", { w: 60, d: 40, h: 20 }, mods);
const cut = (id, outer, z, dist, holes = []) => ({ id, seq: 2, t: "bool", op: "cut", tool: extrude(outer, dist, { ...ground, o: [0, 0, z] }, holes), m: I });
const ring = (r, cx = 0, n = 96) => { const P = Array.from({ length: n }, (_, i) => [cx + r * Math.cos(2 * Math.PI * i / n), r * Math.sin(2 * Math.PI * i / n)]); return P.map((p, i) => L(p, P[(i + 1) % n])); };
const rect = (x0, y0, x1, y1) => [L([x0, y0], [x1, y0]), L([x1, y0], [x1, y1]), L([x1, y1], [x0, y1]), L([x0, y1], [x0, y0])];

test("a cut right through reports its pieces, and a piece step keeps the one asked for", () => {
  const through = cut("ring", ring(12), 20, -21, [ring(8)]), disc = Math.PI * 64 * 20, rest = 60 * 40 * 20 - Math.PI * 144 * 20;
  const m = closed(mesh(block(through))), found = [...(m.pieces || [])].sort((a, b) => b.v - a.v);
  assert.equal(found.length, 2);
  near(found[0].v, rest, rest * 0.01);
  near(found[1].v, disc, disc * 0.01);
  assert.ok(Math.hypot(found[1].c[0], found[1].c[1]) < 0.05, "the disc's middle");
  for (const [k, want] of [[0, rest], [1, disc]]) {
    const one = closed(mesh(block(through, { id: "p", seq: 3, t: "piece", c: found[k].c, v: found[k].v })));
    assert.equal(pieces(one), 1);
    near(one.volume, want, want * 0.01);
  }
});

test("the slivers cuts leave are dropped, and a small part that is really there is not", () => {
  const fresh = (...a) => ({ ...cut(...a), g: 90 }); // as the dialogs write a new cut; one without the mark keeps its slivers (port30890-same-shape.test.mjs)
  // one cut stopping 0.05 mm short of the side, and two cuts 0.05 mm apart (made in one go)
  for (const mods of [[fresh("a", rect(-29.95, -30, 10, 30), -1, 22)], [fresh("a", rect(-20, -30, 10, 30), -1, 22), fresh("b", rect(-31, -30, -20.05, 30), -1, 22)]]) {
    const m = closed(mesh(block(...mods)));
    assert.equal(pieces(m), 1);
    near(m.volume, 20 * 40 * 20, 1);
  }
  const peg = closed(mesh(block(fresh("peg", ring(3.5, 20), 20, -21, [ring(2.5, 20)]))));
  assert.equal(pieces(peg), 2);
  near(Math.min(...peg.pieces.map((p) => p.v)), Math.PI * 6.25 * 20, 3, "the 5 mm peg");
  // jumpstart-3d: thin on purpose, but as big as a part someone would print: a 1 mm wall cut loose stays
  const wall = closed(mesh(block(fresh("a", rect(-29, -30, 10, 30), -1, 22))));
  assert.equal(pieces(wall), 2);
  near(Math.min(...wall.pieces.map((p) => p.v)), 1 * 40 * 20, 1, "the 1 mm wall");
});

test("Paper Honeycomb: ball, folded paper and straight styles are one solid with most of the shape cut away", () => {
  for (const [name, source, o, lo, hi] of [
    ["ball style", prim("sphere", { w: 36, d: 36, h: 36 }), { style: "ball", cell: 9, wall: 0.8 }, 0.05, 0.4],
    ["folded paper", prim("cone", { w: 40, d: 40, h: 30 }), { style: "paper", sheets: 8, wall: 0.8 }, 0.05, 0.45],
    ["straight, turned", prim("box", { w: 80, d: 50, h: 40 }), { style: "straight", axis: "y", cell: 8, wall: 0.8, stretch: 170, spin: 30 }, 0.08, 0.4],
  ]) {
    const node = { ...source, mods: [{ id: "h", t: "honeycomb", ...o }] };
    const part = closed(mesh(node, name), name, 0.05).volume / mesh(source).volume;
    assert.ok(part > lo && part < hi, `${name}: ${(100 * part).toFixed(0)}% left`);
    assert.equal(K.countSolids(node), 1, name);
  }
});

// in the JumpStart original 3.0.8.90 this box kept two loose 0.1 mm³ bits at its corners and read as three pieces (fixed here)
test("Paper Honeycomb leaves no loose crumbs at the corners of a box", () => {
  const node = prim("box", { w: 80, d: 50, h: 40 }, [{ id: "h", t: "honeycomb", style: "straight", axis: "y", cell: 10, wall: 0.8, stretch: 170, spin: 30 }]);
  assert.deepEqual((mesh(node).pieces || []).map((p) => p.v).filter((v) => v < 1), []);
});

test("Sketch > Shapes: every outline is traced, and a spread of them extrudes to its own area, holes kept", () => {
  const all = shapes.SKETCH_SHAPES;
  assert.ok(all.length >= 200, `${all.length} shapes`);
  const area = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  const inside = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c; } return c; };
  const chosen = all.filter((s, i) => i % 9 === 0 || ["heart", "bolt", "star5", "ring", "gear", "plane"].includes(s.id));
  for (const s of chosen) {
    const loops = shapes.placeShape(s, [0, 0], 40, 0, false), pts = [];
    let k = 0;
    const ents = shapes.shapeEntities(loops, (q) => { const id = "p" + k++; pts.push({ id, x: q[0], y: q[1] }); return id; }, () => "e" + k++);
    const sketch = { id: "s", name: "S", plane: ground, pts, ents, cons: [], dims: [] };
    const rings = loops.map((l) => l.map((q) => [q[0], q[1]])), depth = (p, skip) => rings.filter((r) => r !== skip && inside(p, r)).length;
    const solid = regionsFor(sketch).filter((r) => depth(r.pt) % 2 === 1);
    const want = rings.reduce((sum, r) => sum + (depth(r[0], r) % 2 ? -1 : 1) * area(r), 0);
    const node = resolveNode({ t: "extrude", sketch: "s", profiles: solid.map((r) => ({ key: r.key, pt: r.pt })), dist: 5, mode: "one", mods: [] }, { sketches: [sketch], bodies: [], planes: [] });
    near(closed(mesh(node, s.id), s.id).volume / 5, want, want * 0.1, s.id + " area");
  }
});

test("Twist: two turns keep the volume, and a taper thins it to the exact share, both closed", () => {
  const bar = (angle, more) => closed(mesh(prim("box", { w: 16, d: 8, h: 40 }, [{ id: "t", t: "bend", kind: "twist", u: 2, n: 0, sgn: 1, angle, ...more }]), "twisted bar"));
  near(bar(720).volume, 5120, 5120 * 0.04);
  near(bar(360, { taper: 95 }).volume, 5120 * (1 - 0.95 + 0.95 ** 2 / 3), 5120 * 0.02); // each slice shrinks from 1 down to 0.05
});

// the area a font fills for a text (nonzero winding), by sampling its outlines
function inked(font, text, size, N) {
  const path = font.getPath(text, 0, 0, size), polys = [];
  let cur = null;
  const bend = (c) => { const a = cur.at(-1), p1 = [c.x1, c.y1], p2 = c.type === "C" ? [c.x2, c.y2] : null, b = [c.x, c.y]; for (let i = 1; i <= 16; i++) { const t = i / 16, u = 1 - t; cur.push([0, 1].map((k) => p2 ? u * u * u * a[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * b[k] : u * u * a[k] + 2 * u * t * p1[k] + t * t * b[k])); } };
  for (const c of path.commands) { if (c.type === "M") polys.push(cur = [[c.x, c.y]]); else if (c.type === "L") cur.push([c.x, c.y]); else if (c.type !== "Z") bend(c); }
  const b = path.getBoundingBox(), dx = (b.x2 - b.x1) / N, dy = (b.y2 - b.y1) / N;
  let hit = 0;
  for (let j = 0; j < N; j++) {
    const y = b.y1 + (j + 0.5) * dy, cross = []; // the outline's crossings of this row, left to right
    for (const P of polys) P.forEach((p, i) => { const q = P[(i + 1) % P.length]; if ((p[1] <= y) !== (q[1] <= y)) cross.push([p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]), q[1] > p[1] ? 1 : -1]); });
    cross.sort((p, q) => p[0] - q[0]);
    let w = 0;
    cross.forEach(([x, d], i) => { if (i && w) hit += (x - cross[i - 1][0]) / dx; w += d; });
  }
  return hit * dx * dy;
}

const moreFonts = readFileSync(src + "fonts_more.js", "utf8");
const bytes = (k) => new Uint8Array(Buffer.from(FONT_DATA[k] || new RegExp(`^ {2}${k}: "([A-Za-z0-9+/=]+)"`, "m").exec(moreFonts)[1], "base64"));

test("text: old and new fonts, joined scripts and overlapping letters extrude to the area the font draws", () => {
  const sample = ["sans", "serif", "mono", "pacifico", "montserrat", "poppins", "vt323", "bevan", "grenze"];
  for (const k of sample) K.setAsset("font:" + k, "font", bytes(k));
  return K.fontsReady().then(() => {
    for (const k of sample) {
      const b = bytes(k), font = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
      const size = 10 * font.unitsPerEm / (font.tables.os2?.sCapHeight || font.unitsPerEm * 0.7);
      const text = "Rxo8", want = inked(font, text, size, 600);
      near(closed(mesh(prim("text", { text, size: 10, font: k, h: 1 }), k), k).volume, want, want * 0.03, k);
    }
  });
});

// the x of Rubik Bubbles, one of the new fonts: the volume is right, but 348 edges of its mesh do not pair up (faces that overlap or
// point the wrong way), so its STL is not watertight
test("text: the x of Rubik Bubbles is a closed solid", () => {
  K.setAsset("font:rubikbubbles", "font", bytes("rubikbubbles"));
  return K.fontsReady().then(() => { closed(mesh(prim("text", { text: "x", size: 10, font: "rubikbubbles", h: 1 }))); });
});

test("Revolve: the axis stays in the sketch's plane, through the middle, either side with a gap, at an angle or along an edge", () => {
  const plane = { o: [0, 0, 10], x: [1, 0, 0], n: [0, 0, 1] }, corners = [[10, 0], [20, 0], [20, 30], [10, 30]];
  for (const [name, spec, across, want] of [
    ["Y", { axis: "Y" }, 40, Math.PI * 300 * 30],
    ["side 1", { axis: "Y", axisAt: "side1" }, 20, Math.PI * 100 * 30],
    ["side 2", { axis: "Y", axisAt: "side2" }, 20, Math.PI * 100 * 30],
    ["side 1 with a 5 mm gap", { axis: "Y", axisAt: "side1", axisGap: 5 }, 30, Math.PI * 200 * 30],
    ["90 degrees", { axis: "A", axisAngle: 90 }, 40, Math.PI * 300 * 30],
    ["a body's edge off the plane", { axis: "E", axisEdge: { a: [3, 0, -50], b: [3, 10, -50] } }, 34, Math.PI * (17 * 17 - 7 * 7) * 30],
  ]) {
    const axis = revolve.revolveAxis(plane, spec, corners);
    near(axis.o[2], 10, 1e-9, name + " axis height");
    near(revolve.revolveSize(plane, axis, corners).dia, across, 1e-6, name + " read-out");
    const m = closed(mesh({ t: "revolve", plane, regions: [{ outer: rect(10, 0, 20, 30), holes: [] }], axisWorld: axis, angle: 360, mods: [] }, name), name);
    near(box(m).size[0], across, 0.3, name + " across");
    near(m.volume, want, want * 0.01, name);
  }
  assert.equal(revolve.revolveAxis(plane, { axis: "Z" }, corners), null, "an axis straight out of the plane");
});

// closed solids for every part of a maker
const parts = (list, what) => list.map((p) => closed(mesh(p.node, `${what}: ${p.name}`), `${what}: ${p.name}`));
// how much two placed bodies overlap
function overlap(a, ma, b, mb) {
  const v = (...kids) => mesh({ t: "group", children: kids.map(([node, m]) => ({ node, m, hole: false })), mods: [] }).volume;
  return v([a, ma]) + v([b, mb]) - v([a, ma], [b, mb]);
}

test("Fitted Case: pockets of the right size, a closed hinged lid clear of the case, batteries that fit their cradles, lid artwork", () => {
  const empty = fit.fitCase([], { auto: false, w: 160, d: 100, h: 20, cols: 5, rows: 3, lid: "hinge", lidShow: "closed", art: "shape", artShape: "heart" });
  assert.equal(empty.parts.length, 3, "case, lid and pin");
  const [tray] = parts(empty.parts, "empty case");
  near(box(tray).size[0], 160, 0.1);
  assert.ok(tray.volume < 160 * 100 * 20 * 0.4, "fifteen compartments were cut");
  assert.ok(overlap(empty.parts[0].node, I, empty.parts[1].node, at(0, 0, empty.parts[1].z)) < 1, "the closed lid cuts into the case");

  const cells = fit.itemShadows([0, 1].map((k) => ({ id: `tpl:aa:${k}`, name: "aa", tpl: "aa", ...fit.templateMesh("aa") })));
  const [flat, cradle] = [false, true].map((c) => fit.fitCase(cells, { cradle: c, depthPct: 60, fingers: "none" }));
  const [f, c] = [flat, cradle].map((r) => parts(r.parts, "battery case")[0].volume);
  assert.ok(c > f + 500, `the cradle holds the battery from below (${f} to ${c})`);
  for (const p of cradle.places) assert.ok(overlap(cradle.parts[0].node, I, fit.templateNode(p.tpl), at(p.shift[0], p.shift[1], p.floorZ)) < 2, p.id + " touches its cradle");

  const lid = (o) => parts(fit.fitCase([], { auto: false, w: 80, d: 60, h: 20, lid: "magnets", ...o }).parts, "lid")[1].volume, plain = lid({ art: "none" });
  const words = lid({ art: "text", artText: "HI", artMode: "engrave" });
  assert.ok(words < plain - 5 && words > plain * 0.9, `engraved ${plain} to ${words}`);
  const square = (r) => [[-r, -r], [r, -r], [r, r], [-r, r]], added = (36 * 36 - 14.4 * 14.4) * 0.8;
  near(lid({ art: "picture", artMode: "raise", artRings: [square(0.5), square(0.2).reverse()] }) - plain, added, added * 0.03, "raised picture");
});

test("Lamp Maker: every part of a table lamp is one piece with its threads, and a bigger print offset loosens them", () => {
  const style = (name) => lamp.applyStyle({ ...lamp.LAMP_DEFAULTS }, name), o = style("table"), table = lamp.lampParts(o);
  assert.ok(table.parts.length > 2);
  let threaded = 0;
  for (const p of table.parts) {
    const m = mesh(p.node, p.name);
    if (p.key === "stem1") threaded = m.volume;
    if (p.key !== "screw") assert.equal(pieces(m), 1, p.name); // the screws are one body of several
  }
  const part = (key, more) => lamp.lampParts({ ...o, ...more }).parts.find((p) => p.key === key), vol = (more) => mesh(part("stem1", more).node).volume;
  const threads = (key) => part(key).node.mods.filter((m) => m.t === "thread").length;
  assert.deepEqual([threads("stem1"), threads("holder")], [2, 3]);
  const [smooth, loose] = [vol({ joint: "push" }), vol({ offset: 0.4 })];
  assert.ok(Math.abs(smooth - threaded) > 50, `threads cut: ${smooth} to ${threaded}`);
  assert.ok(loose < threaded - 5, `offset: ${threaded} to ${loose}`);
  const pendant = lamp.lampParts(style("pendant"));
  assert.ok(pendant.light.d[2] < -0.99, "a pendant shines down");
});

test("Gameboard Maker: tiles, levels, peg holes, words and a fold change the parts they should", () => {
  const o = board.applyTemplate({ ...board.BOARD_DEFAULTS }, "grid"), made = (more) => board.boardParts({ ...o, ...more }).parts;
  const plain = made(), has = (list, key) => list.some((p) => p.key === key), base = (more) => closed(mesh(made(more).find((p) => p.key === "base0").node)).volume;
  for (const p of plain) mesh(p.node, p.name);
  assert.ok(has(made({ colors: { 0: "purple" } }), "tiles0-purple") && !has(plain, "tiles0-purple"));
  assert.ok(has(made({ texts: { 0: "GO" } }), "words0"));
  const v = base();
  assert.ok(base({ levels: { 5: 2 } }) > v + 100, "a raised tile adds a level");
  assert.ok(base({ pegs: { 3: true } }) < v - 5, "a peg hole goes into the board");
  const folded = made({ fold: "two", thick: 8 }), panels = folded.filter((p) => p.key.startsWith("base"));
  assert.equal(panels.length, 2);
  assert.ok(folded.some((p) => p.key.startsWith("pin")));
  const both = panels.reduce((s, p) => s + closed(mesh(p.node, p.name), p.name).volume, 0), whole = base({ thick: 8 });
  assert.ok(both < whole - 50 && both > whole * 0.97, `two panels ${both} of ${whole}`);
});

test("Trophy Maker: toppers, bases and risers each print in one piece, and words wrap round a round base", () => {
  const o = { topper: "star", base: "block", riser: "column", finish: "gold", metalColor: "#2b7bb9", baseColor: "#2a2a2e", textColor: "#f4f4f0", baseW: 80, baseH: 22, riserH: 45, topperS: 55, line1: "", line2: "", line3: "", font: "sans", textStyle: "raised", led: "none", motion: "fixed" };
  const { toppers, bases, risers } = trophy.TROPHY_IDS;
  assert.ok(toppers.length + bases.length + risers.length > 100);
  const every = (list, n) => list.filter((_, i) => i % n === 0), bodies = (more) => trophy.buildTrophy({ ...o, ...more }).bodies;
  const solids = (b) => K.countSolids(b.node || { t: "group", multi: true, connect: !!b.connect, children: b.kids, mods: b.mods || [] });
  for (const id of new Set([...every(toppers, 25), "basketball"])) assert.equal(solids(bodies({ topper: id }).find((b) => b.name !== "Trophy base" && b.name !== "Riser")), 1, "topper " + id);
  for (const id of every(bases, 6)) assert.equal(solids(bodies({ base: id })[0]), 1, "base " + id);
  for (const id of every(risers.filter((r) => r !== "none"), 5)) assert.equal(solids(bodies({ riser: id }).find((b) => b.name === "Riser")), 1, "riser " + id);
  mesh(bodies({ base: "puck", line1: "CHAMPS" }).find((b) => b.name === "Words").node, "words round the puck");
});

// ---- jumpstart-3d: the bugs the reviews of the port found (steps with the mark g: 90; the same steps without it: port30890-same-shape.test.mjs)
const through = (d, x = 0, y = 0, h = 40) => ({ t: "bool", op: "cut", g: 90, tool: prim("cylinder", { w: d, d, h }), m: at(x, y, -10) });
const solidBox = (w, d, h, mods = []) => prim("box", { w, d, h, r: 0, c: 0 }, mods);
const shellOf = (dir, open, holes) => {
  const area = holes.reduce((a, [d]) => a + (Math.PI * d * d) / 4, 0), mid = (k) => -holes.reduce((a, h) => a + (h[k] || 0) * (Math.PI * h[0] * h[0]) / 4, 0) / (1200 - area);
  return solidBox(40, 30, 20, [...holes.map((h) => through(...h)), { t: "shell", g: 90, th: 2, dir, faces: open ? [{ c: [mid(1), mid(2), 20] }] : [] }]);
};

test("a new shell of a box with round holes: one closed solid, with a wall round every hole", () => {
  const centre = [[6]], big = [[16]], off = [[8, 3, 9]], four = [[5, 12, 8], [5, -12, 8], [5, 12, -8], [5, -12, -8]];
  // inside: exact (the box less the inside, plus a tube round each hole). The others as on main before the port
  for (const [name, holes, dir, open, want] of [
    ["6 mm hole, open", centre, "in", 1, 8000.23], ["6 mm hole, closed", centre, "in", 0, 9715.15], ["16 mm hole, open", big, "in", 1, 8785.63], ["16 mm hole, closed", big, "in", 0, 10029.31],
    ["hole off centre, open", off, "in", 1, 7959.42], ["four holes, closed", four, "in", 0, 11524.71],
    ["centred wall, 6 mm hole, open", centre, "both", 1, 8929.79], ["centred wall, 6 mm hole, closed", centre, "both", 0, 10957.26], ["centred wall, four holes, open", four, "both", 1, 10645.07], ["centred wall, hole off centre, open", off, "both", 1, 8911.23],
    ["outside wall, 6 mm hole, closed", centre, "out", 0, 12038.97],
  ]) {
    const m = closed(mesh(shellOf(dir, open, holes), name), name), b = box(m), out = dir === "in" ? 0 : dir === "both" ? 1 : 2;
    assert.equal(m.solidCount, 1, name + ": solids");
    near(m.volume, want, want * 0.005, name);
    near(b.size[0], 40 + 2 * out, 0.05, name + ": width");
  }
});

test("a new shell of a plain box has square edges and a rim level with its open end", () => {
  const m = closed(mesh(shellOf("both", 1, [])));
  near(box(m).hi[2], 20, 1e-6, "rim");
  near(m.volume, 42 * 32 * 21 - 38 * 28 * 19 - (42 * 32 - (42 * 32 - 4 + Math.PI)) * 21, 15);
});

test("a new thread goes on the part of a bore that was picked, and on the face with the maker's radius", () => {
  const bore = (mods) => solidBox(30, 30, 40, [through(10, 0, 0, 60), { t: "bool", op: "cut", tool: solidBox(40, 40, 4), m: at(0, 0, 18) }, ...mods]);
  const thread = (more) => ({ t: "thread", face: { c: [0, 0, 9], t: "CYLINDRE", ...more.face }, pitch: 1.5, length: 0, ...(more.g ? { g: 90 } : {}) });
  const cutBy = (more) => mesh(bore([])).volume - mesh(bore([thread(more)])).volume;
  const all = cutBy({}), one = cutBy({ g: 90 });
  near(one / all, 0.5, 0.02, "share of the thread");
  near(cutBy({ face: { r: 5 } }), one, 0.01, "a maker's thread");
});

test("the same new cuts give the same solid cold and from the cache, and leave real offcuts alone", () => {
  const slab = (x0, x1) => ({ t: "bool", op: "cut", g: 90, tool: solidBox(x1 - x0, 20, 20), m: at((x0 + x1) / 2, 0, -5) });
  for (const [name, mods, want, solids] of [
    ["a film, then most of the rest", [slab(-49.95, 10), slab(10, 46.05)], 395, 1],
    ["two films", [slab(-49.95, 10), slab(20, 49.95)], 1000, 1],
    ["two real offcuts", [slab(-30, -28), slab(28, 30)], 9600, 3],
  ]) {
    const node = solidBox(100, 10, 10, mods);
    K.clearCache();
    const cold = mesh(node, name);
    K.clearCache(); mesh({ ...node, mods: mods.slice(0, 1) });
    const warm = mesh(node, name);
    for (const m of [cold, warm]) { near(m.volume, want, 0.01, name); assert.equal(m.solidCount, solids, name); }
  }
});

test("Paper Honeycomb keeps a small solid that was there before", () => {
  const cube = { t: "bool", op: "join", tool: solidBox(0.5, 0.5, 0.5), m: at(45, 0, 0) };
  const m = mesh(solidBox(80, 50, 40, [cube, { id: "h", t: "honeycomb", style: "straight", axis: "z", cell: 10, wall: 0.8, base: 1 }]));
  assert.ok(m.pieces.some((p) => Math.abs(p.v - 0.125) < 1e-3 && Math.abs(p.c[0] - 45) < 1e-3), JSON.stringify(m.pieces));
});

test("Storage from Shape of a box with round holes: sound bins and drawers", () => {
  for (const holes of [[[10]], [[10, 22, 8]], [[8, 30, 20], [8, -30, 20], [8, 30, -20], [8, -30, -20]]]) for (const style of ["bins", "drawers"]) {
    const source = solidBox(80, 60, 90, holes.map(([d, x, y]) => through(d, x, y, 140)));
    const { info, parts } = storage(source, { style, n: 3 });
    assert.equal(info.how, "exact");
    assert.deepEqual(parts.map((q) => q.mesh.solidCount), parts.map(() => 1), style);
    assert.ok(parts.reduce((s, q) => s + q.mesh.volume, 0) < mesh(source).volume);
  }
});

test("a dropped font is forgotten, text and all, and one that arrives late is used", async () => {
  const node = prim("text", { text: "ab", size: 10, font: "u_test", h: 2 }), volume = () => mesh(node).volume, sans = mesh(prim("text", { text: "ab", size: 10, font: "sans", h: 2 })).volume;
  near(volume(), sans, 1e-6, "not here yet: Rounded sans");
  K.setAsset("font:u_test", "font", bytes("pacifico")); await K.fontsReady();
  const own = volume();
  assert.ok(Math.abs(own - sans) > 5, "its own letters once it is here");
  K.dropAsset("font:u_test"); await K.fontsReady();
  near(volume(), sans, 1e-6, "dropped");
  K.setAsset("font:u_test", "font", bytes("pacifico")); K.dropAsset("font:u_test"); await K.fontsReady(); // dropped before it was read
  near(volume(), sans, 1e-6, "dropped at once");
  K.setAsset("font:u_test", "font", bytes("lobster")); K.dropAsset("font:u_test"); K.setAsset("font:u_test", "font", bytes("pacifico")); await K.fontsReady();
  near(volume(), own, 1e-6, "sent again");
  K.dropAsset("font:sans"); near(mesh(prim("text", { text: "ab", size: 10, font: "sans", h: 2 })).volume, sans, 1e-6, "a built-in font stays");
  K.dropAsset("font:u_test");
});

test("text size: a new font's capitals are as tall as asked, in the sketch too; the fonts in saved designs keep their size", async () => {
  for (const [font, want] of [["courgette", 10], ["cookie", 10], ["boogaloo", 10], ["bevan", 10], ["rye", 42.7], ["typewriter", 19.8], ["sans", 10]]) {
    if (font !== "sans") { K.setAsset("font:" + font, "font", bytes(font)); registerFont(font, bytes(font)); }
    await K.fontsReady();
    near(box(mesh(prim("text", { text: "H", size: 10, font, h: 1 }))).size[1], want, want * 0.06, font); // (cookie's H goes a little below the line)
    const ys = textContours({ str: "H", size: 10, font }).flat().map((p) => p[1]);
    near(Math.max(...ys) - Math.min(...ys), want, want * 0.06, font + " in a sketch");
  }
});

test("text: letters whose outline touches itself are sound solids, and a cut with one takes out its volume", async () => {
  for (const [font, letters] of [["vt323", "agpq4&"], ["sigmar", "Xbh$"], ["butcherman", "CDS="], ["wallpoet", "@"]]) {
    K.setAsset("font:" + font, "font", bytes(font)); await K.fontsReady();
    for (const ch of letters) {
      const node = prim("text", { text: ch, size: 10, font, h: 3 }), sh = K.evalNode(node);
      assert.ok(K._test.validSolid(sh), `${font} ${ch}`);
      sh.delete();
      const v = mesh(node).volume, left = closed(mesh(solidBox(40, 40, 3, [{ t: "bool", op: "cut", tool: node, m: at(0, 0, 0) }]), ch), ch).volume;
      near(4800 - left, v, 0.05, `cut with ${font} ${ch}`);
    }
  }
});

test("textures: a split face is textured on its own, two textures side by side both stay, and only a new one spreads over a smooth side", () => {
  const top = (x, more) => ({ tex: "dots", size: 4, depth: 1, faces: [{ c: [x, 0, 10], n: [0, 0, 1], t: "PLANE" }], ...more });
  const split = mesh(solidBox(20, 20, 10, [{ t: "splitface", faces: [{ c: [0, 0, 10], n: [0, 0, 1], t: "PLANE" }], plane: { o: [0, 0, 0], n: [1, 0, 0] } }]));
  const high = (out, side) => { let k = 0; const V = out.vertices; for (let i = 0; i < V.length; i += 3) if (V[i + 2] > 10.2 && V[i] * side > 0.5) k++; return k; };
  for (const g of [{}, { g: 90 }]) {
    const one = applyTextures(split, [top(-5, g)]);
    assert.ok(high(one, -1) > 50 && high(one, 1) === 0, `one half: ${high(one, -1)}, ${high(one, 1)}`);
    const two = applyTextures(split, [top(-5, g), top(5, { ...g, tex: "ribs", depth: 2 })]);
    assert.equal(two.texInfo.faces, 2);
    assert.ok(high(two, -1) > 50 && high(two, 1) > 50);
  }
  // a round side drawn as two arcs is one side: a new texture covers both, one saved before only the face picked
  const drum = mesh(extrude([{ t: "arc", a: [10, 0], b: [-10, 0], m: [0, 10] }, { t: "arc", a: [-10, 0], b: [10, 0], m: [0, -10] }], 12));
  const sides = drum.faceInfo.filter((f) => f.t === "CYLINDRE");
  const pick = (g) => applyTextures(drum, [{ tex: "dots", size: 4, depth: 1, faces: [{ c: sides[0].c, t: "CYLINDRE" }], ...g }]).texInfo.surfaceFaces;
  assert.deepEqual([pick({}), pick({ g: 90 })], [1, 2]);
});
