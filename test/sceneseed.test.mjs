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

// jumpstart-3d: third review (rf3-seed). A view belongs to one load: it only ever shows a mesh that came while the design now open
// was loaded (the engine's or that file's own). If the new design's build of a body FAILS, the view shows the error, never the
// shape the previous load drew under the same body id (exports read the views, so they could write it too).
const { store, newDoc } = await import("../src/store.js");
const loaded = (id, body) => ({ ...newDoc(id, "beginner"), id, bodies: [body] });
function follow(t, scene) { // as app.js does: every store event syncs the scene with the design shown
  const off = store.on(() => scene.sync(store.view));
  t.after(off);
}

test("a failed build after another design loads shows the error, not the last file's mesh", (t) => {
  const { k, scene } = setup(t);
  follow(t, scene);
  const fileMesh = mesh(10);
  // project A: its body b1 is drawn from the file's packed mesh
  const probe = loaded("dA", box());
  scene.sync(probe);
  const key = probe.bodies[0]._key;
  k.meshes.delete(key); k.queue.delete(key); k.inflight = null;
  k.seed([{ key, mesh: fileMesh, ms: 60000 }]);
  store.load(loaded("dA", box()));
  assert.equal(scene.views.get("b1").data, fileMesh, "project A shows the file's mesh");
  // design B: same body id, same recipe. The file's meshes are forgotten (projects.js), the engine builds the recipe and fails
  k.unseed();
  store.load(loaded("dB", box()));
  k.queue.delete(key); k.inflight = null;
  k.meshes.set(key, { id: "b1", key, ok: false, error: "boom" });
  scene.refresh();
  const v = scene.views.get("b1");
  assert.notEqual(v.data, fileMesh, "project A's shape is not shown (nor exported) for design B");
  assert.ok(!v.data, "a body that failed in this load has nothing to show");
  assert.equal(scene.errors.get("b1"), "boom", "the error is shown");
});

test("a failed build after another design loads never shows the earlier design's engine mesh either", (t) => {
  const { k, scene } = setup(t);
  follow(t, scene);
  const built = mesh(10);
  store.load(loaded("dA", box()));
  const keyA = store.doc.bodies[0]._key;
  k.queue.delete(keyA); k.inflight = null;
  k.meshes.set(keyA, { id: "b1", key: keyA, ok: true, mesh: built });
  scene.refresh();
  assert.equal(scene.views.get("b1").data, built);
  // design B: same body id, another recipe, and its build fails
  store.load(loaded("dB", box({ node: { t: "prim", kind: "box", p: { w: 30, d: 30, h: 30 }, mods: [] } })));
  const keyB = store.doc.bodies[0]._key;
  assert.notEqual(keyB, keyA);
  k.queue.delete(keyB); k.inflight = null;
  k.meshes.set(keyB, { id: "b1", key: keyB, ok: false, error: "boom" });
  scene.refresh();
  assert.ok(!scene.views.get("b1").data, "design A's cube is not shown as design B's failed body");
  assert.equal(scene.errors.get("b1"), "boom");
});

test("within one load an edit that fails keeps the last good shape (as before) and a reload of a built recipe draws at once", (t) => {
  const { k, scene } = setup(t);
  follow(t, scene);
  const built = mesh(10);
  store.load(loaded("dA", box()));
  const keyA = store.doc.bodies[0]._key;
  k.queue.delete(keyA); k.inflight = null;
  k.meshes.set(keyA, { id: "b1", key: keyA, ok: true, mesh: built });
  scene.refresh();
  store.update((d) => { d.bodies[0].node.p.w = 40; });
  const keyE = store.doc.bodies[0]._key;
  k.queue.delete(keyE); k.inflight = null;
  k.meshes.set(keyE, { id: "b1", key: keyE, ok: false, error: "boom" });
  scene.refresh();
  assert.equal(scene.views.get("b1").data, built, "same design: the last good shape stays while the error is shown");
  // the same recipe in a new load: the engine's mesh is still cached, so it is drawn in the same sync
  store.load(loaded("dC", box()));
  assert.equal(scene.views.get("b1").data, built, "the engine's own mesh for this recipe, drawn at once");
  assert.ok(!scene.errors.has("b1"), "the last design's error is not carried over");
});

// jumpstart-3d: rf5-key-stl (fourth review). A build key is always worked out by the app from the body's recipe, never read from a
// file: a project can carry a body `_key`, and a body whose recipe cannot be read must not take the mesh cached under that key
// (Convert answered ok:true with the previous file's shape). store.load drops `_key` from every loaded body, and the scene drops it
// from a body it cannot read.
const unreadable = (key) => ({ ...box(), node: { t: "group", children: null }, ...(key ? { _key: key } : {}) }); // resolveNode throws

test("store.load never keeps a body _key from the file", (t) => {
  store.load(loaded("dK", { ...box(), _key: "from the file" }));
  assert.ok(!Object.hasOwn(store.doc.bodies[0], "_key"), "the key is the app's to work out");
  assert.equal(store.doc.bodies[0].id, "b1", "the rest of the body is kept");
});

test("a loaded body that cannot be read never shows the mesh cached under a key the file carries", (t) => {
  const { k, scene } = setup(t);
  follow(t, scene);
  const built = mesh(10);
  store.load(loaded("dA", box()));
  const keyA = store.doc.bodies[0]._key;
  k.queue.delete(keyA); k.inflight = null;
  k.meshes.set(keyA, { id: "b1", key: keyA, ok: true, mesh: built });
  scene.refresh();
  assert.equal(scene.views.get("b1").data, built);
  // the next file: the same body id, a recipe that cannot be read, and the first body's key written into it
  store.load(loaded("dB", unreadable(keyA)));
  const v = scene.views.get("b1");
  assert.ok(!v.data, "nothing to show: the recipe could not be read");
  assert.ok(scene.errors.has("b1"), "the body is named as failed");
  assert.ok(!store.doc.bodies[0]._key);
});

test("the scene drops a key it did not work out from a body it cannot read", (t) => {
  const { k, scene } = setup(t);
  const built = mesh(10);
  const first = design("dA", box());
  scene.sync(first);
  const keyA = first.bodies[0]._key;
  k.queue.delete(keyA); k.inflight = null;
  k.meshes.set(keyA, { id: "b1", key: keyA, ok: true, mesh: built });
  scene.refresh();
  // a design handed straight to the scene (not through store.load) with the cached key on an unreadable body
  const second = design("dB", { ...unreadable(keyA), id: "b2" }); // its own view: only the key could bring the mesh
  scene.sync(second);
  assert.ok(!second.bodies[0]._key, "the scene forgets a key it could not work out");
  assert.ok(!scene.views.get("b2").data, "the cached mesh is not drawn");
  assert.equal(scene.errors.get("b2"), "Couldn't read this body's sketch");
});
