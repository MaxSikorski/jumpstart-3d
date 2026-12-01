// Rebuild the small deterministic OBJ, ZIP and GLB import fixtures.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

function write(name, bytes) {
  writeFileSync(fileURLToPath(new URL(name, import.meta.url)), bytes);
}
function box(x, y, z, size) {
  const vertices = [];
  for (const dz of [0, size]) for (const dy of [0, size]) for (const dx of [0, size]) vertices.push([x + dx, y + dy, z + dz]);
  return { v: vertices, f: [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]] };
}
function cylinder(x, y, radius, height, sides) {
  const vertices = [];
  for (const z of [0, height]) {
    for (let i = 0; i < sides; i++) {
      const angle = 2 * Math.PI * i / sides;
      vertices.push([x + radius * Math.cos(angle), y + radius * Math.sin(angle), z]);
    }
  }
  const faces = [[...Array(sides).keys()].reverse(), [...Array(sides).keys()].map((i) => i + sides)];
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    faces.push([i, next, next + sides, i + sides]);
  }
  return { v: vertices, f: faces };
}
const shapes = [{ name: "Box", mat: "red", g: box(0, 0, 0, 20) }, { name: "Cylinder", mat: "blue", g: cylinder(40, 10, 10, 20, 8) }];
function obj(kind) {
  let text = "mtllib obj.mtl\n";
  let offset = 1;
  for (const shape of shapes) {
    text += `${kind} ${shape.name}\nusemtl ${shape.mat}\n`;
    for (const vertex of shape.g.v) text += `v ${vertex.join(" ")}\n`;
    for (const face of shape.g.f) text += "f " + face.map((i) => i + offset).join(" ") + "\n";
    offset += shape.g.v.length;
  }
  return text;
}
const materials = "newmtl red\nKd 0.9 0.1 0.1\nnewmtl blue\nKd 0.1 0.2 0.9\n";
write("two-objects.obj", obj("o"));
write("two-groups.obj", obj("g"));
write("colours-only.obj", obj("o").replace(/^o .*\n/gm, ""));
write("single.obj", obj("o").slice(0, obj("o").indexOf("o Cylinder")));

// ZIP entries are stored without compression to keep output deterministic.
function crc32(bytes) {
  const table = [];
  for (let i = 0; i < 256; i++) {
    let value = i;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 3988292384 ^ value >>> 1 : value >>> 1;
    table[i] = value >>> 0;
  }
  let crc = -1;
  for (const byte of bytes) crc = crc >>> 8 ^ table[(crc ^ byte) & 255];
  return (crc ^ -1) >>> 0;
}
function zip(entries) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const filename = Buffer.from(name);
    const crc = crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(67324752, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(filename.length, 26);
    local.push(header, filename, data);
    const record = Buffer.alloc(46);
    record.writeUInt32LE(33639248, 0);
    record.writeUInt16LE(20, 4);
    record.writeUInt16LE(20, 6);
    record.writeUInt32LE(crc, 16);
    record.writeUInt32LE(data.length, 20);
    record.writeUInt32LE(data.length, 24);
    record.writeUInt16LE(filename.length, 28);
    record.writeUInt32LE(offset, 42);
    central.push(record, filename);
    offset += 30 + filename.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(101010256, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}
write("obj-export.zip", zip([["obj.obj", Buffer.from(obj("o"))], ["obj.mtl", Buffer.from(materials)]]));

// Convert the Z-up shapes to glTF's Y-up coordinates, preserving winding.
function triangles(shape) {
  const positions = [];
  const indices = [];
  for (const [x, y, z] of shape.v) positions.push(x, z, -y);
  for (const face of shape.f) for (let i = 1; i + 1 < face.length; i++) indices.push(face[0], face[i], face[i + 1]);
  return { positions, indices };
}
const gltf = {
  asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }],
  nodes: [{ name: "Group", children: [1, 2] }], meshes: [],
  materials: [{ name: "red", pbrMetallicRoughness: { baseColorFactor: [0.8, 0.01, 0.01, 1] } }, { name: "blue", pbrMetallicRoughness: { baseColorFactor: [0.01, 0.03, 0.8, 1] } }],
  accessors: [], bufferViews: [], buffers: []
};
const chunks = [];
let offset = 0;
shapes.forEach((shape, index) => {
  const { positions, indices } = triangles(shape.g);
  const vertices = Buffer.from(new Float32Array(positions).buffer);
  const faces = Buffer.from(new Uint16Array(indices.length % 2 ? [...indices, 0] : indices).buffer);
  gltf.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: vertices.length });
  chunks.push(vertices);
  offset += vertices.length;
  gltf.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: indices.length * 2 });
  chunks.push(faces);
  offset += faces.length;
  gltf.accessors.push({ bufferView: 2 * index, componentType: 5126, count: positions.length / 3, type: "VEC3" }, { bufferView: 2 * index + 1, componentType: 5123, count: indices.length, type: "SCALAR" });
  gltf.meshes.push({ name: shape.name, primitives: [{ attributes: { POSITION: 2 * index }, indices: 2 * index + 1, material: index }] });
  gltf.nodes.push({ name: shape.name, mesh: index });
});
let binary = Buffer.concat(chunks);
gltf.buffers.push({ byteLength: binary.length });
while (binary.length % 4) binary = Buffer.concat([binary, Buffer.alloc(1)]);
function chunk(type, bytes) {
  const header = Buffer.alloc(8);
  header.writeUInt32LE(bytes.length, 0);
  header.writeUInt32LE(type, 4);
  return Buffer.concat([header, bytes]);
}
function writeGlb(name) {
  let json = Buffer.from(JSON.stringify(gltf));
  while (json.length % 4) json = Buffer.concat([json, Buffer.from(" ")]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(1179937895, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + json.length + 8 + binary.length, 8);
  write(name, Buffer.concat([header, chunk(1313821514, json), chunk(5130562, binary)]));
}
gltf.nodes[0].scale = [0.001, 0.001, 0.001];
writeGlb("flat.glb");
gltf.nodes[0].children = [3, 4];
gltf.nodes.push({ name: "Pair", children: [1, 2] }, { name: "Peg", mesh: 0, translation: [70, 0, 0] });
writeGlb("nested.glb");
