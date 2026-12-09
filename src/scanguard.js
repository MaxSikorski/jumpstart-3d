// jumpstart-3d: Scan Studio guard (the JumpStart original 3.0.8.62 port). Scan files and Scan Studio projects (.jsscan)
// are untrusted data: a number in a header or in the project's description sizes allocations, loops and voxel grids, and
// the triangles go into the design. So before they are used, this rebuilds them from known fields only: counts bounded by
// the bytes really present, typed arrays of allowed types whose lengths add up, triangles whose corners are whole numbers
// inside the point list, finite points, settings inside the ranges of Scan Studio's own controls, names as short strings
// and at most MAX_PICS pictures. A project whose structure does not add up is refused with an Error that says so; the
// caller replaces what is open only after the whole file has been read. Undo is kept within a memory budget.
// Same file format as the original: projects saved here open in his app and his open here.
import { IS_IOS, IS_ANDROID, LOW_MEMORY } from "./util.js";

const SMALL_DEVICE = IS_IOS || IS_ANDROID || LOW_MEMORY;
// the most points one scan may have on this device (a point costs 12 bytes, plus colors, normals and the view's copy)
export const SCAN_POINT_LIMIT = SMALL_DEVICE ? 4_000_000 : 12_000_000;
// undo snapshots of scans: total bytes kept, oldest dropped first
export const UNDO_BYTES = (SMALL_DEVICE ? 150 : 600) * 1048576;
export const UNDO_STEPS = 14; // the original's step limit
// a voxel size the user types is raised until the grid has at most this many cells (Fine quality is about 1e7)
export const VOXEL_BUDGET = SMALL_DEVICE ? 1e7 : 1.2e7;
export const PROJECT_LIMITS = { pics: 100, scans: 32, name: 120, header: 16 * 1048576, side: 20000 };
export const DEFAULT_PARAMS = Object.freeze({ votes: 2, tol: 0.5, focal: 0, cells: 0 });
export const LEVELS = ["basic", "normal", "high"];
export const QUALITIES = ["fast", "good", "fine"];
export const DEVICES = ["webcam", "photos", "kinect", "realsense", "lidar", "scanner", "file"];
const UNITS = ["mm", "cm", "m", "in"];

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const fin = (v) => typeof v === "number" && Number.isFinite(v);
const clamp = (v, lo, hi, def) => (fin(v) ? Math.min(hi, Math.max(lo, v)) : def);
const oneOf = (v, list) => (list.includes(v) ? v : undefined);
export const cleanName = (v, fallback = null) => (typeof v === "string" ? v.slice(0, PROJECT_LIMITS.name) : fallback);
const damaged = (why) => new Error("That Scan Studio project is damaged (" + why + "), so it wasn't opened. What you had open is still here.");

// the difference between two compass angles in degrees, -180..180, in closed form (the original's loop never ended
// for an angle like 1e19); not a number gives the largest difference, so it never counts as "the same view"
export function angDiff(a, b) {
  const d = a - b;
  if (!Number.isFinite(d)) return 180;
  return ((((d % 360) + 540) % 360) - 180);
}
// a picture's view angle from a file: { az, el } in degrees, finite and inside -360..360, else null (no angle)
export function cleanAngle(v) {
  if (!isObj(v) || !fin(v.az) || !fin(v.el) || Math.abs(v.az) > 360 || Math.abs(v.el) > 360) return null;
  return { az: v.az, el: v.el };
}

// Scan Studio's High settings, inside the ranges its controls allow (voxel size 0 = by quality)
export function cleanParams(raw, base = DEFAULT_PARAMS) {
  const p = isObj(raw) ? raw : {};
  const get = (k, lo, hi) => (Object.hasOwn(p, k) ? clamp(p[k], lo, hi, base[k]) : base[k]);
  const cells = get("cells", 0, 20);
  return { votes: Math.round(get("votes", 1, PROJECT_LIMITS.pics)), tol: get("tol", 0, 1), focal: get("focal", 0, 20000), cells: cells > 0 ? Math.max(0.1, cells) : 0 };
}
// the voxel size to use for a box of `size` mm (padding included by the caller): `h`, or larger when the grid would
// pass the budget. Same cell count as scanrecon's pickVoxel (6 cells of padding).
export function voxelSize(size, h, budget = VOXEL_BUDGET) {
  if (!(h > 0) || !Array.isArray(size) || !size.every(Number.isFinite)) return h;
  const cells = (s) => size.reduce((n, x) => n * (Math.max(0, x) / s + 6), 1);
  let out = h;
  while (cells(out) > budget) out *= 1.08;
  return out;
}

