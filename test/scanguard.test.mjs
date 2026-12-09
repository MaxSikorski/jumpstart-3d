// jumpstart-3d: Scan Studio guard (src/scanguard.js) for the JumpStart original 3.0.8.62 port: .jsscan projects rebuilt
// from known fields, the closed-form view-angle difference, settings clamps, clean triangles and points, the undo
// memory budget and the camera-stream ownership check.
import test from "node:test";
import assert from "node:assert/strict";
import {
  angDiff, cleanAngle, cleanParams, voxelSize, cleanTriangles, cleanScan, cleanMesh, trimUndo, snapshotBytes,
  adoptStream, parseScanProject, DEFAULT_PARAMS, PROJECT_LIMITS, VOXEL_BUDGET,
  unsavedWork, // jumpstart-3d: rf-scan
  projectState, leaveLoss, // jumpstart-3d: rf2-scan
  workSnapshot, sameWork, // jumpstart-3d: rf3-scan
  savableScan, closeTurn, mayCloseAfterSave, // jumpstart-3d: rf5-scan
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
  assert.throws(() => parseScanProject(nan), /no points or triangles left/); // jumpstart-3d: rf5-scan: still refused, as having nothing to open
});

// jumpstart-3d: review fixes (rf-scan) for the 3.0.8.62 port
test(".jsscan with nothing in it (valid header, \"{}\") is refused, so it can't clear what is open (S2)", () => {
  for (const meta of [{}, { frames: [], scans: [] }, { app: "jumpstart-scanstudio", v: 1, level: "high" }]) {
    assert.throws(() => parseScanProject(project(() => meta)), /no scans or pictures/, JSON.stringify(meta));
  }
  for (const meta of [{ frames: 5, scans: [] }, { frames: [], scans: { 0: 1 } }]) {
    assert.throws(() => parseScanProject(project(() => meta)), /damaged/, JSON.stringify(meta));
  }
});

test(".jsscan: a bad record past the 32 scans or 100 pictures kept still refuses the whole file (S2)", () => {
  const badScan = project((put, arr) => ({ scans: [...Array.from({ length: 32 }, () => ({ P: arr(new Float32Array([1, 2, 3])) })), { P: { type: "Float32Array", off: 1e9, len: 12 } }] }));
  assert.throws(() => parseScanProject(badScan), /damaged/);
  const badPic = project((put) => ({ frames: [...Array.from({ length: 100 }, () => ({ W: 10, H: 10, img: put(enc.encode("j")) })), { W: 10, H: 10, img: { off: -5, len: 1 } }] }));
  assert.throws(() => parseScanProject(badPic), /damaged/);
});

test(".jsscan: several records pointing at one big range are refused before anything is copied (S3)", () => {
  const big = new Float32Array(3 * 1000);
  for (let i = 0; i < big.length; i++) big[i] = i;
  const alias = project((put, arr) => { const r = arr(big); return { scans: Array.from({ length: 32 }, () => ({ P: r })) }; });
  assert.throws(() => parseScanProject(alias), /damaged/);
  const picAlias = project((put) => { const r = put(new Uint8Array(4096)); return { frames: Array.from({ length: 100 }, () => ({ W: 10, H: 10, img: r })) }; });
  assert.throws(() => parseScanProject(picAlias), /damaged/);
  // the same bytes once is fine
  assert.equal(parseScanProject(project((put, arr) => ({ scans: [{ P: arr(big) }] }))).scans[0].P.length, 3000);
});

test(".jsscan: a scan with more points than this device opens is refused before it is copied (S3)", () => {
  const p = new Float32Array(3 * 50);
  const f = project((put, arr) => ({ scans: [{ P: arr(p) }] }));
  assert.throws(() => parseScanProject(f, { maxPoints: 49 }), /more than this device/);
  assert.equal(parseScanProject(f, { maxPoints: 50 }).scans[0].P.length, 150);
  const m = project((put, arr) => ({ scans: [{ V: arr(p), I: arr(new Uint32Array([0, 1, 2])) }] }));
  assert.throws(() => parseScanProject(m, { maxPoints: 49 }), /more than this device/);
});

