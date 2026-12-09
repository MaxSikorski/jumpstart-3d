// jumpstart-3d: Scan Studio guard (src/scanguard.js) for the JumpStart original 3.0.8.62 port: .jsscan projects rebuilt
// from known fields, the closed-form view-angle difference, settings clamps, clean triangles and points, the undo
// memory budget and the camera-stream ownership check.
import test from "node:test";
import assert from "node:assert/strict";
import {
  angDiff, cleanAngle, cleanParams, voxelSize, cleanTriangles, cleanScan, cleanMesh, trimUndo, snapshotBytes,
  adoptStream, parseScanProject, DEFAULT_PARAMS, PROJECT_LIMITS, VOXEL_BUDGET,
} from "../src/scanguard.js";

const enc = new TextEncoder();
// a .jsscan laid out exactly as Scan Studio's saveProject writes it: magic, header length, JSON, then the parts
function project(build) {
  const parts = [];
  let off = 0;
  const put = (u8) => { const r = { off, len: u8.byteLength }; parts.push(u8); off += u8.byteLength; return r; };
  const arr = (a, type) => ({ ...put(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)), type: type || a.constructor.name });
  const meta = build(put, arr);
  const head = enc.encode(JSON.stringify(meta)), len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, head.length, true);
  const all = [enc.encode("JS3DSCAN1\n"), len, head, ...parts], out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of all) { out.set(p, o); o += p.length; }
  return out;
}
const tri = () => ({ V: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]), I: new Uint32Array([0, 1, 2]), C: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]) });
const goodMeta = (put, arr) => {
  const m = tri();
  return {
    app: "jumpstart-scanstudio", v: 1, level: "high", quality: "fine", color: false, params: { votes: 3, tol: 0.4, focal: 900, cells: 0.8 }, device: "photos",
    frames: [{ W: 1600, H: 1200, ang: { az: 30, el: 20 }, photo: true, name: "a.jpg", img: put(enc.encode("jpegbytes")) }],
    scans: [
      { name: "Mug", source: "photos", visible: true, unitNow: "mm", V: arr(m.V), I: arr(m.I), MC: arr(m.C), P: null, C: null, N: null },
      { name: "Cloud", source: "file", visible: false, unitNow: null, V: null, I: null, MC: null, P: arr(new Float32Array([1, 2, 3, 4, 5, 6])), C: arr(new Uint8Array([9, 9, 9, 8, 8, 8])), N: null },
    ],
  };
};

test("angDiff is closed form: a huge angle answers at once (the loop never ended), wraps to -180..180", () => {
  const t = Date.now();
  const d = angDiff(1e19, 10);
  assert.ok(Date.now() - t < 50);
  assert.ok(d >= -180 && d <= 180);
  assert.equal(angDiff(190, 0), -170);
  assert.equal(angDiff(-190, 0), 170);
  assert.equal(angDiff(10, 350), 20);
  assert.equal(angDiff(350, 10), -20);
  assert.equal(angDiff(725, 0), 5);
  assert.equal(Math.abs(angDiff(180, 0)), 180);
  assert.equal(angDiff(NaN, 0), 180);
  assert.equal(angDiff(Infinity, 0), 180);
});

test("cleanAngle keeps finite angles inside -360..360 and drops the rest", () => {
  assert.deepEqual(cleanAngle({ az: 30, el: -10, extra: "x" }), { az: 30, el: -10 });
  for (const bad of [{ az: 1e19, el: 0 }, { az: "30", el: 0 }, { az: NaN, el: 0 }, { az: 0 }, null, [30, 10], "north"]) assert.equal(cleanAngle(bad), null);
});

