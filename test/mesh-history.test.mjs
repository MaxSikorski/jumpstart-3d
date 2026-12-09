import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bridge } from "./bridgenode.mjs";

function importedCube() {
  const { api, store } = bridge();
  const doc = JSON.parse(readFileSync(new URL("./projects/import-stl-mesh.json", import.meta.url), "utf8"));
  store.load(doc);
  return { api, store, mesh: doc.assets.acube10 };
}

test("120 edits share one mesh entry and retain independent placement and asset membership", () => {
  const { store, mesh } = importedCube();
  const extra = { kind: "step", name: "Other part", data: "YQ==" };
  for (let x = 1; x <= 120; x++) {
    store.update(doc => {
      doc.bodies[0].m[12] = x;
      if (x % 2) doc.assets.extra = extra;
      else delete doc.assets.extra;
    }, "Move");
  }
  assert.equal(store.undoStack.length, 120);
  const tables = new Set();
  function checkPosition(x) {
    const { assets, bodies } = store.doc;
    assert.equal(assets.acube10, mesh);
    assert.equal(bodies[0].m[12], x);
    assert.equal(Object.hasOwn(assets, "extra"), Boolean(x % 2));
    if (x % 2) assert.equal(assets.extra, extra);
    tables.add(assets);
  }
  checkPosition(120);
  for (let x = 119; x >= 0; x--) {
    assert.equal(store.undo(), "Move");
    checkPosition(x);
  }
  assert.equal(tables.size, 121);
  for (let x = 1; x <= 120; x++) {
    assert.equal(store.redo(), "Move");
    checkPosition(x);
  }
});

test("replacing mesh bytes preserves the original bytes for undo and checkpoint rollback", () => {
  const { store, api, mesh } = importedCube();
  const original = mesh.data;
  const checkpoint = api.checkpoint().id;
  store.update(doc => {
    assert.throws(() => { doc.assets.acube10.data = "YQ=="; }, TypeError);
    doc.assets.acube10 = { ...doc.assets.acube10, data: "YQ==" };
  }, "Replace mesh");
  assert.equal(store.doc.assets.acube10.data, "YQ==");
  assert.equal(store.undo(), "Replace mesh");
  assert.equal(store.doc.assets.acube10.data, original);
  store.redo();
  assert.equal(store.doc.assets.acube10.data, "YQ==");
  api.rollback(checkpoint);
  assert.equal(store.doc.assets.acube10.data, original);
});

test("canceling a preview discards replacement mesh bytes", () => {
  const { store, mesh } = importedCube();
  const original = mesh.data;
  store.setPreview(doc => {
    assert.throws(() => { doc.assets.acube10.data = "Yg=="; }, TypeError);
    doc.assets.acube10 = { ...doc.assets.acube10, data: "Yg==" };
  });
  assert.equal(store.view.assets.acube10.data, "Yg==");
  store.setPreview(null);
  assert.equal(store.view.assets.acube10.data, original);
  assert.equal(store.undo(), null);
});

test("121 committed drags retain the latest 120 undo steps", () => {
  const { store } = importedCube();
  for (let x = 1; x <= 121; x++) {
    store.setPreview(doc => { doc.bodies[0].m[12] = x; });
    store.commitPreview("Drag");
  }
  for (let x = 120; x >= 1; x--) {
    assert.equal(store.undo(), "Drag");
    assert.equal(store.doc.bodies[0].m[12], x);
  }
  assert.equal(store.undo(), null);
});

test("cancelled, committed and timeline previews isolate edits and share the mesh", () => {
  const { store, mesh } = importedCube();
  store.setPreview(doc => { delete doc.assets.acube10; });
  assert.deepEqual(store.view.assets, {});
  store.setPreview(null);
  assert.equal(store.doc.assets.acube10, mesh);

  store.setPreview(doc => { doc.bodies[0].m[12] = 30; });
  assert.equal(store.view.assets.acube10, mesh);
  assert.notEqual(store.view.assets, store.doc.assets);
  assert.equal(store.doc.bodies[0].m[12], 0);
  store.commitPreview("Drag");
  assert.equal(store.doc.bodies[0].m[12], 30);
  assert.equal(store.undo(), "Drag");
  assert.equal(store.doc.bodies[0].m[12], 0);
  assert.equal(store.redo(), "Drag");
  assert.equal(store.doc.assets.acube10, mesh);

  store.setRoll(0);
  assert.deepEqual(store.view.bodies, []);
  assert.equal(store.view.assets.acube10, mesh);
  assert.notEqual(store.view.assets, store.doc.assets);
  store.setRoll(null);
  assert.equal(store.view.bodies[0].m[12], 30);
});

test("checkpoint rollback restores a removed mesh and can itself be undone and redone", () => {
  const { api, store, mesh } = importedCube();
  const checkpoint = api.checkpoint().id;
  store.update(doc => {
    doc.bodies.length = 0;
    delete doc.assets.acube10;
  });
  api.rollback(checkpoint);
  assert.equal(store.doc.assets.acube10, mesh);
  assert.equal(store.doc.bodies[0].node.asset, "acube10");
  store.undo();
  assert.deepEqual(store.doc.assets, {});
  assert.deepEqual(store.doc.bodies, []);
  store.redo();
  assert.equal(store.doc.assets.acube10, mesh);
  assert.notEqual(api.doc().assets.acube10, mesh);
});

test("deleting the last full-detail reference releases the asset and Undo restores it", () => {
  const { api, store, mesh } = importedCube();
  const id = store.doc.bodies[0].id;
  store.update(doc => { doc.bodies[0].node.fullDetail = true; });
  const [copy] = api.duplicate(id);
  api.remove(id);
  assert.equal(store.doc.assets.acube10, mesh);
  api.remove(copy);
  assert.equal(Object.hasOwn(store.doc.assets, "acube10"), false);
  assert.equal(store.undo(), "Delete");
  assert.equal(store.doc.assets.acube10, mesh);
  assert.equal(store.doc.bodies[0].id, copy);
  assert.equal(store.redo(), "Delete");
  assert.equal(Object.hasOwn(store.doc.assets, "acube10"), false);
});
