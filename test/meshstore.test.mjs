import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { contentId, toB64 } from "../src/meshimport.js";
import { assetPayload, embedMeshDoc, meshRefs, prepareMeshAssets, pruneAssets, splitMeshDoc } from "../src/meshstore.js";
import { LIMITS, makeLink } from "../src/sharelink.js";
import { openProjectStore } from "../src/projstore.js";
import { initRecovery } from "../src/recovery.js";
import { bridge } from "./bridgenode.mjs";

const { initProjects } = await import("../src/projects.js");
const { SceneSync } = await import("../src/scene.js");
const { KernelClient } = await import("../src/kernelClient.js");
const { looseKey } = await import("../src/meshcache.js");

const payload = Uint8Array.of(21, 8, 34, 5);
const id = contentId(payload);
const asset = { kind: "mesh", name: "Mesh", data: toB64(payload) };
const mesh = (asset = id) => ({ t: "mesh", asset, mods: [] });
const doc = { bodies: [{ id: "b1", node: mesh() }], assets: { [id]: asset } };
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const hashAssets = (design) => {
  prepareMeshAssets(design);
  return Promise.all(Object.values(design.assets).filter((a) => a.kind === "mesh").map((a) => assetPayload(a).pending));
};

test("packed meshes with the same sampled logical id have different full storage hashes", async () => {
  const a = new Uint8Array(1_000_000).fill(7), b = a.slice();
  b[1] = 99;
  const logical = contentId(a);
  assert.equal(contentId(b), logical);
  const design = (value) => ({ bodies: [{ node: mesh(logical) }], assets: { [logical]: { ...asset, data: toB64(value) } } });
  const one = design(a), two = design(b);
  await Promise.all([hashAssets(one), hashAssets(two)]);
  const first = splitMeshDoc(one), second = splitMeshDoc(two);
  assert.deepEqual([...first.bytes.keys(), ...second.bytes.keys()], [sha(a), sha(b)]);
  const bytes = new Map([...first.bytes, ...second.bytes]);
  assert.deepEqual(await embedMeshDoc(first.doc, (key) => bytes.get(key)), one);
  assert.deepEqual(await embedMeshDoc(second.doc, (key) => bytes.get(key)), two);
});

test("pruning preserves sculpt layers on a body retained inside a Combine modifier", () => {
  const design = {
    bodies: [{ node: { t: "prim", mods: [{ t: "bool", src: "combine", tools: [{
      id: "sculpted", node: mesh(), sculpt: { data: "layers" },
    }] }] } }],
    assets: { [id]: asset, layers: { kind: "sculpt", data: "AAAA" }, orphan: asset },
  };
  assert.deepEqual(pruneAssets(design).assets, { [id]: asset, layers: design.assets.layers });
});

