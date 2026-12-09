import assert from "node:assert/strict";
import test from "node:test";
import { bridge } from "./bridgenode.mjs";
import { makeFullDetailIndexed } from "./fixtures/full-detail-mesh.mjs";

const { ensureMeshCreases, indexedGeometry, translateMeshMatrix } = await import("../src/fullmeshview.js");
const { indexedDisplay } = await import("../src/fullmesh.js");
const { commitMeshCopies } = await import("../src/combinesplit.js");
const { packMesh } = await import("../src/meshimport.js");
const { directMeshBody, initMeshBool, meshBody, startManifold } = await import("../src/meshbool.js");
const { Matrix4, Vector3 } = await import("three");
const identity = new Matrix4().toArray();

test("hover does not scan the million-triangle fixture for creases", () => {
  const { V, I } = makeFullDetailIndexed();
  assert.equal(I.length, 3_000_000);
  const data = {
    indexed: true, vertices: V, triangles: I, normals: new Float32Array(V.length),
    bbox: { min: [-20, -20, 0], max: [20, 20, 40] }, edgeGroups: [], edgeInfo: [],
    lines: new Float32Array(),
  };
  const lines = data.lines;
  const started = performance.now();
  ensureMeshCreases(data);
  console.log(`1M-triangle crease check: ${(performance.now() - started).toFixed(3)} ms`);
  assert.equal(data.lines, lines, "the whole-mesh edge pass replaced the original lines");
  const small = indexedDisplay(Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0), Uint32Array.of(0, 1, 2),
    { min: [0, 0, 0], max: [1, 1, 0] }, 0, 0);
  ensureMeshCreases(small);
  assert.equal(small.edgeInfo.length, 3);
});

test("JS3D.group keeps an open full-detail input when Manifold refuses it", async () => {
  const error = "Full-detail mesh: Manifold refused this input (Not manifold)";
  const { api, store, app } = bridge();
  const ids = [api.add("box"), api.add("box")];
  store.update(doc => {
    doc.bodies[1].node = { t: "mesh", fullDetail: true, asset: "open" };
    doc.assets = { open: { kind: "mesh", data: "YQ==" } };
  }, "Import open mesh");
  const before = store.doc, undo = store.undoStack.length;
  store.on(() => {
    if (store.preview) store.preview.bodies.forEach(body => { body._key = "staged"; });
  });
  app.kernel = { get: () => ({ ok: false, error }) };
  let failure;
  try { await api.group(ids); } catch (e) { failure = e; }
  assert.equal(store.doc, before, "the group changed the design before validation");
  assert.equal(store.undoStack.length, undo);
  assert.equal(store.preview, null);
  assert.equal(failure?.message, error);

  app.kernel.get = () => ({ ok: true, mesh: {} });
  const pending = api.group(ids);
  assert.equal(store.doc, before);
  const group = await pending;
  assert.deepEqual(store.doc.bodies.map(body => body.id), [group]);
  assert.equal(store.undoStack.length, undo + 1);
  assert.equal(store.undo(), "Group");
  assert.equal(store.doc, before);
});

function meshDeps(bytes, other = {}) {
  initMeshBool({
    assetBytes: () => bytes,
    stableKey: JSON.stringify,
    m4Mul: (a, b) => new Matrix4().fromArray(a).multiply(new Matrix4().fromArray(b)).toArray(),
    ...other,
  });
}

test("an oversized joined full-detail pattern refuses before transforming any copy", async () => {
  await startManifold();
  const transforms = new Array(3999);
  Object.defineProperty(transforms, 0, { get() { assert.fail("started building a pattern copy"); } });
  meshDeps(packMesh(makeFullDetailIndexed({ small: true })), { patternTransforms: () => transforms });
  const node = { t: "mesh", fullDetail: true, asset: "pattern", keepPos: true,
    mods: [{ t: "pattern", what: "shape" }] };
  assert.throws(() => meshBody(node), /joined pattern.*3,840,000 triangles.*limit/i);

  const { api, store, app } = bridge();
  api.add("box");
  store.update(doc => { doc.bodies[0].node = { ...node, mods: [] }; });
  const before = store.doc, undo = store.undoStack.length;
  store.on(() => { if (store.preview) store.preview.bodies[0]._key = "staged"; });
  app.kernel = { get: () => {
    try { return { ok: true, mesh: meshBody(store.preview.bodies[0].node) }; }
    catch (error) { return { ok: false, error: error.message }; }
  } };
  await assert.rejects(commitMeshCopies(app, doc => { doc.bodies[0].node = node; }, "Pattern"), /joined pattern.*limit/i);
  assert.equal(store.doc, before);
  assert.equal(store.undoStack.length, undo);
  assert.equal(store.preview, null);
});

