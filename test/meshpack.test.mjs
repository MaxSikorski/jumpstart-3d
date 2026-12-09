// jumpstart-3d: built meshes packed into a project file (src/meshpack.js). A multicolour group's faceKids (the JumpStart original 3.0.8.5)
// must come back as an Int16Array, files from before must still open, and a damaged value must not reach scene.js (faceKids.forEach).
import { test } from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { packMesh, unpackMesh } from "../src/meshpack.js";

const mesh = () => ({
  vertices: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
  triangles: new Uint32Array([0, 1, 2]),
  faceGroups: [[0, 3], [3, 0], [3, 0]],
  faceKids: new Int16Array([0, 1, -1]),
  volume: 1,
});
// the JSON inside a packed string ("g:" gzip or "j:" plain, both base64)
const jsonOf = (str) => {
  const raw = Buffer.from(str.slice(2), "base64");
  return JSON.parse((str.startsWith("g:") ? gunzipSync(raw) : raw).toString("utf8"));
};
// a packed string from JSON text, as an older build (or a crafted file) wrote it
const packJson = (obj) => "j:" + Buffer.from(JSON.stringify(obj)).toString("base64");

test("faceKids survives a project-file round trip as an Int16Array", async () => {
  const out = await unpackMesh(await packMesh(mesh()));
  assert.ok(out.faceKids instanceof Int16Array, "faceKids is an Int16Array again");
  assert.deepEqual([...out.faceKids], [0, 1, -1]);
  assert.equal(typeof out.faceKids.forEach, "function");
  assert.ok(out.vertices instanceof Float32Array && out.triangles instanceof Uint32Array);
  assert.deepEqual([...out.triangles], [0, 1, 2]);
});

test("Int16Array and Int8Array fields round trip", async () => {
  const out = await unpackMesh(await packMesh({ a: new Int16Array([-32768, 5, 32767]), b: new Int8Array([-128, 3, 127]) }));
  assert.ok(out.a instanceof Int16Array);
  assert.deepEqual([...out.a], [-32768, 5, 32767]);
  assert.ok(out.b instanceof Int8Array);
  assert.deepEqual([...out.b], [-128, 3, 127]);
});

test("faceKids is written as a plain list, so the JumpStart original 3.0.8.62 can still call forEach on it", async () => {
  const json = jsonOf(await packMesh(mesh()));
  assert.deepEqual(json.faceKids, [0, 1, -1]);
  assert.equal(json.vertices.$t, "Float32Array"); // the other arrays keep the format both apps read
});

test("an older file's faceKids object opens as an Int16Array", async () => {
  // what the earlier meshpack wrote for an Int16Array: JSON.stringify of a typed array it did not know
  const old = packJson({ faceGroups: [[0, 3], [3, 0], [3, 0]], faceKids: { 0: 0, 1: 1, 2: -1 } });
  const out = await unpackMesh(old);
  assert.ok(out.faceKids instanceof Int16Array);
  assert.deepEqual([...out.faceKids], [0, 1, -1]);
});

test("a damaged faceKids is dropped (the body shows in one colour)", async () => {
  for (const bad of [5, "0,1", true, { 1: 0, 0: 1, x: 2 }, { 0: 0.5 }, [0, 99999], [0, -2], { $t: "Float32Array", d: "AAAAAA==" }]) {
    const out = await unpackMesh(packJson({ faceGroups: [[0, 3]], faceKids: bad }));
    assert.equal(out.faceKids, undefined, "dropped: " + JSON.stringify(bad));
    assert.ok(!("faceKids" in out));
  }
});

test("a crafted type name cannot reach the object prototype", async () => {
  const out = await unpackMesh(packJson({ v: { $t: "constructor", d: "AAAA" }, w: { $t: "__proto__", d: "AAAA" } }));
  assert.deepEqual(out.v, { $t: "constructor", d: "AAAA" });
  assert.ok(!(out.v instanceof ArrayBuffer));
});

