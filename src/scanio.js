// Scan files (Scan Studio): what 3D scanners, depth cameras and phone scanning apps save, read into
// points (and triangles) with colors; and saving scans back out.
// Reads: PLY (text or binary, points or meshes, with colors), OBJ (with vertex colors), STL, 3MF,
// GLB (phone LiDAR apps; texture colors are sampled onto the points), point lists (XYZ, PTS, ASC,
// CSV, TXT: x y z [r g b] [nx ny nz]) and PCD (text or binary).
// Kinect, RealSense, iPhone/iPad LiDAR apps and most desktop scanners save one of these.
import { readMeshFile } from "./meshimport.js";
import { SCAN_POINT_LIMIT, cleanScan, cleanTriangles } from "./scanguard.js"; // jumpstart-3d: bounded counts, clean triangles and points
// jumpstart-3d: friendly errors for files whose numbers don't add up (a header count bigger than the file, and the like)
const damaged = (kind, why) => new Error("That " + kind + " file is damaged or cut short (" + why + "), so it can't be read.");
const tooMany = (n, max) => new Error("That scan has " + Math.round(n).toLocaleString() + " points: more than this device can open (" + max.toLocaleString() + "). Thin it in the scanner's software first.");

// a scan: { P: Float32Array xyz, I: Uint32Array | null (triangles), C: Uint8Array rgb | null,
//           N: Float32Array | null, name, format, unit }
export async function readScanFile(name, bytes, opts = {}) {
  const max = opts.maxPoints || SCAN_POINT_LIMIT; // jumpstart-3d: the most points this device opens
  const ext = (name.split(".").pop() || "").toLowerCase();
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const head = new TextDecoder().decode(u8.subarray(0, Math.min(u8.length, 512)));
  let s;
  if (ext === "ply" || head.startsWith("ply")) s = readPLY(u8, max); // jumpstart-3d: point limit
  else if (ext === "obj") s = readOBJ(new TextDecoder().decode(u8), max); // jumpstart-3d: point limit
  else if (ext === "glb" || (u8[0] === 0x67 && u8[1] === 0x6c && u8[2] === 0x54 && u8[3] === 0x46)) s = await readGLB(u8, max); // jumpstart-3d: point limit
  else if (ext === "pcd" || head.startsWith("# .PCD") || /^VERSION/m.test(head)) s = readPCD(u8, max); // jumpstart-3d: point limit
  else if (["xyz", "pts", "asc", "csv", "txt", "xyzrgb", "xyzn"].includes(ext)) s = readXYZ(new TextDecoder().decode(u8), max); // jumpstart-3d: point limit
  else if (ext === "stl" || ext === "3mf") { const r = await readMeshFile(u8); s = { P: r.mesh.V, I: r.mesh.I, C: null, format: r.format, unitKnown: !!r.unitFromFile }; } // jumpstart-3d: a 3MF says its unit (the reader already made it mm)
  else throw new Error("JumpStart can't read ." + ext + " scans. Save the scan as PLY, OBJ, STL, GLB, XYZ or PCD.");
  if (s.P && s.P.length / 3 > max) throw tooMany(s.P.length / 3, max); // jumpstart-3d: STL and 3MF too
  if (s.P) s = cleanScan(s); // jumpstart-3d: points that aren't numbers go (with their triangles); triangles point at real points
  if (!s.P || s.P.length < 9) throw new Error("There are no points in that file.");
  s.name = name.replace(/\.[^.]+$/, "");
  s.format = s.format || ext.toUpperCase();
  // the unit: scanners save metres (most depth cameras and phone apps) or millimetres
  // jumpstart-3d: only for files with no unit of their own; a 3MF's unit is honoured (a 1 mm part came in at 1000 mm)
  const b = bounds(s.P), diag = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
  s.unit = s.unitKnown ? "mm" : diag < 4 ? "m" : diag < 40 && /glb|obj/i.test(ext) ? "cm?" : "mm";
  delete s.unitKnown;
  if (s.unit === "m") scaleIn(s.P, 1000);
  // phone apps and depth cameras are y-up: turn to z-up when the file looks that way
  if (/glb|gltf/i.test(s.format)) yUpToZUp(s);
  return s;
}
export function bounds(P) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const v = P[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  return { min, max };
}
function scaleIn(P, k) { for (let i = 0; i < P.length; i++) P[i] *= k; }
export function yUpToZUp(s) {
  const flip = (A) => { if (!A) return; for (let i = 0; i < A.length; i += 3) { const y = A[i + 1], z = A[i + 2]; A[i + 1] = -z; A[i + 2] = y; } };
  flip(s.P); flip(s.N);
}
const toByte = (v, isFloat) => Math.max(0, Math.min(255, Math.round(isFloat ? v * 255 : v)));