test("cleanParams clamps to the High panel's ranges and keeps only its four settings", () => {
  const p = cleanParams(JSON.parse('{"cells":0.05,"votes":1e9,"tol":7,"focal":-5,"__proto__":{"polluted":1},"evil":1}'));
  assert.deepEqual(p, { votes: 100, tol: 1, focal: 0, cells: 0.1 });
  assert.equal(Object.getPrototypeOf(p), Object.prototype);
  assert.deepEqual(cleanParams({ cells: -3, votes: 2.6, tol: "x", focal: Infinity }), { votes: 3, tol: 0.5, focal: 0, cells: 0 });
  assert.deepEqual(cleanParams({ cells: 99 }, { votes: 5, tol: 0.2, focal: 800, cells: 0 }), { votes: 5, tol: 0.2, focal: 800, cells: 20 });
  assert.deepEqual(cleanParams(null), { ...DEFAULT_PARAMS });
});

test("voxelSize raises a tiny voxel until the grid fits the budget, and leaves a sensible one alone", () => {
  const size = [116, 116, 150], cells = (h) => size.reduce((n, x) => n * (x / h + 6), 1);
  const h = voxelSize(size, 0.1);
  assert.ok(h > 0.1 && cells(h) <= VOXEL_BUDGET, `h ${h} gives ${cells(h)} cells`);
  assert.equal(voxelSize(size, 1.4), 1.4);
  assert.equal(voxelSize([NaN, 1, 1], 0.2), 0.2);
});

test("cleanTriangles keeps only whole-number corners inside the points", () => {
  assert.deepEqual([...cleanTriangles([0, 1, 2, 0, -1, 2, 0, 1.5, 2, 0, 1, 3, NaN, 1, 2, 2, 1, 0, 1], 3)], [0, 1, 2, 2, 1, 0]);
  const good = new Uint32Array([0, 1, 2]);
  assert.equal(cleanTriangles(good, 3), good);
  assert.equal(cleanTriangles([5, 6, 7], 3), null);
  assert.equal(cleanTriangles(null, 3), null);
});

test("cleanScan drops points that aren't finite, renumbers triangles, keeps colors and normals in step", () => {
  const s = cleanScan({ P: new Float32Array([NaN, 0, 0, 0, 0, 0, 10, 0, 0, 0, Infinity, 0, 0, 10, 0]), I: new Uint32Array([0, 1, 2, 1, 2, 4, 1, 3, 4]), C: new Uint8Array([1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5]), N: new Float32Array(6) });
  assert.deepEqual([...s.P], [0, 0, 0, 10, 0, 0, 0, 10, 0]);
  assert.deepEqual([...s.I], [0, 1, 2]);
  assert.deepEqual([...s.C], [2, 2, 2, 3, 3, 3, 5, 5, 5]);
  assert.equal(s.N, null); // one normal per point or none
  assert.equal(cleanMesh({ V: new Float32Array([NaN, 0, 0, 0, 0, 0, 1, 0, 0]), I: new Uint32Array([0, 1, 2]), C: null }), null);
  const m = cleanMesh({ V: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]), I: new Uint32Array([0, 1, 2, 0, 4294967295, 99999999]), C: null });
  assert.deepEqual([...m.I], [0, 1, 2]);
});

test("trimUndo drops the oldest snapshots past the byte budget or 14 steps, always keeping the newest", () => {
  const snap = (mb) => ({ id: "s", P: new Float32Array((mb * 1048576) / 4), C: null, mesh: null });
  const stack = [snap(40), snap(40), snap(40), snap(40)];
  const newest = stack[3];
  trimUndo(stack, 100 * 1048576);
  assert.equal(stack.length, 2);
  assert.equal(stack[1], newest);
  assert.ok(stack.reduce((n, s) => n + snapshotBytes(s), 0) <= 100 * 1048576);
  const big = [snap(200)];
  trimUndo(big, 150 * 1048576);
  assert.equal(big.length, 1);
  const many = Array.from({ length: 20 }, () => ({ id: "s", P: new Float32Array(3), C: null, mesh: null }));
  trimUndo(many);
  assert.equal(many.length, 14);
  assert.equal(snapshotBytes({ mesh: { V: new Float32Array(3), I: new Uint32Array(3), C: new Uint8Array(3) }, P: null, C: null, N: new Float32Array(3) }), 12 + 12 + 3 + 12);
});

