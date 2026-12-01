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
test('GLB Y-up becomes the app Z-up (a 30 m-tall-in-Y box stands 30 mm tall)', () => {
  const g=glbParts(editGLB(j=>{ j.nodes=[{name:'Tall',mesh:0,scale:[0.001,0.0015,0.001]}]; j.scenes=[{nodes:[0]}]; }));
  const ext=(a)=>{ const v=g.parts[0].pos.filter((_,i)=>i%3===a); return Math.max(...v)-Math.min(...v); };
  assert.ok(Math.abs(ext(2)-30)<1e-5, 'height along app Z'); assert.ok(Math.abs(ext(1)-20)<1e-5); assert.ok(Math.abs(ext(0)-20)<1e-5);
});
test('GLB rejects invalid component types, reused nodes and bad transforms', () => {
  const damaged = /This GLB file looks damaged\./;
  assert.throws(() => glbParts(editGLB(j => j.accessors[1].componentType = 'constructor')), damaged);
  assert.throws(() => glbParts(editGLB(j => j.nodes[0].children.push(1))), damaged);
  for (const [key, value] of [['matrix', [1]], ['translation', [1, 2]], ['scale', [1, 2, null]], ['rotation', [0, 0, 0]]]) {
    assert.throws(() => glbParts(editGLB(j => j.nodes[0][key] = value)), damaged);
  }
  assert.throws(() => glbParts(editGLB(j => j.nodes[0].scale = [1e308, 1e308, 1e308])), damaged);
});
test('OBJ repeated objects and huge faces', () => {
  const vertices = 'v 0 0 0\nv 1 0 0\nv 0 1 0\n';
  assert.deepEqual(objParts(encoded(vertices + 'o Same\nf 1 2 3\no Same\nf 1 2 3\n')).map(p => p.name), ['Same', 'Same']);
  const face = Array.from({length: 20000}, (_, i) => i % 3 + 1).join(' ');
  assert.equal(objParts(encoded(vertices + 'f ' + face)).at(0).pos.length, (20000 - 2) * 9);
});
test('zero volume closed pairs do not split', () => {
  const s = 'v 0 0 0\nv 1 0 0\nv 0 1 0\ng A\nf 1 2 3\nf 3 2 1\ng B\nf 1 2 3\nf 3 2 1\n';
  assert.equal(objParts(encoded(s)).length, 1);
});
test('innermost complete wrapper is kept', () => {
  const g = glbParts(editGLB(j => { j.nodes[0].children = [3]; j.nodes[3].children = [1, 2]; }));
  assert.deepEqual(g.groups, [{name:'Pair', parent:null}]);
});
test('GLB triangle strips and fans', () => {
  for (const mode of [5, 6]) for (const indexed of [true, false]) {
    const g = glbParts(editGLB(j => { const p = j.meshes[0].primitives[0]; p.mode = mode; if (!indexed) delete p.indices; j.nodes = [{mesh:0}]; j.scenes = [{nodes:[0]}]; }));
    assert.ok(g.parts[0].pos.length >= 18);
  }
});
test('GLB cylinder fixtures stand along file Y and app Z', () => {
  const {parts} = glbParts(fixture('flat.glb'));
  const extent = (axis) => {
    const values = parts[1].pos.filter((_, i) => i % 3 === axis);
    return Math.max(...values) - Math.min(...values);
  };
  const height = parts[1].pos.filter((_, i) => i % 3 === 2);
  assert.ok(Math.abs(Math.min(...height)) < 1e-5);
  const depth = parts[1].pos.filter((_, i) => i % 3 === 1);
  assert.ok(Math.abs(Math.min(...depth)) < 1e-5);
  assert.ok(Math.abs(extent(2) - 20) < 1e-5);
});
test('repaired mesh can be written as binary STL for CAD faces', async () => {
  const { repairedMeshStl } = await import('../src/partsimport.js');
  const { readMeshFile, repairMesh } = await import('../src/meshimport.js');
  const mesh = repairMesh(objParts(fixture('single.obj'))[0].pos).mesh;
  const bytes = repairedMeshStl(mesh);
  const result = await readMeshFile(bytes, 'mesh.stl');
  assert.equal(result.mesh.I.length, mesh.I.length);
});
test('GLB rejects more than 10000 parts', () => {
  const bytes = editGLB(j => {
    j.nodes = [{children: Array.from({length: 10001}, (_, i) => i + 1)}, ...Array.from({length: 10001}, () => ({mesh: 0}))];
    j.scenes = [{nodes: [0]}];
  });
  assert.throws(() => glbParts(bytes), /This GLB file looks damaged\./);
});
function storedZip(entries) {
  const local = [], directory = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const filename = Buffer.from(name), data = Buffer.from(content), header = Buffer.alloc(30), record = Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(filename.length, 26);
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt32LE(data.length, 20);
    record.writeUInt16LE(filename.length, 28);
    record.writeUInt32LE(offset, 42);
    local.push(header, filename, data);
    directory.push(record, filename);
    offset += header.length + filename.length + data.length;
  }
  const dir = Buffer.concat(directory), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, dir, end]);
}
test('OBJ zip chooses material libraries in the specified order', async () => {
  const obj = 'mtllib colour.mtl\nv 0 0 0\nv 1 0 0\nv 0 1 0\nusemtl paint\nf 1 2 3\n';
  const mtl = color => `newmtl paint\nKd ${color}\n`;
  const cases = [
    [[['other/colour.mtl', mtl('1 0 0')], ['model/colour.mtl', mtl('0 1 0')]], '#00ff00'],
    [[['other/colour.mtl', mtl('1 0 0')], ['model/other.mtl', mtl('0 1 0')]], '#ff0000'],
    [[['other/other.mtl', mtl('1 0 0')], ['model/other.mtl', mtl('0 1 0')]], '#00ff00'],
    [[['other/other.mtl', mtl('1 0 0')]], '#ff0000'],
  ];
  for (const [files, expected] of cases) {
    const result = await objZipParts(storedZip([['model/model.obj', obj], ...files]));
    assert.equal(result[0].color, expected);
  }
});
test('strips alternate winding and fans reuse their first vertex', () => {
  for (const indexed of [true, false]) {
    const parse = mode => glbParts(editGLB(j => {
      const primitive = j.meshes[0].primitives[0];
      primitive.mode = mode;
      if (!indexed) delete primitive.indices;
      j.nodes = [{mesh: 0}];
      j.scenes = [{nodes: [0]}];
    })).parts[0].pos;
    const strip = parse(5), fan = parse(6);
    assert.deepEqual([...strip.slice(0, 9)], [...fan.slice(0, 9)]);
    assert.deepEqual([...strip.slice(9, 12)], [...strip.slice(6, 9)]);
    assert.deepEqual([...strip.slice(12, 15)], [...strip.slice(3, 6)]);
    assert.deepEqual([...fan.slice(9, 12)], [...fan.slice(0, 3)]);
    assert.deepEqual([...fan.slice(12, 15)], [...fan.slice(6, 9)]);
  }
});