// ------------------------------------------------------------------ PLY
function readPLY(u8, max) {
  let end = 0;
  const txt = new TextDecoder("latin1").decode(u8.subarray(0, Math.min(u8.length, 65536)));
  const m = /end_header\r?\n/.exec(txt);
  if (!m) throw new Error("That PLY file has no header.");
  end = m.index + m[0].length;
  const lines = txt.slice(0, m.index).split(/\r?\n/);
  const fmt = (lines.find((l) => l.startsWith("format")) || "").split(/\s+/)[1] || "ascii";
  const els = [];
  for (const l of lines) {
    const w = l.trim().split(/\s+/);
    if (w[0] === "element") { const count = Number(w[2]); if (!Number.isInteger(count) || count < 0) throw damaged("PLY", "an element count isn't a whole number"); els.push({ name: w[1], count, props: [] }); } // jumpstart-3d: whole-number counts
    else if (w[0] === "property" && els.length) {
      if (w[1] === "list") els[els.length - 1].props.push({ list: true, ct: w[2], it: w[3], name: w[4] });
      else els[els.length - 1].props.push({ t: w[1], name: w[2] });
    }
  }
  // jumpstart-3d: a Map, so a type named "toString" or "constructor" is unknown (as a plain object it passed the check,
  // the row size became a string, the size check compared NaN and was skipped)
  const SZ = new Map([["char", 1], ["uchar", 1], ["int8", 1], ["uint8", 1], ["short", 2], ["ushort", 2], ["int16", 2], ["uint16", 2], ["int", 4], ["uint", 4], ["int32", 4], ["uint32", 4], ["float", 4], ["float32", 4], ["double", 8], ["float64", 8]]);
  const isF = (t) => /float|double/.test(t);
  const vEl = els.find((e) => e.name === "vertex"), fEl = els.find((e) => e.name === "face");
  if (!vEl) throw new Error("That PLY file has no points.");
  // jumpstart-3d: every count is bounded by the lines or bytes really in the file before anything is allocated
  for (const e of els) if (e.count > 0 && !e.props.length) throw damaged("PLY", "an element with no properties");
  let body = null;
  if (fmt === "ascii") {
    body = new TextDecoder("latin1").decode(u8.subarray(end)).split(/\r?\n/);
    let left = 0;
    for (const l of body) if (/\S/.test(l)) left++;
    for (const e of els) { e.count = Math.min(e.count, left); left -= e.count; } // a text file cut short: read what is there
  } else {
    let need = 0;
    for (const e of els) {
      let row = 0;
      for (const p of e.props) { const t = p.list ? [p.ct, p.it] : [p.t]; if (!t.every((x) => SZ.has(x))) throw damaged("PLY", "an unknown number type"); row += SZ.get(t[0]); } // jumpstart-3d: Map lookups
      need += e.count * row;
    }
    if (need > u8.length - end) throw damaged("PLY", "the header promises more than the file holds");
  }
  if (vEl.count > max) throw tooMany(vEl.count, max);
  const nv = vEl.count, P = new Float32Array(nv * 3);
  const pi = (n) => vEl.props.findIndex((p) => p.name === n);
  const ix = pi("x"), iy = pi("y"), iz = pi("z");
  const ir = [pi("red"), pi("r"), pi("diffuse_red")].find((i) => i >= 0), ig = [pi("green"), pi("g"), pi("diffuse_green")].find((i) => i >= 0), ib = [pi("blue"), pi("b"), pi("diffuse_blue")].find((i) => i >= 0);
  const inx = pi("nx"), iny = pi("ny"), inz = pi("nz");
  const C = ir != null && ig != null && ib != null ? new Uint8Array(nv * 3) : null;
  const N = inx >= 0 && iny >= 0 && inz >= 0 ? new Float32Array(nv * 3) : null;
  const tris = [];
  const take = (row, p) => {
    P[p * 3] = row[ix]; P[p * 3 + 1] = row[iy]; P[p * 3 + 2] = row[iz];
    if (C) { C[p * 3] = toByte(row[ir], isF(vEl.props[ir].t)); C[p * 3 + 1] = toByte(row[ig], isF(vEl.props[ig].t)); C[p * 3 + 2] = toByte(row[ib], isF(vEl.props[ib].t)); }
    if (N) { N[p * 3] = row[inx]; N[p * 3 + 1] = row[iny]; N[p * 3 + 2] = row[inz]; }
  };
  const addFace = (f) => { for (let k = 1; k + 1 < f.length; k++) tris.push(f[0], f[k], f[k + 1]); };
  if (fmt === "ascii") {
    let li = 0; // jumpstart-3d: body was read above, to bound the counts
    for (const e of els) {
      for (let c = 0; c < e.count; c++) {
        while (li < body.length && !body[li].trim()) li++;
        const w = (body[li++] || "").trim().split(/\s+/).map(Number);
        if (e === vEl) take(w, c);
        else if (e === fEl) { const pIdx = fEl.props.findIndex((p) => p.list && /vertex_ind/.test(p.name)); if (pIdx === 0) { const n = w[0]; addFace(w.slice(1, 1 + n)); } }
      }
    }
  } else {
    const le = fmt === "binary_little_endian", dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let off = end;
    const rd = (t) => { let v; switch (t) { case "char": case "int8": v = dv.getInt8(off); break; case "uchar": case "uint8": v = dv.getUint8(off); break; case "short": case "int16": v = dv.getInt16(off, le); break; case "ushort": case "uint16": v = dv.getUint16(off, le); break; case "int": case "int32": v = dv.getInt32(off, le); break; case "uint": case "uint32": v = dv.getUint32(off, le); break; case "float": case "float32": v = dv.getFloat32(off, le); break; default: v = dv.getFloat64(off, le); } off += SZ.get(t) || 4; return v; }; // jumpstart-3d: Map lookup
    for (const e of els) {
      const row = new Array(e.props.length);
      for (let c = 0; c < e.count; c++) {
        let face = null;
        for (let q = 0; q < e.props.length; q++) {
          const p = e.props[q];
          if (p.list) { const n = rd(p.ct); if (!Number.isInteger(n) || n < 0 || off + n * SZ.get(p.it) > u8.length) throw damaged("PLY", "a list longer than the file"); const arr = new Array(n); for (let k = 0; k < n; k++) arr[k] = rd(p.it); if (/vertex_ind/.test(p.name)) face = arr; } // jumpstart-3d: bounded list
          else row[q] = rd(p.t);
        }
        if (e === vEl) take(row, c);
        else if (e === fEl && face) addFace(face);
      }
    }
  }
  return { P, I: cleanTriangles(tris, nv), C, N, format: "PLY" }; // jumpstart-3d: only triangles whose corners are real points
}

