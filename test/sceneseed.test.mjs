// jumpstart-3d: second review of the port of the JumpStart original 3.0.8.62 (rf2-seed), src/scene.js. A body key can get another
// mesh: a project file's built shape is used for its recipe, then forgotten when another design loads, and the engine builds that
// recipe for real. The scene must then draw the engine's mesh, not keep the file's one because the key did not change, and the
// textured copy of a mesh must never be reused for another mesh with the same key.
import { test } from "node:test";
import assert from "node:assert/strict";
await import("./bridgenode.mjs"); // resolves "three" and "opentype.js" to the pinned copies in third_party, with small browser stand-ins
const THREE = await import("three");
const { SceneSync, texturedMesh } = await import("../src/scene.js");
const { KernelClient } = await import("../src/kernelClient.js");

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const mesh = (s = 10) => ({
  vertices: new Float32Array([0, 0, 0, s, 0, 0, 0, s, 0, 0, 0, s]), normals: new Float32Array(12),
  triangles: new Uint32Array([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]), lines: new Float32Array([0, 0, 0, s, 0, 0]),
  faceGroups: [[0, 12]], edgeGroups: [[0, 2]], volume: 1,
});
const box = (extra = {}) => ({ id: "b1", name: "Cube", color: "#3366cc", m: I.slice(), node: { t: "prim", kind: "box", p: { w: 20, d: 20, h: 20 }, mods: [] }, ...extra });
const design = (id, body) => ({ id, name: id, mode: "beginner", bodies: [body], sketches: [], params: [], assets: {} });

function setup(t) {
  const k = new KernelClient({}); k.ready = true; k.worker = { postMessage() {} }; k.disk = false;
  t.after(() => { clearTimeout(k.watchdog); clearTimeout(k.noteTimer); });
  const scene = new SceneSync({ world: new THREE.Group(), request() {} }, k);
  k.onResults = () => scene.refresh();
  return { k, scene };
}

test("a body drawn from a file's mesh shows the engine's own build once the file's mesh is forgotten", (t) => {
  const { k, scene } = setup(t);
  const fileMesh = mesh(10), realMesh = mesh(20);
  const first = design("d1", box());
  scene.sync(first);
  const key = first.bodies[0]._key;
  k.seed([{ key, mesh: fileMesh, ms: 60000 }]); // as projects.js seedFor does before the load (here after: the body is requested again)
  k.meshes.delete(key); k.queue.delete(key); k.inflight = null;
  scene.sync(first);
  assert.equal(scene.views.get("b1").data, fileMesh, "the file's mesh is drawn");
  // another design with the same body id and recipe loads: the file's meshes are forgotten (projects.js store.load wrapper)
  k.unseed();
  const second = design("d2", box());
  scene.sync(second);
  assert.equal(second.bodies[0]._key, key, "same recipe, same key");
  // the engine's build of that recipe arrives
  k.meshes.set(key, { id: "b1", key, ok: true, mesh: realMesh });
  scene.refresh();
  const v = scene.views.get("b1");
  assert.equal(v.data, realMesh, "the engine's mesh is drawn, not the file's");
  assert.equal(v.src, realMesh);
  assert.equal(v.pending, false);
});

test("a textured copy is only reused for the very mesh it was made from", (t) => {
  t.mock.method(console, "warn", () => {});
  const textures = [{ kind: "knurl", faces: [0], depth: 0.5 }];
  const a = mesh(10), b = mesh(20);
  const outA = texturedMesh("box:same", a, textures);
  assert.equal(texturedMesh("box:same", a, textures), outA, "the same mesh again: the cached copy");
  const outB = texturedMesh("box:same", b, textures);
  assert.notEqual(outB, outA, "another mesh with the same key gets its own textured copy");
  assert.ok(outB === b || outB.vertices !== a.vertices, "made from the new mesh");
});