const studio = () => ({ frames: [], scans: [], saved: null, params: { ...DEFAULT_PARAMS }, device: "webcam" }); // jumpstart-3d: rf2-scan; rf3-scan: saved snapshot
const save = (ui, prefs) => { ui.saved = workSnapshot(ui, prefs); }; // jumpstart-3d: rf3-scan: as Save project and Open project do
const PREFS = { level: "basic", quality: "good", color: true };
test("workSnapshot / unsavedWork: nothing to lose, saved, or changed since the save (S1)", () => {
  const sc = { id: "a", mesh: { V: new Float32Array(9) }, P: null };
  const ui = studio(), prefs = { ...PREFS };
  assert.equal(unsavedWork(ui, prefs), false); // empty studio: close at once
  ui.scans.push(sc);
  assert.equal(unsavedWork(ui, prefs), true);
  save(ui, prefs);
  assert.equal(unsavedWork(ui, prefs), false); // just saved (or just opened)
  sc.edits = 1;
  assert.equal(unsavedWork(ui, prefs), true); // a brush stroke or a repair (rf3-scan: the scan's own counter)
  save(ui, prefs);
  sc.mesh = { V: new Float32Array(9) };
  assert.equal(unsavedWork(ui, prefs), true); // a new surface
  save(ui, prefs);
  ui.frames.push({ blob: 1 });
  assert.equal(unsavedWork(ui, prefs), true); // a new picture
  save(ui, prefs);
  ui.frames = [];
  assert.equal(unsavedWork(ui, prefs), true); // the pictures saved were cleared since
  ui.scans = [];
  assert.equal(unsavedWork(ui, prefs), false); // nothing left to lose
});

// jumpstart-3d: rf2-scan (Sol2 MEDIUM): the dirty check covers everything Save project writes, visibility included,
// because both come from projectState
test("unsavedWork: anything the project file holds counts, visibility and settings included (Sol2)", () => {
  const sc = { id: "a", name: "Cup", source: "file", visible: true, unitNow: "mm", mesh: { V: new Float32Array(9), I: new Uint32Array([0, 1, 2]) } };
  const changes = [
    (ui) => { ui.scans[0].visible = false; }, // the Sol2 case: hide a scan after saving
    (ui) => { ui.scans[0].name = "Mug"; },
    (ui) => { ui.scans[0].unitNow = "cm"; },
    (ui) => { ui.params.votes = 5; }, // changed in place, as the High panel does
    (ui) => { ui.device = "photos"; },
    (ui, prefs) => { prefs.level = "high"; },
    (ui) => { ui.frames[0].ang = { az: 30, el: 10 }; },
  ];
  for (const change of changes) {
    const ui = studio(), prefs = { ...PREFS };
    ui.scans.push({ ...sc }); ui.frames.push({ W: 4, H: 3, ang: null, photo: true, name: "p", blob: {} });
    save(ui, prefs);
    assert.equal(unsavedWork(ui, prefs), false);
    change(ui, prefs);
    assert.equal(unsavedWork(ui, prefs), true, String(change));
  }
});