test("mirroring a thin full-detail mesh far from the origin preserves its thickness", () => {
  meshDeps(packMesh({
    V: Float32Array.of(0, 0, 0, 0.0002, 0, 0, 0, 1, 0, 0, 0, 1),
    I: Uint32Array.of(0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3),
  }));
  const placement = identity.slice();
  placement[12] = 10_000;
  const node = { t: "mirror", src: { t: "mesh", fullDetail: true, asset: "thin", keepPos: true },
    srcM: placement, plane: { o: [0, 0, 0], n: [1, 0, 0] } };
  const mesh = directMeshBody(node), { vertices } = mesh;
  assert.ok(Math.abs(vertices[0] - vertices[3] - 0.0002) < 1e-9);
  assert.ok(mesh.normals.some(n => n !== 0));
  const positions = indexedGeometry(mesh).getAttribute("position");
  const world = translateMeshMatrix(new Matrix4(), mesh.origin);
  assert.ok(Math.abs(new Vector3().fromBufferAttribute(positions, 0).applyMatrix4(world).x + 10_000) < 1e-9);
  assert.ok(Math.abs(new Vector3().fromBufferAttribute(positions, 1).applyMatrix4(world).x + 10_000.0002) < 1e-9);
});

test("direct indexed display keeps the replacement bottom in body-local coordinates", () => {
  meshDeps(packMesh({
    V: Float32Array.of(0, 0, 0, 0.0002, 0, 0, 0, 1, 0, 0, 0, 1),
    I: Uint32Array.of(0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3),
  }));
  const mesh = directMeshBody({ t: "mesh", fullDetail: true, asset: "thin", k: 2, bottom: [10_000, 12, 3] });
  assert.equal(mesh.indexed, true);
  assert.ok(mesh.origin);
  assert.ok(Math.abs((mesh.kbbox.min[0] + mesh.kbbox.max[0]) / 2 - 10_000) < 1e-9);
  assert.equal((mesh.kbbox.min[1] + mesh.kbbox.max[1]) / 2, 12);
  assert.equal(mesh.kbbox.min[2], 3);
});

test("ordinary Group refuses an oversized full-detail join before placing the inputs", async () => {
  await startManifold();
  const bytes = packMesh(makeFullDetailIndexed({ small: true }));
  let placements = 0;
  meshDeps(bytes, { m4Mul: () => { placements++; return identity; } });
  const source = { t: "mesh", fullDetail: true, asset: "group-limit", keepPos: true };
  const group = { t: "group", children: Array.from({ length: 3126 }, () => ({
    node: { t: "placed", src: source, srcM: identity }, m: identity,
  })) };
  assert.throws(() => meshBody(group), /group.*3,000,960 triangles.*limit.*3,000,000/i);
  assert.equal(placements, 0);
});

test("Combine refuses an oversized full-detail union before building its inputs", async () => {
  await startManifold();
  const { V } = makeFullDetailIndexed({ small: true });
  const bytes = packMesh({ V, I: new Uint32Array(3 * 1_500_001) });
  meshDeps(bytes);
  const source = { t: "mesh", fullDetail: true, asset: "combine-limit", keepPos: true };
  const combine = { ...source, mods: [{ t: "bool", op: "join", tool: source, m: identity }] };
  assert.throws(() => meshBody(combine), /combine.*3,000,002 triangles.*limit.*3,000,000/i);
});