// A small request queue for exercising the project driver's transaction scopes,
// commit/abort handling and conditional writes without a browser dependency.
async function projectDB(t, { legacy = false, fresh = false, openStore = true } = {}) {
  const stores = Object.fromEntries(["docs", "entries", "meta", "meshBytes", "meshRecovery", "snaps"].map((name) => [name, new Map()]));
  const transactions = [], created = [], opens = [];
  let closed = false, upgraded = false, upgradeRequest;
  let tail = Promise.resolve(), failPut;
  const idle = [];
  const db = {
    version: legacy ? 1 : 2,
    createObjectStore(name) { created.push(name); },
    close() { closed = true; },
    transaction(names, mode) {
      const scope = [names].flat(), requests = [];
      if (this.version === 1 && this === db && closed) throw new DOMException("Connection closing", "InvalidStateError");
      const record = { scope, mode, calls: [], commitCalled: false };
      transactions.push(record);
      const tx = {
        abort() { this.aborted = true; },
        commit() { record.commitCalled = true; },
        objectStore(name) {
          assert(scope.includes(name));
          const queue = (method, key, action) => {
            record.calls.push([name, method, key]);
            const req = {};
            requests.push(() => { req.result = action(record.working[name]); req.onsuccess?.(); });
            return req;
          };
          return {
            transaction: tx,
            get: (key) => queue("get", key, (map) => map.get(key)),
            getKey: (key) => queue("getKey", key, (map) => map.has(key) ? key : undefined),
            getAllKeys: (range) => queue("getAllKeys", undefined, (map) => [...map.keys()].filter((key) => !range || key >= range[0] && key <= range[1])),
            getAll: () => queue("getAll", undefined, (map) => [...map.values()]),
            put(value, key = value.key ?? value.id) {
              if (failPut?.(name, key)) throw new DOMException("Test quota", "QuotaExceededError");
              return queue("put", key, (map) => map.set(key, value));
            },
            delete: (key) => queue("delete", key, (map) => map.delete(key)),
            openCursor(range) {
              const req = {};
              let iter;
              const next = () => {
                iter ||= [...record.working[name]].filter(([key]) => !range || key >= range[0] && key <= range[1]).values();
                const { value, done } = iter.next();
                req.result = done ? null : { value: value[1], continue() { requests.push(next); }, delete() { record.working[name].delete(value[0]); } };
                req.onsuccess?.();
              };
              requests.push(next);
              return req;
            },
          };
        },
      };
      tail = tail.then(async () => {
        record.working = Object.fromEntries(scope.map((name) => [name, new Map(stores[name])]));
        while (requests.length && !tx.aborted) { requests.shift()(); await Promise.resolve(); }
        await Promise.resolve();
        if (tx.aborted) tx.onabort?.();
        else {
          if (mode === "readwrite") for (const name of scope) stores[name] = record.working[name];
          tx.oncomplete?.();
        }
      });
      return tx;
    },
  };
  t.mock.method(globalThis, "setTimeout", (fn, delay) => [300, 2500, 3000].includes(delay) ? 0 : setTimeoutOriginal(fn, delay));
  t.after(() => { delete globalThis.indexedDB; delete globalThis.IDBKeyRange; delete globalThis.requestIdleCallback; });
  globalThis.requestIdleCallback = (callback) => idle.push(callback);
  const v2 = { ...db, version: 2 };
  const finishUpgrade = () => {
    upgraded = true;
    upgradeRequest.result = v2;
    upgradeRequest.onupgradeneeded({ oldVersion: 1 });
    upgradeRequest.onsuccess();
  };
  globalThis.indexedDB = { open: (name, version) => {
    const request = { result: upgraded ? v2 : db };
    queueMicrotask(() => {
      if (name === "jumpstart3d-recovery") { request.onsuccess(); return; }
      if (legacy && version === 2) {
        upgradeRequest = request;
        if (legacy === "unblocked") { db.onversionchange({ newVersion: 2 }); finishUpgrade(); }
        else if (legacy === "closing") { db.onversionchange({ newVersion: 2 }); }
        else { db.onversionchange({ newVersion: 2 }); request.onblocked?.(); }
      }
      else if (fresh) {
        let aborted = false;
        request.transaction = { abort() { aborted = true; } };
        request.onupgradeneeded({ oldVersion: 0 });
        if (aborted) request.onerror();
        else { assert.equal(version, 2); request.onsuccess(); }
      } else request.onsuccess();
    });
    if (name === "jumpstart3d-projects") opens.push(version);
    return request;
  } };
  globalThis.IDBKeyRange = { bound: (...args) => args };
  const ps = openStore ? openProjectStore() : null;
  if (ps) assert.equal(await ps.ready, "idb");
  transactions.length = 0;
  return {
    ps, stores, transactions, idle, created, opens, finishUpgrade,
    flushed: () => tail,
    failPut: (predicate) => { failPut = predicate; },
  };
}
const setTimeoutOriginal = globalThis.setTimeout;
const nextTask = () => new Promise((resolve) => setImmediate(resolve));

function storageMemory(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const storage = {
    getItem: (key) => Object.hasOwn(storage, key) ? storage[key] : null,
    setItem: (key, value) => { storage[key] = String(value); },
    removeItem: (key) => { delete storage[key]; },
  };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  t.after(() => Object.defineProperty(globalThis, "localStorage", previous));
  return storage;
}

function recoveryDOM(t) {
  const make = () => ({
    nodeType: 1, style: {}, children: [], events: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    setAttribute(key, value) { this[key] = value; },
    addEventListener(type, f) { this.events[type] = f; },
    append(...nodes) { for (const node of nodes) { node.parent = this; this.children.push(node); } },
    prepend(node) { node.parent = this; this.children.unshift(node); },
    querySelector(selector) { return selector === "small" ? { textContent: "" } : find(this, (node) => [node.id && "#" + node.id, node.className && "." + node.className].includes(selector)); },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((node) => node !== this); },
    focus() {},
  });
  const find = (node, matches) => matches(node) ? node : node.children?.map((child) => find(child, matches)).find(Boolean);
  const ids = new Map(), body = make(), window = make();
  t.mock.property(globalThis, "window", window);
  t.mock.property(globalThis, "document", {
    ...make(), body,
    createElement: make, createTextNode: (text) => ({ nodeType: 3, text }),
    querySelectorAll: () => [],
    getElementById(id) { if (!ids.has(id)) ids.set(id, make()); return ids.get(id); },
  });
  t.mock.method(globalThis, "setInterval", () => 0);
  return { body, window, find: (condition) => find(body, condition) };
}

function startProjects() {
  const { app, store, toasts } = bridge();
  app.projects = initProjects(app);
  return { projects: app.projects, recovery: app.recovery, store, toasts };
}

test("a close queues one mesh and rescue transaction synchronously and saves the edit", async (t) => {
  const db = await projectDB(t);
  await hashAssets(doc);
  db.ps.putNow("close", { ...doc, name: "Closing edit" }, { id: "close", updated: 4 }, null, 4);
  assert.deepEqual(db.transactions.map((tx) => tx.scope), [["meshBytes", "meta"]]);
  const [tx] = db.transactions;
  assert.deepEqual(tx.calls.map(([store, method]) => [store, method]), [["meshBytes", "put"], ["meta", "put"]]);
  assert.equal(tx.commitCalled, true);
  await db.flushed();
  const rescue = [...db.stores.meta.values()].find((r) => r.id === "close");
  const saved = JSON.parse(rescue.doc);
  assert.equal(saved.name, "Closing edit");
  assert.deepEqual(db.stores.meshBytes.get(saved.assets[id].content), payload);
});

