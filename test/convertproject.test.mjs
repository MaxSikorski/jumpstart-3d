// jumpstart-3d: review findings on the port of the JumpStart original 3.0.8.62, in src/projects.js:
// - C1: convertProject (Class Quest's convert frame) never exports a print with a body missing: a body that failed, or that was
//   still building (a very slow body shows a see-through stand-in with shape data while it builds) when the wait ended, is named in
//   the result, and nothing is exported;
// - C3: a file's built meshes are unpacked within one budget for the whole file (meshpack.js LIMITS), on Open as in convert mode;
// - C4: built meshes from a file belong to the design that file opened: loading any other design forgets them, so a later design
//   with the same recipe is built from its own recipe, never drawn (and packed) with the first file's shape.
// Runs src/projects.js in Node with stand-ins (test/bridgenode.mjs) inside a convert frame, so app.convertProject is on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";

// a convert frame on file:// inside a parent page: set before any app module reads it
globalThis.window = globalThis;
globalThis.parent = { postMessage() {} };
globalThis.location = { hash: "#js3d-convert", protocol: "file:", search: "", href: "file:///app.html", origin: "null" };
globalThis.addEventListener ??= () => {};
globalThis.FileReader ??= class {}; // replaced per test (t.mock.property needs it to exist)

const { bridge } = await import("./bridgenode.mjs");
const { CONVERT } = await import("../src/convertmode.js");
const { initProjects } = await import("../src/projects.js");
const { KernelClient } = await import("../src/kernelClient.js");
const { packMesh, LIMITS } = await import("../src/meshpack.js");
const { store, newDoc } = await import("../src/store.js");

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const tri = () => ({
  vertices: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10]), normals: new Float32Array(12),
  triangles: new Uint32Array([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]), lines: new Float32Array([0, 0, 0, 1, 0, 0]),
  faceGroups: [[0, 12]], edgeGroups: [[0, 2]], volume: 1,
});
const box = (id, name) => ({ id, name, color: "#3366cc", m: I.slice(), node: { t: "prim", kind: "box", p: { w: 10, d: 10, h: 10 }, mods: [] } });
const projectText = (bodies, built) => JSON.stringify({ doc: { ...newDoc("Test", "beginner"), bodies }, ...(built ? { built: { items: built } } : {}) });

// a small DOM (as in test/meshstore.test.mjs): getElementById hands out one stand-in element per id
function dom(t) {
  const make = () => ({
    nodeType: 1, style: {}, children: [], events: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    setAttribute(key, value) { this[key] = value; },
    addEventListener(type, f) { this.events[type] = f; },
    append(...nodes) { for (const node of nodes) { node.parent = this; this.children.push(node); } },
    prepend(node) { node.parent = this; this.children.unshift(node); },
    querySelector(selector) { return selector === "small" ? { textContent: "" } : null; },
    remove() {}, focus() {}, click() {},
  });
  const ids = new Map();
  t.mock.property(globalThis, "document", {
    ...make(), body: make(),
    createElement: make, createTextNode: (text) => ({ nodeType: 3, text }),
    querySelectorAll: () => [],
    getElementById(id) { if (!ids.has(id)) ids.set(id, make()); return ids.get(id); },
  });
  // jumpstart-3d: the app's waits below run on unref'd timers; hold the event loop open for the length of the test, or Node 22
  // (CI) sees an empty loop mid-await and cancels the test ("Promise resolution is still pending"); Node 26 did not
  const keep = setInterval(() => {}, 1 << 30);
  t.after(() => clearInterval(keep));
  t.mock.method(globalThis, "setInterval", () => 0);
  const timeout = setTimeout; // the app's own later work (saves, framing) must not hold the test process open
  t.mock.method(globalThis, "setTimeout", (fn, delay) => { const h = timeout(fn, delay); h.unref && h.unref(); return h; });
}

