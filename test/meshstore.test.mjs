import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { contentId, toB64 } from "../src/meshimport.js";
import { assetPayload, embedMeshDoc, meshRefs, prepareMeshAssets, pruneAssets, splitMeshDoc } from "../src/meshstore.js";
import { LIMITS, makeLink } from "../src/sharelink.js";
import { openProjectStore } from "../src/projstore.js";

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
async function projectDB(t, { legacy = false, fresh = false } = {}) {
  const stores = Object.fromEntries(["docs", "entries", "meta", "meshBytes", "meshRecovery"].map((name) => [name, new Map()]));
  const transactions = [], created = [];
  let tail = Promise.resolve(), failPut;
  const idle = [];
  const db = {
    version: legacy ? 1 : 2,
    createObjectStore(name) { created.push(name); },
    close() {},
    transaction(names, mode) {
      const scope = [names].flat(), requests = [];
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
            get: (key) => queue("get", key, (map) => map.get(key)),
            getKey: (key) => queue("getKey", key, (map) => map.has(key) ? key : undefined),
            getAllKeys: () => queue("getAllKeys", undefined, (map) => [...map.keys()]),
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
  t.mock.method(globalThis, "setTimeout", (fn, delay) => delay === 3000 ? 0 : setTimeoutOriginal(fn, delay));
  t.after(() => { delete globalThis.indexedDB; delete globalThis.IDBKeyRange; delete globalThis.requestIdleCallback; });
  globalThis.requestIdleCallback = (callback) => idle.push(callback);
  globalThis.indexedDB = { open: (_name, version) => {
    const request = { result: db };
    queueMicrotask(() => {
      if (legacy && version > db.version) request.onblocked();
      else if (fresh) {
        let aborted = false;
        request.transaction = { abort() { aborted = true; } };
        request.onupgradeneeded({ oldVersion: 0 });
        if (aborted) request.onerror();
        else { assert.equal(version, 2); request.onsuccess(); }
      } else request.onsuccess();
    });
    return request;
  } };
  globalThis.IDBKeyRange = { bound: (...args) => args };
  const ps = openProjectStore();
  assert.equal(await ps.ready, "idb");
  transactions.length = 0;
  return {
    ps, stores, transactions, idle, created,
    flushed: () => tail,
    failPut: (predicate) => { failPut = predicate; },
  };
}
const setTimeoutOriginal = globalThis.setTimeout;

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

test("an older tab holding v1 still allows inline mesh saves and rescue in IndexedDB", async (t) => {
  const db = await projectDB(t, { legacy: true });
  await hashAssets(doc);
  const entry = { id: "legacy-mesh", updated: 1 };
  assert.equal(await db.ps.put(entry.id, doc, entry), true);
  assert.deepEqual(JSON.parse(db.stores.docs.get(entry.id)), doc);
  assert.deepEqual(await db.ps.getDoc(entry.id), doc);
  db.ps.putNow(entry.id, doc, entry);
  await db.flushed();
  assert.deepEqual(JSON.parse([...db.stores.meta.values()].find((r) => r.id === entry.id).doc), doc);
  assert.equal(db.transactions.some(({ scope }) => scope.includes("meshBytes")), false);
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