test("closing with a pending mesh hash stores an inline rescue", async (t) => {
  const db = await projectDB(t);
  const fresh = { ...doc, assets: { [id]: { ...asset } } };
  db.ps.putNow("inline", fresh, { id: "inline", updated: 4 }, null, 4);
  assert.equal(db.transactions.length, 1);
  await db.flushed();
  const rescue = [...db.stores.meta.values()].find((r) => r.id === "inline");
  assert.deepEqual(JSON.parse(rescue.doc), fresh);
  assert.equal(db.stores.meshBytes.size, 0);
});

test("an older recovery write cannot replace a newer snapshot and a stale discard keeps it", async (t) => {
  const db = await projectDB(t);
  const key = "recovery|latest";
  const old = { key, time: 10, data: "older" }, newer = { key, time: 20, data: "newer" };
  await db.ps.saveMeshSnapshots([newer], new Set(), new Map());
  await db.ps.saveMeshSnapshots([old], new Set(), new Map());
  assert.deepEqual(db.stores.meshRecovery.get(key), newer);
  await db.ps.delMeshSnapshot(key, 25);
  assert.deepEqual(db.stores.meshRecovery.get(key), newer);
  await db.ps.delMeshSnapshot(key, 20);
  assert.equal(db.stores.meshRecovery.has(key), false);
});

test("the discard timestamp must equal the stored snapshot timestamp", async (t) => {
  const db = await projectDB(t);
  const key = "recovery|latest", record = { key, time: 20 };
  await db.ps.saveMeshSnapshots([record], new Set(), new Map());
  await db.ps.delMeshSnapshot(key, 25);
  assert.deepEqual(db.stores.meshRecovery.get(key), record);
});

test("a quota abort rolls back both bytes and doc, sweeps, and retries once", async (t) => {
  const db = await projectDB(t);
  const orphan = "orphan";
  db.stores.meshBytes.set(orphan, payload);
  let attempts = 0;
  db.failPut((store) => store === "docs" && ++attempts === 1);
  await hashAssets(doc);
  assert.equal(await db.ps.put("quota", doc, { id: "quota", updated: 1 }), true);
  assert.equal(attempts, 2);
  assert.equal(db.stores.meshBytes.has(orphan), false);
  const saves = db.transactions.filter(({ calls }) => calls.some(([store, op]) => store === "docs" && op === "get"));
  assert.equal(saves.length, 2);
  assert(saves.every(({ scope }) => scope.includes("meshBytes")));
  assert.equal(await db.ps.getDoc("quota").then((saved) => saved.assets[id].data), asset.data);
});

test("a broken local copy is distinguishable from a missing one", async (t) => {
  const db = await projectDB(t);
  assert.equal(await db.ps.put("corrupt", "{ not json", { id: "corrupt", updated: 1 }), true);
  assert.equal(await db.ps.getDoc("absent"), null);
  await assert.rejects(db.ps.getDoc("corrupt"), SyntaxError);
});

test("an older tab holding v1 allows inline mesh saves and rescue locally", async (t) => {
  const storage = storageMemory(t);
  const db = await projectDB(t, { legacy: true });
  await hashAssets(doc);
  const entry = { id: "legacy-mesh", updated: 1 };
  assert.equal(await db.ps.put(entry.id, doc, entry), true);
  assert.deepEqual(await db.ps.getDoc(entry.id), doc);
  db.ps.putNow(entry.id, doc, entry);
  assert(Object.values(storage).some((value) => typeof value === "string" && value.includes("legacy-mesh") && value.includes(asset.data)));
  assert.equal(db.transactions.some(({ scope }) => scope.includes("meshBytes")), false);
  assert.deepEqual(db.opens, [undefined, 2]);
});

test("an unblocked v1 database upgrades in the background and splits the next mesh save", async (t) => {
  const db = await projectDB(t, { legacy: "unblocked" });
  await hashAssets(doc);
  assert.deepEqual(db.opens, [undefined, 2]);
  assert.deepEqual(db.created, ["meshBytes", "meshRecovery"]);
  assert.equal(db.ps.meshEnabled, true);
  assert.equal(await db.ps.put("upgraded", doc, { id: "upgraded", updated: 1 }), true);
  assert.deepEqual([...meshRefs(JSON.parse(db.stores.docs.get("upgraded")))], [sha(payload)]);
});

test("saves and the close rescue survive the gap between closing v1 and opening v2", async (t) => {
  const db = await projectDB(t, { legacy: "closing" });
  await hashAssets(doc);
  assert.deepEqual(db.opens, [undefined, 2]);
  const save = (name, updated) => db.ps.put("buffered", { ...doc, name }, { updated });
  const first = save("first", 1), second = save("second", 2);
  db.ps.putNow("closed-in-gap", doc, { updated: 3 }, null, 3);
  await nextTask();
  assert.equal(db.stores.docs.has("buffered"), false);
  assert.deepEqual(db.opens, [undefined, 2]);
  db.finishUpgrade();
  assert.deepEqual(await Promise.all([first, second]), [true, true]);
  assert.equal(JSON.parse(db.stores.docs.get("buffered")).name, "second");
  assert(db.stores.meshBytes.has(sha(payload)));
  assert([...db.stores.meta.values()].some((record) => record?.id === "closed-in-gap"));
});

