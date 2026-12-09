// jumpstart-3d: built meshes that come in a project file (src/kernelClient.js seed, the JumpStart original 2.9.3), hardened for the
// port of the JumpStart original 3.0.8.62 (convert mode for Class Quest, multicolour groups):
// - a file's mesh is never put in the browser's saved meshes (IndexedDB), so a shared file can't replace a recipe's shape in the
//   person's other designs on later visits;
// - unseed() forgets a file's meshes, so in convert mode one student's file can't stand in for the next student's bodies;
// - meshOk refuses a mesh whose faceKids is not the kernel's Int16Array with one entry per face (scene.js calls faceKids.forEach).
import { test } from "node:test";
import assert from "node:assert/strict";

// a stand-in IndexedDB that only counts opens: any diskPut / diskGet opens the database first (src/meshcache.js)
let opened = 0;
globalThis.indexedDB = { open() { opened++; throw new Error("no database in this test"); } };
const { KernelClient } = await import("../src/kernelClient.js");

const mesh = (extra = {}) => ({
  vertices: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]), normals: new Float32Array(12),
  triangles: new Uint32Array([0, 1, 2, 0, 1, 3]), lines: new Float32Array([0, 0, 0, 1, 0, 0]),
  faceGroups: [[0, 3], [3, 3]], edgeGroups: [[0, 2]], volume: 0, ...extra,
});
const client = () => { const k = new KernelClient({}); k.ready = true; k.worker = { postMessage() {} }; return k; };
const done = (k) => { clearTimeout(k.watchdog); clearTimeout(k.noteTimer); };
const KEY = "box:20,20,20";

test("a mesh from a project file is used, but never saved in the browser's meshes", () => {
  const k = client(), res = [];
  assert.equal(k.disk, true, "the stand-in IndexedDB is seen, so saving would happen if allowed");
  k.onResults = (r) => res.push(...r);
  k.seed([{ key: KEY, mesh: mesh(), ms: 60000 }]);
  opened = 0;
  k.request([{ id: "b", key: KEY, node: { t: "prim" } }]);
  assert.equal(res.length, 1);
  assert.equal(res[0].fromFile, true);
  assert.equal(opened, 0, "no IndexedDB write for a file's mesh");
  done(k);
});

test("unseed forgets a file's meshes and the bodies drawn from them; real builds stay", () => {
  const k = client(), res = [];
  k.onResults = (r) => res.push(...r);
  k.disk = false;
  k.seed([{ key: KEY, mesh: mesh(), ms: 60000 }]);
  k.request([{ id: "a", key: KEY, node: { t: "prim" } }]);
  assert.equal(k.get(KEY).fromFile, true);
  const built = { id: "c", key: "cyl:5,10", ok: true, mesh: mesh() };
  k.meshes.set("cyl:5,10", built);
  k.unseed();
  assert.equal(k.seeded.size, 0);
  assert.equal(k.has(KEY), false, "the file's body is no longer drawn from the file");
  assert.equal(k.buildMs.has(KEY), false);
  assert.equal(k.get("cyl:5,10"), built, "a body the engine built is kept");
  // the next file has a body with the same recipe and no built mesh: it is built, not taken from the earlier file
  res.length = 0;
  k.request([{ id: "b", key: KEY, node: { t: "prim" } }]);
  assert.equal(res.filter((r) => r.fromFile).length, 0);
  assert.ok(k.inflight && k.inflight.some((b) => b.key === KEY), "built by the engine");
  done(k);
});

test("faceKids must be an Int16Array with one entry per face, or absent", () => {
  const cases = [
    [undefined, true], [null, true], [new Int16Array([0, 1]), true],
    [5, false], ["0,1", false], [[0, 1], false], [{ forEach() {} }, false],
    [new Int16Array([0]), false], [new Int16Array([0, 1, 2]), false], [new Int32Array([0, 1]), false],
  ];
  for (const [i, [faceKids, ok]] of cases.entries()) {
    const k = client(), res = [];
    k.onResults = (r) => res.push(...r);
    k.disk = false;
    k.seed([{ key: "k" + i, mesh: mesh({ faceKids }) }]);
    k.request([{ id: "b", key: "k" + i, node: { t: "group", multi: true } }]);
    assert.equal(res.filter((r) => r.fromFile).length, ok ? 1 : 0, `case ${i}: ${String(faceKids)}`);
    done(k);
  }
});

// jumpstart-3d: review finding C2. The engine says when it could not start (kernel.failed), so Class Quest's convert frame answers the
// requests waiting for it instead of waiting forever (src/convertmode.js); a later successful start clears it.
test("an engine that could not start says why, until it is ready", () => {
  const fails = [];
  const k = new KernelClient({ onFail: (m) => fails.push(m) });
  assert.equal(k.failed, null);
  k.handle({ type: "error", error: "out of memory while loading" });
  assert.equal(k.failed, "out of memory while loading");
  assert.deepEqual(fails, ["out of memory while loading"], "the app's own message still shows");
  k.worker = { postMessage() {} };
  k.handle({ type: "ready" });
  assert.equal(k.ready, true);
  assert.equal(k.failed, null);
  done(k);
});

// jumpstart-3d: second review (rf2-seed). A file's mesh with no triangles was taken as the body's shape: the body then showed nothing
// and convert mode counted it as built, so the print came out without it. Such a seed is refused and the body is built from its recipe.
test("a file's mesh with no triangles is refused, and that body is built", () => {
  const k = client(), res = [];
  k.onResults = (r) => res.push(...r);
  k.disk = false;
  const empty = mesh({ vertices: new Float32Array(0), normals: new Float32Array(0), triangles: new Uint32Array(0), lines: new Float32Array(0), faceGroups: [], edgeGroups: [] });
  k.seed([{ key: KEY, mesh: empty, ms: 60000 }]);
  assert.equal(k.seeded.size, 0, "not seeded");
  k.request([{ id: "a", key: KEY, node: { t: "prim" } }]);
  assert.equal(res.filter((r) => r.fromFile).length, 0);
  assert.ok(k.inflight && k.inflight.some((b) => b.key === KEY), "built by the engine");
  done(k);
});