test("adoptStream: a stream that arrives after its capture was stopped and replaced is stopped, not kept", () => {
  const stream = () => { const tracks = [{ readyState: "live", stop() { this.readyState = "ended"; } }]; return { tracks, getTracks: () => tracks }; };
  const ui = { capture: null };
  const A = {}; ui.capture = A;          // Start the camera: capture A asks for permission
  ui.capture = null;                     // Done/Esc while the prompt is up
  const B = {}; ui.capture = B;          // Start again: capture B asks too
  const sA = stream(), sB = stream();
  assert.equal(adoptStream(ui, A, sA), false); // A's stream arrives: B is open now, so A's camera is stopped
  assert.equal(sA.tracks[0].readyState, "ended");
  assert.equal(adoptStream(ui, B, sB), true);
  assert.equal(sB.tracks[0].readyState, "live");
  const sC = stream();
  assert.equal(adoptStream(null, B, sC), false); // the studio was closed
  assert.equal(sC.tracks[0].readyState, "ended");
});

test("a good .jsscan reads back every field (the original's layout)", () => {
  const p = parseScanProject(project(goodMeta));
  assert.equal(p.level, "high"); assert.equal(p.quality, "fine"); assert.equal(p.color, false); assert.equal(p.device, "photos");
  assert.deepEqual(p.params, { votes: 3, tol: 0.4, focal: 900, cells: 0.8 });
  assert.equal(p.frames.length, 1);
  assert.deepEqual({ ...p.frames[0], img: new TextDecoder().decode(p.frames[0].img) }, { img: "jpegbytes", W: 1600, H: 1200, ang: { az: 30, el: 20 }, photo: true, name: "a.jpg" });
  assert.equal(p.scans.length, 2);
  const [mug, cloud] = p.scans;
  assert.equal(mug.name, "Mug"); assert.equal(mug.source, "photos"); assert.equal(mug.unitNow, "mm"); assert.equal(mug.visible, true);
  assert.deepEqual([...mug.mesh.V], [...tri().V]); assert.deepEqual([...mug.mesh.I], [0, 1, 2]); assert.deepEqual([...mug.mesh.C], [...tri().C]);
  assert.ok(mug.mesh.V instanceof Float32Array && mug.mesh.I instanceof Uint32Array && mug.mesh.C instanceof Uint8Array);
  assert.equal(cloud.visible, false); assert.equal(cloud.unitNow, undefined);
  assert.deepEqual([...cloud.P], [1, 2, 3, 4, 5, 6]); assert.deepEqual([...cloud.C], [9, 9, 9, 8, 8, 8]); assert.equal(cloud.N, null);
});

test(".jsscan: a number type named 'constructor' (or anything not on the list) is refused; Float64 points are read as Float32", () => {
  for (const type of ["constructor", "__proto__", "toString", "Function", "BigInt64Array"]) {
    const bad = project((put, arr) => ({ scans: [{ name: "x", V: arr(tri().V, type), I: arr(tri().I), MC: null }] }));
    assert.throws(() => parseScanProject(bad), /damaged/, type);
  }
  const f64 = project((put, arr) => ({ scans: [{ name: "x", V: arr(new Float64Array([0, 0, 0, 10, 0, 0, 0, 10, 0])), I: arr(tri().I) }] }));
  const m = parseScanProject(f64).scans[0].mesh;
  assert.ok(m.V instanceof Float32Array);
  assert.deepEqual([...m.V], [0, 0, 0, 10, 0, 0, 0, 10, 0]);
  const colorType = project((put, arr) => ({ scans: [{ name: "x", V: arr(tri().V), I: arr(tri().I), MC: arr(new Float32Array(9)) }] }));
  assert.throws(() => parseScanProject(colorType), /damaged/);
});