test("localStorage saves and replays inline mesh rescue, and rejects ref documents", async (t) => {
  storageMemory(t);
  const ps = openProjectStore();
  assert.equal(await ps.ready, "local");
  await hashAssets(doc);
  const entry = { id: "local-mesh", updated: 1 };
  assert.equal(await ps.put(entry.id, { ...doc, _updated: 1 }, entry), true);
  assert.equal(await ps.put(entry.id, splitMeshDoc(doc).doc, entry), false);
  const updated = { ...doc, name: "Closed after editing", _updated: 2 };
  ps.putNow(entry.id, updated, { ...entry, updated: 2 }, null, 2);
  const reopened = openProjectStore();
  assert.equal(await reopened.ready, "local");
  assert.deepEqual(await reopened.getDoc(entry.id), updated);
});

test("pagehide enqueues inline and mesh recovery puts before returning and keeps the newest snapshot", async (t) => {
  const storage = storageMemory(t), dom = recoveryDOM(t);
  const db = await projectDB(t);
  storage.setItem("jumpstart3d.autosave", "on");
  let design = { id: "inline", bodies: [], name: "Inline close" };
  const recovery = initRecovery({ getDoc: () => design, meshStore: db.ps, meshSaveFailed: assert.fail });
  await nextTask();
  dom.window.events.pagehide();
  assert(db.transactions.some(({ calls }) => calls.some(([store, op]) => store === "snaps" && op === "put")));
  await hashAssets(doc);
  design = { ...doc, id: "mesh", name: "Mesh close" };
  const now = Date.now();
  dom.window.events.beforeunload();
  const meshTx = db.transactions.find(({ scope }) => scope.includes("meshRecovery") && scope.includes("meshBytes"));
  assert.deepEqual(meshTx.calls.map(([store, op]) => [store, op]), [["meshBytes", "put"], ["meshRecovery", "put"]]);
  await db.flushed();
  await db.ps.saveMeshSnapshots([{ key: "mesh|latest", docId: "mesh", kind: "latest", time: now - 1, name: "Older" }], new Set(), new Map());
  assert.equal((await recovery.all()).find((r) => r.key === "mesh|latest").name, "Mesh close autosave v1");
});

for (const missing of [false, true]) test(`Recover keeps the prompt ${missing ? "when mesh bytes have disappeared" : "through a failed save and its quota sweep"}`, async (t) => {
  const storage = storageMemory(t), dom = recoveryDOM(t);
  const db = await projectDB(t, { openStore: false });
  const { projects, recovery, toasts } = startProjects();
  await projects.start();
  await projects._store.ready;
  storage.setItem("jumpstart3d.autosave", "on");
  recovery.setEnabled(true);
  const source = { ...doc, id: "recover", name: "Recover mesh", sketches: [] };
  await hashAssets(source);
  const split = splitMeshDoc(source), key = "recover|latest", time = Date.now();
  assert.equal(await projects._store.saveMeshSnapshots([{ key, docId: source.id, name: source.name, kind: "latest", time, data: JSON.stringify(split.doc) }], meshRefs(split.doc), split.bytes), true);
  await recovery.check();
  const recoverButton = dom.find((node) => node.id === "rec-open-recover");
  assert(recoverButton);
  if (missing) db.stores.meshBytes.delete(sha(payload));
  else {
    db.stores.meshBytes.set("orphan", payload);
    db.failPut((store) => store === "docs");
  }
  await recoverButton.events.click();
  await nextTask();
  await projects._store.list();
  assert(dom.find((node) => node.id === recoverButton.id) === recoverButton, "Recover stays open on failure");
  assert(db.stores.meshRecovery.has(key));
  if (missing) assert(toasts.some(([msg]) => /mesh.*missing/i.test(msg)));
  else {
    assert(db.stores.meshBytes.has(sha(payload)));
    assert.equal(db.stores.meshBytes.has("orphan"), false);
    db.failPut(null);
    await recoverButton.events.click();
    await projects._store.list();
    assert.equal(dom.find((node) => node.id === recoverButton.id), undefined);
    assert(db.stores.docs.has(source.id));
    assert.equal(db.stores.meshRecovery.has(key), false);
  }
});

test("backup restore waits for pending digests so shared meshes use one payload", async (t) => {
  const storage = storageMemory(t);
  recoveryDOM(t);
  const db = await projectDB(t, { openStore: false });
  const { projects } = startProjects();
  const originalDigest = crypto.subtle.digest.bind(crypto.subtle);
  let release, started;
  const gate = new Promise((resolve) => { release = resolve; });
  const digestStarted = new Promise((resolve) => { started = resolve; });
  t.mock.method(crypto.subtle, "digest", async (...args) => { started(); await gate; return originalDigest(...args); });
  const designs = ["backup-one", "backup-two"].map((id) => ({ entry: { id, updated: 1 }, doc: { ...doc, id, sketches: [] } }));
  const restored = projects.restoreBackup({ text: async () => JSON.stringify({ app: "jumpstart-3d", backup: 1, designs }) });
  await digestStarted;
  await projects._store.list();
  const beforeDigest = db.stores.docs.size;
  release();
  await restored;
  assert.equal(beforeDigest, 0);
  assert.deepEqual([...db.stores.meshBytes.keys()], [sha(payload)]);
  assert.deepEqual([...db.stores.docs.values()].map((raw) => [...meshRefs(JSON.parse(raw))]), [[sha(payload)], [sha(payload)]]);
  assert.equal(storage.getItem("workplane.doc.v1.backup-one"), null);
});