// ------------------------------------------------------------------ points and triangles
const goodIndex = (v, nv) => Number.isInteger(v) && v >= 0 && v < nv;
// keep only triangles whose three corners are whole numbers in [0, nv); returns a Uint32Array, or null when none are left
export function cleanTriangles(I, nv) {
  if (!I || !I.length) return null;
  const n = I.length - (I.length % 3);
  let ok = n === I.length && I instanceof Uint32Array;
  for (let k = 0; ok && k < n; k++) if (!goodIndex(I[k], nv)) ok = false;
  if (ok) return I;
  const out = new Uint32Array(n);
  let m = 0;
  for (let t = 0; t < n; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (goodIndex(a, nv) && goodIndex(b, nv) && goodIndex(c, nv)) { out[m++] = a; out[m++] = b; out[m++] = c; }
  }
  return m ? (m === n ? out : out.slice(0, m)) : null;
}
// a scan { P, I, C, N }: points that aren't finite are dropped (and the triangles that use them), triangles must point
// at real points, and colors and normals are kept only when there is one per point. Returns a new object.
export function cleanScan(s) {
  const nv = Math.floor(s.P.length / 3);
  let P = s.P.length === nv * 3 ? s.P : s.P.subarray(0, nv * 3);
  let C = s.C && s.C.length === nv * 3 ? s.C : null, N = s.N && s.N.length === nv * 3 ? s.N : null;
  let bad = 0;
  for (let p = 0; p < nv; p++) if (!(Number.isFinite(P[p * 3]) && Number.isFinite(P[p * 3 + 1]) && Number.isFinite(P[p * 3 + 2]))) bad++;
  let I = s.I ? cleanTriangles(s.I, nv) : null;
  if (bad) {
    const map = new Int32Array(nv).fill(-1), keep = nv - bad;
    const P2 = new Float32Array(keep * 3), C2 = C ? new Uint8Array(keep * 3) : null, N2 = N ? new Float32Array(keep * 3) : null;
    let q = 0;
    for (let p = 0; p < nv; p++) {
      if (!(Number.isFinite(P[p * 3]) && Number.isFinite(P[p * 3 + 1]) && Number.isFinite(P[p * 3 + 2]))) continue;
      map[p] = q;
      for (let k = 0; k < 3; k++) { P2[q * 3 + k] = P[p * 3 + k]; if (C2) C2[q * 3 + k] = C[p * 3 + k]; if (N2) N2[q * 3 + k] = N[p * 3 + k]; }
      q++;
    }
    if (I) {
      const out = new Uint32Array(I.length);
      let m = 0;
      for (let t = 0; t < I.length; t += 3) {
        const a = map[I[t]], b = map[I[t + 1]], c = map[I[t + 2]];
        if (a >= 0 && b >= 0 && c >= 0) { out[m++] = a; out[m++] = b; out[m++] = c; }
      }
      I = m ? out.slice(0, m) : null;
    }
    P = P2; C = C2; N = N2;
  }
  return { ...s, P, I, C, N };
}
// a scan mesh { V, I, C } checked the same way, before it is added to the design; null when no triangle is left
export function cleanMesh(m) {
  if (!m || !m.V) return null;
  const s = cleanScan({ P: m.V, I: m.I, C: m.C });
  return s.I && s.I.length ? { V: s.P, I: s.I, C: s.C } : null;
}

// ------------------------------------------------------------------ undo within a memory budget
export function snapshotBytes(snap) {
  let n = 0;
  const add = (a) => { if (a && a.byteLength) n += a.byteLength; };
  if (snap) { if (snap.mesh) { add(snap.mesh.V); add(snap.mesh.I); add(snap.mesh.C); } add(snap.P); add(snap.C); add(snap.N); }
  return n;
}
// drop the oldest snapshots until there are at most `steps` and they fit in `budget` bytes. The newest one is always
// kept (it is no bigger than the scan already open), so one undo step always works.
export function trimUndo(stack, budget = UNDO_BYTES, steps = UNDO_STEPS) {
  let total = 0;
  for (const s of stack) total += snapshotBytes(s);
  while (stack.length > 1 && (stack.length > steps || total > budget)) total -= snapshotBytes(stack.shift());
  return stack;
}

