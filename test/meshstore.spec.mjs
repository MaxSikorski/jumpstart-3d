import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { contentId, packMesh, parseSTL, toB64 } from "../src/meshimport.js";
import { makeFullDetailStl } from "./fixtures/full-detail-mesh.mjs";
import { body, boot, exportBytes, newDoc, reload, waitIdle } from "./helpers.mjs";

const small = makeFullDetailStl({ small: true });
const mesh = parseSTL(small.buffer.slice(small.byteOffset, small.byteOffset + small.byteLength));
const quotaText = "Couldn't save the full mesh in this browser. Download the project file to keep it.";

function scaledStl(scale) {
  const bytes = Buffer.from(small);
  for (let facet = 84; facet < bytes.length; facet += 50) {
    for (let i = facet + 12; i < facet + 48; i += 4) bytes.writeFloatLE(bytes.readFloatLE(i) * scale, i);
  }
  return bytes;
}

async function importSTL(page, bytes = small, name = "sphere.stl") {
  await page.evaluate(async ({ data, name }) => {
    const file = new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name, { type: "model/stl" });
    await window.__app.advanced.openModelFile(file);
  }, { data: bytes.toString("base64"), name });
}

const live = (page) => page.evaluate(() => {
  const { doc } = window.__store, scene = window.__app.scene;
  return {
    id: doc.id, name: doc.name,
    bodies: doc.bodies.map((b) => ({
      triangles: (scene.views.get(b.id)?.data?.triangles.length || 0) / 3,
      volume: scene.views.get(b.id)?.data?.volume,
      error: scene.errors.get(b.id) || null,
    })),
  };
});

const saved = (page, id) => page.evaluate(async (id) => {
  const request = (q) => new Promise((resolve, reject) => {
    q.onsuccess = () => resolve(q.result);
    q.onerror = () => reject(q.error);
  });
  const db = await request(indexedDB.open("jumpstart3d-projects"));
  try {
    const tx = db.transaction(["docs", "meshBytes", "meshRecovery"]);
    const [raw, keys, snapshots] = await Promise.all([
      request(tx.objectStore("docs").get(id)),
      request(tx.objectStore("meshBytes").getAllKeys()),
      request(tx.objectStore("meshRecovery").getAll()),
    ]);
    return { doc: raw ? JSON.parse(raw) : null, keys, snapshots };
  } finally { db.close(); }
}, id);

async function downloadBytes(download) {
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  return Buffer.concat(chunks);
}