// ------------------------------------------------------------------ OBJ
function readOBJ(txt, max) {
  const P = [], C = [], I = [];
  let hasC = false;
  for (const line of txt.split(/\r?\n/)) {
    if (line.startsWith("v ")) {
      const w = line.trim().split(/\s+/).map(Number);
      P.push(w[1], w[2], w[3]);
      if (P.length > max * 3) throw tooMany(P.length / 3, max); // jumpstart-3d: point limit
      if (w.length >= 7) { hasC = true; const f = w[4] <= 1 && w[5] <= 1 && w[6] <= 1; C.push(toByte(w[4], f), toByte(w[5], f), toByte(w[6], f)); } else C.push(200, 200, 200);
    } else if (line.startsWith("f ")) {
      const ids = line.trim().split(/\s+/).slice(1).map((s) => { const v = parseInt(s, 10); return v < 0 ? P.length / 3 + v : v - 1; });
      for (let k = 1; k + 1 < ids.length; k++) I.push(ids[0], ids[k], ids[k + 1]);
    }
  }
  return { P: new Float32Array(P), I: cleanTriangles(I, P.length / 3), C: hasC ? Uint8Array.from(C) : null, format: "OBJ" }; // jumpstart-3d: only real corners
}

// ------------------------------------------------------------------ point lists
function readXYZ(txt, max) {
  const P = [], C = [], N = [];
  let cols = 0;
  for (const line of txt.split(/\r?\n/)) {
    const w = line.trim().split(/[\s,;]+/);
    if (w.length < 3 || !isFinite(+w[0]) || !isFinite(+w[1]) || !isFinite(+w[2])) continue;
    const v = w.map(Number);
    if (!cols) cols = v.length;
    P.push(v[0], v[1], v[2]);
    if (P.length > max * 3) throw tooMany(P.length / 3, max); // jumpstart-3d: point limit
    // x y z r g b (0..255 or 0..1), x y z nx ny nz, x y z r g b nx ny nz, PTS: x y z intensity r g b
    let c = null, n = null;
    if (cols === 6) { if (Math.abs(v[3]) <= 1 && Math.abs(v[4]) <= 1 && Math.abs(v[5]) <= 1 && (v[3] < 0 || v[4] < 0 || v[5] < 0 || Math.hypot(v[3], v[4], v[5]) > 0.9)) n = v.slice(3, 6); else c = v.slice(3, 6); }
    else if (cols === 7) c = v.slice(4, 7);
    else if (cols >= 9) { c = v.slice(3, 6); n = v.slice(6, 9); }
    if (c) { const f = c.every((x) => x <= 1); C.push(...c.map((x) => toByte(x, f))); }
    if (n) N.push(...n);
  }
  const np = P.length / 3;
  return { P: new Float32Array(P), I: null, C: C.length === np * 3 ? Uint8Array.from(C) : null, N: N.length === np * 3 ? new Float32Array(N) : null, format: "XYZ" };
}
function readPCD(u8, max) {
  const txt = new TextDecoder("latin1").decode(u8.subarray(0, Math.min(u8.length, 8192)));
  const m = /DATA\s+(\w+)\r?\n/.exec(txt);
  if (!m) throw new Error("That PCD file has no header.");
  const hdr = txt.slice(0, m.index), dataKind = m[1];
  const field = (k) => ((new RegExp("^" + k + "\\s+(.*)$", "m").exec(hdr) || [])[1] || "").trim().split(/\s+/);
  const F = field("FIELDS"), S = field("SIZE").map(Number), T = field("TYPE"), Cn = field("COUNT").map(Number);
  let n = +field("POINTS")[0] || +field("WIDTH")[0] * (+field("HEIGHT")[0] || 1);
  const ixyz = ["x", "y", "z"].map((k) => F.indexOf(k)), irgb = F.indexOf("rgb") >= 0 ? F.indexOf("rgb") : F.indexOf("rgba");
  // jumpstart-3d: the point count is a whole number, bounded by the lines or bytes really there before anything is allocated
  if (!Number.isInteger(n) || n < 0) throw damaged("PCD", "the point count isn't a whole number");
  if (ixyz.some((i) => i < 0)) throw new Error("That PCD file has no x y z fields.");
  // jumpstart-3d: compressed or unknown data is refused here, before the points are allocated (it was refused after)
  if (dataKind === "binary_compressed") throw new Error("Compressed PCD files can't be read: save it as text or binary PCD, or as PLY.");
  if (dataKind !== "ascii" && dataKind !== "binary") throw new Error("That PCD file's data kind (" + dataKind.slice(0, 30) + ") can't be read: save it as text or binary PCD, or as PLY.");
  const dataAt = m.index + m[0].length;
  let body = null, rs = 0;
  const offs = [];
  if (dataKind === "ascii") {
    body = new TextDecoder("latin1").decode(u8.subarray(dataAt)).split(/\r?\n/).filter((l) => l.trim());
    n = Math.min(n, body.length);
  } else if (dataKind === "binary") {
    const has = (k) => new RegExp("^" + k + "\\s", "m").test(hdr);
    if (!has("SIZE") || !has("TYPE") || S.length !== F.length || T.length !== F.length || S.some((v) => ![1, 2, 4, 8].includes(v))) throw damaged("PCD", "binary data needs a SIZE and TYPE for every field");
    if (has("COUNT") && (Cn.length !== F.length || Cn.some((v) => !Number.isInteger(v) || v < 1))) throw damaged("PCD", "a bad COUNT");
    if (ixyz.some((i) => (S[i] !== 4 && S[i] !== 8) || T[i] !== "F") || (irgb >= 0 && S[irgb] !== 4)) throw damaged("PCD", "x y z or rgb of the wrong size");
    for (let k = 0; k < F.length; k++) { offs.push(rs); rs += S[k] * (Cn[k] || 1); }
    if (n * rs > u8.length - dataAt) throw damaged("PCD", "the header promises more points than the file holds");
  }
  if (n > max) throw tooMany(n, max);
  const P = new Float32Array(n * 3);
  const C = irgb >= 0 ? new Uint8Array(n * 3) : null;
  const setRGB = (p, v) => { C[p * 3] = (v >> 16) & 255; C[p * 3 + 1] = (v >> 8) & 255; C[p * 3 + 2] = v & 255; };
  if (dataKind === "ascii") {
    for (let p = 0; p < n; p++) { // jumpstart-3d: body and n read above
      const w = body[p].trim().split(/\s+/);
      for (let k = 0; k < 3; k++) P[p * 3 + k] = +w[ixyz[k]];
      if (C) { const f = new DataView(new ArrayBuffer(4)); if (T[irgb] === "F") { f.setFloat32(0, +w[irgb], true); setRGB(p, f.getUint32(0, true)); } else setRGB(p, +w[irgb]); }
    }
  } else if (dataKind === "binary") {
    const dv = new DataView(u8.buffer, u8.byteOffset + dataAt); // jumpstart-3d: offs and rs worked out (and checked) above
    for (let p = 0; p < n; p++) {
      for (let k = 0; k < 3; k++) { const o = p * rs + offs[ixyz[k]]; P[p * 3 + k] = S[ixyz[k]] === 8 ? dv.getFloat64(o, true) : dv.getFloat32(o, true); }
      if (C) setRGB(p, dv.getUint32(p * rs + offs[irgb], true));
    }
  }
  // drop empty points (depth cameras write NaN where they saw nothing)
  return dropNaN({ P, I: null, C, format: "PCD" });
}
function dropNaN(s) {
  const keep = [];
  for (let p = 0; p < s.P.length / 3; p++) if (isFinite(s.P[p * 3]) && isFinite(s.P[p * 3 + 1]) && isFinite(s.P[p * 3 + 2])) keep.push(p);
  if (keep.length === s.P.length / 3) return s;
  const P = new Float32Array(keep.length * 3), C = s.C ? new Uint8Array(keep.length * 3) : null;
  keep.forEach((p, i) => { for (let k = 0; k < 3; k++) { P[i * 3 + k] = s.P[p * 3 + k]; if (C) C[i * 3 + k] = s.C[p * 3 + k]; } });
  return { ...s, P, C };
}

