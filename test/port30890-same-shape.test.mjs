// A step saved before build 45 keeps its shape. Each recipe below is written as older versions saved it: no g: 90 on the shell, thread, cut or
// revolve. Its volume, number of solids, number of faces and box were measured on main before the port of the JumpStart original 3.0.8.90 (commit
// 7e1e61b), and the merged engine must give them again: built cold, and with every earlier step already in the cache.
// What the same steps do with the mark (new steps) is tested in upstream30890-kernel.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build as bundle } from "esbuild";

const root = fileURLToPath(new URL("../", import.meta.url)), tp = root + "third_party/", src = root + "src/";
const alias = { replicad: tp + "replicad/src/index.ts", "replicad/shape-functions": tp + "replicad/src/shapeFunctions/index.ts", "opentype.js": tp + "opentype.js/dist/opentype.module.js", flatbush: tp + "flatbush/index.js", flatqueue: tp + "flatqueue/index.js", "manifold-3d": tp + "manifold-3d/index.js" };
const out = await bundle({
  entryPoints: [src + "kernel.js"], bundle: true, write: false, format: "esm", platform: "node", logLevel: "silent", alias,
  define: { "import.meta.url": JSON.stringify(pathToFileURL(src + "kernel.js").href) }, // Manifold's Node branch calls createRequire(import.meta.url)
});
const K = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const { default: opencascade } = await import(tp + "replicad-opencascadejs/dist/replicad_single.js");
await K.initKernel(opencascade, gunzipSync(readFileSync(src + "occt-gz.wasm")));

