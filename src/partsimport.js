// jumpstart-3d: multi-part OBJ / GLB import (Tinkercad and others)
import { readZip, isZip } from "./meshimport.js";
export const MAX_PARTS = 200;
const hex = (rgb) => "#" + rgb.map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, "0")).join("");
function linesOf(buffer) {
  const lines = new TextDecoder().decode(buffer).split(/\r\n?|\n/), result = [];
  for (let line = 0; line < lines.length; line++) {
    const start = line, chunks = []; let continued;
    do { const part = lines[line].split("#", 1)[0].trimEnd(); continued = part.endsWith("\\"); chunks.push(continued ? part.slice(0, -1) : part); } while (continued && ++line < lines.length);
    result.push([chunks.join(" ").trim().split(/\s+/), start + 1]);
  }
  return result;
}
// every edge shared by exactly two triangles (corners matched to 1e-4 of a file unit)
function isClosed(faceList) {
  const edges = new Map(), key = (p, i) => `${Math.round(p[i] * 1e4)},${Math.round(p[i + 1] * 1e4)},${Math.round(p[i + 2] * 1e4)}`;
  for (const pos of faceList) for (let t = 0; t < pos.length; t += 9) {
    const k = [key(pos, t), key(pos, t + 3), key(pos, t + 6)];
    for (let e = 0; e < 3; e++) { const a = k[e], b = k[(e + 1) % 3]; if (a === b) continue; const id = a < b ? a + "|" + b : b + "|" + a; edges.set(id, (edges.get(id) || 0) + 1); }
  }
  for (const n of edges.values()) if (n !== 2) return false;
  return edges.size > 0;
}
export function objParts(buffer, mtlText = "") {
  const colors = new Map(); let material = "";
  for (const line of mtlText.split(/\r\n?|\n/)) { const f = line.split("#", 1)[0].trim().split(/\s+/); if (f[0] === "newmtl") material = f.slice(1).join(" "); else if (f[0] === "Kd" && f.length >= 4 && f.slice(1, 4).map(Number).every(Number.isFinite)) colors.set(material, hex(f.slice(1, 4).map(Number))); }
  const vertices = [], faces = [], objects = new Set(), groups = new Set(), materials = new Set(); let o = "", g = "", m = "";
  for (const [f, line] of linesOf(buffer)) {
    const fail = (reason) => { throw new Error(`This OBJ file has ${reason} (line ${line}).`); };
    if (f[0] === "o") { o = f.slice(1).join(" "); if (o) objects.add(o); }
    else if (f[0] === "g") { g = f.slice(1).join(" "); if (g && g !== "default") groups.add(g); }
    else if (f[0] === "usemtl") m = f.slice(1).join(" ");
    else if (f[0] === "v") { const xyz = f.slice(1, 4).map(Number); if (xyz.length !== 3 || !xyz.every(Number.isFinite)) fail("invalid vertex coordinates"); vertices.push(xyz); }
    else if (f[0] === "f") {
      if (f.length < 4) fail("a face with fewer than three vertices");
      const v = f.slice(1).map((field) => { const s = field.split("/", 1)[0], n = Number(s); if (!/^[+-]?\d+$/.test(s) || !Number.isSafeInteger(n) || !n) fail("an invalid face vertex index"); const i = n < 0 ? vertices.length + n : n - 1; if (i < 0 || i >= vertices.length) fail("a face vertex index out of range"); return vertices[i]; });
      const pos = []; for (let i = 1; i + 1 < v.length; i++) pos.push(...v[0], ...v[i], ...v[i + 1]); faces.push({ o, g, m, pos }); materials.add(m);
    }
  }
  if (!faces.length) throw new Error("This OBJ file has no triangles to import.");
  // separate objects always split; groups or colours split only when every piece is a closed solid on its own
  // (one object drawn in a few groups or colours would otherwise come apart into open shells)
  const closedBy = (key) => { const by = new Map(); for (const f of faces) { if (!by.has(f[key])) by.set(f[key], []); by.get(f[key]).push(f.pos); } return [...by.values()].every(isClosed); };
  const split = objects.size >= 2 ? "o" : groups.size >= 2 && closedBy("g") ? "g" : materials.size >= 2 && closedBy("m") ? "m" : null, parts = new Map(); let friendly = 0;
  for (const f of faces) { const key = split ? f[split] : ""; if (!parts.has(key)) { let name = split ? key : f.o || (f.g !== "default" && f.g) || f.m || "Part 1"; if (split === "m" && /^color_\d+$/i.test(name)) name = `Colour ${++friendly}`; parts.set(key, { name: name || "Part " + (parts.size + 1), color: colors.get(f.m) || null, pos: [] }); } parts.get(key).pos.push(...f.pos); }
  return [...parts.values()].map((p) => { p.pos = new Float32Array(p.pos); if (!p.pos.every(Number.isFinite)) throw new Error("This OBJ file has invalid vertex coordinates."); return p; });
}
export async function objZipParts(u8) {
  if (!isZip(u8)) return null;
  const z = readZip(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength));
  const names = z.names().filter((n) => !n.split("/").some((p) => p.startsWith(".") || p.toLowerCase() === "__macosx"));
  const obj = names.find((n) => /\.obj$/i.test(n)); if (!obj) return null;
  const data = await z.get(obj), text = new TextDecoder().decode(data), lib = /^\s*mtllib\s+(.+?)\s*(?:#.*)?$/im.exec(text);
  const basename = (n) => n.replace(/\\/g, "/").split("/").pop().toLowerCase();
  const mtl = (lib && names.find((n) => /\.mtl$/i.test(n) && basename(n) === basename(lib[1].trim()))) || names.find((n) => /\.mtl$/i.test(n));
  return objParts(data, mtl ? new TextDecoder().decode(await z.get(mtl)) : "");
}
const identity = () => [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function multiply(a,b) { const r = Array(16).fill(0); for(let c=0;c<4;c++) for(let row=0;row<4;row++) for(let k=0;k<4;k++) r[c*4+row]+=a[k*4+row]*b[c*4+k]; return r; }
function transform(n) {
  if (n.matrix) return n.matrix;
  const [x,y,z,w] = n.rotation || [0,0,0,1], [sx,sy,sz] = n.scale || [1,1,1], [tx,ty,tz] = n.translation || [0,0,0];
  return [(1-2*(y*y+z*z))*sx,2*(x*y+z*w)*sx,2*(x*z-y*w)*sx,0,2*(x*y-z*w)*sy,(1-2*(x*x+z*z))*sy,2*(y*z+x*w)*sy,0,2*(x*z+y*w)*sz,2*(y*z-x*w)*sz,(1-2*(x*x+y*y))*sz,0,tx,ty,tz,1];
}
export function glbParts(u8) {
  const damaged = () => { throw new Error("This GLB file looks damaged."); };
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); if (u8.length < 12 || dv.getUint32(0,true)!==0x46546c67 || dv.getUint32(4,true)!==2 || dv.getUint32(8,true)!==u8.length) damaged();
  let json, bin; for(let off=12;off<u8.length;) { if(off+8>u8.length) damaged(); const len=dv.getUint32(off,true), type=dv.getUint32(off+4,true); off+=8; if(off+len>u8.length) damaged(); if(type===0x4e4f534a) { try { json=JSON.parse(new TextDecoder().decode(u8.subarray(off,off+len))); } catch { damaged(); } } else if(type===0x004e4942) bin=u8.subarray(off,off+len); off+=len; }
  if(!json) damaged();
  if ((json.buffers || []).some((b) => b.uri !== undefined)) throw new Error("This glTF file keeps its data in a separate file. Export a .glb instead.");
  if ((json.extensionsRequired || []).includes("KHR_draco_mesh_compression") || (json.meshes || []).some((m) => (m.primitives || []).some((p) => p.extensions?.KHR_draco_mesh_compression))) throw new Error("This GLB file is Draco-compressed. Export it without compression.");
  if(!bin) damaged();
  function accessor(index, type) {
    const a=json.accessors?.[index], v=json.bufferViews?.[a?.bufferView], sizes={5121:1,5123:2,5125:4,5126:4}, size=sizes[a?.componentType], count=type==='VEC3'?3:1;
    if(!a || !v || a.type!==type || !size || v.buffer!==0 || a.sparse || !Number.isSafeInteger(a.count) || a.count<0 || !Number.isSafeInteger(v.byteLength) || v.byteLength<0 || !Number.isSafeInteger(v.byteOffset || 0) || !Number.isSafeInteger(a.byteOffset || 0) || !Number.isSafeInteger(v.byteStride || 0) || (type==='VEC3' && a.componentType!==5126) || (type==='SCALAR' && a.componentType===5126)) damaged();
    const start=(v.byteOffset||0)+(a.byteOffset||0), stride=v.byteStride||size*count, end=start+(a.count ? (a.count-1)*stride+size*count : 0);
    if(start<0 || stride<size*count || end>bin.length || end>(v.byteOffset||0)+v.byteLength || (a.byteOffset||0)<0) damaged();
    const d=new DataView(bin.buffer,bin.byteOffset,bin.byteLength), out=[]; for(let i=0;i<a.count;i++) { const row=[]; for(let k=0;k<count;k++) { const at=start+i*stride+k*size; const n=size===1?d.getUint8(at):a.componentType===5123?d.getUint16(at,true):a.componentType===5125?d.getUint32(at,true):d.getFloat32(at,true); if(!Number.isFinite(n)) damaged(); row.push(n); } out.push(count===1?row[0]:row); } return out;
  }
  const parts=[], candidates=[]; const nodes=json.nodes||[], meshes=json.meshes||[];
  function walk(index, parent, path, active) {
    if(active.has(index) || !nodes[index]) damaged(); const next=new Set(active); next.add(index); const n=nodes[index], matrix=multiply(parent,transform(n)), start=parts.length, entry={name:n.name || "Group", parentPath:path}; const ownPath=[...path,entry];
    if(n.mesh!==undefined) { const mesh=meshes[n.mesh]; if(!mesh) damaged(); const buckets=new Map();
      for(const prim of mesh.primitives||[]) { if(prim.mode!==undefined && prim.mode!==4) continue; const positions=accessor(prim.attributes?.POSITION,'VEC3'), indices=prim.indices===undefined?positions.map((_,i)=>i):accessor(prim.indices,'SCALAR'), key=prim.material ?? null; if(indices.length%3) damaged(); if(!buckets.has(key)) buckets.set(key,[]); const out=buckets.get(key); for(const i of indices) { const p=positions[i]; if(!p) damaged(); const [x,y,z]=p; out.push((matrix[0]*x+matrix[4]*y+matrix[8]*z+matrix[12])*1000,(matrix[1]*x+matrix[5]*y+matrix[9]*z+matrix[13])*1000,(matrix[2]*x+matrix[6]*y+matrix[10]*z+matrix[14])*1000); } }
      let num=0; for(const [mat,pos] of buckets) { if(!pos.length) continue; const factor=json.materials?.[mat]?.pbrMetallicRoughness?.baseColorFactor; const color=factor ? hex(factor.slice(0,3).map((v)=>v<=0.0031308?12.92*v:1.055*Math.pow(v,1/2.4)-0.055)) : null; const base=n.name||mesh.name||`Part ${parts.length+1}`; parts.push({name:base+(num++ ? ` (${num})` : ""),color,pos:new Float64Array(pos), path:ownPath}); }
    }
    for(const child of n.children||[]) walk(child,matrix,ownPath,next);
    entry.count=parts.length-start; if(entry.count>=2) candidates.push(entry);
  }
  const roots=json.scenes?.[json.scene ?? 0]?.nodes; if(!roots) damaged(); for(const root of roots) walk(root,identity(),[],new Set()); if(!parts.length) damaged();
  const keep=new Set(candidates.filter((g)=>g.count<parts.length)); const groups=[]; for(const p of parts) { p.path=p.path.filter((g)=>keep.has(g)); for(const g of p.path) if(g.index===undefined) { g.index=groups.length; const parent=[...g.parentPath].reverse().find((x)=>keep.has(x)); groups.push({name:g.name,parent:parent ? parent.index : null}); } p.path=p.path.map((g)=>g.index); }
  const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity]; for(const p of parts) for(let i=0;i<p.pos.length;i++) { const k=i%3; min[k]=Math.min(min[k],p.pos[i]); max[k]=Math.max(max[k],p.pos[i]); }
  let unitNote=null; if(max.some((v,k)=>v-min[k]>10000)) { for(const p of parts) for(let i=0;i<p.pos.length;i++) p.pos[i]/=1000; unitNote="This file's sizes looked like millimetres, so they were kept as millimetres."; }
  return {parts,groups,unitNote};
}