test("STL autosaves reload, a checkpoint retains the mesh, and its download opens with fresh storage", async ({ page, browser }, info) => {
  await boot(page, info);
  await importSTL(page);
  await waitIdle(page);
  const first = await live(page);
  expect(first.bodies).toHaveLength(1);
  const [{ triangles, error }] = first.bodies;
  expect(error).toBeNull();
  expect(triangles).toBeGreaterThan(0);

  await expect.poll(async () => (await saved(page, first.id)).doc?.bodies.length).toBe(1);
  const initial = await saved(page, first.id);
  const asset = initial.doc.bodies[0].node.asset;
  const content = createHash("sha256").update(Buffer.from(await page.evaluate((id) => window.__store.doc.assets[id].data, asset), "base64")).digest("hex");
  expect(initial.keys).toEqual([content]);
  expect(initial.doc.assets[asset]).toMatchObject({ kind: "mesh", ref: true, content });
  expect(initial.doc.assets[asset]).not.toHaveProperty("data");

  if (await page.locator("#btn-autosave").isVisible()) await page.click("#btn-autosave");
  else { await page.click("#btn-theme"); await page.click("#cz-autosave"); }
  const checkpointOf = async () => (await saved(page, first.id)).snapshots.find((r) => r.docId === first.id && r.kind === "checkpoint");
  await expect.poll(async () => (await checkpointOf())?.name).toEqual(expect.any(String));
  const checkpoint = await checkpointOf();
  await page.evaluate(() => window.__store.update((d) => { d.name = "Second mesh autosave"; }, "Rename"));
  await expect.poll(async () => (await saved(page, first.id)).doc?.name).toBe("Second mesh autosave");
  await expect.poll(async () => (await saved(page, first.id)).snapshots.find((r) => r.key === first.id + "|latest")?.data).toContain("Second mesh autosave");
  expect((await saved(page, first.id)).keys).toEqual([content]);

  await reload(page);
  await page.waitForFunction(() => window.__app?.projects.started);
  await waitIdle(page);
  expect(await live(page)).toMatchObject({ id: first.id, name: "Second mesh autosave", bodies: [{ triangles, error: null }] });

  await page.evaluate(() => window.__store.update((d) => { d.bodies = []; }, "Delete mesh"));
  await expect.poll(async () => (await saved(page, first.id)).doc?.assets).toEqual({});
  expect((await saved(page, first.id)).keys).toEqual([content]);
  await page.click("#btn-projects");
  await page.click("#btn-autosaves");
  const row = page.getByRole("dialog", { name: "Autosaves" }).locator(".recrow").filter({ hasText: "checkpoint" });
  await row.filter({ has: page.getByText(checkpoint.name, { exact: true }) }).getByRole("button", { name: "Open copy" }).click();
  await expect.poll(async () => (await live(page)).id).not.toBe(first.id);
  await waitIdle(page);
  const restored = await live(page);
  expect(restored.id).not.toBe(first.id);
  expect(restored.bodies).toMatchObject([{ triangles, error: null }]);

  const { name, bytes } = await exportBytes(page, "json");
  const portable = JSON.parse(bytes).doc;
  expect(Object.keys(portable.assets)).toEqual([asset]);
  expect(portable.assets[asset].data).toEqual(expect.any(String));
  expect(portable.assets[asset]).not.toHaveProperty("ref");
  const context = await browser.newContext({ serviceWorkers: "block", acceptDownloads: true });
  try {
    const fresh = await context.newPage();
    await boot(fresh, info);
    expect((await saved(fresh, portable.id)).keys).toEqual([]);
    await fresh.locator("#file-import").setInputFiles({ name, mimeType: "application/json", buffer: bytes });
    await expect.poll(async () => (await live(fresh)).bodies.length).toBe(1);
    await waitIdle(fresh);
    expect((await live(fresh)).bodies).toMatchObject([{ triangles, error: null }]);
  } finally { await context.close(); }
});

test("a quota error keeps the previous save and offers a self-contained download", async ({ page }, info) => {
  await boot(page, info);
  await importSTL(page);
  const { id } = await live(page);
  await expect.poll(async () => (await saved(page, id)).doc?.bodies.length).toBe(1);
  const before = await saved(page, id);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "meshBytes") throw new DOMException("Test quota", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  await importSTL(page, scaledStl(1.5), "second-sphere.stl");
  const toast = page.locator("#toasts .toast").filter({ hasText: quotaText });
  await expect(toast).toBeVisible();
  expect(await saved(page, id)).toEqual(before);
  const [download] = await Promise.all([page.waitForEvent("download"), toast.getByRole("button", { name: "Download", exact: true }).click()]);
  const { doc } = JSON.parse(await downloadBytes(download));
  expect(doc.bodies).toHaveLength(2);
  expect(Object.keys(doc.assets)).toHaveLength(2);
  for (const asset of Object.values(doc.assets)) {
    expect(asset.data).toEqual(expect.any(String));
    expect(asset).not.toHaveProperty("ref");
  }
  expect(await saved(page, id)).toEqual(before);
});