// ---- the recipes
const at = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const prim = (kind, p, mods = []) => ({ t: "prim", kind, p, mods });
const cut = (tool, x = 0, y = 0, z = 0) => ({ t: "bool", op: "cut", tool, m: at(x, y, z) });
const boxN = (w, d, h, mods) => prim("box", { w, d, h, r: 0, c: 0 }, mods);
const cyl = (d, h, mods) => prim("cylinder", { w: d, d, h }, mods);
const ground = { o: [0, 0, 0], x: [1, 0, 0], n: [0, 0, 1] }, front = { o: [0, 0, 0], x: [1, 0, 0], n: [0, -1, 0] };
const L = (a, b) => ({ t: "line", a, b });
const poly = (...P) => P.map((a, i) => L(a, P[(i + 1) % P.length]));
const extrude = (outer, dist, mods = [], holes = [], plane = ground) => ({ t: "extrude", plane, regions: [{ outer, holes }], dist, mode: "one", dist2: 5, mods });
const revolve = (P, angle = 360, mods = []) => ({ t: "revolve", plane: front, regions: [{ outer: poly(...P), holes: [] }], axis: { a: [0, 0], b: [0, 1] }, angle, mods });
const shell = (dir, open, extra) => ({ t: "shell", th: 2, dir, faces: open ? [{ c: open }] : [], ...extra });
const holed = (...H) => H.map(([d, x, y]) => cut(cyl(d, 40), x, y, -10));
const L6 = poly([0, 0], [40, 0], [40, 12], [15, 12], [15, 30], [0, 30]);
const slot = (mods) => boxN(30, 30, 40, [cut(cyl(10, 60), 0, 0, -10), cut(boxN(40, 40, 4), 0, 0, 18), ...mods]);
const ears = (mods) => extrude(poly([-20, 0], [20, 0], [20, 30], [12, 30], [12, 6], [-12, 6], [-12, 30], [-20, 30]), 30, [{ t: "bool", op: "cut", tool: cyl(10, 60), m: [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, -30, 18, 15, 1] }, ...mods]);
const text = (str, font, size = 10) => prim("text", { text: str, size, h: 3, font });
const RECIPES = {};
const holes = { "": [], " 6 hole": [[6, 0, 0]], " 16 hole": [[16, 0, 0]], " 8 hole off centre": [[8, 3, 9]], " 4 holes": [[5, 12, 8], [5, -12, 8], [5, 12, -8], [5, -12, -8]] };
for (const [hn, H] of Object.entries(holes)) for (const dir of ["in", "out", "both"]) for (const open of [0, 1]) {
  if (hn === " 8 hole off centre" && dir === "both" && !open) continue; // (main filled the hollow there; an older step still does)
  // the middle of the open top face is its centre of mass
  let c = [0, 0, 20]; if (open && H.length === 1) { const a = Math.PI * H[0][0] ** 2 / 4; c = [-H[0][1] * a / (1200 - a), -H[0][2] * a / (1200 - a), 20]; }
  RECIPES[`shell ${dir} ${open ? "open" : "closed"}${hn}`] = boxN(40, 30, 20, [...holed(...H), shell(dir, open && c)]);
}
RECIPES["shell exact out closed"] = boxN(40, 30, 20, [shell("out", 0, { method: "exact" })]);
RECIPES["shell exact in open 6 hole"] = boxN(40, 30, 20, [...holed([6, 0, 0]), shell("in", [0, 0, 20], { method: "exact" })]);
for (const dir of ["in", "out", "both"]) for (const open of [0, 1]) {
  RECIPES[`shell L ${dir} ${open ? "open" : "closed"}`] = extrude(L6, 25, [shell(dir, open && [15, 11, 25])]);
  RECIPES[`shell cylinder ${dir} ${open ? "open" : "closed"}`] = cyl(30, 40, [shell(dir, open && [0, 0, 40])]);
}
RECIPES["shell in ball"] = prim("sphere", { w: 30, d: 30, h: 30 }, [shell("in", 0)]);
RECIPES["shell in joined block"] = boxN(40, 30, 20, [{ t: "bool", op: "join", tool: boxN(20, 20, 20), m: at(25, 0, 0) }, shell("in", [5, 0, 20])]);
RECIPES["shell both rounded box"] = prim("box", { w: 40, d: 30, h: 20, r: 3, c: 0 }, [shell("both", 0)]);
RECIPES["revolve 0.005 bore"] = revolve([[0.005, 0], [10, 0], [10, 20], [0.005, 20]]);
RECIPES["revolve on axis"] = revolve([[0, 0], [10, 0], [10, 20], [0, 20]]);
RECIPES["revolve 0.009 half"] = revolve([[0.009, 0], [10, 0], [6, 20], [0.009, 20]], 180);
const th = (c, p = 1.5) => ({ t: "thread", face: { c, t: "CYLINDRE" }, pitch: p, length: 0 });
RECIPES["thread slotted bore"] = slot([th([0, 0, 9])]);
RECIPES["thread two ears"] = ears([th([16, 18, 15])]);
RECIPES["thread rod"] = cyl(10, 20, [th([0, 0, 10])]);
RECIPES["cut offcut film"] = boxN(40, 40, 20, [cut(boxN(10, 60, 40), 14.95, 0, -10)]);
RECIPES["cut two, films"] = boxN(100, 10, 10, [cut(boxN(80, 20, 20), -5, 0, -5), cut(boxN(10, 20, 20), 40.05, 0, -5)]);
RECIPES["cut two, offcuts"] = boxN(100, 10, 10, [cut(boxN(4, 20, 20), -20, 0, -5), cut(boxN(4, 20, 20), 20, 0, -5)]);
RECIPES["cut three pins"] = boxN(30, 30, 10, [cut(boxN(40, 5, 20), 0, -5, -5), cut(boxN(40, 5, 20), 0, 5, -5), cut(boxN(5, 40, 20), 0, 0, -5)]);
const film = (mods = []) => boxN(40, 40, 20, [cut(boxN(10, 60, 40), 14.95, 0, -10), ...mods]);
const keep = (piece, count) => ({ t: "keeppiece", piece, count });
const grp = (mods = []) => ({ t: "group", children: [{ node: film(), m: at(0, 0, 0), hole: false }, { node: boxN(4, 60, 40), m: at(-6, 0, -10), hole: true }], mods });
for (const i of [0, 1, 2]) RECIPES[`group split piece ${i}`] = grp([keep(i, 3)]);
for (const i of [0, 1]) RECIPES[`combine split piece ${i}`] = film([keep(i, 2)]);
RECIPES["group with a film"] = grp();
RECIPES["text sans"] = text("Ag8&", "sans"); RECIPES["text serif"] = text("Ag8&", "serif"); RECIPES["text mono"] = text("Ag8&", "mono");
RECIPES["offset all out, 6 hole"] = boxN(40, 30, 20, [...holed([6, 0, 0]), { t: "offset", all: true, d: 1.5, faces: [] }]);
RECIPES["offset all in, joined block"] = boxN(40, 30, 20, [{ t: "bool", op: "join", tool: boxN(20, 20, 20), m: at(25, 0, 0) }, { t: "offset", all: true, d: -2, faces: [] }]);
RECIPES["raised text on a cone"] = prim("cone", { w: 40, d: 40, h: 40 }, [{ t: "emboss", kind: "other", mode: "emboss", str: "HI", font: "sans", size: 6, depth: 1, p: [0, -10, 20], n: [0, -0.894427, 0.447214], x: [1, 0, 0] }]);