// ------------------------------------------------------------------ GLB (glTF binary)
// jumpstart-3d: the accessor kinds GLB scans use, and the most nodes one file may visit
const GLTF_TYPES = new Map([["SCALAR", 1], ["VEC2", 2], ["VEC3", 3], ["VEC4", 4]]);
const GLTF_COMPONENTS = new Map([[5126, Float32Array], [5125, Uint32Array], [5123, Uint16Array], [5121, Uint8Array]]);
const GLB_VISITS = 100000;
async function readGLB(u8, max) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let off = 12, json = null, bin = null;
  while (off + 8 <= u8.length) { // jumpstart-3d: a chunk header must fit
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
    const chunk = u8.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(chunk));
    else if (type === 0x004e4942) bin = chunk;
    off += 8 + len;
  }
  if (!json || !bin) throw new Error("That GLB file is empty.");
  // jumpstart-3d: an accessor must be of a known kind and lie inside its buffer view, and the view inside the BIN chunk,
  // before anything is allocated (lookups through Maps, so a type like "constructor" is just unknown)
  const whole = (v) => Number.isInteger(v) && v >= 0;
  const acc = (i) => {
    const a = Array.isArray(json.accessors) && whole(i) ? json.accessors[i] : null;
    const bv = a && Array.isArray(json.bufferViews) && whole(a.bufferView) ? json.bufferViews[a.bufferView] : null;
    const n = a && GLTF_TYPES.get(a.type), T = a && GLTF_COMPONENTS.get(a.componentType);
    if (!a || !bv || !n || !T || !whole(a.count)) throw damaged("GLB", "a broken accessor");
    const bs = T.BYTES_PER_ELEMENT, size = n * bs, stride = bv.byteStride || 0, aOff = a.byteOffset || 0, bvOff = bv.byteOffset || 0;
    if (!whole(aOff) || !whole(bvOff) || !whole(bv.byteLength) || !whole(stride) || (stride && stride < size) || bvOff + bv.byteLength > bin.length) throw damaged("GLB", "a buffer view outside the file");
    if (a.count && aOff + (a.count - 1) * (stride || size) + size > bv.byteLength) throw damaged("GLB", "an accessor longer than its data");
    const base = bvOff + aOff;
    const out = new Float64Array(a.count * n), d2 = new DataView(bin.buffer, bin.byteOffset);
    for (let c = 0; c < a.count; c++) for (let k = 0; k < n; k++) {
      const o = base + c * (stride || n * bs) + k * bs;
      out[c * n + k] = a.componentType === 5126 ? d2.getFloat32(o, true) : a.componentType === 5125 ? d2.getUint32(o, true) : a.componentType === 5123 ? d2.getUint16(o, true) : d2.getUint8(o);
      if (a.normalized) out[c * n + k] /= a.componentType === 5121 ? 255 : 65535;
    }
    return { v: out, n };
  };
  // node transforms (most scan apps put everything in one mesh; transforms are applied)
  const P = [], C = [], I = [];
  let hasC = false;
  const images = new Map();
  const textureOf = async (mat) => {
    const t = mat && mat.pbrMetallicRoughness && mat.pbrMetallicRoughness.baseColorTexture;
    if (!t || typeof createImageBitmap === "undefined") return null;
    // jumpstart-3d: a texture, image or view that isn't there (or lies outside the file) just means no colors
    const tx = Array.isArray(json.textures) && whole(t.index) ? json.textures[t.index] : null, src = tx && tx.source;
    if (!whole(src)) return null;
    if (images.has(src)) return images.get(src);
    const im = Array.isArray(json.images) ? json.images[src] : null, bv = im && Array.isArray(json.bufferViews) && whole(im.bufferView) ? json.bufferViews[im.bufferView] : null;
    if (!bv || !whole(bv.byteOffset || 0) || !whole(bv.byteLength) || (bv.byteOffset || 0) + bv.byteLength > bin.length) return null;
    const blob = new Blob([bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength)], { type: im.mimeType || "image/jpeg" });
    try {
      const bmp = await createImageBitmap(blob), W = Math.min(bmp.width, 2048), H = Math.round(bmp.height * (W / bmp.width));
      const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(W, H) : Object.assign(document.createElement("canvas"), { width: W, height: H });
      const x = c.getContext("2d"); x.drawImage(bmp, 0, 0, W, H);
      const r = { W, H, d: x.getImageData(0, 0, W, H).data };
      images.set(src, r); return r;
    } catch (e) { images.set(src, null); return null; }
  };
  const mulM = (a, b) => { const o = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k]; return o; };
  const nodeM = (n) => {
    if (n.matrix) return n.matrix;
    const t = n.translation || [0, 0, 0], r = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1];
    const [x, y, z, w] = r;
    return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0, 2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0, 2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, t[0], t[1], t[2], 1];
  };
  // jumpstart-3d: a node is skipped when it is already on the path from the root (a loop), past 32 levels deep, or
  // after GLB_VISITS nodes in all (shared children); the points in all are capped at `max`
  const onPath = new Set();
  let visits = 0;
  const walk = async (ni, parent) => {
    const n = Array.isArray(json.nodes) && whole(ni) ? json.nodes[ni] : null;
    if (!n || typeof n !== "object" || onPath.has(ni) || onPath.size >= 32 || ++visits > GLB_VISITS) return;
    const M = mulM(parent, nodeM(n));
    const mesh = n.mesh != null ? (Array.isArray(json.meshes) && whole(n.mesh) ? json.meshes[n.mesh] : null) : undefined;
    if (mesh === null || (mesh && !Array.isArray(mesh.primitives))) throw damaged("GLB", "a node points at a mesh that isn't there");
    if (mesh) for (const prim of mesh.primitives) {
      if (prim.mode != null && prim.mode !== 4 && prim.mode !== 0) continue;
      if (!prim.attributes) throw damaged("GLB", "a mesh without points");
      const pos = acc(prim.attributes.POSITION), base = P.length / 3;
      if (base + pos.v.length / 3 > max) throw tooMany(base + pos.v.length / 3, max);
      const col = prim.attributes.COLOR_0 != null ? acc(prim.attributes.COLOR_0) : null;
      const uv = prim.attributes.TEXCOORD_0 != null ? acc(prim.attributes.TEXCOORD_0) : null;
      const tex = uv ? await textureOf(json.materials && json.materials[prim.material]) : null;
      const fac = (json.materials && json.materials[prim.material] && json.materials[prim.material].pbrMetallicRoughness && json.materials[prim.material].pbrMetallicRoughness.baseColorFactor) || [0.8, 0.8, 0.8, 1];
      for (let c = 0; c < pos.v.length / 3; c++) {
        const x = pos.v[c * 3], y = pos.v[c * 3 + 1], z = pos.v[c * 3 + 2];
        P.push(M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]);
        if (col) { hasC = true; C.push(toByte(col.v[c * col.n], true), toByte(col.v[c * col.n + 1], true), toByte(col.v[c * col.n + 2], true)); }
        else if (tex) { hasC = true; const u = ((uv.v[c * 2] % 1) + 1) % 1, v = ((uv.v[c * 2 + 1] % 1) + 1) % 1; const px = Math.min(tex.W - 1, Math.floor(u * tex.W)), py = Math.min(tex.H - 1, Math.floor(v * tex.H)), i = (py * tex.W + px) * 4; C.push(tex.d[i], tex.d[i + 1], tex.d[i + 2]); }
        else C.push(toByte(fac[0], true), toByte(fac[1], true), toByte(fac[2], true));
      }
      if (prim.indices != null) { const ix = cleanTriangles(acc(prim.indices).v, pos.v.length / 3); if (ix) for (let k = 0; k < ix.length; k++) I.push(base + ix[k]); } // jumpstart-3d: indices inside this primitive's points
      else if ((prim.mode ?? 4) === 4) for (let k = 0; k < pos.v.length / 3; k++) I.push(base + k);
    }
    onPath.add(ni); // jumpstart-3d: loop guard
    for (const c of Array.isArray(n.children) ? n.children : []) await walk(c, M);
    onPath.delete(ni);
  };
  const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const scene = (Array.isArray(json.scenes) && (json.scenes[json.scene || 0] || json.scenes[0])) || { nodes: (Array.isArray(json.nodes) ? json.nodes : []).map((_, i) => i) }; // jumpstart-3d: a missing scene or node list
  for (const ni of Array.isArray(scene.nodes) ? scene.nodes : []) await walk(ni, ID);
  return { P: new Float32Array(P), I: cleanTriangles(I, P.length / 3), C: hasC ? Uint8Array.from(C) : null, format: "GLB" }; // jumpstart-3d: clean triangles
}