test("the next save converts previously stored inline copies to shared refs after hashing", async (t) => {
  const db = await projectDB(t);
  const originalDigest = crypto.subtle.digest.bind(crypto.subtle);
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  t.mock.method(crypto.subtle, "digest", async (...args) => { await gate; return originalDigest(...args); });
  const ids = ["inline-first", "inline-second"];
  for (const id of ids) {
    assert.equal(await db.ps.put(id, JSON.stringify(doc), { updated: 1 }), true);
    assert.deepEqual(JSON.parse(db.stores.docs.get(id)), doc);
  }
  const designs = await Promise.all(ids.map((id) => db.ps.getDoc(id)));
  release();
  await Promise.all(designs.map(hashAssets));
  for (const [i, id] of ids.entries()) {
    assert.equal(await db.ps.put(id, designs[i], { updated: 2 }), true);
    assert.deepEqual([...meshRefs(JSON.parse(db.stores.docs.get(id)))], [sha(payload)]);
  }
  assert.deepEqual([...db.stores.meshBytes.keys()], [sha(payload)]);
});

test("mesh save errors share one toast per design until a save succeeds", async (t) => {
  storageMemory(t);
  recoveryDOM(t);
  const db = await projectDB(t, { openStore: false });
  const { projects, store, toasts } = startProjects();
  await projects.start();
  store.load({ ...doc, id: "toast", sketches: [] });
  db.failPut((store) => store === "docs");
  assert.equal(await projects.saveNow(), false);
  store.update((d) => { d.name = "Edit during quota failure"; });
  assert.equal(await projects.saveNow(), false);
  const failures = () => toasts.filter(([msg]) => /Couldn't save the full mesh/.test(msg)).length;
  assert.equal(failures(), 1);
  db.failPut(null);
  assert.equal(await projects.saveNow(), true);
  db.failPut((store) => store === "docs");
  assert.equal(await projects.saveNow(), false);
  assert.equal(failures(), 2);
});

test("modified mesh build keys distinguish sampled id collisions across scenes and keep equal meshes cacheable", async () => {
  const a = new Uint8Array(1_000_000).fill(7), b = a.slice();
  b[1] = 99;
  const id = contentId(a);
  assert.equal(contentId(b), id);
  const design = (bytes) => ({ bodies: [{ id: "b", node: { ...mesh(id), mods: [{ t: "shell", wall: 2 }] } }], assets: { [id]: { ...asset, data: toB64(bytes) } } });
  const one = design(a), two = design(b), equal = design(a);
  await Promise.all([hashAssets(one), hashAssets(two), hashAssets(equal)]);
  const makeScene = () => {
    const assets = new Map();
    return {
      views: new Map(), errors: new Map(), refresh() {}, syncSketches() {}, syncPlanes() {},
      kernel: {
        assets, has: () => false, prune() {}, request() {},
        hasAsset: (id) => assets.has(id), addAsset: (id, kind, bytes) => assets.set(id, { kind, bytes }),
        dropAsset: (id) => assets.delete(id), clearAssetCaches() {},
      },
    };
  };
  const first = makeScene();
  SceneSync.prototype.sync.call(first, one);
  SceneSync.prototype.sync.call(makeScene(), two);
  const held = first.kernel.assets.get(id);
  held.bytes.every = () => assert.fail("hashed meshes don't need a byte comparison");
  SceneSync.prototype.sync.call(first, equal);
  assert.notEqual(one.bodies[0]._key, two.bodies[0]._key);
  assert.equal(one.bodies[0]._key, equal.bodies[0]._key);
  assert(looseKey(one.bodies[0]._key).includes(sha(a)));
  const kernel = new KernelClient({});
  const built = { vertices: new Float32Array(9), normals: new Float32Array(9), triangles: new Uint32Array([0, 1, 2]), lines: new Float32Array(), faceGroups: [[0, 3]], edgeGroups: [] }; // jumpstart-3d: a seed needs triangles now (the 3.0.8.62 port review: empty seeds are refused)
  kernel.seed([{ key: one.bodies[0]._key, mesh: built }]);
  for (const design of [two, equal]) {
    const { id, node, _key: key } = design.bodies[0];
    kernel.request([{ id, node, key }]);
  }
  assert(kernel.queue.has(two.bodies[0]._key));
  assert.equal(kernel.get(equal.bodies[0]._key)?.mesh, built);
  const old = { key: one.bodies[0]._key, node: one.bodies[0].node };
  kernel.inflight = [old];
  kernel.needed = new Set([two.bodies[0]._key]);
  kernel.clearAssetCaches(new Set([id]));
  assert(kernel.dropStale(old.key));
  assert.equal(kernel.queue.has(old.key), false);
});

test("an empty browser starts with the full v2 schema", async (t) => {
  const db = await projectDB(t, { fresh: true });
  assert.deepEqual(db.created, ["docs", "entries", "meta", "meshBytes", "meshRecovery"]);
  assert.equal(db.ps.meshEnabled, true);
});

test("saves share one transaction with mesh bytes, check only keys, and finish before the idle sweep", async (t) => {
  const db = await projectDB(t);
  await hashAssets(doc);
  const key = sha(payload);
  for (const id of ["first", "second"]) assert.equal(await db.ps.put(id, doc, { id, updated: 1 }), true);
  const saves = db.transactions.filter(({ scope }) => scope.includes("meshBytes"));
  assert.deepEqual(saves.map(({ scope }) => scope), Array(2).fill(["docs", "entries", "meshBytes"]));
  assert.deepEqual(saves[0].calls.filter(([store]) => store === "meshBytes"), [["meshBytes", "getKey", key], ["meshBytes", "put", key]]);
  assert.deepEqual(saves[1].calls.filter(([store]) => store === "meshBytes"), [["meshBytes", "getKey", key]]);
  assert.equal(db.idle.length, 1);
  for (const id of ["first", "second"]) assert.equal(await db.ps.del(id), true);
  assert.equal(db.idle.length, 1);
  assert.equal(db.stores.meshBytes.has(key), true);
  db.idle.shift()();
  await db.flushed();
  assert.equal(db.stores.meshBytes.has(key), false);
});

test("a legacy inline save loads unchanged, including an orphan in its old asset table", async () => {
  const legacy = JSON.parse(JSON.stringify({ ...doc, assets: { ...doc.assets, orphan: asset } }));
  const embedded = await embedMeshDoc(legacy, () => assert.fail("inline data needs no database"));
  assert.equal(embedded, legacy);
  assert.deepEqual(embedded, { ...doc, assets: { ...doc.assets, orphan: asset } });
});

test("two bodies share a single content-keyed payload, and the project file re-embeds it", async () => {
  const design = { ...doc, bodies: [...doc.bodies, { id: "b2", node: mesh() }] };
  await hashAssets(design);
  const stored = splitMeshDoc(design);
  const content = sha(payload);
  assert.deepEqual(stored.doc, { ...design, assets: { [id]: { kind: "mesh", name: "Mesh", ref: true, content } } });
  assert.deepEqual(stored.bytes, new Map([[content, payload]]));
  let reads = 0;
  const portable = await embedMeshDoc(JSON.parse(JSON.stringify(stored.doc)), (key) => { reads++; return stored.bytes.get(key); });
  assert.equal(reads, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(portable)), design);
  assert.deepEqual(await embedMeshDoc(portable, () => assert.fail("project file needs no database")), design);
});