// ---- measured on main: volume, solids, faces, box
const WANT = {
  "shell in closed": [9024, 1, 12, [-20, -15, 0, 20, 15, 20]],
  "shell in open": [7152, 1, 11, [-20, -15, 0, 20, 15, 20]],
  "shell out closed": [11564.484, 1, 32, [-22, -17, -2, 22, 17, 22]],
  "shell out open": [8707.906, 1, 23, [-22, -17, -2, 22, 17, 20]],
  "shell both closed": [10334.932, 1, 32, [-21, -16, -1, 21, 16, 21]],
  "shell both open": [8206.932, 1, 39, [-21, -16, -1, 21, 16, 21]],
  "shell in closed 6 hole": [9715.15, 1, 14, [-20, -15, 0, 20, 15, 20]],
  "shell in open 6 hole": [8000.23, 1, 14, [-20, -15, 0, 20, 15, 20]],
  "shell out closed 6 hole": [12038.966, 1, 36, [-22, -17, -2, 22, 17, 22]],
  "shell out open 6 hole": [9196.474, 1, 27, [-22, -17, -2, 22, 17, 20]],
  "shell both closed 6 hole": [10957.255, 1, 36, [-21, -16, -1, 21, 16, 21]],
  "shell both open 6 hole": [8929.786, 1, 46, [-21, -16, -1, 21, 16, 21]],
  "shell in closed 16 hole": [10029.31, 1, 14, [-20, -15, 0, 20, 15, 20]],
  "shell in open 16 hole": [8785.628, 1, 14, [-20, -15, 0, 20, 15, 20]],
  "shell out closed 16 hole": [12801.845, 1, 36, [-22, -17, -2, 22, 17, 22]],
  "shell out open 16 hole": [10206.232, 1, 27, [-22, -17, -2, 22, 17, 20]],
  "shell both closed 16 hole": [11509.258, 1, 36, [-21, -16, -1, 21, 16, 21]],
  "shell both open 16 hole": [9890.196, 1, 46, [-21, -16, -1, 21, 16, 21]],
  "shell in closed 8 hole off centre": [9630.009, 1, 15, [-20, -15, 0, 20, 15, 20]],
  "shell in open 8 hole off centre": [7959.424, 1, 15, [-20, -15, 0, 20, 15, 20]],
  "shell out closed 8 hole off centre": [12241.807, 1, 36, [-22, -17, -2, 22, 17, 22]],
  "shell out open 8 hole off centre": [9423.558, 1, 27, [-22, -17, -2, 22, 17, 20]],
  "shell both open 8 hole off centre": [8911.228, 1, 9000, [-21, -16, -1, 21, 16, 20.562]],
  "shell in closed 4 holes": [11524.708, 1, 20, [-20, -15, 0, 20, 15, 20]],
  "shell in open 4 holes": [10161.646, 1, 23, [-20, -15, 0, 20, 15, 20]],
  "shell out closed 4 holes": [13019.032, 1, 48, [-22, -17, -2, 22, 17, 22]],
  "shell out open 4 holes": [10189.162, 1, 39, [-22, -17, -2, 22, 17, 20]],
  "shell both closed 4 holes": [12465.191, 1, 48, [-21, -16, -1, 21, 16, 21]],
  "shell both open 4 holes": [10645.068, 1, 67, [-21, -16, -1, 21, 16, 21]],
  "shell exact out closed": [11564.484, 1, 32, [-22, -17, -2, 22, 17, 22]],
  "shell exact in open 6 hole": [8000.23, 1, 14, [-20, -15, 0, 20, 15, 20]],
  "shell L in closed": [8525.973, 1, 17, [0, 0, 0, 40, 30, 25]],
  "shell cylinder in closed": [9160.884, 1, 6, [-15, -14.983, 0, 15, 14.983, 40]],
  "shell L in open": [7552.257, 1, 16, [0, 0, 0, 40, 30, 25]],
  "shell cylinder in open": [8099.026, 1, 5, [-15, -14.983, 0, 15, 14.983, 40]],
  "shell L out closed": [11203.566, 1, 43, [-2, -2, -2, 42, 32, 27]],
  "shell cylinder out closed": [11495.597, 1, 8, [-17, -16.981, -2, 17, 16.985, 42]],
  "shell L out open": [9492, 1, 15, [-2, -2, -2, 42, 32, 25]],
  "shell cylinder out open": [9769.037, 1, 6, [-16.981, -16.995, -2, 17, 16.995, 40]],
  "shell L both closed": [9920.053, 1, 44, [-1, -1, -1, 41, 31, 26]],
  "shell cylinder both closed": [10337.276, 1, 8, [-16, -15.995, -1, 16, 15.995, 41]],
  "shell L both open": [8691.624, 1, 57, [-1, -1, -1, 41, 31, 26]],
  "shell cylinder both open": [9105.772, 1, 9, [-16, -15.995, -1, 16, 15.995, 41]],
  "shell in ball": [4934.395, 1, 2, [-14.985, -14.985, 0, 14.985, 14.985, 30]],
  "shell in joined block": [8801.097, 1, 21, [-20, -15, 0, 35, 15, 20]],
  "shell both rounded box": [9460.908, 1, 52, [-21, -16, -1, 21, 16, 21]],
  "revolve 0.005 bore": [6283.185, 1, 3, [-9.99, -9.997, 0, 10, 9.997, 20]],
  "revolve on axis": [6283.185, 1, 3, [-9.99, -9.997, 0, 10, 9.997, 20]],
  "revolve 0.009 half": [2052.507, 1, 5, [-10, 0, 0, 10, 10, 20]],
  "thread slotted bore": [29145.992, 2, 118, [-15, -15, 0, 15, 15, 40]],
  "thread two ears": [17273.773, 1, 63, [-20, 0, 0, 20, 30, 30]],
  "thread rod": [1291.104, 1, 60, [-5, -4.997, 0, 5, 5, 20]],
  "cut offcut film": [24000, 2, 12, [-20, -20, 0, 20, 20, 20]],
  "cut two, films": [1000, 3, 18, [-50, -5, 0, 50, 5, 10]],
  "cut two, offcuts": [9200, 3, 18, [-50, -5, 0, 50, 5, 10]],
  "cut three pins": [5000, 6, 36, [-15, -15, 0, 15, 15, 10]],
  "group split piece 0": [9600, 1, 6, [-20, -20, 0, -8, 20, 20]],
  "group split piece 1": [11160, 1, 6, [-4, -20, 0, 9.95, 20, 20]],
  "group split piece 2": [40, 1, 6, [19.95, -20, 0, 20, 20, 20]],
  "combine split piece 0": [23960, 1, 6, [-20, -20, 0, 9.95, 20, 20]],
  "combine split piece 1": [40, 1, 6, [19.95, -20, 0, 20, 20, 20]],
  "group with a film": [20800, 3, 18, [-20, -20, 0, 20, 20, 20]],
  "text sans": [701.367, 4, 122, [-20.184, -7.234, 0, 20.184, 7.234, 3]],
  "text serif": [526.879, 4, 141, [-19.064, -6.764, 0, 19.064, 6.764, 3]],
  "text mono": [568.166, 4, 119, [-18.191, -6.686, 0, 18.191, 6.686, 3]],
  "offset all out, 6 hole": [32276.598, 1, 29, [-21.5, -16.5, -1.5, 21.5, 16.5, 21.5]],
  "offset all in, joined block": [18843.469, 1, 12, [-18, -13, 2, 33, 13, 18]],
  "raised text on a cone": [16792.196, 1, 21, [-20, -19.98, 0, 20, 19.98, 40]],
};

