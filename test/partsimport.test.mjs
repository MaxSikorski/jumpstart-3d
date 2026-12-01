import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { objParts, objZipParts, glbParts, MAX_PARTS } from '../src/partsimport.js';
const fixture = (name) => readFileSync(new URL(`./fixtures/tinkercad/${name}`, import.meta.url));
const encoded = (s) => new TextEncoder().encode(s);
function editGLB(edit) {
  const src=fixture('nested.glb'), len=src.readUInt32LE(12), json=JSON.parse(src.subarray(20,20+len).toString());
  edit(json); let j=Buffer.from(JSON.stringify(json)); while(j.length%4) j=Buffer.concat([j,Buffer.from(' ')]);
  const bin=src.subarray(20+len), h=Buffer.alloc(20); h.writeUInt32LE(0x46546c67,0); h.writeUInt32LE(2,4); h.writeUInt32LE(20+j.length+bin.length,8); h.writeUInt32LE(j.length,12); h.writeUInt32LE(0x4e4f534a,16); return Buffer.concat([h,j,bin]);
}
test('OBJ objects, groups, material fallback, and one object', async () => {
  for(const name of ['two-objects.obj','two-groups.obj']) { const p=objParts(fixture(name)); assert.deepEqual(p.map(x=>x.name),['Box','Cylinder']); assert.deepEqual(p.map(x=>x.color),[null,null]); }
  assert.deepEqual(objParts(fixture('colours-only.obj')).map(x=>x.name),['red','blue']);
  assert.equal(objParts(fixture('single.obj')).length,1);
  const p=await objZipParts(fixture('obj-export.zip')); assert.deepEqual(p.map(x=>[x.name,x.color]),[['Box','#e61a1a'],['Cylinder','#1a33e6']]);
  assert.equal(await objZipParts(encoded('not a zip')),null);
});
test('OBJ precedence, names, indices and errors', () => {
  const tet=(x)=>`v ${x} 0 0\nv ${x+1} 0 0\nv ${x} 1 0\nv ${x} 0 1\nf -4 -2 -3\nf -4 -3 -1\nf -4 -1 -2\nf -3 -2 -1\n`; // a closed tetrahedron, relative indices
  const text='o A\ng X\nusemtl color_2829873\n'+tet(0)+'o B\ng Y\nusemtl color_2\n'+tet(5);
  assert.deepEqual(objParts(encoded(text)).map(p=>p.name),['A','B']);
  assert.deepEqual(objParts(encoded(text.replace(/^o .*\n/gm,''))).map(p=>p.name),['X','Y']);
  assert.deepEqual(objParts(encoded(text.replace(/^[og] .*\n/gm,''))).map(p=>p.name),['Colour 1','Colour 2']);
  assert.throws(()=>objParts(encoded('')),/no triangles/); assert.throws(()=>objParts(encoded('f 1 2 3')),/index out of range/);
  const many='v 0 0 0\nv 1 0 0\nv 0 1 0\n'+Array.from({length:201},(_,i)=>`o part${i}\nf 1 2 3\n`).join(''); assert.equal(objParts(encoded(many)).length,201); assert.equal(MAX_PARTS,200);
});
test('GLB hierarchy, colours, units and wrapper', () => {
  const {parts,groups,unitNote}=glbParts(fixture('nested.glb')); assert.deepEqual(groups,[{name:'Pair',parent:null}]); assert.deepEqual(parts.map(p=>[p.name,p.path,p.color]),[['Box',[0],'#e71919'],['Cylinder',[0],'#1930e7'],['Peg',[],'#e71919']]); assert.equal(unitNote,null);
  for(let axis=0;axis<3;axis++) { const values=parts[0].pos.filter((_,i)=>i%3===axis); assert.ok(Math.abs(Math.max(...values)-Math.min(...values)-20)<1e-5); }
  const flat=glbParts(fixture('flat.glb')); assert.deepEqual(flat.groups,[]); assert.deepEqual(flat.parts.map(p=>p.path),[[],[]]);
  const mm=glbParts(editGLB(j=>delete j.nodes[0].scale)); assert.match(mm.unitNote,/looked like millimetres/); assert.ok(Math.abs(Math.max(...mm.parts[0].pos)-20)<1e-5);
});
test('GLB refuses damaged, external and Draco input', () => {
  assert.throws(()=>glbParts(fixture('flat.glb').subarray(0,40)),/This GLB file looks damaged\./);
  assert.throws(()=>glbParts(editGLB(j=>j.accessors[0].count=999999)),/This GLB file looks damaged\./);
  assert.throws(()=>glbParts(editGLB(j=>j.buffers[0].uri='mesh.bin')),/separate file/);
  assert.throws(()=>glbParts(editGLB(j=>j.meshes[0].primitives[0].extensions={KHR_draco_mesh_compression:{}})),/Draco-compressed/);
});
test('one object in several groups or colours stays whole', () => {
  const cube='v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nv 0 0 1\nv 1 0 1\nv 1 1 1\nv 0 1 1\n';
  const caps='f 1 4 3 2\nf 5 6 7 8\n', sides='f 1 2 6 5\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8\n';
  assert.equal(objParts(encoded(cube+'o Cube\ng Caps\n'+caps+'g Sides\n'+sides)).length,1);
  assert.equal(objParts(encoded(cube+'usemtl a\n'+caps+'usemtl b\n'+sides)).length,1);
  assert.equal(objParts(encoded(readFileSync(new URL('./fixtures/obj/cube-indexed.obj', import.meta.url)))).length,1);
});