// jumpstart-3d: rf2-seed. each built body's one result mesh, shared by the kernel's result and the view that shows it (v.src);
// "empty" is a body built with no triangles
const empty = () => ({ ...tri(), vertices: new Float32Array(0), normals: new Float32Array(0), triangles: new Uint32Array(0), lines: new Float32Array(0), faceGroups: [], edgeGroups: [] });
const meshOf = (state, id) => { state.meshes ??= new Map(); if (!state.meshes.has(id)) state.meshes.set(id, state.get(id) === "empty" ? empty() : tri()); return state.meshes.get(id); };
// The scene as convertProject sees it. state: body id -> "ok" (built), "empty" (built, no triangles), "error", "standin" (a very
// slow body showing an earlier step of itself while it builds) or "pending"
function fakeScene(state) {
  const view = (id) => {
    const b = store.doc.bodies.find((x) => x.id === id), st = state.get(id) || "ok";
    if (!b) return undefined;
    const group = { matrix: { elements: (b.m || I).slice() } }; // jumpstart-3d: rf3-seed. the body's own placement, as the real view has
    if (st === "ok" || st === "empty") { const m = meshOf(state, id); return { data: m, src: m, key: b._key, pending: false, group }; } // jumpstart-3d: rf2-seed
    if (st === "standin") return { data: tri(), key: "pre:" + b._key, pending: true, standIn: true, group };
    return { data: null, key: undefined, pending: st === "pending", group };
  };
  return {
    views: { get size() { return store.doc.bodies.length; }, get: view },
    errors: { has: (id) => state.get(id) === "error", clear() {}, set() {}, delete() {} },
    busy: () => [...state.values()].some((s) => s === "pending" || s === "standin"),
    allBox: () => ({ isEmpty: () => true }),
  };
}
function fakeKernel(state) {
  return {
    queue: new Map(), inflight: null, disk: true, seeded: [], unseeds: 0,
    get: (key) => { const id = String(key).slice(2), st = state.get(id) || "ok"; return st === "ok" || st === "empty" ? { ok: true, mesh: meshOf(state, id) } : st === "error" ? { ok: false, error: "boom" } : undefined; }, // jumpstart-3d: rf2-seed
    seed(list) { this.seeded.push(...list); }, unseed() { this.unseeds++; this.seeded = []; },
  };
}

function start(t, { state = new Map(), kernel } = {}) {
  dom(t);
  const { app, toasts } = bridge();
  store.on((k) => { if (k === "load") for (const b of store.doc.bodies) b._key = "k:" + b.id; }); // the scene gives each body its recipe key
  app.scene = fakeScene(state);
  app.kernel = kernel || fakeKernel(state);
  initProjects(app);
  return { app, toasts, state };
}
// the clock convertProject's wait reads: every reading is a minute later, so its five-minute limit passes in a few steps
function fastClock(t) {
  const now = Date.now;
  let skew = 0;
  t.mock.method(Date, "now", () => now() + (skew += 60000));
}

test("the test runs in a convert frame", () => assert.equal(CONVERT, true));

test("convert: a body still building when the wait ends is named, and nothing is exported", async (t) => {
  const { app, state } = start(t);
  fastClock(t);
  state.set("a", "ok"); state.set("v", "standin");
  const r = await app.convertProject(projectText([box("a", "Base"), box("v", "Twisted vase")]), ["stl", "3mf"]);
  assert.deepEqual(r.pending, ["Twisted vase"], "the vase shows only its stand-in: it is not done");
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.files, [], "no file with the vase missing (or as its stand-in)");
  assert.equal(r.bodies, 2);
});

test("convert: a body that failed is named, and nothing is exported", async (t) => {
  const { app, state } = start(t);
  state.set("a", "ok"); state.set("l", "error");
  const r = await app.convertProject(projectText([box("a", "Base"), box("l", "Lid")]), ["stl"]);
  assert.deepEqual(r.errors, ["Lid"]);
  assert.deepEqual(r.pending, []);
  assert.deepEqual(r.files, []);
});