test("projectState is what Save project writes: a file built from it opens with the same scans and settings (Sol2)", () => {
  const ui = studio(), prefs = { level: "normal", quality: "fine", color: false };
  ui.params.votes = 3; ui.device = "lidar";
  const m = tri();
  ui.scans.push({ name: "Cup", source: "file", visible: false, unitNow: "cm", mesh: m });
  ui.scans.push({ name: "Cloud", source: null, visible: true, P: m.V, C: m.C, N: null });
  ui.frames.push({ W: 4, H: 3, ang: { az: 12, el: 20 }, photo: true, name: "p1", blob: { jpeg: new Uint8Array([9, 8, 7]) } });
  const state = projectState(ui, prefs);
  assert.deepEqual(Object.keys(state), ["app", "v", "level", "quality", "color", "params", "device", "frames", "scans"]);
  assert.deepEqual(Object.keys(state.frames[0]), ["W", "H", "ang", "photo", "name", "img"]);
  assert.deepEqual(Object.keys(state.scans[0]), ["name", "source", "visible", "unitNow", "V", "I", "MC", "P", "C", "N"]);
  const file = project((put, arr) => ({
    ...state,
    frames: state.frames.map((f) => ({ ...f, img: put(f.img.jpeg) })),
    scans: state.scans.map((s) => ({ ...s, V: s.V && arr(s.V), I: s.I && arr(s.I), MC: s.MC && arr(s.MC), P: s.P && arr(s.P), C: s.C && arr(s.C), N: s.N && arr(s.N) })),
  }));
  const back = parseScanProject(file);
  assert.equal(back.level, "normal"); assert.equal(back.quality, "fine"); assert.equal(back.color, false);
  assert.equal(back.device, "lidar"); assert.equal(back.params.votes, 3);
  assert.equal(back.scans[0].visible, false); assert.equal(back.scans[0].unitNow, "cm");
  assert.deepEqual([...back.scans[0].mesh.I], [0, 1, 2]);
  assert.deepEqual([...back.scans[1].P], [...m.V]);
  assert.deepEqual(back.frames[0].ang, { az: 12, el: 20 }); assert.deepEqual([...back.frames[0].img], [9, 8, 7]);
});

// jumpstart-3d: rf2-scan (Sol2 HIGH): Add to my design and Quick print ask only when something besides the added scan
// would be lost
test("leaveLoss: what closing would throw away, leaving out the scan just added to the design (Sol2)", () => {
  const ui = studio(), prefs = { ...PREFS };
  const a = { name: "A", visible: true, mesh: tri() }, b = { name: "B", visible: true, mesh: tri() };
  assert.equal(leaveLoss(ui, prefs), null); // empty
  ui.scans.push(a);
  assert.deepEqual(leaveLoss(ui, prefs), { scans: 1, frames: 0, other: false }); // Close: the one scan would go
  assert.equal(leaveLoss(ui, prefs, a), null); // Add to my design with only that scan: no prompt
  ui.scans.push(b);
  assert.deepEqual(leaveLoss(ui, prefs, a), { scans: 1, frames: 0, other: false }); // the other scan would go
  ui.scans.pop(); ui.frames.push({ W: 1, H: 1, blob: {} });
  assert.deepEqual(leaveLoss(ui, prefs, a), { scans: 0, frames: 1, other: false }); // the photos would go
  ui.scans.push(b); save(ui, prefs);
  assert.equal(leaveLoss(ui, prefs, a), null); // all saved: nothing lost
  assert.equal(leaveLoss(ui, prefs), null);
});