function measure(node) {
  const [r] = K.buildBodies([{ id: "b", node }]);
  assert.ok(r.ok && !r.error, r.error);
  const V = r.mesh.vertices, box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < V.length; i++) { box[i % 3] = Math.min(box[i % 3], V[i]); box[3 + (i % 3)] = Math.max(box[3 + (i % 3)], V[i]); }
  return { v: r.mesh.volume, n: r.mesh.solidCount, f: r.mesh.faceInfo.length, box };
}
function same(got, [v, n, f, box], how) {
  assert.ok(Math.abs(got.v - v) <= Math.max(0.01, v * 1e-5), `${how}: volume ${got.v}, was ${v}`);
  assert.deepEqual([got.n, got.f], [n, f], how + ": solids and faces");
  got.box.forEach((q, i) => assert.ok(Math.abs(q - box[i]) < 0.02, `${how}: box ${got.box.map((x) => x.toFixed(2))}, was ${box}`));
}

assert.deepEqual(Object.keys(RECIPES).sort(), Object.keys(WANT).sort());
for (const [name, node] of Object.entries(RECIPES)) test("saved before build 45: " + name, () => {
  K.clearCache();
  same(measure(node), WANT[name], "cold");
  if (node.mods.length < 2) return;
  K.clearCache();
  for (let i = 1; i < node.mods.length; i++) K.buildBodies([{ id: "b", node: { ...node, mods: node.mods.slice(0, i) } }]);
  same(measure(node), WANT[name], "from the cache");
});