// ------------------------------------------------------------------ the camera
// a camera stream belongs to the capture that asked for it: when that capture was stopped or replaced while the
// browser was asking for permission (or the studio was closed), its tracks are stopped and it is not used
export function adoptStream(ui, mine, stream) {
  if (ui && mine && ui.capture === mine) return true;
  try { for (const t of stream.getTracks()) t.stop(); } catch (e) {}
  return false;
}

// ------------------------------------------------------------------ project files (.jsscan)
// "JS3DSCAN1\n", the description's length (4 bytes, little-endian), the description (JSON), then the pictures and the
// numbers one after another. Returns everything checked, or throws; nothing open is touched here.
const COORDS = new Map([["Float32Array", Float32Array], ["Float64Array", Float64Array]]);
const INDICES = new Map([["Uint32Array", Uint32Array], ["Int32Array", Int32Array], ["Uint16Array", Uint16Array]]);
const BYTES = new Map([["Uint8Array", Uint8Array]]);
export function parseScanProject(buf, opts = {}) {
  const maxPics = opts.maxPics || PROJECT_LIMITS.pics, maxScans = opts.maxScans || PROJECT_LIMITS.scans;
  const maxPoints = opts.maxPoints || SCAN_POINT_LIMIT; // jumpstart-3d: the most points one scan may have on this device
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (u8.length < 14 || new TextDecoder().decode(u8.subarray(0, 10)) !== "JS3DSCAN1\n") throw new Error("That isn't a Scan Studio project (.jsscan).");
  const hl = new DataView(u8.buffer, u8.byteOffset + 10, 4).getUint32(0, true);
  if (hl > PROJECT_LIMITS.header || 14 + hl > u8.length) throw damaged("its description is cut short");
  let meta;
  try { meta = JSON.parse(new TextDecoder().decode(u8.subarray(14, 14 + hl))); } catch (e) { throw damaged("its description can't be read"); }
  if (!isObj(meta)) throw damaged("its description can't be read");
  const base = 14 + hl, size = u8.length - base;
  const range = (r, what) => {
    if (!isObj(r) || !Number.isInteger(r.off) || !Number.isInteger(r.len) || r.off < 0 || r.len < 0 || r.off + r.len > size) throw damaged(what + " is outside the file");
    return [base + r.off, base + r.off + r.len];
  };
  // jumpstart-3d: two passes. The first checks every record (the ones past the limits too) and adds up the bytes the kept
  // ones will copy, without copying anything; the second copies. So a file whose records point many scans or pictures at
  // one big range (each copied again) is refused before anything is allocated, and so is a scan past the point limit.
  const spec = (r, types, what) => {
    if (r == null) return null;
    const T = isObj(r) && typeof r.type === "string" ? types.get(r.type) : undefined;
    if (!T) throw damaged(what + " has an unknown kind of numbers");
    const [a, b] = range(r, what);
    if ((b - a) % T.BYTES_PER_ELEMENT) throw damaged(what + " has a broken length");
    return { T, a, b, n: (b - a) / T.BYTES_PER_ELEMENT };
  };
  const coordSpec = (r, what) => {
    const s = spec(r, COORDS, what);
    if (s && s.n % 3) throw damaged(what + " has a broken length");
    if (s && s.n / 3 > maxPoints) throw new Error("That Scan Studio project has a scan with " + (s.n / 3).toLocaleString() + " points: more than this device can open (" + maxPoints.toLocaleString() + "), so it wasn't opened. What you had open is still here.");
    return s;
  };
  const copy = (s) => (s ? new s.T(u8.slice(s.a, s.b).buffer) : null);
  const coords = (s) => { const A = copy(s); return !A || A instanceof Float32Array ? A : Float32Array.from(A); };

  for (const k of ["frames", "scans"]) if (meta[k] != null && !Array.isArray(meta[k])) throw damaged("its list of " + (k === "frames" ? "pictures" : "scans") + " can't be read");
  const framesIn = Array.isArray(meta.frames) ? meta.frames : [];
  const scansIn = Array.isArray(meta.scans) ? meta.scans : [];
  let bytes = 0;
  const frameSpecs = framesIn.map((f, i) => {
    if (!isObj(f)) throw damaged("a picture is missing");
    const W = f.W, H = f.H;
    if (!Number.isInteger(W) || !Number.isInteger(H) || W < 1 || H < 1 || W > PROJECT_LIMITS.side || H > PROJECT_LIMITS.side) throw damaged("a picture has a bad size");
    const [a, b] = range(f.img, "a picture");
    if (i < maxPics) bytes += b - a; // each picture is copied into its own Blob when opened
    return [a, b];
  });
  const scanSpecs = scansIn.map((s2, i) => {
    if (!isObj(s2)) throw damaged("a scan is missing");
    let out;
    if (s2.V != null) {
      out = { V: coordSpec(s2.V, "a scan's points"), I: spec(s2.I, INDICES, "a scan's triangles"), MC: spec(s2.MC, BYTES, "a scan's colors") };
      if (!out.I || out.I.n % 3) throw damaged("a scan's triangles are broken");
    } else {
      out = { P: coordSpec(s2.P, "a scan's points"), C: spec(s2.C, BYTES, "a scan's colors"), N: coordSpec(s2.N, "a scan's normals") };
      if (!out.P) throw damaged("a scan has no points"); // jumpstart-3d: rf5-scan: a point list with nothing in it is dropped below
    }
    if (i < maxScans) for (const s of Object.values(out)) if (s) bytes += s.b - s.a;
    return out;
  });
  if (bytes > size) throw damaged("its scans or pictures share the same bytes");
  if (!framesIn.length && !scansIn.length) throw new Error("That Scan Studio project has no scans or pictures, so it wasn't opened. What you had open is still here.");

  const frames = framesIn.slice(0, maxPics).map((f, i) => {
    const [a, b] = frameSpecs[i];
    return { img: u8.subarray(a, b), W: f.W, H: f.H, ang: cleanAngle(f.ang), photo: f.photo === true, name: cleanName(f.name) };
  });
  const scans = [];
  let empty = 0; // jumpstart-3d: rf5-scan: scans with no usable triangles or points (cut down to nothing), left out
  for (const [i, s2] of scansIn.slice(0, maxScans).entries()) {
    const sp = scanSpecs[i];
    const sc = { name: cleanName(s2.name), source: typeof s2.source === "string" && /^[a-z]{1,20}$/.test(s2.source) ? s2.source : null, unitNow: oneOf(s2.unitNow, UNITS), visible: s2.visible !== false };
    if (sp.V) {
      const m = cleanMesh({ V: coords(sp.V), I: copy(sp.I), C: copy(sp.MC) });
      if (!m) { empty++; continue; } // jumpstart-3d: rf5-scan: was "damaged", which refused the scans that were fine too
      sc.mesh = m;
    } else {
      const s = cleanScan({ P: coords(sp.P), I: null, C: copy(sp.C), N: coords(sp.N) });
      if (s.P.length < 3) { empty++; continue; } // jumpstart-3d: rf5-scan
      sc.P = s.P; sc.C = s.C; sc.N = s.N;
    }
    scans.push(sc);
  }
  if (!frames.length && !scans.length) throw new Error("That Scan Studio project's scans have no points or triangles left, so it wasn't opened. What you had open is still here."); // jumpstart-3d: rf5-scan
  return {
    level: oneOf(meta.level, LEVELS), quality: oneOf(meta.quality, QUALITIES), color: meta.color !== false,
    params: isObj(meta.params) ? cleanParams(meta.params, opts.params || DEFAULT_PARAMS) : null,
    device: oneOf(meta.device, DEVICES), frames, scans,
    dropped: { frames: Math.max(0, framesIn.length - maxPics), scans: Math.max(0, scansIn.length - maxScans), empty }, // jumpstart-3d: rf5-scan: empty
  };
}

