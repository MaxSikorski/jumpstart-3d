// jumpstart-3d: Scan Studio file readers (src/scanio.js, from the JumpStart original 3.0.8.62) against hostile files:
// header counts bigger than the file, elements with no properties, PCD without SIZE, GLB node loops, bad triangle
// indices and points that aren't numbers. Each case ran away (memory, time) or let bad data through before the fix.
import test from "node:test";
import assert from "node:assert/strict";
import { readScanFile } from "../src/scanio.js";

const enc = new TextEncoder();
const cat = (...parts) => { const n = parts.reduce((s, p) => s + p.length, 0), out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const f32 = (...v) => new Uint8Array(new Float32Array(v).buffer);
const i32 = (...v) => new Uint8Array(new Int32Array(v).buffer);
const timed = async (fn) => { const t = Date.now(); const r = await fn(); return { r, ms: Date.now() - t }; };

// a GLB: JSON chunk + BIN chunk, both padded to 4 bytes
function glb(json, bin) {
  let j = enc.encode(JSON.stringify(json));
  if (j.length % 4) j = cat(j, enc.encode(" ".repeat(4 - (j.length % 4))));
  if (bin.length % 4) bin = cat(bin, new Uint8Array(4 - (bin.length % 4)));
  const total = 12 + 8 + j.length + 8 + bin.length, h = new DataView(new ArrayBuffer(12)), jh = new DataView(new ArrayBuffer(8)), bh = new DataView(new ArrayBuffer(8));
  h.setUint32(0, 0x46546c67, true); h.setUint32(4, 2, true); h.setUint32(8, total, true);
  jh.setUint32(0, j.length, true); jh.setUint32(4, 0x4e4f534a, true);
  bh.setUint32(0, bin.length, true); bh.setUint32(4, 0x004e4942, true);
  return cat(new Uint8Array(h.buffer), new Uint8Array(jh.buffer), j, new Uint8Array(bh.buffer), bin);
}
const triangle = f32(0, 0, 0, 10, 0, 0, 0, 10, 0);
const triJson = (nodes, extra = {}) => ({
  asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes,
  meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3" }],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }], buffers: [{ byteLength: 36 }], ...extra,
});

test("ASCII PLY: a vertex count far beyond the lines in the file reads only the points that are there", async () => {
  const file = enc.encode("ply\nformat ascii 1.0\nelement vertex 5000000\nproperty float x\nproperty float y\nproperty float z\nend_header\n0 0 0\n10 0 0\n0 10 0\n");
  const { r: s, ms } = await timed(() => readScanFile("big.ply", file));
  assert.equal(s.P.length, 9);
  assert.ok(ms < 1000, `took ${ms} ms`);
  const huge = enc.encode("ply\nformat ascii 1.0\nelement vertex 1000000000000\nproperty float x\nproperty float y\nproperty float z\nend_header\n0 0 0\n10 0 0\n0 10 0\n");
  assert.equal((await readScanFile("huge.ply", huge)).P.length, 9);
});

test("PLY: more points than the device limit is refused before anything is allocated", async () => {
  const file = enc.encode("ply\nformat ascii 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nend_header\n0 0 0\n10 0 0\n0 10 0\n");
  await assert.rejects(readScanFile("big.ply", file, { maxPoints: 2 }), /more than this device/);
});

test("binary PLY: an element with no properties and a count is refused (it looped without reading)", async () => {
  const head = "ply\nformat binary_little_endian 1.0\nelement junk 30000000\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nend_header\n";
  const file = cat(enc.encode(head), triangle);
  await assert.rejects(readScanFile("junk.ply", file), /damaged/);
});

test("binary PLY: a vertex count the bytes can't hold is refused as damaged", async () => {
  const head = "ply\nformat binary_little_endian 1.0\nelement vertex 1000000000\nproperty float x\nproperty float y\nproperty float z\nend_header\n";
  await assert.rejects(readScanFile("cut.ply", cat(enc.encode(head), triangle), { maxPoints: 2e9 }), /damaged|cut short/);
  const list = "ply\nformat binary_little_endian 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nelement face 1\nproperty list uint int vertex_indices\nend_header\n";
  const bigList = cat(enc.encode(list), triangle, new Uint8Array(new Uint32Array([4000000000]).buffer), i32(0, 1, 2));
  await assert.rejects(readScanFile("list.ply", bigList), /damaged|cut short/);
});

test("PLY faces: indices that are negative, too big or not numbers are dropped", async () => {
  const ascii = enc.encode("ply\nformat ascii 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nelement face 3\nproperty list uchar int vertex_indices\nend_header\n0 0 0\n10 0 0\n0 10 0\n3 0 -1 99999999\n3 0 1 x\n3 0 1 2\n");
  assert.deepEqual([...(await readScanFile("a.ply", ascii)).I], [0, 1, 2]);
  const head = "ply\nformat binary_little_endian 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nelement face 2\nproperty list uchar int vertex_indices\nend_header\n";
  const bin = cat(enc.encode(head), triangle, new Uint8Array([3]), i32(0, -1, 2), new Uint8Array([3]), i32(2, 1, 0));
  assert.deepEqual([...(await readScanFile("b.ply", bin)).I], [2, 1, 0]);
});

test("PLY: a point that isn't a number is dropped with its triangles, and the rest are renumbered", async () => {
  const ascii = enc.encode("ply\nformat ascii 1.0\nelement vertex 4\nproperty float x\nproperty float y\nproperty float z\nelement face 2\nproperty list uchar int vertex_indices\nend_header\nnan 0 0\n0 0 0\n10 0 0\n0 10 0\n3 0 1 2\n3 1 2 3\n");
  const s = await readScanFile("n.ply", ascii);
  assert.equal(s.P.length, 9);
  assert.ok([...s.P].every(Number.isFinite));
  assert.deepEqual([...s.I], [0, 1, 2]);
});

test("OBJ: faces pointing past the points or at words are dropped; NaN points go", async () => {
  const obj = enc.encode("v nan 0 0\nv 0 0 0\nv 10 0 0\nv 0 10 0\nf 2 3 500000\nf a b c\nf 1 2 3\nf 2 3 4\n");
  const s = await readScanFile("t.obj", obj);
  assert.equal(s.P.length, 9);
  assert.ok([...s.P].every(Number.isFinite));
  assert.deepEqual([...s.I], [0, 1, 2]);
});

test("PCD binary without SIZE/TYPE is refused (it read offset 0 over and over for POINTS points)", async () => {
  const file = cat(enc.encode("# .PCD v0.7\nVERSION 0.7\nFIELDS x y z\nCOUNT 1 1 1\nWIDTH 5000000\nHEIGHT 1\nPOINTS 5000000\nDATA binary\n"), f32(1, 2, 3));
  await assert.rejects(readScanFile("a.pcd", file), /SIZE|damaged/);
});

test("PCD: a POINTS count beyond the data reads only what is there", async () => {
  const ascii = enc.encode("# .PCD v0.7\nVERSION 0.7\nFIELDS x y z\nSIZE 4 4 4\nTYPE F F F\nCOUNT 1 1 1\nWIDTH 10000000\nHEIGHT 1\nPOINTS 10000000\nDATA ascii\n0 0 0\n10 0 0\n0 10 0\n");
  assert.equal((await readScanFile("a.pcd", ascii)).P.length, 9);
  const bin = cat(enc.encode("# .PCD v0.7\nVERSION 0.7\nFIELDS x y z\nSIZE 4 4 4\nTYPE F F F\nCOUNT 1 1 1\nWIDTH 5000000\nHEIGHT 1\nPOINTS 5000000\nDATA binary\n"), triangle);
  await assert.rejects(readScanFile("b.pcd", bin), /damaged|cut short/);
  const ok = cat(enc.encode("# .PCD v0.7\nVERSION 0.7\nFIELDS x y z\nSIZE 4 4 4\nTYPE F F F\nCOUNT 1 1 1\nWIDTH 3\nHEIGHT 1\nPOINTS 3\nDATA binary\n"), triangle);
  assert.equal((await readScanFile("c.pcd", ok)).P.length, 9);
});

test("GLB: a node that is its own child is read once (it never ended before)", async () => {
  const s = await readScanFile("cycle.glb", glb(triJson([{ mesh: 0, children: [0] }]), triangle));
  assert.equal(s.P.length, 9);
  assert.equal(s.I.length, 3);
});

test("GLB: nodes nested deeper than 32 levels stop at 32", async () => {
  const nodes = Array.from({ length: 40 }, (_, i) => (i < 39 ? { mesh: 0, children: [i + 1] } : { mesh: 0 }));
  const s = await readScanFile("deep.glb", glb(triJson(nodes), triangle));
  assert.equal(s.P.length / 3, 32 * 3);
});

test("GLB: the total point count is capped, and an accessor bigger than its bytes is refused", async () => {
  await assert.rejects(readScanFile("t.glb", glb(triJson([{ mesh: 0 }]), triangle), { maxPoints: 2 }), /more than this device/);
  const big = triJson([{ mesh: 0 }]);
  big.accessors[0].count = 1e9;
  await assert.rejects(readScanFile("big.glb", glb(big, triangle)), /damaged/);
  const proto = triJson([{ mesh: 0 }]);
  proto.accessors[0].type = "constructor";
  await assert.rejects(readScanFile("p.glb", glb(proto, triangle)), /damaged/);
});

test("GLB: an index pointing outside its own primitive's points is dropped", async () => {
  const json = triJson([{ mesh: 0 }]);
  json.meshes[0].primitives[0].indices = 1;
  json.accessors.push({ bufferView: 1, componentType: 5125, count: 6, type: "SCALAR" });
  json.bufferViews.push({ buffer: 0, byteOffset: 36, byteLength: 24 });
  const s = await readScanFile("i.glb", glb(json, cat(triangle, i32(0, 1, 7, 2, 1, 0))));
  assert.deepEqual([...s.I], [2, 1, 0]);
});

test("a good PLY still reads the same (points, colors, triangles)", async () => {
  const ply = enc.encode("ply\nformat ascii 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nelement face 1\nproperty list uchar int vertex_indices\nend_header\n0 0 0 255 0 0\n10 0 0 0 255 0\n0 10 0 0 0 255\n3 0 1 2\n");
  const s = await readScanFile("good.ply", ply);
  assert.deepEqual([...s.P], [0, 0, 0, 10, 0, 0, 0, 10, 0]);
  assert.deepEqual([...s.C], [255, 0, 0, 0, 255, 0, 0, 0, 255]);
  assert.deepEqual([...s.I], [0, 1, 2]);
  assert.equal(s.unit, "mm");
});

// jumpstart-3d: review fixes (rf-scan) for the 3.0.8.62 port
test("PCD: compressed or unknown data is refused before the points are allocated (S4)", async () => {
  // a POINTS count no typed array can hold: before the fix the points were allocated first, so this threw a RangeError
  const hdr = (kind) => enc.encode(`# .PCD v0.7\nVERSION 0.7\nFIELDS x y z\nSIZE 4 4 4\nTYPE F F F\nCOUNT 1 1 1\nWIDTH 1000000000000000\nHEIGHT 1\nPOINTS 1000000000000000\nDATA ${kind}\n`);
  await assert.rejects(readScanFile("c.pcd", cat(hdr("binary_compressed"), triangle), { maxPoints: 1e16 }), /Compressed PCD/);
  await assert.rejects(readScanFile("u.pcd", cat(hdr("mystery"), triangle), { maxPoints: 1e16 }), /mystery.*can't be read|can't be read.*mystery/);
});

test("binary PLY: a property type named toString (or any name off the list) is refused as damaged (S5)", async () => {
  for (const t of ["toString", "constructor", "__proto__", "valueOf"]) {
    const head = `ply\nformat binary_little_endian 1.0\nelement vertex 1000\nproperty ${t} x\nproperty float y\nproperty float z\nend_header\n`;
    await assert.rejects(readScanFile("t.ply", cat(enc.encode(head), triangle)), /unknown number type/, t);
    const list = `ply\nformat binary_little_endian 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nelement face 1\nproperty list uchar ${t} vertex_indices\nend_header\n`;
    await assert.rejects(readScanFile("l.ply", cat(enc.encode(list), triangle, new Uint8Array([3]), i32(0, 1, 2))), /unknown number type/, t);
  }
});

test("3MF: the file's own unit is used; a 1 mm part stays 1 mm (it came in at 1000 mm), a unitless STL still guesses (S6)", async () => {
  const { makeZip } = await import("../src/util.js");
  const tet = (s) => `<object id="1" type="model"><mesh><vertices>${[[0, 0, 0], [s, 0, 0], [0, s, 0], [0, 0, s]].map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join("")}</vertices><triangles>${[[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]].map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join("")}</triangles></mesh></object>`;
  const three = async (unit, s) => new Uint8Array(await makeZip([{ name: "3D/3dmodel.model", data: enc.encode(`<model unit="${unit}"><resources>${tet(s)}</resources><build><item objectid="1"/></build></model>`) }]).arrayBuffer());
  const size = (s) => { let mx = -Infinity, mn = Infinity; for (let i = 0; i < s.P.length; i += 3) { mx = Math.max(mx, s.P[i]); mn = Math.min(mn, s.P[i]); } return mx - mn; };
  const mm = await readScanFile("tiny.3mf", await three("millimeter", 1));
  assert.equal(mm.unit, "mm");
  assert.ok(Math.abs(size(mm) - 1) < 1e-4, `1 mm part read as ${size(mm)} mm`);
  const metre = await readScanFile("m.3mf", await three("meter", 0.002));
  assert.ok(Math.abs(size(metre) - 2) < 1e-3, `2 mm part in metres read as ${size(metre)} mm`);
  // STL has no unit: a tiny one is still taken as metres
  const stl = new Uint8Array(84 + 50);
  new DataView(stl.buffer).setUint32(80, 1, true);
  new Uint8Array(stl.buffer, 84 + 12, 36).set(new Uint8Array(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer));
  const st = await readScanFile("tiny.stl", stl);
  assert.equal(st.unit, "m");
});