// ------------------------------------------------------------------ saving
export function writePLY(V, I, C) {
  const nv = V.length / 3, nt = I ? I.length / 3 : 0;
  const hdr = `ply\nformat binary_little_endian 1.0\ncomment JumpStart 3D Scan Studio\nelement vertex ${nv}\nproperty float x\nproperty float y\nproperty float z\n${C ? "property uchar red\nproperty uchar green\nproperty uchar blue\n" : ""}element face ${nt}\nproperty list uchar int vertex_indices\nend_header\n`;
  const h = new TextEncoder().encode(hdr), vs = 12 + (C ? 3 : 0);
  const buf = new ArrayBuffer(h.length + nv * vs + nt * 13), dv = new DataView(buf);
  new Uint8Array(buf).set(h);
  let o = h.length;
  for (let p = 0; p < nv; p++) { dv.setFloat32(o, V[p * 3], true); dv.setFloat32(o + 4, V[p * 3 + 1], true); dv.setFloat32(o + 8, V[p * 3 + 2], true); o += 12; if (C) { dv.setUint8(o, C[p * 3]); dv.setUint8(o + 1, C[p * 3 + 1]); dv.setUint8(o + 2, C[p * 3 + 2]); o += 3; } }
  for (let t = 0; t < nt; t++) { dv.setUint8(o, 3); dv.setInt32(o + 1, I[t * 3], true); dv.setInt32(o + 5, I[t * 3 + 1], true); dv.setInt32(o + 9, I[t * 3 + 2], true); o += 13; }
  return new Uint8Array(buf);
}
export function writeOBJ(V, I, C) {
  const out = ["# JumpStart 3D Scan Studio (vertex colors: x y z r g b)"];
  for (let p = 0; p < V.length / 3; p++) out.push(`v ${V[p * 3].toFixed(4)} ${V[p * 3 + 1].toFixed(4)} ${V[p * 3 + 2].toFixed(4)}` + (C ? ` ${(C[p * 3] / 255).toFixed(3)} ${(C[p * 3 + 1] / 255).toFixed(3)} ${(C[p * 3 + 2] / 255).toFixed(3)}` : ""));
  for (let t = 0; t < I.length; t += 3) out.push(`f ${I[t] + 1} ${I[t + 1] + 1} ${I[t + 2] + 1}`);
  return new TextEncoder().encode(out.join("\n") + "\n");
}
export function writeSTL(V, I) {
  const nt = I.length / 3, buf = new ArrayBuffer(84 + nt * 50), dv = new DataView(buf);
  new Uint8Array(buf).set(new TextEncoder().encode("JumpStart 3D Scan Studio"));
  dv.setUint32(80, nt, true);
  let o = 84;
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    dv.setFloat32(o, nx / l, true); dv.setFloat32(o + 4, ny / l, true); dv.setFloat32(o + 8, nz / l, true); o += 12;
    for (const p of [a, b, c]) { dv.setFloat32(o, V[p], true); dv.setFloat32(o + 4, V[p + 1], true); dv.setFloat32(o + 8, V[p + 2], true); o += 12; }
    o += 2;
  }
  return new Uint8Array(buf);
}