test("an edited asset under the old logical id keeps earlier checkpoints' bytes", async () => {
  const newer = Uint8Array.of(55, 8, 34, 5);
  const edited = { ...doc, assets: { [id]: { ...asset, data: toB64(newer) } } };
  await Promise.all([hashAssets(doc), hashAssets(edited)]);
  const original = splitMeshDoc(doc), revised = splitMeshDoc(edited);
  const contents = new Map([...original.bytes, ...revised.bytes]);
  assert.equal(contents.size, 2);
  assert.deepEqual([...meshRefs(revised.doc)], [sha(newer)]);
  assert.deepEqual(await embedMeshDoc(original.doc, (key) => contents.get(key)), doc);
  assert.deepEqual(await embedMeshDoc(revised.doc, (key) => contents.get(key)), edited);
});

test("a failed bytes write leaves the previous save intact after one retry", async (t) => {
  const db = await projectDB(t);
  const entry = { id: "previous", updated: 1 };
  const previous = { name: "Previous save" };
  assert.equal(await db.ps.put(entry.id, previous, entry), true);
  let attempts = 0;
  db.failPut((store) => store === "meshBytes" && ++attempts > 0);
  await hashAssets(doc);
  assert.equal(await db.ps.put(entry.id, doc, { ...entry, updated: 2 }), false);
  assert.equal(attempts, 2);
  assert.deepEqual(await db.ps.getDoc(entry.id), previous);
  const { doc: next } = splitMeshDoc(doc);
  await assert.rejects(embedMeshDoc(next, () => undefined), /Missing mesh bytes/);
});

test("pruning drops orphans but keeps group children, boolean tools, and a body's sculpt data", () => {
  const design = {
    bodies: [{ sculpt: { data: "sculpt" }, node: {
      t: "group", children: [{ node: mesh() }], mods: [{ t: "bool", tool: { t: "step", asset: "step" } }],
    } }],
    assets: { [id]: asset, orphan: asset, step: { kind: "step", data: "AAAA" }, sculpt: { kind: "sculpt", data: "AAAA" } },
  };
  const portable = pruneAssets(design);
  assert.deepEqual(Object.keys(portable.assets), [id, "step", "sculpt"]);
  assert.deepEqual(Object.keys(splitMeshDoc(design).doc.assets), [id, "step", "sculpt"]);
  assert.equal(design.assets.orphan, asset);
  assert.deepEqual(splitMeshDoc({ ...design, bodies: [] }).doc.assets, {});
});