test("convert: every body built gives the files", async (t) => {
  const { app, state } = start(t);
  state.set("a", "ok"); state.set("b", "ok");
  const r = await app.convertProject(projectText([box("a", "Base"), box("b", "Lid")]), ["stl", "3mf"]);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.files.map((f) => f.fmt), ["stl", "3mf"]);
  assert.equal(new DataView(r.files[0].bytes.buffer, r.files[0].bytes.byteOffset).getUint32(80, true), 8, "both bodies' 4 triangles");
});

test("convert: one request's built meshes are unpacked within one budget", async (t) => {
  const state = new Map(), kernel = fakeKernel(state); // jumpstart-3d: rf2-seed. one state, so the kernel's result is the mesh the view shows
  const { app } = start(t, { state, kernel });
  const saved = { ...LIMITS };
  t.after(() => Object.assign(LIMITS, saved));
  // each mesh is about 1 KB of JSON; the request may unpack 1.5 KB in all
  const one = await packMesh(tri()), size = gunzipSync(Buffer.from(one.slice(2), "base64")).length;
  LIMITS.convert = Math.round(size * 1.5);
  await app.convertProject(projectText([box("a", "A"), box("b", "B")], [{ key: "box:a", ms: 60000, data: one }, { key: "box:b", ms: 60000, data: one }]), ["stl"]);
  assert.equal(kernel.seeded.length, 1, "the second mesh is over the request's budget, so that body is built instead");
});

test("Open: a file's built meshes are forgotten when another design loads", async (t) => {
  const k = new KernelClient({}); k.ready = true; k.worker = { postMessage() {} }; k.disk = false;
  const { app } = start(t, { kernel: k });
  t.after(() => { clearTimeout(k.watchdog); clearTimeout(k.noteTimer); });
  const reads = [];
  t.mock.property(globalThis, "FileReader", class { readAsText(f) { this.result = f.text; reads.push(new Promise((r) => setTimeout(async () => { await this.onload(); r(); }, 0))); } });
  const open = async (name, text) => {
    document.getElementById("file-import").onchange({ target: { files: [{ name, text }], value: "" } });
    while (!reads.length) await new Promise((r) => setTimeout(r, 0));
    await reads.shift();
  };
  const KEY = "box:20,20,20";
  await open("first.json", projectText([box("a", "Cube")], [{ key: KEY, ms: 60000, data: await packMesh(tri()) }]));
  assert.equal(store.doc.name, "Test");
  assert.equal(k.seeded.size, 1, "the opened file's own body uses its built mesh");
  store.load(newDoc("Another", "beginner")); // any other design
  assert.equal(k.seeded.size, 0, "a design with the same recipe now builds it, instead of taking the first file's shape");
  // and a mesh already drawn from the file is gone too
  k.seed([{ key: KEY, mesh: tri() }]);
  k.request([{ id: "x", key: KEY, node: { t: "prim" } }]);
  assert.equal(k.get(KEY).fromFile, true);
  await open("first.json", projectText([box("a", "Cube")], [{ key: KEY, ms: 60000, data: await packMesh(tri()) }]));
  await open("second.json", projectText([box("b", "Cube")]));
  assert.equal(k.seeded.size, 0, "a file without built meshes keeps none of the last file's");
  assert.equal(k.get(KEY), undefined);
});

test("Open: all of a file's built meshes share one budget", async (t) => {
  const kernel = fakeKernel(new Map());
  start(t, { kernel });
  const saved = { ...LIMITS };
  t.after(() => Object.assign(LIMITS, saved));
  const one = await packMesh(tri()), size = gunzipSync(Buffer.from(one.slice(2), "base64")).length;
  LIMITS.open = Math.round(size * 1.5);
  let done;
  const read = new Promise((r) => { done = r; });
  t.mock.property(globalThis, "FileReader", class { readAsText(f) { this.result = f.text; setTimeout(async () => { await this.onload(); done(); }, 0); } });
  document.getElementById("file-import").onchange({ target: { files: [{ name: "two.json", text: projectText([box("a", "A"), box("b", "B")], [{ key: "box:a", ms: 60000, data: one }, { key: "box:b", ms: 60000, data: one }]) }], value: "" } });
  await read;
  assert.equal(kernel.seeded.length, 1, "the second mesh is over the Open budget");
});