test("Discard on a mesh recovery prompt keeps a newer inline recovery record", async ({ page }, info) => {
  await boot(page, info);
  const packed = packMesh(mesh), id = contentId(packed);
  const old = newDoc("Older imported mesh", "beginner", {
    id: "recovery-race",
    bodies: [body("b1", "Mesh", { t: "mesh", asset: id, mods: [] })],
  });
  const content = createHash("sha256").update(packed).digest("hex");
  old.assets = { [id]: { kind: "mesh", name: "Mesh", ref: true, content } };
  const key = old.id + "|latest", time = Date.now();
  const record = { key, docId: old.id, name: old.name, kind: "latest", time, data: JSON.stringify(old) };
  await page.evaluate(async ({ record, content, packed }) => {
    const { projects, recovery } = window.__app;
    const value = Uint8Array.from(atob(packed), (c) => c.charCodeAt(0));
    if (!await projects._store.saveMeshSnapshots([record], new Set([content]), new Map([[content, value]]))) throw Error("Could not seed mesh recovery");
    recovery.setEnabled(true);
    await recovery.check();
  }, { record, content, packed: toB64(packed) });
  const prompt = page.getByRole("dialog", { name: "Recover unsaved work" }).last();
  const row = prompt.locator(".recrow").filter({ hasText: old.name });
  await expect(row).toBeVisible();
  const newer = { ...record, time: time + 1, name: "Newer edit without the mesh", data: JSON.stringify({ ...old, assets: {}, bodies: [] }) };
  await page.evaluate((record) => new Promise((resolve, reject) => {
    const open = indexedDB.open("jumpstart3d-recovery");
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction("snaps", "readwrite");
      tx.objectStore("snaps").put(record);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
    open.onerror = () => reject(open.error);
  }), newer);
  await row.getByRole("button", { name: "Discard" }).click();
  await expect.poll(async () => (await saved(page, old.id)).snapshots.some((r) => r.key === key)).toBe(false);
  const retained = await page.evaluate(async (key) => (await window.__app.recovery.all()).find((r) => r.key === key), key);
  expect(retained).toMatchObject(newer);
});

test("reloading a body's asset id with new bytes rebuilds the visible mesh", async ({ page }, info) => {
  await boot(page, info);
  await importSTL(page);
  await waitIdle(page);
  const first = await live(page);
  expect(first.bodies).toHaveLength(1);
  expect(first.bodies[0].error).toBeNull();
  expect(first.bodies[0].volume).toBeGreaterThan(0);
  const bigger = packMesh({ V: mesh.V.map((x) => x * 2), I: mesh.I });
  await page.evaluate((data) => {
    const { doc } = window.__store, id = doc.bodies[0].node.asset;
    const changed = { ...doc, assets: { ...doc.assets, [id]: { ...doc.assets[id], data } } };
    window.__store.load(changed);
  }, toB64(bigger));
  await waitIdle(page);
  const revised = await live(page);
  expect(revised.bodies[0].error).toBeNull();
  expect(revised.bodies[0].volume / first.bodies[0].volume).toBeCloseTo(8, 4);
});

test("oversized share links offer a project file", async ({ page }, info) => {
  await boot(page, info);
  const copies = 16, V = new Float32Array(mesh.V.length * copies), I = new Uint32Array(mesh.I.length * copies);
  for (let i = 0; i < copies; i++) {
    V.set(mesh.V.map((n, j) => j % 3 === 0 ? n + i * 45 : n), i * mesh.V.length);
    I.set(mesh.I.map((n) => n + i * mesh.V.length / 3), i * mesh.I.length);
  }
  const packed = packMesh({ V, I }), id = contentId(packed);
  expect(packed.length).toBeGreaterThan(256 * 1024);
  const doc = newDoc("Large share", "beginner", {
    bodies: [body("b1", "Mesh", { t: "mesh", asset: id, mods: [] })],
    assets: { [id]: { kind: "mesh", data: toB64(packed), name: "Mesh" } },
  });
  await page.evaluate((d) => window.__store.load(d), doc);
  await page.click("#btn-export");
  await page.click("#btn-share-link");
  await expect(page.locator("#share-note")).toHaveText("This design is too large for a reliable share link. Send a project file instead.");
  await expect(page.getByRole("button", { name: "Copy link", exact: true })).toBeDisabled();
  const file = page.getByRole("button", { name: "Save project file instead", exact: true });
  const [download] = await Promise.all([page.waitForEvent("download"), file.click()]);
  expect(JSON.parse(await downloadBytes(download)).doc.assets[id].data).toBe(doc.assets[id].data);
});
