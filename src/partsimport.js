// Multi-part OBJ and GLB import (Tinkercad and others).
import { stlFile } from "./stlfile.js";
import { readZip, isZip } from "./meshimport.js";
const MAX_PARTS = 200;
const COMPONENT_TYPES = new Set([5121, 5123, 5125, 5126]);
const hex = (rgb) => "#" + rgb.map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, "0")).join("");
function* linesOf(buffer) {
  const text = new TextDecoder().decode(buffer);
  const lines = /[^\r\n]*(?:\r\n|\r|\n|$)/g;
  let line = 0, chunks = [], start = 0;
  for (const match of text.matchAll(lines)) {
    if (!match[0]) break;
    line++;
    if (!chunks.length) start = line;
    const part = match[0].replace(/[\r\n]+$/, "").split("#", 1)[0].trimEnd();
    const continued = part.endsWith("\\");
    chunks.push(continued ? part.slice(0, -1) : part);
    if (!continued) {
      const joined = chunks.join(" ").trim();
      if (joined) yield [joined.split(/\s+/), start];
      chunks = [];
    }
  }
  if (chunks.length) yield [chunks.join(" ").trim().split(/\s+/), start];
}
// Split groups or materials only when each piece encloses a nonzero volume.
function isClosed(faceList) {
  const triangles = [], parents = [];
  const edges = new Map(), key = (p, i) => `${Math.round(p[i] * 1e4)},${Math.round(p[i + 1] * 1e4)},${Math.round(p[i + 2] * 1e4)}`;
  const root = (i) => {
    while (parents[i] !== i) {
      parents[i] = parents[parents[i]];
      i = parents[i];
    }
    return i;
  };
  for (const pos of faceList) for (let t = 0; t < pos.length; t += 9) {
    const index = triangles.length;
    triangles.push(pos.slice(t, t + 9));
    parents.push(index);
    const k = [key(pos, t), key(pos, t + 3), key(pos, t + 6)];
    for (let e = 0; e < 3; e++) {
      const a = k[e], b = k[(e + 1) % 3];
      if (a === b) continue;
      const id = a < b ? a + "|" + b : b + "|" + a;
      if (!edges.has(id)) edges.set(id, []);
      edges.get(id).push(index);
    }
  }
  if (!edges.size) return false;
  for (const adjacent of edges.values()) {
    if (adjacent.length !== 2) return false;
    parents[root(adjacent[0])] = root(adjacent[1]);
  }
  const shells = new Map();
  for (let i = 0; i < triangles.length; i++) {
    const id = root(i), pos = triangles[i];
    if (!shells.has(id)) shells.set(id, { volume: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
    const shell = shells.get(id);
    for (let j = 0; j < 9; j++) {
      const axis = j % 3;
      shell.min[axis] = Math.min(shell.min[axis], pos[j]);
      shell.max[axis] = Math.max(shell.max[axis], pos[j]);
    }
    shell.volume += (pos[0] * (pos[4] * pos[8] - pos[5] * pos[7]) + pos[1] * (pos[5] * pos[6] - pos[3] * pos[8]) + pos[2] * (pos[3] * pos[7] - pos[4] * pos[6])) / 6;
  }
  return [...shells.values()].every(({ volume, min, max }) => Math.abs(volume) > 1e-9 * Math.hypot(...max.map((v, i) => v - min[i])) ** 3);
}
function objParts(buffer, mtlText = "") {
  const colors = new Map();
  let material = "";
  for (const line of mtlText.split(/\r\n?|\n/)) {
    const f = line.split("#", 1)[0].trim().split(/\s+/);
    if (f[0] === "newmtl") material = f.slice(1).join(" ");
    else if (f[0] === "Kd" && f.length >= 4 && f.slice(1, 4).map(Number).every(Number.isFinite)) colors.set(material, hex(f.slice(1, 4).map(Number)));
  }
  const vertices = [], faces = [], objects = new Set(), groups = new Set(), materials = new Set();
  let o = "", objectId = 0, g = "", m = "";
  for (const [f, line] of linesOf(buffer)) {
    const fail = (reason) => {
      throw new Error(`This OBJ file has ${reason} (line ${line}).`);
    };
    if (f[0] === "o") {
      o = f.slice(1).join(" ");
      objectId++;
    } else if (f[0] === "g") {
      g = f.slice(1).join(" ");
      if (g && g !== "default") groups.add(g);
    } else if (f[0] === "usemtl") m = f.slice(1).join(" ");
    else if (f[0] === "v") {
      const xyz = f.slice(1, 4).map(Number);
      if (xyz.length !== 3 || !xyz.every(Number.isFinite)) fail("invalid vertex coordinates");
      vertices.push(xyz);
    } else if (f[0] === "f") {
      if (f.length < 4) fail("a face with fewer than three vertices");
      const v = f.slice(1).map((field) => {
        const s = field.split("/", 1)[0], n = Number(s);
        if (!/^[+-]?\d+$/.test(s) || !Number.isSafeInteger(n) || !n) fail("an invalid face vertex index");
        const i = n < 0 ? vertices.length + n : n - 1;
        if (i < 0 || i >= vertices.length) fail("a face vertex index out of range");
        return vertices[i];
      });
      const pos = [];
      for (let i = 1; i + 1 < v.length; i++) for (const vertex of [v[0], v[i], v[i + 1]]) for (const coordinate of vertex) pos.push(coordinate);
      faces.push({ o, objectId, g, m, pos });
      if (objectId) objects.add(objectId);
      materials.add(m);
    }
  }
  if (!faces.length) throw new Error("This OBJ file has no triangles to import.");
  const closedBy = (key) => {
    const by = new Map();
    for (const f of faces) {
      if (!by.has(f[key])) by.set(f[key], []);
      by.get(f[key]).push(f.pos);
    }
    return [...by.values()].every(isClosed);
  };
  const split = objects.size >= 2 ? "o" : groups.size >= 2 && closedBy("g") ? "g" : materials.size >= 2 && closedBy("m") ? "m" : null, parts = new Map();
  let friendly = 0;
  for (const f of faces) {
    const key = split === "o" ? f.objectId : split ? f[split] : "";
    if (!parts.has(key)) {
      let name = split === "o" ? f.o : split ? key : f.o || f.g !== "default" && f.g || f.m || "Part 1";
      if (split === "m" && /^color_\d+$/i.test(name)) name = `Colour ${++friendly}`;
      parts.set(key, { name: name || "Part " + (parts.size + 1), color: colors.get(f.m) || null, pos: [] });
    }
    for (const coordinate of f.pos) parts.get(key).pos.push(coordinate);
  }
  return [...parts.values()].map((p) => {
    p.pos = new Float32Array(p.pos);
    if (!p.pos.every(Number.isFinite)) throw new Error("This OBJ file has invalid vertex coordinates.");
    return p;
  });
}
async function objZipParts(u8) {
  if (!isZip(u8)) return null;
  const z = readZip(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength));
  const names = z.names().filter((n) => !n.split("/").some((p) => p.startsWith(".") || p.toLowerCase() === "__macosx"));
  const obj = names.find((n) => /\.obj$/i.test(n));
  if (!obj) return null;
  const data = await z.get(obj), text = new TextDecoder().decode(data), lib = /^\s*mtllib\s+(.+?)\s*(?:#.*)?$/im.exec(text);
  const basename = (n) => n.replace(/\\/g, "/").split("/").pop().toLowerCase();
  const folder = (n) => n.replace(/\\/g, "/").split("/").slice(0, -1).join("/").toLowerCase();
  const mtls = names.filter((n) => /\.mtl$/i.test(n));
  const named = (n) => lib && basename(n) === basename(lib[1].trim());
  const relative = lib && [folder(obj), lib[1].trim().replace(/\\/g, "/").toLowerCase()].filter(Boolean).join("/");
  const mtl = mtls.find((n) => n.replace(/\\/g, "/").toLowerCase() === relative) || mtls.find((n) => folder(n) === folder(obj) && named(n)) || mtls.find(named) || mtls.find((n) => folder(n) === folder(obj)) || mtls[0];
  return objParts(data, mtl ? new TextDecoder().decode(await z.get(mtl)) : "");
}
const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function multiply(a, b) {
  const r = Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) for (let k = 0; k < 4; k++) r[c * 4 + row] += a[k * 4 + row] * b[c * 4 + k];
  return r;
}
function transform(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0, 2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
}
function glbParts(u8) {
  const damaged = () => {
    throw new Error("This GLB file looks damaged.");
  };
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 12 || dv.getUint32(0, true) !== 1179937895 || dv.getUint32(4, true) !== 2 || dv.getUint32(8, true) !== u8.length) damaged();
  let json, bin;
  for (let off = 12; off < u8.length; ) {
    if (off + 8 > u8.length) damaged();
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
    off += 8;
    if (off + len > u8.length) damaged();
    if (type === 1313821514) {
      try {
        json = JSON.parse(new TextDecoder().decode(u8.subarray(off, off + len)));
      } catch {
        damaged();
      }
    } else if (type === 5130562) bin = u8.subarray(off, off + len);
    off += len;
  }
  if (!json) damaged();
  if ((json.buffers || []).some((b) => b.uri !== void 0)) throw new Error("This glTF file keeps its data in a separate file. Export a .glb instead.");
  if ((json.extensionsRequired || []).includes("KHR_draco_mesh_compression") || (json.meshes || []).some((m) => (m.primitives || []).some((p) => p.extensions?.KHR_draco_mesh_compression))) throw new Error("This GLB file is Draco-compressed. Export it without compression.");
  if (!bin) damaged();
  const validIndex = (index) => Number.isInteger(index) && index >= 0;
  const checkIndex = (index) => { if (!validIndex(index)) damaged(); };
  if (json.scene !== void 0) checkIndex(json.scene);
  for (const scene of json.scenes || []) for (const index of scene.nodes || []) checkIndex(index);
  for (const node of json.nodes || []) {
    if (node.mesh !== void 0) checkIndex(node.mesh);
    for (const index of node.children || []) checkIndex(index);
  }
  for (const mesh of json.meshes || []) for (const primitive of mesh.primitives || []) {
    if (primitive.material !== void 0) checkIndex(primitive.material);
    if (primitive.indices !== void 0) checkIndex(primitive.indices);
    for (const index of Object.values(primitive.attributes || {})) checkIndex(index);
    for (const target of primitive.targets || []) for (const index of Object.values(target)) checkIndex(index);
  }
  for (const a of json.accessors || []) if (a.bufferView !== void 0) checkIndex(a.bufferView);
  for (const view of json.bufferViews || []) checkIndex(view.buffer);
  function accessor(index, type) {
    if (!validIndex(index)) damaged();
    const a = json.accessors?.[index], v = json.bufferViews?.[a?.bufferView], sizes = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }, size = sizes[a?.componentType], count = type === "VEC3" ? 3 : 1;
    if (!a || !validIndex(a.bufferView) || !v || !Number.isInteger(a.componentType) || !COMPONENT_TYPES.has(a.componentType) || a.type !== type || !size || v.buffer !== 0 || a.sparse || !Number.isSafeInteger(a.count) || a.count < 0 || !Number.isSafeInteger(v.byteLength) || v.byteLength < 0 || !Number.isSafeInteger(v.byteOffset || 0) || !Number.isSafeInteger(a.byteOffset || 0) || !Number.isSafeInteger(v.byteStride || 0) || type === "VEC3" && a.componentType !== 5126 || type === "SCALAR" && a.componentType === 5126) damaged();
    const start = (v.byteOffset || 0) + (a.byteOffset || 0), stride = v.byteStride || size * count, end = start + (a.count ? (a.count - 1) * stride + size * count : 0);
    if (start < 0 || stride < size * count || end > bin.length || end > (v.byteOffset || 0) + v.byteLength || (a.byteOffset || 0) < 0) damaged();
    const d = new DataView(bin.buffer, bin.byteOffset, bin.byteLength), out = [];
    for (let i = 0; i < a.count; i++) {
      const row = [];
      for (let k = 0; k < count; k++) {
        const at = start + i * stride + k * size;
        const n = size === 1 ? d.getUint8(at) : a.componentType === 5123 ? d.getUint16(at, true) : a.componentType === 5125 ? d.getUint32(at, true) : d.getFloat32(at, true);
        if (!Number.isFinite(n)) damaged();
        row.push(n);
      }
      out.push(count === 1 ? row[0] : row);
    }
    return out;
  }
  const parts = [], candidates = [], visited = new Set();
  const nodes = json.nodes || [], meshes = json.meshes || [];
  function walk(index, parent, path) {
    if (!validIndex(index) || visited.has(index) || !nodes[index]) damaged();
    visited.add(index);
    const n = nodes[index];
    for (const [key, length] of [["matrix", 16], ["translation", 3], ["scale", 3], ["rotation", 4]]) if (n[key] !== void 0 && (!Array.isArray(n[key]) || n[key].length !== length || !n[key].every(Number.isFinite))) damaged();
    const matrix = multiply(parent, transform(n)), start = parts.length, entry = { name: n.name || "Group", parentPath: path };
    const ownPath = [...path, entry];
    if (n.mesh !== void 0) {
      if (!validIndex(n.mesh)) damaged();
      const mesh = meshes[n.mesh];
      if (!mesh) damaged();
      const buckets = new Map();
      for (const prim of mesh.primitives || []) {
        if (prim.material !== void 0 && !validIndex(prim.material)) damaged();
        if (prim.mode !== void 0 && ![4, 5, 6].includes(prim.mode)) continue;
        const positions = accessor(prim.attributes?.POSITION, "VEC3"), indices = prim.indices === void 0 ? positions.map((_, i) => i) : accessor(prim.indices, "SCALAR"), key = prim.material ?? null;
        if ((prim.mode === void 0 || prim.mode === 4) && indices.length % 3) damaged();
        let triangles = indices;
        if (prim.mode === 5 || prim.mode === 6) {
          triangles = [];
          for (let i = 2; i < indices.length; i++) {
            if (prim.mode === 6) triangles.push(indices[0], indices[i - 1], indices[i]);
            else if (i % 2) triangles.push(indices[i - 1], indices[i - 2], indices[i]);
            else triangles.push(indices[i - 2], indices[i - 1], indices[i]);
          }
        }
        if (!buckets.has(key)) buckets.set(key, []);
        const out = buckets.get(key);
        for (const i of triangles) {
          const p = positions[i];
          if (!p) damaged();
          const [x, y, z] = p;
          const Y = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13], Z = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
          const X = (matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12]) * 1e3;
          if (![X, -Z * 1e3, Y * 1e3].every(Number.isFinite)) damaged();
          // glTF Y-up becomes app Z-up: (x, y, z) -> (x, -z, y).
          out.push(X, -Z * 1e3, Y * 1e3);
        }
      }
      let num = 0;
      for (const [mat, pos] of buckets) {
        if (!pos.length) continue;
        const factor = json.materials?.[mat]?.pbrMetallicRoughness?.baseColorFactor;
        const color = factor ? hex(factor.slice(0, 3).map((v) => v <= 31308e-7 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)) : null;
        const base = n.name || mesh.name || `Part ${parts.length + 1}`;
        if (parts.length >= 1e4) damaged();
        parts.push({ name: base + (num++ ? ` (${num})` : ""), color, pos: new Float64Array(pos), path: ownPath });
      }
    }
    for (const child of n.children || []) walk(child, matrix, ownPath);
    entry.count = parts.length - start;
    if (entry.count >= 2) candidates.push(entry);
  }
  const roots = json.scenes?.[json.scene ?? 0]?.nodes;
  if (!roots) damaged();
  for (const root of roots) walk(root, identity(), []);
  if (!parts.length) damaged();
  const complete = candidates.filter((g) => g.count === parts.length);
  const inner = complete.find((g) => g.parentPath.length > 0);
  const keep = new Set(candidates.filter((g) => g.count < parts.length || g === inner));
  const groups = [];
  for (const p of parts) {
    p.path = p.path.filter((g) => keep.has(g));
    for (const g of p.path) if (g.index === void 0) {
      g.index = groups.length;
      const parent = [...g.parentPath].reverse().find((x) => keep.has(x));
      groups.push({ name: g.name, parent: parent ? parent.index : null });
    }
    p.path = p.path.map((g) => g.index);
  }
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) for (let i = 0; i < p.pos.length; i++) {
    const k = i % 3;
    min[k] = Math.min(min[k], p.pos[i]);
    max[k] = Math.max(max[k], p.pos[i]);
  }
  let unitNote = null;
  if (max.some((v, k) => v - min[k] > 1e4)) {
    for (const p of parts) for (let i = 0; i < p.pos.length; i++) p.pos[i] /= 1e3;
    unitNote = "This file's sizes looked like millimetres, so they were kept as millimetres.";
  }
  return { parts, groups, unitNote };
}
function repairedMeshStl(mesh) {
  const pos = new Float32Array(mesh.I.length * 3);
  for (let i = 0; i < mesh.I.length; i++) {
    for (let axis = 0; axis < 3; axis++) pos[i * 3 + axis] = mesh.V[mesh.I[i] * 3 + axis];
  }
  return stlFile([{ pos }], 1, [0, 0, 0]);
}
export {
  MAX_PARTS,
  glbParts,
  objParts,
  objZipParts,
  repairedMeshStl
};
