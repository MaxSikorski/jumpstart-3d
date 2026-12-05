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
  const transforms = new Array(1999);
  Object.defineProperty(transforms, 0, { get() { assert.fail("started building a pattern copy"); } });
  meshDeps(packMesh(makeFullDetailIndexed({ small: true })), { patternTransforms: () => transforms });
  const node = { t: "mesh", fullDetail: true, asset: "pattern", keepPos: true,
    mods: [{ t: "pattern", what: "shape" }] };
  assert.throws(() => meshBody(node), /joined pattern.*1,920,000 triangles.*limit/i);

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
