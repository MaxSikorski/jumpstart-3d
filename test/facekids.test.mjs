// jumpstart-3d: a multicolour group's faceKids (which part each face came from, the JumpStart original 3.0.8.5) on the real kernel
// (OpenCascade in node): a group Beginner has resized (a trailing scale step) keeps its part colours, and a multicolour group the
// kernel cannot colour by part says so (mesh.noMulticolor) instead of drawing one colour behind a ticked Multicolor box.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../", import.meta.url));
const thirdParty = root + "third_party/";
const alias = { replicad: thirdParty + "replicad/src/index.ts", "replicad/shape-functions": thirdParty + "replicad/src/shapeFunctions/index.ts", "opentype.js": thirdParty + "opentype.js/dist/opentype.module.js", flatbush: thirdParty + "flatbush/index.js", flatqueue: thirdParty + "flatqueue/index.js", three: thirdParty + "three/build/three.module.js" };
const out = await build({ stdin: { contents: 'export { initKernel, buildBodies, setAsset } from "./src/kernel.js"; export { packMesh } from "./src/meshimport.js"; export { startManifold, manifoldReady } from "./src/meshbool.js";', resolveDir: root },
  bundle: true, write: false, format: "esm", platform: "node", logLevel: "silent", alias,
  define: { "import.meta.url": JSON.stringify(pathToFileURL(root + "src/kernel.js").href) } }); // Manifold's Node branch calls createRequire(import.meta.url) (as test/meshbool.test.mjs)
const K = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const { default: opencascade } = await import(thirdParty + "replicad-opencascadejs/dist/replicad_single.js");
await K.initKernel(opencascade, gunzipSync(readFileSync(root + "src/occt-gz.wasm")));
await K.startManifold(); await K.manifoldReady(); // worker.js does this on the first mesh asset

const box = (w, d, h) => ({ t: "prim", kind: "box", p: { w, d, h }, mods: [] });
const shift = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
// a two-part kit: a 10 mm cube and a 4 mm cube beside it (apart, so the boxes never overlap and each face has one part)
const kit = (mods) => ({ t: "group", multi: true, mods, children: [
  { node: box(10, 10, 10), m: null, hole: false },
  { node: box(4, 4, 4), m: shift(20, 0, 0), hole: false },
] });
// what Beginner's resize writes (beginner.js: a trailing scale step, k per axis, o the offset)
const scale = (k, o, id = "s1") => ({ id, seq: 9, t: "scale", k, o });
const kidsOf = (node) => {
  const [r] = K.buildBodies([{ id: "kit", node }]);
  assert.equal(r.ok, true, r.error);
  return r.mesh;
};
const partsSeen = (mesh) => [...new Set(mesh.faceKids)].sort((a, b) => a - b);

test("faceKids: a two-part kit, not resized, gives every face its part", () => {
  const mesh = kidsOf(kit([]));
  assert.ok(mesh.faceKids instanceof Int16Array);
  assert.deepEqual(partsSeen(mesh), [0, 1]);
});

for (const [name, mods] of [
  ["twice the size", [scale([2, 2, 2], [0, 0, 0])]],
  ["stretched, and moved by the resize", [scale([2, 1, 3], [7, -5, 2])]],
  ["shrunk about its middle", [scale([0.5, 0.5, 0.5], [6, 0, 2.5])]],
  ["two resizes in a row", [scale([2, 2, 2], [1, 1, 0], "s1"), scale([1.5, 1, 1], [-3, 0, 0], "s2")]],
]) {
  test(`faceKids: a resized kit (${name}) keeps its part colours`, () => {
    const mesh = kidsOf(kit(mods));
    assert.ok(mesh.faceKids instanceof Int16Array, "the build has faceKids");
    assert.equal(mesh.faceKids.length, mesh.faceGroups.length);
    assert.deepEqual(partsSeen(mesh), [0, 1], "both parts' faces are found, none left at -1: " + [...mesh.faceKids]);
    assert.equal(mesh.noMulticolor, undefined);
  });
}

test("faceKids: a multicolour group with an imported mesh part (built on Manifold) says it cannot show its parts' colours", () => {
  // a 6 mm closed cube as an imported mesh asset
  const V = new Float32Array([0, 0, 0, 6, 0, 0, 6, 6, 0, 0, 6, 0, 0, 0, 6, 6, 0, 6, 6, 6, 6, 0, 6, 6]);
  const I = new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  K.setAsset("facekids-cube", "mesh", K.packMesh({ V, I }));
  const node = { t: "group", multi: true, mods: [], children: [
    { node: box(10, 10, 10), m: null, hole: false },
    { node: { t: "mesh", asset: "facekids-cube", mods: [] }, m: shift(20, 0, 0), hole: false },
  ] };
  const [r] = K.buildBodies([{ id: "mixed", node }]);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.mesh.meshEngine, "manifold", "the group with a mesh part builds on Manifold");
  assert.equal(r.mesh.faceKids, undefined, "Manifold's route has no per-part faces");
  assert.equal(r.mesh.noMulticolor, true, "the build says the group cannot show its parts' colours");
  // the same group with Multicolor off says so too, so Beginner can hide the box before it is ticked
  const [plain] = K.buildBodies([{ id: "mixed-plain", node: { ...node, multi: false } }]);
  assert.equal(plain.ok, true, plain.error);
  assert.equal(plain.mesh.noMulticolor, true);
  // a CAD-only group on OpenCascade with Multicolor off carries no flag (it can be ticked), nor does a plain box
  for (const n of [kit([]), { ...kit([]), multi: false }, box(5, 5, 5)]) {
    const [x] = K.buildBodies([{ id: "cad", node: n }]);
    assert.equal(x.ok, true, x.error);
    assert.equal(x.mesh.noMulticolor, undefined, JSON.stringify(n).slice(0, 60));
  }
});