// jumpstart-3d: rf3-scan (Sol3 LOW): each scan and picture has its own saved key, so the prompt names only what changed
test("leaveLoss compares part by part: renaming one saved scan and adding it leaves nothing else unsaved (Sol3)", () => {
  const ui = studio(), prefs = { ...PREFS };
  const a = { name: "A", visible: true, mesh: tri() }, b = { name: "B", visible: true, mesh: tri() };
  ui.scans.push(a, b); ui.frames.push({ W: 1, H: 1, blob: {} });
  save(ui, prefs);
  a.name = "A2"; // renamed after the save
  assert.equal(leaveLoss(ui, prefs, a), null); // Sol3: was { scans: 1, frames: 1 }
  assert.deepEqual(leaveLoss(ui, prefs), { scans: 1, frames: 0, other: false }); // Close: only the renamed scan
  a.edits = 3; b.edits = 1; // an edit inside B's arrays
  assert.deepEqual(leaveLoss(ui, prefs, a), { scans: 1, frames: 0, other: false });
  ui.frames.push({ W: 2, H: 2, blob: {} }); // a new picture
  assert.deepEqual(leaveLoss(ui, prefs, a), { scans: 1, frames: 1, other: false });
});
test("leaveLoss: saved settings changed, or saved items removed, count as other changes without naming untouched items (Sol3)", () => {
  const ui = studio(), prefs = { ...PREFS };
  const a = { name: "A", visible: true, mesh: tri() }, b = { name: "B", visible: true, mesh: tri() };
  ui.scans.push(a, b); ui.frames.push({ W: 1, H: 1, blob: {} });
  save(ui, prefs);
  prefs.level = "high";
  assert.deepEqual(leaveLoss(ui, prefs), { scans: 0, frames: 0, other: true });
  prefs.level = PREFS.level;
  assert.equal(leaveLoss(ui, prefs), null); // back as saved
  ui.scans.pop(); // B deleted: reopening the file would bring it back
  assert.deepEqual(leaveLoss(ui, prefs, a), { scans: 0, frames: 0, other: true });
  ui.scans.push(b);
  assert.equal(leaveLoss(ui, prefs), null);
  // never saved: every scan and picture counts, the settings alone don't
  const fresh = studio();
  fresh.scans.push({ name: "C", visible: true, mesh: tri() }); prefs.level = "high";
  assert.deepEqual(leaveLoss(fresh, prefs), { scans: 1, frames: 0, other: false });
});
// jumpstart-3d: rf3-scan (Sol3 HIGH): a save marks exactly the snapshot taken when it started; what was added while it
// ran stays unsaved, and the studio may close after the save only while sameWork(snapshot) holds
test("a save marks the snapshot from its start: a picture added while it runs stays unsaved and keeps the studio open (Sol3)", () => {
  const ui = studio(), prefs = { ...PREFS };
  ui.scans.push({ name: "A", visible: true, mesh: tri() }); ui.frames.push({ W: 1, H: 1, blob: {} });
  const snap = workSnapshot(ui, prefs); // Save project starts (then reads the pictures)
  assert.equal(sameWork(ui, prefs, snap), true);
  ui.frames.push({ W: 2, H: 2, blob: {} }); // added while the save reads the pictures
  ui.saved = snap; // the save ends: exactly what it wrote is saved
  assert.equal(sameWork(ui, prefs, snap), false); // so Save-then-close doesn't close
  assert.deepEqual(leaveLoss(ui, prefs), { scans: 0, frames: 1, other: false }); // and only the new picture is unsaved
  assert.equal(unsavedWork(ui, prefs), true);
  ui.frames.pop();
  assert.equal(sameWork(ui, prefs, snap), true);
  assert.equal(unsavedWork(ui, prefs), false);
  ui.scans[0].edits = 1; // an edit inside the same arrays while saving also keeps it open
  assert.equal(sameWork(ui, prefs, snap), false);
  assert.equal(sameWork(null, prefs, snap), false); // the session closed meanwhile
});