// jumpstart-3d: second review (rf2-seed).
test("convert: a body built with no triangles is named as failed, and nothing is exported", async (t) => {
  const { app, state } = start(t);
  state.set("a", "ok"); state.set("z", "empty");
  const r = await app.convertProject(projectText([box("a", "Base"), box("z", "Flat lid")]), ["stl", "3mf"]);
  assert.deepEqual(r.errors, ["Flat lid"], "a body with nothing to print is not counted as built");
  assert.deepEqual(r.files, [], "no file with the lid missing");
});

test("convert: a body whose view shows another mesh than its result is not done", async (t) => {
  const { app, state } = start(t);
  fastClock(t);
  state.set("a", "ok"); state.set("s", "ok");
  const scene = app.scene, get = scene.views.get;
  // the view of "s" has the right key but still shows an older mesh (a file's shape, before the engine's own build of that recipe)
  scene.views.get = (id) => { const v = get(id); return id === "s" && v ? { ...v, data: tri(), src: tri() } : v; };
  const r = await app.convertProject(projectText([box("a", "Base"), box("s", "Stale")]), ["stl"]);
  assert.deepEqual(r.pending, ["Stale"]);
  assert.deepEqual(r.files, []);
});

test("Open: a file's built meshes are for its own load only; loading the same id again (keepId) forgets them", async (t) => {
  const k = new KernelClient({}); k.ready = true; k.worker = { postMessage() {} }; k.disk = false;
  start(t, { kernel: k });
  t.after(() => { clearTimeout(k.watchdog); clearTimeout(k.noteTimer); });
  let done;
  const read = new Promise((r) => { done = r; });
  t.mock.property(globalThis, "FileReader", class { readAsText(f) { this.result = f.text; setTimeout(async () => { await this.onload(); done(); }, 0); } });
  const KEY = "box:20,20,20";
  document.getElementById("file-import").onchange({ target: { files: [{ name: "a.json", text: projectText([box("a", "Cube")], [{ key: KEY, ms: 60000, data: await packMesh(tri()) }]) }], value: "" } });
  await read;
  assert.equal(k.seeded.size, 1, "the load the file came with uses its built mesh");
  k.request([{ id: "a", key: KEY, node: { t: "prim" } }]);
  assert.equal(k.get(KEY).fromFile, true);
  // JS3D.load(json, { keepId: true }) with this design's id: any JSON can claim it
  store.load({ ...store.doc, name: "Other" });
  assert.equal(k.seeded.size, 0, "a later load, even under the same id, builds its bodies from their recipes");
  assert.equal(k.get(KEY), undefined, "and the body drawn from the file is gone");
});

// jumpstart-3d: third review (rf3-seed). Convert answers ok:true only if every body shown puts triangles with area into each file it
// writes, counted per body in the bytes actually written. A zero-scale placement writes nothing for that body (the STL writer drops
// facets with no area, the 3MF writer welds every corner into one).
const squashed = (id, name) => ({ ...box(id, name), m: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 5, 5, 1] });
for (const formats of [["stl"], ["3mf"], ["stl", "3mf"]]) {
  test("convert (" + formats.join(" + ") + "): a body that writes no triangles with area is named, and nothing is exported", async (t) => {
    const { app, state } = start(t);
    state.set("a", "ok"); state.set("z", "ok");
    const r = await app.convertProject(projectText([box("a", "Base"), squashed("z", "Squashed")]), formats);
    assert.deepEqual(r.errors, ["Squashed"], "the squashed body is named");
    assert.deepEqual(r.files, [], "no file with the squashed body missing");
    assert.equal(r.bodies, 2);
  });
}

