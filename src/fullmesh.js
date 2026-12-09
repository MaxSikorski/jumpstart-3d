// Full-detail nodes opt in explicitly, so saved mesh faces keep their legacy numbering.
export const isFullMesh = (node) => node?.t === "mesh" && node.fullDetail === true;
export const MISSING_IMPORTED_ASSET = "This imported model's data is missing. Import the file again.";

export function isDirectMeshNode(node) {
  if (!node || node.mods?.some(mod => mod.t !== "scale")) return false;
  if (isFullMesh(node)) return true;
  return (node.t === "placed" || node.t === "mirror") && isDirectMeshNode(node.src);
}

export function fullMeshAssets(node, ids = new Set()) {
  if (!node) return ids;
  if (isFullMesh(node)) ids.add(node.asset);
  if (node.src) fullMeshAssets(node.src, ids);
  for (const child of node.children || []) fullMeshAssets(child.node, ids);
  for (const mod of node.mods || []) if (mod.tool) fullMeshAssets(mod.tool, ids);
  return ids;
}

export function unpackIndexed(bytes, exact = true) {
  const { buffer, byteOffset, byteLength } = bytes;
  if (byteLength < 8) throw new Error("The mesh header is missing.");
  const [nv, nt] = new Uint32Array(buffer, byteOffset, 2);
  const expected = 8 + 12 * (nv + nt);
  if (expected > byteLength || exact && (!nv || !nt || expected !== byteLength)) throw new Error("The mesh size does not match its header.");
  return {
    vertices: new Float32Array(buffer, byteOffset + 8, nv * 3),
    triangles: new Uint32Array(buffer, byteOffset + 8 + 12 * nv, nt * 3),
  };
}

export const determinant = (m) => m[0] * (m[5] * m[10] - m[9] * m[6])
  - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);

export function scaleMatrix([x, y, z], [a, b, c]) {
  return [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, a, b, c, 1];
}

export function mirrorMatrix({ o, n }) {
  const len = Math.hypot(...n);
  const normal = n.map(x => x / len);
  const m = scaleMatrix([1, 1, 1], [0, 0, 0]);
  const d = 2 * normal.reduce((v, x, i) => v + x * o[i], 0);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) m[i * 4 + j] -= 2 * normal[i] * normal[j];
    m[12 + i] = d * normal[i];
  }
  return m;
}

export function reverseWinding(triangles) {
  for (let i = 0; i < triangles.length; i += 3) {
    const b = triangles[i + 1];
    triangles[i + 1] = triangles[i + 2];
    triangles[i + 2] = b;
  }
}

export function boundsOf(vertices) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vertices.length; i++) {
    const x = vertices[i], c = i % 3;
    if (!Number.isFinite(x)) throw new Error("The mesh has a non-finite vertex.");
    if (x < min[c]) min[c] = x;
    if (x > max[c]) max[c] = x;
  }
  return { min, max };
}

const assetStats = new WeakMap();
export function indexedAsset(bytes) {
  const cached = assetStats.get(bytes);
  if (cached) return cached;
  const { vertices, triangles } = unpackIndexed(bytes);
  const bbox = boundsOf(vertices), nv = vertices.length / 3;
  // Sort packed directed edge keys to check closure without allocating an object per edge.
  const edges = new Float64Array(triangles.length);
  const parent = new Uint32Array(nv);
  for (let i = 0; i < nv; i++) parent[i] = i;
  const root = (v) => {
    while (parent[v] !== v) { parent[v] = parent[parent[v]]; v = parent[v]; }
    return v;
  };
  const volumes = new Float64Array(nv);
  let closed = true;
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i], b = triangles[i + 1], c = triangles[i + 2];
    if (a >= nv || b >= nv || c >= nv) throw new Error("The mesh has an invalid triangle index.");
    if (a === b || a === c || b === c) closed = false;
    parent[root(b)] = root(a);
    parent[root(c)] = root(a);
    const key = (u, v) => u < v ? 2 * (u * nv + v) : 2 * (v * nv + u) + 1;
    edges[i] = key(a, b);
    edges[i + 1] = key(b, c);
    edges[i + 2] = key(c, a);
  }
  edges.sort();
  for (let i = 0; closed && i < edges.length; i += 2) {
    const a = edges[i], b = edges[i + 1];
    if (a % 2 || b !== a + 1 || edges[i + 2] === a) closed = false;
  }
  let signed = 0;
  if (closed) {
    const [ox, oy, oz] = bbox.min;
    for (let i = 0; i < triangles.length; i += 3) {
      const a = triangles[i] * 3, b = triangles[i + 1] * 3, c = triangles[i + 2] * 3;
      const x = vertices[b] - ox, y = vertices[b + 1] - oy, z = vertices[b + 2] - oz;
      const u = vertices[c] - ox, v = vertices[c + 1] - oy, w = vertices[c + 2] - oz;
      const dv = ((vertices[a] - ox) * (y * w - z * v) + (vertices[a + 1] - oy) * (z * u - x * w)
        + (vertices[a + 2] - oz) * (x * v - y * u)) / 6;
      signed += dv;
      volumes[root(triangles[i])] += dv;
    }
  }
  const solidCount = closed ? volumes.reduce((count, volume) => count + (volume * Math.sign(signed) > 0 ? 1 : 0), 0) : 0;
  const asset = { vertices, triangles, bbox, solidCount, volume: Math.abs(signed), reversed: signed < 0 };
  assetStats.set(bytes, asset);
  return asset;
}

export function indexedDisplay(vertices, triangles, bbox, volume, solidCount) {
  const normals = new Float32Array(vertices.length);
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i] * 3, b = triangles[i + 1] * 3, c = triangles[i + 2] * 3;
    const x = vertices[b] - vertices[a], y = vertices[b + 1] - vertices[a + 1], z = vertices[b + 2] - vertices[a + 2];
    const u = vertices[c] - vertices[a], v = vertices[c + 1] - vertices[a + 1], w = vertices[c + 2] - vertices[a + 2];
    const nx = y * w - z * v, ny = z * u - x * w, nz = x * v - y * u;
    for (let j = i; j < i + 3; j++) {
      const at = triangles[j] * 3;
      normals[at] += nx; normals[at + 1] += ny; normals[at + 2] += nz;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= len; normals[i + 1] /= len; normals[i + 2] /= len;
  }
  return {
    indexed: true, vertices, triangles, normals, bbox, volume, solidCount, hasNonSolidFaces: !solidCount,
    faceGroups: [], faceInfo: [], faceEdges: [], edgeGroups: [], edgeInfo: [], lines: new Float32Array(0),
  };
}