test("Offline Chat Builder reports a Manifold refusal and keeps the inputs", async (t) => {
  const { initChatBuilder } = await import("../src/chatbuilder.js");
  const element = () => ({
    setAttribute() {}, addEventListener() {}, append() {},
    querySelector: () => ({ setAttribute() {}, addEventListener() {}, append() {} }),
  });
  t.mock.method(document, "createElement", element);
  const { api, store, app } = bridge();
  const ids = [api.add("box"), api.add("box")];
  store.update(doc => {
    doc.bodies[1].node = { t: "mesh", fullDetail: true, asset: "open" };
    doc.assets = { open: { kind: "mesh", data: "YQ==" } };
  });
  const before = store.doc, undo = store.undoStack.length;
  store.on(() => {
    if (store.preview) store.preview.bodies.forEach(body => { body._key = "staged"; });
  });
  const error = "Full-detail mesh: Manifold refused this input (Not manifold)";
  app.kernel = { get: () => ({ ok: false, error }) };
  const chat = initChatBuilder(app);
  const refusal = await chat.send("Combine all");
  assert.match(refusal.t, /Manifold refused this input/);
  assert.equal(store.doc.chatBuilder.msgs.at(-1).t, refusal.t);
  assert.equal(store.doc, before);
  assert.deepEqual(store.doc.bodies.map(body => body.id), ids);
  assert.equal(store.undoStack.length, undo);
  assert.equal(store.preview, null);

  app.kernel.get = () => ({ ok: true, mesh: {} });
  const pending = chat.send("Combine all");
  assert.equal(store.doc, before);
  assert.match((await pending).t, /Combined 2 things/);
  assert.equal(store.doc.bodies.length, 1);
  assert.equal(store.undoStack.length, undo + 1);
});

test("the page's Group deadline expires before the MCP call deadline", async (t) => {
  const { api, store, app } = bridge();
  const ids = [api.add("box"), api.add("box")];
  store.update(doc => {
    doc.bodies[1].node = { t: "mesh", fullDetail: true, asset: "slow" };
    doc.assets = { slow: { kind: "mesh", data: "YQ==" } };
  });
  const before = store.doc;
  store.on(() => {
    if (store.preview) store.preview.bodies.forEach(body => { body._key = "staged"; });
  });
  const started = Date.now();
  let now = started;
  t.mock.method(Date, "now", () => now);
  app.kernel = { get: () => {
    if (now === started) { now += 119_999; return null; }
    return { ok: true, mesh: {} };
  } };
  await assert.rejects(api.group(ids), /Group took too long/);
  assert.equal(store.doc, before);
  assert.equal(store.preview, null);
});

test("JS3D.export step refuses a selection containing a full-detail mesh", async () => {
  const { api, store, app } = bridge();
  const cad = api.add("box"), mesh = api.add("box");
  store.update(doc => {
    doc.bodies[1].node = { t: "mesh", fullDetail: true, asset: "step" };
  });
  app.kernel = { ready: true, queue: new Map() };
  for (const id of [cad, mesh]) app.scene.views.set(id, { data: {} });
  const bytes = Uint8Array.of(1);
  let calls = 0;
  app.projects.stepBytes = async () => { calls++; return bytes; };
  await assert.rejects(api.export("step"), /STEP.*full-detail mesh/i);
  assert.equal(calls, 0);
  assert.equal(await api.export("step", { ids: [cad] }), bytes);
  assert.equal(calls, 1);
});

test("JS3D.inspect composes the indexed mesh origin with the body transform", async () => {
  const { api, store, app } = bridge();
  const id = api.add("box");
  store.update(doc => {
    doc.bodies[0].m = new Matrix4().makeRotationZ(Math.PI / 2).setPosition(50, 60, 0).toArray();
  });
  app.kernel = { ready: true, queue: new Map() };
  app.scene.views.set(id, { data: {
    indexed: true, origin: [-10_000, 0, 0],
    vertices: Float32Array.of(0, 0, 0, 2, 0, 0, 0, 1, 0),
    triangles: Uint32Array.of(0, 1, 2),
  } });
  const { bodies: [body], total } = await api.inspect([id]);
  assert.deepEqual(body.bbox, { min: [49, -9940, 0], max: [50, -9938, 0] });
  assert.deepEqual(total.bbox, body.bbox);
  assert.deepEqual(body.size, [1, 2, 0]);
});