// jumpstart-3d: fourth review (rf4-convert). Convert takes project text from outside, so it refuses a project whose bodies are not
// well formed (the checks JS3D.load makes, and unique ids), and a body counts as written only when its facets are finite and have an
// area above one threshold both writers share.
test("convert: a body placement with a number JSON reads as Infinity is refused, before anything loads", async (t) => {
  const { app, state } = start(t);
  state.set("a", "ok"); state.set("b", "ok");
  const text = projectText([box("a", "Base"), { ...box("b", "Lid"), m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, "BIG", 0, 0, 1] }]).replace('"BIG"', "1e400");
  assert.equal(JSON.parse(text).doc.bodies[1].m[12], Infinity);
  const before = store.doc;
  await assert.rejects(app.convertProject(text, ["stl", "3mf"]), /body 2 \("Lid"\).*16 finite numbers/);
  assert.equal(store.doc, before, "nothing loaded");
});

test("convert: two bodies with the same id are refused", async (t) => {
  const { app, state } = start(t);
  state.set("a", "ok");
  await assert.rejects(app.convertProject(projectText([box("a", "Base"), box("a", "Lid")]), ["stl"]), /share the id "a"/);
});

test("convert: a body without an id, a node or a 16-entry placement is refused", async (t) => {
  const { app } = start(t);
  for (const bad of [{ ...box("x", "X"), id: 7 }, { ...box("x", "X"), node: null }, { ...box("x", "X"), m: I.slice(0, 15) }, null]) {
    await assert.rejects(app.convertProject(projectText([box("a", "Base"), bad]), ["stl"]), /isn't well formed/);
  }
});

const scaled = (id, name, s) => ({ ...box(id, name), m: [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1] });
for (const formats of [["stl"], ["3mf"]]) {
  test("convert (" + formats[0] + "): a body scaled by 1e-12 has nothing to print in either writer", async (t) => {
    const { app, state } = start(t);
    state.set("a", "ok"); state.set("z", "ok");
    const r = await app.convertProject(projectText([box("a", "Base"), scaled("z", "Speck", 1e-12)]), formats);
    assert.deepEqual(r.errors, ["Speck"]);
    assert.deepEqual(r.files, []);
  });
}
// finite in the project, but past what the file can hold: float32 in STL (above about 3.4e38), the rounded text in 3MF (above about 1e303)
for (const [fmt, s] of [["stl", 1e40], ["3mf", 1e304]]) {
  test("convert (" + fmt + "): a body whose written corners overflow to Infinity is named, and nothing is exported", async (t) => {
    const { app, state } = start(t);
    state.set("a", "ok"); state.set("h", "ok");
    const r = await app.convertProject(projectText([box("a", "Base"), scaled("h", "Huge", s)]), [fmt]);
    assert.deepEqual(r.errors, ["Huge"]);
    assert.deepEqual(r.files, []);
  });
}

// jumpstart-3d: rf5-key-stl (fourth review, Codex Sol). A project file can carry a body `_key`; a build key is always the app's own,
// worked out from the recipe, so the load convert makes never hands the scene a key from the file (the scene would read the mesh
// cached under it, even for a body whose recipe cannot be read). The real scene's side is in test/sceneseed.test.mjs.
test("convert: a body _key in the file is gone before the scene sees the design", async (t) => {
  const seen = [];
  const emit = store.emit; // read ahead of every load listener (earlier tests' stand-in scenes write keys on load)
  t.mock.method(store, "emit", function (k) { if (k === "load") seen.push(store.doc.bodies.map((b) => Object.hasOwn(b, "_key"))); return emit.call(this, k); });
  const { app, state } = start(t);
  state.set("a", "ok");
  await app.convertProject(projectText([{ ...box("a", "Base"), _key: "k:a" }]), ["stl"]);
  assert.deepEqual(seen.at(-1), [false], "no key from the file at load time");
});