test('GLB rejects non-integer references', () => {
  const edits = [
    j => { j.nodes[0].children = [1, '1', [1]]; },
    j => { j.scenes[j.scene ?? 0].nodes = ['0']; },
    j => { j.scene = '0'; },
    j => { j.nodes[1].mesh = '0'; },
    j => { j.meshes[0].primitives[0].material = '0'; },
    j => { j.meshes[0].primitives[0].attributes.POSITION = '0'; },
    j => { j.meshes[0].primitives[0].attributes.NORMAL = [0]; },
    j => { j.meshes[0].primitives[0].indices = '1'; },
    j => { j.accessors[0].bufferView = '0'; },
    j => { j.bufferViews[0].buffer = '0'; },
  ];
  for (const edit of edits) assert.throws(() => glbParts(editGLB(edit)), /This GLB file looks damaged\./);
});

function objCube(x, first, reverse = false) {
  const vertices = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
  const faces = [[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];
  return vertices.map(([a,b,c]) => `v ${a+x} ${b} ${c}\n`).join('') +
    faces.map(face => `f ${(reverse ? [...face].reverse() : face).map(i => i + first).join(' ')}\n`).join('');
}

test('OBJ checks volume separately for disconnected shells', () => {
  const obj = 'g A\n' + objCube(0, 1) + objCube(3, 9, true) + 'g B\n' + objCube(6, 17);
  assert.deepEqual(objParts(encoded(obj)).map(p => p.name), ['A', 'B']);
  const flat = 'v 10 0 0\nv 11 0 0\nv 10 1 0\nf 25 26 27\nf 27 26 25\n';
  assert.equal(objParts(encoded(obj + 'g A\n' + flat)).length, 1);
});

test('empty OBJ object declarations do not suppress group splitting', () => {
  const obj = 'o Same\no Same\ng A\n' + objCube(0, 1) + 'g B\n' + objCube(3, 9);
  assert.deepEqual(objParts(encoded(obj)).map(p => p.name), ['A', 'B']);
});

test('OBJ zip resolves a material path relative to the OBJ folder first', async () => {
  const obj = 'mtllib palettes/paint.mtl\nv 0 0 0\nv 1 0 0\nv 0 1 0\nusemtl paint\nf 1 2 3\n';
  const zip = storedZip([
    ['model/model.obj', obj],
    ['model/paint.mtl', 'newmtl paint\nKd 0 0 1\n'],
    ['model/Palettes/Paint.mtl', 'newmtl paint\nKd 1 0 0\n'],
  ]);
  assert.equal((await objZipParts(zip))[0].color, '#ff0000');
});