test("share links reject the combined asset budget before cloning or encoding", async () => {
  const large = toB64(new Uint8Array(LIMITS.ASSET_BYTES / 2));
  const design = {
    bodies: [{ node: mesh("a") }, { node: mesh("b") }],
    assets: { a: { data: large }, b: { data: large } },
    sketches: [{ image: { src: "data:image/png;base64,AA==" } }],
    toJSON: () => assert.fail("oversize assets must be rejected before cloning"),
  };
  const result = await makeLink(design, "https://example.test/");
  assert.equal(result.reason, "large");
  assert.match(result.message, /Send a project file instead/);
  let cloned = false;
  const exact = { ...design, sketches: [], toJSON: () => { cloned = true; return {}; } };
  await makeLink(exact, "https://example.test/");
  assert.equal(cloned, true, "the exact byte allowance reaches the normal validation");
});

test("blocked upgrade releases queued saves to local storage", async (t) => {
  storageMemory(t);
  const db = await projectDB(t, { legacy: true });
  const result = await Promise.race([db.ps.put("blocked", doc, { id: "blocked", updated: 1 }), new Promise((resolve) => setTimeoutOriginal(() => resolve("hung"), 30))]);
  assert.equal(result, true);
  assert.deepEqual(await db.ps.getDoc("blocked"), doc);
});


test("Recover reports missing mesh bytes when embed throws", async (t) => {
  const storage = storageMemory(t);
  storage.setItem("jumpstart3d.autosave", "on");
  const dom = recoveryDOM(t);
  await projectDB(t, { openStore: false });
  const { projects, recovery, toasts } = startProjects();
  await projects.start();
  await projects._store.ready;
  recovery.setEnabled(true);
  const source = { ...doc, id: "throw-recover", name: "Recover mesh", sketches: [] };
  await hashAssets(source);
  const split = splitMeshDoc(source), time = Date.now();
  await projects._store.saveMeshSnapshots([{ key: "throw-recover|latest", docId: source.id, name: source.name, kind: "latest", time, data: JSON.stringify(split.doc) }], meshRefs(split.doc), split.bytes);
  await recovery.check();
  const button = dom.find((node) => node.id === "rec-open-throw-recover");
  assert(button);
  projects._store.embed = async () => { throw new Error("Missing mesh bytes: test"); };
  await button.events.click();
  assert(toasts.some(([msg]) => /mesh.*missing/i.test(msg)));
});

