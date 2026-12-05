// The raycaster and renderer share the same indexed position and index attributes.
import * as THREE from "three";

const geometries = new WeakMap(), views = new WeakMap();
export function translateMeshMatrix(matrix, origin, sign = 1) {
  if (!origin) return matrix;
  const e = matrix.elements;
  for (let c = 0; c < 3; c++) e[12 + c] += sign * (e[c] * origin[0] + e[c + 4] * origin[1] + e[c + 8] * origin[2]);
  return matrix;
}
export function indexedGeometry(data) {
  let geometry = geometries.get(data);
  if (!geometry) {
    geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(data.vertices, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(data.normals, 3));
    geometry.setIndex(new THREE.BufferAttribute(data.triangles, 1));
    geometry.computeBoundingSphere();
    geometry.boundingBox = new THREE.Box3(new THREE.Vector3(...data.bbox.min), new THREE.Vector3(...data.bbox.max));
    geometries.set(data, geometry);
  }
  return geometry;
}

export function retainIndexedGeometry(data) {
  views.set(data, (views.get(data) || 0) + 1);
  return indexedGeometry(data);
}

export function releaseIndexedGeometry(data) {
  const remaining = views.get(data) - 1;
  if (remaining) views.set(data, remaining);
  else {
    views.delete(data);
    geometries.get(data).dispose();
  }
}

export function indexedFace(data, face) {
  if (!data.faceInfo[face] && face >= 0 && face * 3 < data.triangles.length) {
    const [a, b, c] = [0, 1, 2].map(i => new THREE.Vector3().fromArray(data.vertices, data.triangles[face * 3 + i] * 3));
    const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    data.faceGroups[face] = [face * 3, 3];
    data.faceInfo[face] = { t: "PLANE", n: n.toArray(), c: a.add(b).add(c).divideScalar(3).toArray() };
  }
  return face;
}

const creases = new WeakSet();
// EdgesGeometry builds a synchronous table of every edge. Leave dense meshes face-pickable.
const CREASE_TRIANGLE_LIMIT = 20_000;
export const canPickMeshCreases = (data) => data.indexed && data.triangles.length <= 3 * CREASE_TRIANGLE_LIMIT;
export function ensureMeshCreases(data) {
  if (!canPickMeshCreases(data) || creases.has(data)) return;
  const geometry = new THREE.EdgesGeometry(indexedGeometry(data), 25);
  const lines = geometry.getAttribute("position").array;
  geometry.dispose();
  data.lines = lines;
  for (let i = 0; i < lines.length; i += 6) {
    const a = Array.from(lines.subarray(i, i + 3)), b = Array.from(lines.subarray(i + 3, i + 6));
    const m = a.map((x, c) => (x + b[c]) / 2);
    const n = m.map((x, c) => {
      const size = data.bbox.max[c] - data.bbox.min[c];
      return size > 1e-9 ? (x - data.bbox.min[c]) / size : 0.5;
    });
    data.edgeGroups.push([i / 3, 2]);
    data.edgeInfo.push({ a, b, m, n, t: "LINE" });
  }
  creases.add(data);
}