test(".jsscan: byte ranges outside the file, broken lengths and a cut header are refused", () => {
  const outside = project((put, arr) => { const m = arr(tri().V); return { scans: [{ V: { ...m, off: m.off + 1e9 }, I: arr(tri().I) }] }; });
  assert.throws(() => parseScanProject(outside), /damaged/);
  const odd = project((put, arr) => { const m = arr(tri().V); return { scans: [{ V: { ...m, len: 10 }, I: arr(tri().I) }] }; });
  assert.throws(() => parseScanProject(odd), /damaged/);
  const notThree = project((put, arr) => ({ scans: [{ V: arr(new Float32Array(4)), I: arr(tri().I) }] }));
  assert.throws(() => parseScanProject(notThree), /damaged/);
  const noTris = project((put, arr) => ({ scans: [{ V: arr(tri().V), I: null }] }));
  assert.throws(() => parseScanProject(noTris), /damaged/);
  const badPic = project((put) => ({ frames: [{ W: 1e9, H: 10, img: put(enc.encode("x")) }] }));
  assert.throws(() => parseScanProject(badPic), /damaged/);
  const picOutside = project(() => ({ frames: [{ W: 10, H: 10, img: { off: -1, len: 4 } }] }));
  assert.throws(() => parseScanProject(picOutside), /damaged/);
  const cut = project(goodMeta);
  new DataView(cut.buffer).setUint32(10, cut.length, true);
  assert.throws(() => parseScanProject(cut), /damaged/);
  const junk = enc.encode("JS3DSCAN1\n\x04\x00\x00\x00{{{{");
  assert.throws(() => parseScanProject(junk), /damaged/);
  assert.throws(() => parseScanProject(enc.encode("PK\x03\x04 not a scan")), /isn't a Scan Studio project/);
});

test(".jsscan: frames capped at 100, angles checked, names and choices cleaned, bad triangles and NaN points dropped", () => {
  const p = parseScanProject(project((put, arr) => ({
    level: "evil", quality: { x: 1 }, device: "constructor", params: { cells: 0.05 },
    frames: Array.from({ length: 150 }, (_, i) => ({ W: 100, H: 100, ang: i === 0 ? { az: 1e19, el: 0 } : null, photo: "yes", name: i === 1 ? "n".repeat(5000) : { x: 1 }, img: put(enc.encode("j")) })),
    scans: [{ name: 12345, source: "<img src=x>", unitNow: "furlong", V: arr(new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0, NaN, 0, 0])), I: arr(new Int32Array([0, 1, 2, 0, -1, 2, 0, 1, 3, 0, 1, 99999999])), MC: arr(new Uint8Array(12)) }],
  })));
  assert.equal(p.frames.length, PROJECT_LIMITS.pics);
  assert.equal(p.dropped.frames, 50);
  assert.equal(p.frames[0].ang, null);
  assert.equal(p.frames[0].photo, false);
  assert.equal(p.frames[0].name, null);
  assert.equal(p.frames[1].name.length, PROJECT_LIMITS.name);
  assert.equal(p.level, undefined); assert.equal(p.quality, undefined); assert.equal(p.device, undefined);
  assert.equal(p.params.cells, 0.1);
  const s = p.scans[0];
  assert.equal(s.name, null); assert.equal(s.source, null); assert.equal(s.unitNow, undefined);
  assert.deepEqual([...s.mesh.I], [0, 1, 2]);
  assert.equal(s.mesh.V.length, 9);
  assert.equal(s.mesh.C.length, 9);
});

test(".jsscan: no more than 32 scans, and a point scan with only NaN is refused", () => {
  const many = parseScanProject(project((put, arr) => ({ scans: Array.from({ length: 40 }, () => ({ P: arr(new Float32Array([1, 2, 3])) })) })));
  assert.equal(many.scans.length, 32);
  assert.equal(many.dropped.scans, 8);
  const nan = project((put, arr) => ({ scans: [{ P: arr(new Float32Array([NaN, 2, 3])) }] }));
  assert.throws(() => parseScanProject(nan), /damaged/);
});