// jumpstart-3d: review finding C3 (3.0.8.62 port). A built mesh is gzip inside the file, so a few kilobytes can unpack to gigabytes
// before anything checks it: unpacking is capped per mesh and per Open / convert request (LIMITS), and stops as soon as a cap is passed.
import { gzipSync } from "node:zlib";
const meshpack = await import("../src/meshpack.js");
const bomb = (n) => "g:" + gzipSync(Buffer.from(JSON.stringify({ pad: "x".repeat(n) }))).toString("base64");

test("a gzip bomb in a built mesh is refused, not unpacked in full", async (t) => {
  const { LIMITS } = meshpack;
  assert.ok(LIMITS && LIMITS.mesh > 0, "the caps are exported");
  const saved = { ...LIMITS };
  t.after(() => Object.assign(LIMITS, saved));
  LIMITS.mesh = 1 << 20; // 1 MiB a mesh for this test
  const str = bomb(20 << 20); // 20 MiB of JSON in about 20 KB
  assert.ok(str.length < 100000);
  await assert.rejects(meshpack.unpackMesh(str), /too big/);
  const ok = await meshpack.unpackMesh(bomb(1000));
  assert.equal(ok.pad.length, 1000, "a small mesh still opens");
});

test("all the meshes of one request share one budget", async (t) => {
  const { LIMITS } = meshpack;
  const saved = { ...LIMITS };
  t.after(() => Object.assign(LIMITS, saved));
  LIMITS.convert = 3 << 20; // 3 MiB for the whole request
  const budget = meshpack.unpackBudget("convert");
  assert.equal(budget.left, 3 << 20);
  await meshpack.unpackMesh(bomb(1 << 20), budget);
  await meshpack.unpackMesh(bomb(1 << 20), budget);
  await assert.rejects(meshpack.unpackMesh(bomb(1 << 20), budget), /too big/, "the third mesh is over the request's total");
  assert.ok(budget.left <= 0, "what the refused mesh expanded is charged too, so the budget is spent"); // jumpstart-3d: rf2-seed
  // plain (not gzipped) meshes count too
  await assert.rejects(meshpack.unpackMesh(packJson({ pad: "y".repeat(2 << 20) }), { left: 1 << 20 }), /too big/);
  assert.equal(meshpack.unpackBudget("nope").left, LIMITS.open, "an unknown kind gets the Open cap");
});

// jumpstart-3d: second review (rf2-seed). A refused mesh was expanded up to its cap but charged nothing, so a file with many over-limit
// meshes could expand the per-mesh cap again for each one. Every byte expanded is charged, kept or refused, and once the request's
// budget is spent nothing more is unpacked.
test("refused over-limit meshes use up the request's budget", async (t) => {
  const { LIMITS } = meshpack;
  const saved = { ...LIMITS };
  t.after(() => Object.assign(LIMITS, saved));
  LIMITS.mesh = 1 << 20; // 1 MiB a mesh
  const budget = { left: 3 << 20 }; // 3 MiB for the whole request
  let expanded = 0;
  for (let i = 0; i < 6; i++) {
    const before = budget.left;
    await assert.rejects(meshpack.unpackMesh(bomb(20 << 20), budget), /too big/);
    expanded += Math.max(0, before - budget.left);
  }
  assert.ok(expanded <= (3 << 20) + (1 << 20), "six refused bombs expand at most the request's budget (plus one chunk), not 6 MiB: " + expanded);
  assert.ok(budget.left <= 0, "the budget is spent");
  await assert.rejects(meshpack.unpackMesh(bomb(10), budget), /too big/, "once spent, even a small mesh is not unpacked");
  // a plain (not gzipped) mesh just over the cap is decoded, refused, and charged too (a far bigger one is refused by its length first)
  const plain = { left: 3 << 20 };
  await assert.rejects(meshpack.unpackMesh(packJson({ pad: "y".repeat((1 << 20) + 1000) }), plain), /too big/);
  assert.ok(plain.left < 2 << 20, "the plain mesh's bytes were charged");
});
