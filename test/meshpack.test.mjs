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