test("explicit save repeats the mesh failure toast after an autosave failure", async (t) => {
  storageMemory(t);
  recoveryDOM(t);
  const db = await projectDB(t, { openStore: false });
  const { projects, store, toasts } = startProjects();
  await projects.start();
  store.load({ ...doc, id: "loud-failure", sketches: [] });
  db.failPut((name) => name === "docs");
  assert.equal(await projects.saveNow(), false);
  assert.equal(await projects.saveVersion(), false);
  assert.equal(toasts.filter(([message]) => /Couldn't save the full mesh/.test(message)).length, 2);
});

test("gap close immediately backs up an inline mesh rescue", async (t) => {
  const storage = storageMemory(t), db = await projectDB(t, { legacy: "closing" });
  await hashAssets(doc);
  db.ps.putNow("gap-durable", doc, { id: "gap-durable", updated: 3 }, null, 3);
  assert(Object.values(storage).some((value) => typeof value === "string" && value.includes("gap-durable") && value.includes(asset.data)));
});

test("close with missing split bytes retains a rescue record", async (t) => {
  const storage = storageMemory(t), db = await projectDB(t);
  await hashAssets(doc);
  const refDoc = splitMeshDoc(doc).doc;
  db.ps.putNow("missing-split", refDoc, { id: "missing-split", updated: 1 });
  assert(Object.values(storage).some((value) => typeof value === "string" && value.includes("missing-split")));
});

test("inline mesh save failure gives generic storage feedback", async (t) => {
  storageMemory(t); recoveryDOM(t);
  await projectDB(t, { openStore: false });
  const { projects, store, toasts } = startProjects();
  await projects.start();
  const fresh = { ...doc, id: "inline-failure", sketches: [], assets: { [id]: { ...asset } } };
  store.load(fresh);
  projects._store.put = async () => false;
  assert.equal(await projects.saveNow(), false);
  assert(toasts.some(([message]) => /Couldn't save in this browser/.test(message)));
});

test("failed recovery identifies the loaded unsaved design", async (t) => {
  const storage = storageMemory(t), dom = recoveryDOM(t);
  const db = await projectDB(t, { openStore: false });
  const { projects, recovery, toasts } = startProjects();
  await projects.start();
  await projects._store.ready;
  storage.setItem("jumpstart3d.autosave", "on"); recovery.setEnabled(true);
  const source = { ...doc, id: "partial-recover", name: "Partial", sketches: [] };
  await hashAssets(source);
  const split = splitMeshDoc(source), time = Date.now();
  await projects._store.saveMeshSnapshots([{ key: "partial-recover|latest", docId: source.id, name: source.name + " autosave v1", kind: "latest", time, data: JSON.stringify(split.doc) }], meshRefs(split.doc), split.bytes);
  await recovery.check();
  db.failPut((name) => name === "docs");
  await dom.find((node) => node.id === "rec-open-partial-recover").events.click();
  assert(toasts.some(([message]) => /opened.*not saved/i.test(message)));
});

test("WebDAV open prepares mesh assets before writing the object", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/remote.js", import.meta.url), "utf8");
  const put = source.slice(source.indexOf("    const put = async (did, d)"), source.indexOf("    let go = id"));
  assert.match(put, /await Promise\.all\(prepareMeshAssets\(next\)\)/);
  assert.match(put, /ps\.put\(did, next,/);
});

test("sweep retains mesh bytes referenced only by a local rescue", async (t) => {
  const storage = storageMemory(t), db = await projectDB(t);
  await hashAssets(doc);
  const split = splitMeshDoc(doc), key = sha(payload);
  db.stores.meshBytes.set(key, payload);
  storage.setItem("workplane.rescue.v1.other.design", JSON.stringify({ id: "design", doc: JSON.stringify(split.doc) }));
  await db.ps.del("unrelated");
  db.idle.shift()();
  await db.flushed();
  assert(db.stores.meshBytes.has(key));
});

test("a blocked upgrade adopts its late successful connection", async (t) => {
  storageMemory(t);
  const db = await projectDB(t, { legacy: true });
  db.stores.entries.set("existing", { id: "existing", name: "Existing" });
  await nextTask();
  db.finishUpgrade();
  await nextTask();
  assert.equal(db.ps.meshEnabled, true);
  assert((await db.ps.list()).some((entry) => entry.id === "existing"));
});

test("an inline close rescue survives an IndexedDB quota failure", async (t) => {
  const storage = storageMemory(t), db = await projectDB(t);
  const fresh = { ...doc, assets: { [id]: { ...asset } } };
  db.failPut((name) => name === "meta");
  db.ps.putNow("inline-quota", fresh, { id: "inline-quota", updated: 4 });
  await db.flushed();
  assert(Object.values(storage).some((value) => typeof value === "string" && value.includes("inline-quota") && value.includes(asset.data)));
});

test("gap close cannot write an oversized rescue to an already closed v1 connection", async (t) => {
  const storage = storageMemory(t), db = await projectDB(t, { legacy: "closing" });
  storage.setItem = () => { throw new DOMException("Quota", "QuotaExceededError"); };
  db.ps.putNow("gap-quota", doc, { id: "gap-quota", updated: 3 });
  await db.flushed();
  assert.equal([...db.stores.meta.values()].some((record) => record?.id === "gap-quota"), false);
  assert.equal(Object.values(storage).some((value) => typeof value === "string" && value.includes("gap-quota")), false);
});

test("reopening a full-detail group after an asset drop resends the mesh despite a cached build error", (t) => {
  const kernel = new KernelClient({});
  const messages = [];
  kernel.worker = { postMessage: msg => messages.push(msg) };
  kernel.ready = true;
  t.after(() => { clearTimeout(kernel.watchdog); clearTimeout(kernel.noteTimer); });
  const node = { t: "group", children: [{ node: { ...mesh(), fullDetail: true } }] };
  const body = { id: "b1", key: "reopened", node };
  kernel.addAsset(id, "mesh", payload);
  kernel.request([body]);
  const first = messages.find(msg => msg.type === "build");
  kernel.prune(new Set());
  kernel.dropAsset(id);
  kernel.handle({ type: "built", req: first.req, results: [{
    id: body.id, rev: body.key, ok: false,
    error: "Full-detail mesh: Manifold refused this operation (This imported model's data is missing. Import the file again.).",
  }] });
  messages.length = 0;
  kernel.addAsset(id, "mesh", payload);
  kernel.prune(new Set([body.key]));
  kernel.request([body]);
  assert.deepEqual(messages.filter(msg => ["asset", "build"].includes(msg.type)).map(msg => msg.type), ["asset", "build"]);
  const sent = messages.find(msg => msg.type === "build");
  kernel.handle({ type: "built", req: sent.req, results: [{ id: body.id, rev: body.key, ok: true }] });
  assert.equal(kernel.get(body.key).ok, true);
});

test("exporting All bodies to STEP tells the user a full-detail mesh was omitted", async (t) => {
  recoveryDOM(t);
  const { app, store, toasts } = bridge();
  const calls = [];
  app.scene.busy = () => false;
  app.kernel = { queue: new Map(), step: async bodies => { calls.push(bodies); return new ArrayBuffer(8); } };
  const create = document.createElement;
  t.mock.method(document, "createElement", (tag) => Object.assign(create(tag), { click() {} }));
  const timeout = setTimeout;
  t.mock.method(globalThis, "setTimeout", (fn, delay) => timeout(fn, delay).unref());
  initProjects(app);
  store.update(doc => {
    doc.bodies.push({ id: "cad", name: "CAD box", node: { t: "prim", kind: "box", p: {}, mods: [] } },
      { id: "mesh", name: "Imported mesh", node: { ...mesh(), fullDetail: true } });
    doc.assets = { [id]: asset };
  });
  const click = document.getElementById("menu-export").events.click;
  await click({ target: { closest: () => ({ dataset: { act: "step" } }) } });
  await new Promise(resolve => setImmediate(resolve));
  assert.match(toasts.map(([message]) => message).join("\n"), /full.detail.*(?:omitted|not included).*STEP/i);
  assert.deepEqual(calls.flat().map(b => b.node.t), ["prim"]);
});