// jumpstart-3d: rf5-scan (Sol4 HIGH): what Save project writes always opens. Two scans, one cut down to nothing (the cut
// leaves an empty triangle list), then Save project: the file used to hold the empty scan and opening refused the whole
// file, the intact scan with it. Save leaves an empty scan out (savableScan), and opening drops one with a note.
const emptyCut = () => ({ name: "Cut", visible: true, mesh: { V: new Float32Array(0), I: new Uint32Array(0), C: null } });
const fileOf = (state) => project((put, arr) => ({
  ...state,
  frames: state.frames.map((f) => ({ ...f, img: put(f.img.jpeg) })),
  scans: state.scans.map((s) => ({ ...s, V: s.V && arr(s.V), I: s.I && arr(s.I), MC: s.MC && arr(s.MC), P: s.P && arr(s.P), C: s.C && arr(s.C), N: s.N && arr(s.N) })),
}));
test(".jsscan: a scan with no triangles or points left is dropped with a note, the rest of the file opens (Sol4)", () => {
  const ui = studio(), prefs = { ...PREFS };
  ui.scans.push({ name: "Whole", visible: true, mesh: tri() }, emptyCut(), { name: "Gone", visible: true, P: new Float32Array(0), C: null, N: null });
  const back = parseScanProject(fileOf(projectState(ui, prefs))); // the file the old save wrote: was "damaged"
  assert.equal(back.scans.length, 1);
  assert.equal(back.scans[0].name, "Whole");
  assert.equal(back.dropped.empty, 2);
  // only empty scans and no pictures: nothing to open, refused without touching what is open
  const none = studio(); none.scans.push(emptyCut());
  assert.throws(() => parseScanProject(fileOf(projectState(none, prefs))), /no points or triangles left/);
  // a scan record that is missing its triangle list is still a broken file
  assert.throws(() => parseScanProject(project((put, arr) => ({ scans: [{ V: arr(tri().V), I: null }] }))), /damaged/);
});
test("savableScan: Save project leaves out exactly the scans opening would drop, so what it writes opens (Sol4)", () => {
  const ui = studio(), prefs = { ...PREFS };
  ui.scans.push({ name: "Whole", visible: true, mesh: tri() }, emptyCut(), { name: "Cloud", visible: true, P: new Float32Array([1, 2, 3]) },
    { name: "NaN", visible: true, P: new Float32Array([NaN, 0, 0]) }, { name: "BadTris", visible: true, mesh: { V: tri().V, I: new Uint32Array([0, 1, 7]) } });
  const state = projectState(ui, prefs);
  assert.deepEqual(state.scans.map(savableScan), [true, false, true, false, false]);
  const kept = { ...state, scans: state.scans.filter(savableScan) };
  const back = parseScanProject(fileOf(kept));
  assert.deepEqual(back.scans.map((s) => s.name), ["Whole", "Cloud"]);
  assert.equal(back.dropped.empty, 0);
});

// jumpstart-3d: rf5-scan (Sol4 MEDIUM): a later decision wins. During a slow Close > Save project, Close again and Keep
// working (or Escape): the first save, when it ends, must not close the studio. Each close request and each Keep working
// takes a new turn (closeTurn); a Save-then-close closes only while its turn is still the latest (mayCloseAfterSave).
test("mayCloseAfterSave: a later close request or Keep working cancels an earlier save's pending close (Sol4)", () => {
  const ui = studio(), prefs = { ...PREFS };
  ui.scans.push({ name: "A", visible: true, mesh: tri() });
  closeTurn(ui); // Close: the prompt asks
  const turn = ui.closeTurn; // Save project clicked: its turn
  const snap = workSnapshot(ui, prefs); // the save starts
  assert.equal(mayCloseAfterSave(ui, ui, turn, prefs, snap), true); // nothing else happened: it closes
  closeTurn(ui); // Close again while it saves (the prompt asks again)
  closeTurn(ui); // ... and Keep working
  ui.saved = snap; // the first save ends
  assert.equal(mayCloseAfterSave(ui, ui, turn, prefs, snap), false); // the later decision wins: stays open
  const turn2 = ui.closeTurn; // a second Save-then-close from the newer prompt still closes
  assert.equal(mayCloseAfterSave(ui, ui, turn2, prefs, snap), true);
  assert.equal(mayCloseAfterSave(ui, ui, turn2, prefs, null), false); // the save failed
  assert.equal(mayCloseAfterSave(null, ui, turn2, prefs, snap), false); // the studio closed meanwhile
  assert.equal(mayCloseAfterSave(studio(), ui, turn2, prefs, snap), false); // a new session opened meanwhile
  ui.frames.push({ W: 1, H: 1, blob: {} }); // something added while it saved (rf3-scan): stays open
  assert.equal(mayCloseAfterSave(ui, ui, turn2, prefs, snap), false);
});