// jumpstart-3d: what Scan Studio would lose on closing (rf3-scan: one rule, no special cases). projectState(ui, prefs) is
// everything Save project writes, laid out as the .jsscan header (pictures as their blobs, numbers as their arrays);
// saveProject builds the file from it. workSnapshot(ui, prefs) splits it into parts, each with its own key: the settings,
// then each picture and each scan (its leaves in the file, arrays and blobs by identity, plus the scan's own edit counter
// `sc.edits`, which every undo step, undo and redo bumps for edits made inside the same arrays). `key` is all the parts in
// order. A save takes a snapshot when it starts and, when it ends, sets ui.saved to exactly that snapshot (Open project
// sets it once the file is in); closing after a save only goes ahead when sameWork(ui, prefs, snapshot) still holds, so
// anything added or changed while the save ran stays open and unsaved. leaveLoss compares part by part, so the prompt
// names only the scans and pictures that really changed.
export function projectState(ui, prefs) {
  return {
    app: "jumpstart-scanstudio", v: 1, level: prefs.level, quality: prefs.quality, color: prefs.color, params: { ...ui.params }, device: ui.device,
    frames: ui.frames.map((fr) => ({ W: fr.W, H: fr.H, ang: fr.ang || null, photo: !!fr.photo, name: fr.name || null, img: fr.blob })),
    scans: ui.scans.map((sc) => ({ name: sc.name, source: sc.source || null, visible: sc.visible, unitNow: sc.unitNow || null,
      V: (sc.mesh && sc.mesh.V) || null, I: (sc.mesh && sc.mesh.I) || null, MC: (sc.mesh && sc.mesh.C) || null, P: sc.P || null, C: sc.C || null, N: sc.N || null })),
  };
}
function leaves(v, out) {
  if (Array.isArray(v)) { out.push(v.length); for (const x of v) leaves(x, out); }
  else if (v && Object.getPrototypeOf(v) === Object.prototype) for (const k of Object.keys(v)) { out.push(k); leaves(v[k], out); }
  else out.push(v); // numbers, strings, and arrays or blobs by identity
  return out;
}
const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
const SETTINGS = "settings"; // the part that isn't a picture or a scan
export function workSnapshot(ui, prefs, state = projectState(ui, prefs)) {
  const { frames, scans, ...settings } = state;
  const parts = new Map([[SETTINGS, leaves(settings, [])]]);
  ui.frames.forEach((fr, i) => parts.set(fr, leaves(frames[i], [])));
  ui.scans.forEach((sc, i) => parts.set(sc, leaves(scans[i], [sc.edits || 0])));
  const key = [];
  for (const [item, k] of parts) key.push(item, k.length, ...k);
  return { key, parts };
}
// true when the work is still exactly the snapshot (nothing added, removed or changed since it was taken)
export function sameWork(ui, prefs, snap) {
  return !!ui && !!snap && same(workSnapshot(ui, prefs).key, snap.key);
}
// jumpstart-3d: rf5-scan: what Save project writes always opens. savableScan(rec) is true when parseScanProject keeps that
// projectState scan record: a surface with at least one usable triangle, or at least one finite point. A scan cut down to
// nothing fails it; Save project leaves it out (and says so), and opening drops one with a note.
export function savableScan(s) {
  if (!s) return false;
  if (s.V) return !!s.I && cleanMesh({ V: s.V, I: s.I, C: null }) !== null;
  return !!s.P && cleanScan({ P: s.P, I: null, C: null, N: null }).P.length >= 3;
}
// jumpstart-3d: rf5-scan: a later decision wins. Every close request and every Keep working (or Escape on the prompt)
// takes a new turn; Save project on the prompt keeps the turn it was clicked in, and when the save ends it closes the
// studio only while that turn is still the latest, the session is the same one, and the work is still what it saved.
export function closeTurn(ui) {
  return ui ? (ui.closeTurn = (ui.closeTurn || 0) + 1) : 0;
}
export function mayCloseAfterSave(ui, mine, turn, prefs, snap) {
  return !!snap && !!ui && ui === mine && ui.closeTurn === turn && sameWork(ui, prefs, snap);
}
// what closing now would throw away, leaving out `keep` (the scan Add to my design just put in the design): null when
// nothing would be lost, else { scans, frames, other }: the scans and pictures that are new or changed since ui.saved,
// and `other` when saved settings changed or saved scans or pictures were removed
export function leaveLoss(ui, prefs, keep = null) {
  if (!ui || (!ui.frames.length && !ui.scans.length)) return null;
  const was = ui.saved;
  if (sameWork(ui, prefs, was)) return null;
  const now = workSnapshot(ui, prefs), old = was ? was.parts : new Map();
  const changed = (item) => !same(now.parts.get(item), old.get(item));
  const scans = ui.scans.filter((sc) => sc !== keep && changed(sc)).length, frames = ui.frames.filter(changed).length;
  const other = !!was && (changed(SETTINGS) || [...old.keys()].some((item) => !now.parts.has(item)));
  return scans || frames || other ? { scans, frames, other } : null;
}
export function unsavedWork(ui, prefs) {
  return leaveLoss(ui, prefs) !== null;
}
