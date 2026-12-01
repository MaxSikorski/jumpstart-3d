// jumpstart-3d: recognise simple shapes in a mesh (Make editable)
const WELD = 1e-4;
const ANGLE = Math.PI / 180;
const PLANE_COS = Math.cos(ANGLE);
const PLANE_SIN = Math.sin(ANGLE);
const NORMAL_CELL = 2 * Math.sin(ANGLE / 2);
const TAU = 2 * Math.PI;
const WORLD = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const length2 = a => dot(a, a);
const norm = a => mul(a, 1 / Math.sqrt(length2(a)));
const round = n => Math.round(n * 1000) / 1000;
const cellKey = (x, y, z) => Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);

function weld(vertices) {
  const points = [];
  const remap = new Uint32Array(vertices.length / 3);
  const buckets = new Map();
  const offset = [vertices[0], vertices[1], vertices[2]];
  const cell = 4 * WELD;
  const limit = cell * Number.MAX_SAFE_INTEGER / 2;
  for (let i = 0; i < vertices.length; i += 3) {
    if (!Number.isFinite(vertices[i]) || !Number.isFinite(vertices[i + 1]) || !Number.isFinite(vertices[i + 2])) return null;
    const x = vertices[i] - offset[0];
    const y = vertices[i + 1] - offset[1];
    const z = vertices[i + 2] - offset[2];
    if (Math.abs(x) > limit || Math.abs(y) > limit || Math.abs(z) > limit) return null;
    const key = cellKey(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell));
    let id = weldedPoint(buckets.get(key), points, x, y, z);
    if (id < 0) {
      const x1 = Math.floor((x + WELD) / cell);
      const y1 = Math.floor((y + WELD) / cell);
      const z1 = Math.floor((z + WELD) / cell);
      for (let a = Math.floor((x - WELD) / cell); a <= x1 && id < 0; a++) {
        for (let b = Math.floor((y - WELD) / cell); b <= y1 && id < 0; b++) {
          for (let c = Math.floor((z - WELD) / cell); c <= z1 && id < 0; c++) {
            const neighbor = cellKey(a, b, c);
            if (neighbor !== key) id = weldedPoint(buckets.get(neighbor), points, x, y, z);
          }
        }
      }
    }
    if (id < 0) {
      id = points.length;
      points.push([x, y, z]);
      const bucket = buckets.get(key);
      if (bucket) bucket.push(id);
      else buckets.set(key, [id]);
    }
    remap[i / 3] = id;
  }
  return { points, remap, offset };
}

function weldedPoint(bucket, points, x, y, z) {
  if (bucket) for (const id of bucket) {
    const p = points[id];
    const dx = p[0] - x;
    const dy = p[1] - y;
    const dz = p[2] - z;
    if (dx * dx + dy * dy + dz * dz <= WELD * WELD) return id;
  }
  return -1;
}

function topology(triangles, remap, pointCount) {
  const packed = new Uint32Array(triangles.length);
  const used = new Uint8Array(pointCount);
  let count = 0;
  let vertexCount = 0;
  for (let i = 0; i < triangles.length; i += 3) {
    const ia = triangles[i];
    const ib = triangles[i + 1];
    const ic = triangles[i + 2];
    if (!Number.isInteger(ia) || !Number.isInteger(ib) || !Number.isInteger(ic)) return null;
    const a = remap[ia];
    const b = remap[ib];
    const c = remap[ic];
    if (a === undefined || b === undefined || c === undefined) return null;
    // Tessellators can emit collapsed triangles at seams, poles and apexes.
    if (a === b || b === c || c === a) continue;
    packed[count++] = a;
    packed[count++] = b;
    packed[count++] = c;
    vertexCount += 3 - used[a] - used[b] - used[c];
    used[a] = 1;
    used[b] = 1;
    used[c] = 1;
  }
  const ids = packed.subarray(0, count);

  const edges = new Map();
  const neighbors = new Int32Array(ids.length);
  let openEdges = 0;
  for (let i = 0; i < ids.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const slot = i + j;
      const a = ids[slot];
      const b = ids[i + (j + 1) % 3];
      if (a === b) return null;
      const key = Math.min(a, b) * pointCount + Math.max(a, b);
      const other = edges.get(key);
      if (other === 0) return null;
      const directed = a < b ? slot + 1 : -slot - 1;
      if (other === undefined) {
        edges.set(key, directed);
        openEdges++;
      } else {
        const sign = other * directed < 0 ? 1 : -1;
        neighbors[slot] = sign * Math.abs(other);
        neighbors[Math.abs(other) - 1] = sign * (slot + 1);
        edges.set(key, 0);
        openEdges--;
      }
    }
  }
  // Every supported solid has genus zero. This also rules out through holes.
  const faceCount = ids.length / 3;
  if (openEdges || vertexCount - edges.size + faceCount !== 2) return null;

  // Walk across edges, correcting winding even for inconsistently oriented STL facets.
  const signs = new Int8Array(faceCount);
  const queue = new Uint32Array(faceCount);
  signs[0] = 1;
  let end = 1;
  for (let head = 0; head < end; head++) {
    const face = queue[head];
    for (let j = 0; j < 3; j++) {
      const edge = neighbors[face * 3 + j];
      const other = Math.floor((Math.abs(edge) - 1) / 3);
      const sign = edge > 0 ? signs[face] : -signs[face];
      if (!signs[other]) {
        signs[other] = sign;
        queue[end++] = other;
      } else if (signs[other] !== sign) return null;
    }
  }
  return end === faceCount ? { ids, signs, used } : null;
}

function shell(vertices, triangles) {
  if (!vertices?.length || !triangles?.length || vertices.length % 3 || triangles.length % 3) return null;
  const welded = weld(vertices);
  if (!welded) return null;
  const { points, remap, offset } = welded;
  const topo = topology(triangles, remap, points.length);
  if (!topo) return null;
  const { ids, signs, used } = topo;
  const faces = [];
  let volume = 0;
  for (let i = 0; i < ids.length; i += 3) {
    const a = points[ids[i]];
    const b = points[ids[i + 1]];
    const c = points[ids[i + 2]];
    const ab = sub(b, a);
    const ac = sub(c, a);
    const oriented = cross(ab, ac);
    const twiceArea = Math.sqrt(length2(oriented));
    if (!(twiceArea > 0)) return null;
    const center = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    const sign = signs[i / 3];
    const edge2 = Math.max(length2(ab), length2(ac), length2(sub(c, b)));
    faces.push({ n: mul(oriented, sign / twiceArea), area: twiceArea / 2, center, edge2 });
    volume += dot(a, oriented) * sign / 6;
  }
  if (!Number.isFinite(volume) || !volume) return null;
  if (volume < 0) for (const f of faces) f.n = mul(f.n, -1);
  return { ids, points, corners: points.filter((_, i) => used[i]), offset, faces, volume: Math.abs(volume) };
}

function planarClusters(s, tol) {
  const groups = [];
  const bins = new Map();
  for (const f of s.faces) {
    const x = Math.floor(f.n[0] / NORMAL_CELL);
    const y = Math.floor(f.n[1] / NORMAL_CELL);
    const z = Math.floor(f.n[2] / NORMAL_CELL);
    const key = cellKey(x, y, z);
    let group = matchingPlane(bins.get(key), f, tol);
    if (!group) {
      for (let a = x - 1; a <= x + 1 && !group; a++) {
        for (let b = y - 1; b <= y + 1 && !group; b++) {
          for (let c = z - 1; c <= z + 1 && !group; c++) {
            const neighbor = cellKey(a, b, c);
            if (neighbor !== key) group = matchingPlane(bins.get(neighbor), f, tol);
          }
        }
      }
    }
    if (!group) {
      group = { n: f.n, offset: dot(f.n, f.center), area: 0, count: 0, normalSum: [0, 0, 0] };
      groups.push(group);
      const bin = bins.get(key);
      if (bin) bin.push(group);
      else bins.set(key, [group]);
    }
    group.area += f.area;
    group.count++;
    f.plane = group;
    for (let k = 0; k < 3; k++) group.normalSum[k] += f.n[k] * f.area;
  }
  groups.sort((a, b) => b.area - a.area);
  for (const g of groups) g.n = norm(g.normalSum);
  return groups;
}

function matchingPlane(bin, face, tol) {
  if (bin) for (const g of bin) {
    if (dot(g.n, face.n) >= PLANE_COS && Math.abs(dot(g.n, face.center) - g.offset) <= tol) return g;
  }
  return null;
}

function extent(points, axis) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of points) {
    const v = dot(p, axis);
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return [lo, hi];
}

function uniqueAxes(axes) {
  const unique = [];
  for (const axis of axes) {
    if (!unique.some(other => Math.abs(dot(axis, other)) > 1 - 1e-10)) unique.push(axis);
  }
  return unique;
}

function positive(axis, k) {
  return axis[k] < 0 ? mul(axis, -1) : axis;
}

function inPlane(x, z) {
  return norm(cross(cross(z, x), z));
}

function axesForZ(normals, pca, frequent = []) {
  return uniqueAxes([...normals.slice(0, 6), ...frequent, ...pca])
    .map(z => positive(z, 2))
    .sort((a, b) => b[2] - a[2]);
}

function axesForX(z, groups, pca) {
  const inPlanePca = pca.find(x => Math.abs(dot(x, z)) < 0.9);
  const axes = groups.filter(x => Math.abs(dot(x, z)) <= PLANE_SIN);
  if (inPlanePca) axes.push(inPlanePca);
  return uniqueAxes(axes.map(x => inPlane(x, z)))
    .map(x => positive(x, 0))
    .sort((a, b) => b[0] - a[0]);
}

function framePoint(axes, x, y, z) {
  return [0, 1, 2].map(k => axes[0][k] * x + axes[1][k] * y + axes[2][k] * z);
}

function bounds(s, axes) {
  const [[x0, x1], [y0, y1], [z0, z1]] = axes.map(a => extent(s.corners, a));
  return { w: x1 - x0, d: y1 - y0, h: z1 - z0, origin: framePoint(axes, (x0 + x1) / 2, (y0 + y1) / 2, z0) };
}

function result(s, kind, axes, origin, p, err) {
  const { w, d, h } = p;
  if (Math.min(w, d, h) < 0.01) return null;
  const m = axes.flatMap(a => [...a, 0]);
  m.push(...origin.map((v, i) => v + s.offset[i]), 1);
  return { kind, p, m, err };
}

function matchesVolume(s, target, relative) {
  return target > 0 && Math.abs(s.volume - target) <= relative * target;
}

function surfaceError(s, distance, tol) {
  let err = 0;
  for (const p of s.corners) {
    err = Math.max(err, distance(p));
    if (err > tol) return Infinity;
  }
  for (const f of s.faces) {
    err = Math.max(err, distance(f.center));
    if (err > tol) return Infinity;
  }
  return err;
}

function localDistance(axes, origin, distance) {
  const [x, y, z] = axes;
  const ox = dot(x, origin);
  const oy = dot(y, origin);
  const oz = dot(z, origin);
  return p => distance(dot(x, p) - ox, dot(y, p) - oy, dot(z, p) - oz);
}

function prefer(best, fit) {
  return fit && (!best || fit.err < best.err - 1e-9) ? fit : best;
}

function flatRims(kind, w, d, h) {
  if (kind === "wedge") {
    const rim = y => [[-w / 2, y, 0], [w / 2, y, 0], [-w / 2, y, h]];
    return [rim(-d / 2), rim(d / 2)];
  }
  const rim = z => [[-w / 2, -d / 2, z], [w / 2, -d / 2, z], [w / 2, d / 2, z], [-w / 2, d / 2, z]];
  return [rim(0), rim(h)];
}

// Box: centered in X/Y, with the base at Z = 0.
function fitBox(s, axes, tol, corners) {
  const { w: width, d: depth, h: height, origin } = bounds(s, axes);
  const [w, d, h] = [width, depth, height].map(round);
  if (!matchesVolume(s, w * d * h, 0.005)) return null;
  const [base, lid] = flatRims("box", w, d, h);
  const errCorners = cornerError(corners, axes, origin, [0, 1, 3, 2].flatMap(i => [base[i], lid[i]]));
  if (errCorners > tol) return null;
  const distance = localDistance(axes, origin, (x, y, z) =>
    Math.min(Math.abs(w / 2 - Math.abs(x)), Math.abs(d / 2 - Math.abs(y)), Math.abs(z), Math.abs(h - z)));
  const err = Math.max(errCorners, surfaceError(s, distance, tol));
  return err <= tol ? result(s, "box", axes, origin, { w, d, h, r: 0, c: 0 }, err) : null;
}

function cornerError(corners, axes, origin, ideal) {
  if (corners.length !== ideal.length) return Infinity;
  const remaining = new Set(corners);
  let max = 0;
  for (const local of ideal) {
    const p = framePoint(axes, ...local).map((v, k) => v + origin[k]);
    let nearest, error = Infinity;
    for (const q of remaining) {
      const d2 = length2(sub(q, p));
      if (d2 < error) { nearest = q; error = d2; }
    }
    max = Math.max(max, error);
    remaining.delete(nearest);
  }
  return Math.sqrt(max);
}

function boxCorners(s, groups) {
  // A subdivided box still has eight corners. Interior and edge samples touch
  // only one or two of its planar faces.
  const masks = new Uint8Array(s.points.length);
  for (let i = 0; i < s.faces.length; i++) {
    const bit = 1 << groups.indexOf(s.faces[i].plane);
    for (let j = 0; j < 3; j++) masks[s.ids[3 * i + j]] |= bit;
  }
  return s.points.filter((_, i) => {
    const mask = masks[i];
    const rest = mask & (mask - 1);
    return (rest & (rest - 1)) !== 0;
  });
}

// Wedge: a right triangle in XZ, rising at -X, extruded across centered Y.
function fitWedge(s, axes, tol) {
  const { w: width, d: depth, h: height, origin } = bounds(s, axes);
  const [w, d, h] = [width, depth, height].map(round);
  if (!matchesVolume(s, w * d * h / 2, 0.005)) return null;
  const errCorners = cornerError(s.corners, axes, origin, flatRims("wedge", w, d, h).flat());
  if (errCorners > tol) return null;
  const diagonal = Math.hypot(w, h);
  const distance = localDistance(axes, origin, (x, y, z) => {
    const ramp = (h * (x - w / 2) + w * z) / diagonal;
    return Math.min(Math.abs(x + w / 2), Math.abs(d / 2 - Math.abs(y)), Math.abs(z), Math.abs(ramp));
  });
  const err = Math.max(errCorners, surfaceError(s, distance, tol));
  return err <= tol ? result(s, "wedge", axes, origin, { w, d, h, r: 0, c: 0 }, err) : null;
}

function fitFlat(s, groups, pca, tol, precision, best) {
  const box = groups.length === 6;
  const wedge = s.corners.length === 6 && groups.length === 5;
  if (!box && !wedge) return best;
  const corners = box ? boxCorners(s, groups) : s.corners;
  if (box && corners.length !== 8) return best;
  const normals = groups.map(g => g.n);
  for (const up of axesForZ(normals, pca)) {
    for (const right of axesForX(up, normals, pca)) {
      for (const z of wedge ? [up, mul(up, -1)] : [up]) {
        for (const x of wedge ? [right, mul(right, -1)] : [right]) {
          const axes = [x, cross(z, x), z];
          best = prefer(best, box ? fitBox(s, axes, tol, corners) : fitWedge(s, axes, tol));
          if (best?.err <= precision) return best;
        }
      }
    }
  }
  return best;
}

// Jacobi rotations diagonalize a symmetric 3 × 3 matrix and give its principal axes.
function eigensystem(matrix) {
  const axes = WORLD.map(v => [...v]);
  for (let sweep = 0; sweep < 18; sweep++) {
    let p = 0;
    let q = 1;
    if (Math.abs(matrix[0][2]) > Math.abs(matrix[p][q])) q = 2;
    if (Math.abs(matrix[1][2]) > Math.abs(matrix[p][q])) {
      p = 1;
      q = 2;
    }
    const off = matrix[p][q];
    if (Math.abs(off) <= 1e-14 * Math.max(...matrix.map((r, i) => Math.abs(r[i])))) break;
    const angle = Math.atan2(2 * off, matrix[p][p] - matrix[q][q]) / 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const pp = matrix[p][p];
    const qq = matrix[q][q];
    matrix[p][p] = c * c * pp + 2 * s * c * off + s * s * qq;
    matrix[q][q] = s * s * pp - 2 * s * c * off + c * c * qq;
    matrix[p][q] = 0;
    matrix[q][p] = 0;
    const k = 3 - p - q;
    const kp = matrix[k][p];
    const kq = matrix[k][q];
    matrix[k][p] = matrix[p][k] = c * kp + s * kq;
    matrix[k][q] = matrix[q][k] = -s * kp + c * kq;
    const a = axes[p];
    const b = axes[q];
    axes[p] = a.map((v, i) => c * v + s * b[i]);
    axes[q] = a.map((v, i) => -s * v + c * b[i]);
  }
  return { axes, values: matrix.map((r, i) => r[i]) };
}

function surfacePca(s) {
  let totalArea = 0;
  const center = [0, 0, 0];
  const covariance = WORLD.map(() => [0, 0, 0]);
  for (let i = 0; i < s.faces.length; i++) {
    const { center: g, area } = s.faces[i];
    totalArea += area;
    const a = s.points[s.ids[3 * i]];
    const b = s.points[s.ids[3 * i + 1]];
    const c = s.points[s.ids[3 * i + 2]];
    for (let j = 0; j < 3; j++) {
      center[j] += area * g[j];
      // Integrate over the triangle, including its spread about the centroid.
      for (let k = j; k < 3; k++) {
        covariance[j][k] += area * (9 * g[j] * g[k] + a[j] * a[k] + b[j] * b[k] + c[j] * c[k]) / 12;
      }
    }
  }
  for (let j = 0; j < 3; j++) center[j] /= totalArea;
  for (let j = 0; j < 3; j++) {
    for (let k = j; k < 3; k++) {
      const value = covariance[j][k] / totalArea - center[j] * center[k];
      covariance[j][k] = value;
      covariance[k][j] = value;
    }
  }
  return eigensystem(covariance).axes;
}

function solve(matrix, rhs) {
  const n = rhs.length;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(matrix[row][col]) > Math.abs(matrix[pivot][col])) pivot = row;
    }
    if (Math.abs(matrix[pivot][col]) <= 1e-12) return null;
    [matrix[col], matrix[pivot]] = [matrix[pivot], matrix[col]];
    [rhs[col], rhs[pivot]] = [rhs[pivot], rhs[col]];
    const diagonal = matrix[col][col];
    for (let j = col; j < n; j++) matrix[col][j] /= diagonal;
    rhs[col] /= diagonal;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = matrix[row][col];
      for (let j = col; j < n; j++) matrix[row][j] -= factor * matrix[col][j];
      rhs[row] -= factor * rhs[col];
    }
  }
  return rhs;
}

function leastSquares(points, n, equation) {
  const matrix = Array.from({ length: n }, () => Array(n).fill(0));
  const rhs = Array(n).fill(0);
  for (const p of points) {
    const [row, value] = equation(p);
    for (let i = 0; i < n; i++) {
      rhs[i] += row[i] * value;
      for (let j = i; j < n; j++) matrix[i][j] += row[i] * row[j];
    }
  }
  for (let i = 1; i < n; i++) {
    for (let j = 0; j < i; j++) matrix[i][j] = matrix[j][i];
  }
  return solve(matrix, rhs);
}

function normalizedPoints(points, origin) {
  const centered = points.map(p => p.map((v, i) => v - origin[i]));
  let scale = 0;
  for (const p of centered) {
    for (const v of p) scale = Math.max(scale, Math.abs(v));
  }
  return { points: centered.map(p => p.map(v => v / scale)), scale };
}

function ringMean(points) {
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p[0];
    y += p[1];
  }
  return [x / points.length, y / points.length];
}

function circle(points) {
  const origin = ringMean(points);
  const { points: scaled, scale } = normalizedPoints(points, origin);
  const fit = leastSquares(scaled, 3, ([x, y]) => [[2 * x, 2 * y, 1], x * x + y * y]);
  if (!fit) return null;
  const [x, y, k] = fit;
  const radius = scale * Math.sqrt(k + x * x + y * y);
  return { center: [origin[0] + x * scale, origin[1] + y * scale], radius };
}

// Fit the sampled boundary, so a cap need not contain the ellipse's axial extrema.
function ellipse(points) {
  const origin = ringMean(points);
  const { points: scaled, scale } = normalizedPoints(points, origin);
  const fit = leastSquares(scaled, 5, ([x, y]) => [[x * x, 2 * x * y, y * y, x, y], 1]);
  if (!fit) return null;
  const [a, b, c, u, v] = fit;
  const det = a * c - b * b;
  if (!(a > 0 && det > 0)) return null;
  const cx = (b * v - c * u) / (2 * det);
  const cy = (b * u - a * v) / (2 * det);
  const k = 1 - (u * cx + v * cy) / 2;
  const theta = Math.atan2(2 * b, a - c) / 2;
  const delta = Math.hypot(a - c, 2 * b);
  const minor = scale * Math.sqrt(2 * k / (a + c + delta));
  const major = scale * Math.sqrt(2 * k / (a + c - delta));
  const center = [origin[0] + cx * scale, origin[1] + cy * scale];
  if (major - minor < Math.max(1e-9, major * 2e-7)) {
    const radius = (major + minor) / 2;
    return { center, rx: radius, ry: radius, angle: 0 };
  }
  // Prefer the axis closest to the provisional X to break the X/Y symmetry.
  if (Math.abs(theta) <= Math.PI / 4) return { center, rx: minor, ry: major, angle: theta };
  return { center, rx: major, ry: minor, angle: theta - Math.sign(theta) * Math.PI / 2 };
}

// Prism: a regular circumcircle, one vertex on +Y, and straight sides along +Z.
function fitPrism(s, base, lid, axes, z0, h, tol) {
  const n = base.length;
  if (n < 3 || n > 11 || lid.length !== n) return null;
  const [u, v, z] = axes;
  const fitted = circle(base.map(p => [dot(u, p), dot(v, p)]));
  if (!fitted) return null;
  const origin = framePoint(axes, ...fitted.center, z0);
  const y = inPlane(sub(base[0], origin), z);
  const frame = [cross(y, z), y, z];
  const w = round(2 * fitted.radius);
  const err = facetedRingError(s, base, lid, frame, origin, w / 2, w / 2, h, 1, Math.PI / 2, tol);
  return err <= tol ? result(s, "prism", frame, origin, { w, d: w, h, sides: n, r: 0, c: 0 }, err) : null;
}

function rotationInPlane([u, v, z], angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const x = u.map((a, i) => a * c + v[i] * s);
  return [x, cross(z, x), z];
}

// Distance to the boundary of an ellipse or ellipsoid. The nearest point
// satisfies q[i] = p[i] * r[i]^2 / (r[i]^2 + t) for a common multiplier t.
function ellipsoidDistance(point, radii, shortest) {
  let level = 0;
  let min2 = Infinity;
  let magnitude2 = 0;
  for (let i = 0; i < radii.length; i++) {
    const n = point[i] / radii[i];
    level += n * n;
    min2 = Math.min(min2, radii[i] ** 2);
    magnitude2 += point[i] ** 2;
  }
  if (Math.abs(level - 1) < 1e-14) return 0;
  if (radii.every(r => Math.abs(r - shortest) < 1e-10)) return Math.abs(Math.sqrt(magnitude2) - shortest);

  let lo = level < 1 ? -min2 : 0;
  let hi = level < 1 ? 0 : Math.sqrt(magnitude2) * Math.max(...radii);
  let t = lo + (hi - lo) * 0.5;
  for (let step = 0; step < 48; step++) {
    let sum = 0;
    let derivative = 0;
    for (let i = 0; i < radii.length; i++) {
      const denom = radii[i] ** 2 + t;
      const q = point[i] * radii[i] / denom;
      sum += q * q;
      derivative -= 2 * q * q / denom;
    }
    if (Math.abs(sum - 1) < 1e-13) break;
    if (sum > 1) lo = t;
    else hi = t;
    const candidate = t - (sum - 1) / derivative;
    t = candidate > lo && candidate < hi ? candidate : (lo + hi) / 2;
    if (hi - lo <= min2 * 1e-14) break;
  }

  let distance2 = 0;
  let remainder = 1;
  for (let i = 0; i < radii.length; i++) {
    const r2 = radii[i] ** 2;
    const denom = r2 + t;
    const q = denom <= min2 * 1e-13 && Math.abs(point[i]) < shortest * 1e-14 ? 0 : point[i] * r2 / denom;
    remainder -= (q / radii[i]) ** 2;
    distance2 += (q - point[i]) ** 2;
  }
  // At the inner singularity the closest point can leave an axial plane.
  if (t < -min2 * (1 - 1e-13) && remainder > 0) distance2 += min2 * remainder;
  return Math.sqrt(distance2);
}

function ringAngle(p, frame, origin, rx, ry) {
  const q = sub(p, origin);
  return Math.atan2(dot(frame[1], q) / ry, dot(frame[0], q) / rx);
}

function ringPhase(base, frame, origin, rx, ry) {
  const n = base.length;
  let x = 0;
  let y = 0;
  for (const p of base) {
    const a = n * ringAngle(p, frame, origin, rx, ry);
    x += Math.cos(a);
    y += Math.sin(a);
  }
  return Math.atan2(y, x) / n;
}

function matchRing(ring, frame, origin, rx, ry, z, phase, tol, indices, layer) {
  const n = ring.length;
  const step = TAU / n;
  const angleTol = tol / Math.max(rx, ry);
  const offsets = Array(n);
  let err = 0;
  for (const p of ring) {
    const angle = ringAngle(p, frame, origin, rx, ry);
    const stepIndex = Math.round((angle - phase) / step);
    const index = ((stepIndex % n) + n) % n;
    const a = phase + stepIndex * step;
    const offset = angle - a;
    if (offsets[index] !== undefined || Math.abs(offset) > angleTol) return Infinity;
    offsets[index] = offset;
    indices.set(p, index + layer * n);
    const ideal = framePoint(frame, rx * Math.cos(a), ry * Math.sin(a), z);
    err = Math.max(err, Math.sqrt(length2(sub(sub(p, origin), ideal))));
    if (err > tol) return Infinity;
  }
  for (let i = 0; i < n; i++) {
    if (Math.abs(offsets[(i + 1) % n] - offsets[i]) > angleTol) return Infinity;
  }
  return err;
}

function ringFacesMatch(s, indices, n, pointed) {
  const sideCounts = new Uint8Array(n);
  const capCounts = [0, 0];
  for (let i = 0; i < s.ids.length; i += 3) {
    const a = indices.get(s.points[s.ids[i]]);
    const b = indices.get(s.points[s.ids[i + 1]]);
    const c = indices.get(s.points[s.ids[i + 2]]);
    const lo = Math.min(a, b, c);
    const hi = Math.max(a, b, c);
    if (hi < n || (lo >= n && !pointed)) {
      capCounts[lo < n ? 0 : 1]++;
      continue;
    }
    // A side triangle uses only two neighboring ring indices, including the
    // wraparound side. The apex belongs to every side of a pointed cone.
    const corners = pointed
      ? [lo, a + b + c - lo - hi]
      : [a % n, b % n, c % n];
    const first = Math.min(...corners);
    const last = Math.max(...corners);
    const side = last === first + 1 ? first : first === 0 && last === n - 1 ? last : -1;
    if (side < 0 || !corners.every(j => j === first || j === last)) return false;
    if (++sideCounts[side] > (pointed ? 1 : 2)) return false;
  }
  return capCounts[0] === n - 2 && capCounts[1] === (pointed ? 0 : n - 2)
    && sideCounts.every(count => count === (pointed ? 1 : 2));
}

function facetedRingError(s, base, lid, frame, origin, rx, ry, h, top, phase, tol, indices = new Map()) {
  const n = base.length;
  const area = n * rx * ry * Math.sin(TAU / n) / 2;
  if (!matchesVolume(s, area * h * (1 + top + top * top) / 3, 0.005)) return Infinity;

  const baseError = matchRing(base, frame, origin, rx, ry, 0, phase, tol, indices, 0);
  if (baseError > tol) return Infinity;
  let lidError;
  if (top) {
    lidError = matchRing(lid, frame, origin, top * rx, top * ry, h, phase, tol, indices, 1);
  } else {
    indices.set(lid[0], 2 * n);
    lidError = Math.sqrt(length2(sub(sub(lid[0], origin), mul(frame[2], h))));
  }
  if (lidError > tol || !ringFacesMatch(s, indices, n, top === 0)) return Infinity;
  return Math.max(baseError, lidError);
}

function denseOvalCaps(base, lid, angles, capDistance, tol, indices) {
  const n = base.length;
  const anchor = angles.get(base[0]);
  const precedingGap = Math.min(...base.slice(1).map(p => (anchor - angles.get(p) + TAU) % TAU));
  const cut = anchor - precedingGap / 2;
  return [base, lid].map((ring, layer) => {
    // Use the same angular cut for both caps so the side indices correspond.
    const ordered = ring.map(p => ({ p, a: (angles.get(p) - cut + TAU) % TAU })).sort((a, b) => a.a - b.a);
    let step = 0;
    let areaFactor = 0;
    let err = 0;
    for (let i = 0; i < n; i++) {
      const { p, a } = ordered[i];
      const next = ordered[(i + 1) % n];
      const gap = next.a - a + (i === n - 1 ? TAU : 0);
      const midpoint = p.map((v, j) => (v + next.p[j]) / 2);
      err = Math.max(err, capDistance(p, layer));
      if (gap > TAU / 12 || err > tol || capDistance(midpoint, layer) > tol) return null;
      step = Math.max(step, gap);
      areaFactor += Math.sin(gap) / 2;
      indices.set(p, i + layer * n);
    }
    return { step, areaFactor, err };
  });
}

function* sideRings(side, level, tol) {
  const sorted = side.map(p => ({ p, z: level(p) })).sort((a, b) => a.z - b.z);
  for (let first = 0, end = 0; first < sorted.length; first = end) {
    while (end < sorted.length && sorted[end].z - sorted[first].z <= tol) end++;
    yield sorted.slice(first, end);
  }
}

function setSideRingSteps(side, level, tol, steps) {
  for (const ring of sideRings(side, level, tol)) {
    // Count samples around the whole ring so a missing section cannot set the step.
    const step = TAU / Math.max(12, ring.length);
    for (const { p } of ring) steps.set(p, step);
  }
}

function roundRingError(s, base, lid, side, frame, origin, rx, ry, h, top, phase, tol) {
  const n = base.length;
  const step = TAU / n;
  let baseStep = step;
  let lidStep = step;
  const indices = new Map();
  const ringPoints = [...base, ...side, ...(top ? lid : [])];
  const angles = new Map(ringPoints.map(p => [p, ringAngle(p, frame, origin, rx, ry)]));
  const level = localDistance(frame, origin, (_x, _y, z) => z);
  const scaleAt = z => 1 - (1 - top) * z / h;
  const distance = localDistance(frame, origin, (x, y, z) => {
    const scale = scaleAt(z);
    return scale > 0 ? ellipsoidDistance([x, y], [rx * scale, ry * scale], Math.min(rx, ry) * scale) : Infinity;
  });
  let err;
  if (side.length) {
    const volume = Math.PI * rx * ry * h * (1 + top + top * top) / 3;
    const polygonRatio = n * Math.sin(step) / TAU;
    if (s.volume < volume * polygonRatio * 0.995 || s.volume > volume * 1.005) return Infinity;
    err = matchRing(base, frame, origin, rx, ry, 0, phase, tol, indices, 0);
    if (top) {
      const lidPhase = ringPhase(lid, frame, origin, rx, ry);
      err = Math.max(err, matchRing(lid, frame, origin, top * rx, top * ry, h, lidPhase, tol, indices, 1));
    } else {
      err = Math.max(err, Math.sqrt(length2(sub(sub(lid[0], origin), mul(frame[2], h)))));
    }
  } else {
    err = facetedRingError(s, base, lid, frame, origin, rx, ry, h, top, phase, tol, indices);
    // The kernel samples oval cylinders by curvature, with unequal angular steps.
    if (err > tol && top === 1 && rx !== ry) {
      const capDistance = (p, layer) => Math.hypot(distance(p), level(p) - layer * h);
      const [bottom, upper] = denseOvalCaps(base, lid, angles, capDistance, tol, indices);
      if (!bottom || !upper || !ringFacesMatch(s, indices, n, false)) return Infinity;
      const volume = rx * ry * h * (bottom.areaFactor + upper.areaFactor) / 2;
      if (!matchesVolume(s, volume, 0.005)) return Infinity;
      baseStep = bottom.step;
      lidStep = upper.step;
      err = Math.max(bottom.err, upper.err);
    }
  }
  if (err > tol) return Infinity;

  for (const p of side) {
    err = Math.max(err, distance(p));
    if (err > tol) return Infinity;
  }

  const steps = new Map(base.map(p => [p, baseStep]));
  if (top) for (const p of lid) steps.set(p, lidStep);
  setSideRingSteps(side, level, Math.min(tol, h / 10), steps);
  const caps = [0, 0];
  for (let i = 0; i < s.ids.length; i += 3) {
    const points = [0, 1, 2].map(j => s.points[s.ids[i + j]]);
    if (points.every(p => indices.get(p) < n)) { caps[0]++; continue; }
    if (points.every(p => indices.get(p) >= n)) { caps[1]++; continue; }
    const corners = points.filter(p => angles.has(p));
    const arc = corners.map(p => angles.get(p)).sort((a, b) => a - b);
    const gaps = arc.slice(1).map((a, j) => a - arc[j]);
    const span = TAU - Math.max(TAU + arc[0] - arc.at(-1), ...gaps);
    const cornerSteps = corners.map(p => steps.get(p));
    const finest = Math.min(...cornerSteps);
    // A transition can span one coarser step, limited to two finer steps.
    const limit = Math.min(2 * finest, Math.max(...cornerSteps));
    if (span > 1.01 * limit) return Infinity;
    const center = s.faces[i / 3].center;
    const sagitta = Math.max(rx, ry) * (1 - Math.cos(span / 2));
    if (distance(center) > tol + scaleAt(level(center)) * sagitta) return Infinity;
  }
  return caps[0] === n - 2 && caps[1] === (top ? n - 2 : 0) ? err : Infinity;
}

function fitRoundRings(s, base, lid, side, axes, z0, h, tol) {
  if (base.length < 12 || (lid.length !== 1 && lid.length !== base.length)) return null;
  const [u, v] = axes;
  const project = p => [dot(u, p), dot(v, p)];
  const fitted = ellipse(base.map(project));
  if (!fitted) return null;
  const rx = round(2 * fitted.rx) / 2;
  const ry = round(2 * fitted.ry) / 2;
  if (Math.min(rx, ry) <= 0) return null;
  const origin = framePoint(axes, ...fitted.center, z0);
  const frame = rotationInPlane(axes, fitted.angle);
  let top = 0;
  if (lid.length > 1) {
    const cap = ellipse(lid.map(project));
    if (!cap) return null;
    const ratio = Math.sqrt(cap.rx * cap.ry / (fitted.rx * fitted.ry));
    top = Math.round(ratio * 1e6) / 1e6;
    if (Math.abs(1 - top) <= 0.0005 && Math.abs(1 - top) * Math.max(rx, ry) <= tol) top = 1;
    if (top > 1 || top < 0.005) return null;
  }
  const phase = ringPhase(base, frame, origin, rx, ry);
  const err = roundRingError(s, base, lid, side, frame, origin, rx, ry, h, top, phase, tol);
  if (err > tol) return null;
  if (!top) {
    const [w, d] = frame.slice(0, 2).map(axis => {
      const [lo, hi] = extent(s.corners, axis);
      const mid = dot(axis, origin);
      return round(2 * Math.max(mid - lo, hi - mid));
    });
    const fit = result(s, "cone", frame, origin, { w, d, h, top }, err);
    return fit && { ...fit, baseSides: base.length };
  }
  const measured = bounds(s, frame);
  const p = { w: round(measured.w), d: round(measured.d), h };
  if (top === 1) return result(s, "cylinder", frame, measured.origin, { ...p, r: 0, c: 0 }, err);
  return result(s, "cone", frame, measured.origin, { ...p, top }, err);
}

function capRings(corners, z, lo, hi, tol) {
  const low = [];
  const high = [];
  const side = [];
  for (const p of corners) {
    const level = dot(p, z);
    if (level - lo <= tol) low.push(p);
    else if (hi - level <= tol) high.push(p);
    else side.push(p);
  }
  return [low, high, side];
}

function ringFrames(s, groups, pca, tol, best) {
  const normals = groups.map(g => g.n);
  const frequent = [...groups].sort((a, b) => b.count - a.count).slice(0, 4).map(g => g.n);
  for (const z of axesForZ(normals, pca, frequent)) {
    if (!normals.some(n => Math.abs(dot(n, z)) >= PLANE_COS)) continue;
    const [lo, hi] = extent(s.corners, z);
    const h = round(hi - lo);
    if (h < 0.01) continue;
    const [low, high, side] = capRings(s.corners, z, lo, hi, Math.min(tol, h / 10));
    const x = axesForX(z, [], WORLD)[0];
    const axes = [x, cross(z, x), z];
    if (!side.length) best = prefer(best, fitPrism(s, low, high, axes, lo, h, tol));
    best = prefer(best, fitRoundRings(s, low, high, side, axes, lo, h, tol));
    const flipped = [x, mul(axes[1], -1), mul(z, -1)];
    best = prefer(best, fitRoundRings(s, high, low, side, flipped, -hi, h, tol));
    if (best?.err <= 1e-9) return best;
  }
  return best;
}

function alignedEllipsoid(axes, radii) {
  let best;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      if (i === j) continue;
      const k = 3 - i - j;
      const x = positive(axes[i], 0);
      const z = positive(axes[k], 2);
      const y = cross(z, x);
      const score = x[0] + y[1] + z[2];
      if (!best || score > best.score) best = { axes: [x, y, z], radii: [radii[i], radii[j], radii[k]], score };
    }
  }
  return best;
}

function ellipsoidExtents(s, axes) {
  const ranges = axes.map(a => extent(s.corners, a));
  const radii = ranges.map(([lo, hi]) => (hi - lo) / 2);
  const center = framePoint(axes, ...ranges.map(([lo, hi]) => (lo + hi) / 2));
  return { ...alignedEllipsoid(axes, radii), center };
}

function refineEllipsoid(s, initial) {
  const { center: origin, axes } = initial;
  const projected = s.corners.map(p => axes.map(a => dot(sub(p, origin), a)));
  const { points, scale } = normalizedPoints(projected, [0, 0, 0]);
  const fit = leastSquares(points, 9, ([x, y, z]) => [
    [x * x, y * y, z * z, 2 * x * y, 2 * x * z, 2 * y * z, x, y, z], 1,
  ]);
  if (!fit) return null;
  const [a, b, c, d, e, f, u, v, w] = fit;
  const matrix = [[a, d, e], [d, b, f], [e, f, c]];
  const center = solve(matrix.map(row => [...row]), [-u / 2, -v / 2, -w / 2]);
  if (!center) return null;
  const level = 1 - dot([u, v, w], center) / 2;
  const eigen = eigensystem(matrix);
  if (!(level > 0) || eigen.values.some(n => !(n > 0))) return null;
  const radii = eigen.values.map(n => scale * Math.sqrt(level / n));
  const worldCenter = framePoint(axes, ...mul(center, scale)).map((n, i) => n + origin[i]);
  if (Math.max(...radii) - Math.min(...radii) < 1e-9) return { axes: WORLD, radii, center: worldCenter };
  const worldAxes = eigen.axes.map(a => framePoint(axes, ...a));
  return { ...alignedEllipsoid(worldAxes, radii), center: worldCenter };
}

function ellipsoidSurface(s, { axes, radii, center }, tol) {
  const [w, d, h] = radii.map(r => round(2 * r));
  const [rx, ry, rz] = [w / 2, d / 2, h / 2];
  if (!matchesVolume(s, 4 * Math.PI * rx * ry * rz / 3, 0.04)) return null;
  const rounded = [rx, ry, rz];
  const shortest = Math.min(...rounded);
  const distance = localDistance(axes, center, (x, y, z) => ellipsoidDistance([x, y, z], rounded, shortest));
  let err = 0;
  for (const p of s.corners) {
    err = Math.max(err, distance(p));
    if (err > tol) return null;
  }
  // Bound each facet's sagitta using the ellipsoid's smallest curvature radius.
  const curvatureRadius = shortest ** 2 / Math.max(...rounded);
  for (const f of s.faces) {
    const deviation = distance(f.center);
    const sagitta = f.edge2 / (8 * curvatureRadius);
    if (deviation > tol + 1.5 * sagitta) return null;
    const r = sub(f.center, center);
    const gradient = framePoint(axes, ...axes.map((axis, i) => dot(axis, r) / rounded[i] ** 2));
    const edge = Math.sqrt(f.edge2);
    const altitude = 2 * f.area / edge;
    const edgeAngle = Math.asin(Math.min(1, edge / shortest));
    // A thin triangle can tilt further when its altitude is small relative to its chord sagitta.
    const tilt = Math.atan2(sagitta / 3, altitude);
    const normalLimit = Math.min(Math.PI / 2, Math.max(edgeAngle, tilt) + 2 * ANGLE);
    if (!(length2(gradient) > 0 && dot(f.n, norm(gradient)) >= Math.cos(normalLimit))) return null;
    err = Math.max(err, deviation);
  }
  const origin = center.map((v, i) => v - rz * axes[2][i]);
  return result(s, "sphere", axes, origin, { w, d, h }, err);
}

// Sphere/ellipsoid: PCA axes and extents, with the origin at the bottom center.
function fitSphere(s, pca, tol) {
  const initial = ellipsoidExtents(s, pca);
  if (!matchesVolume(s, 4 * Math.PI * initial.radii.reduce((a, b) => a * b) / 3, 0.15)) return null;
  // UV and geodesic meshes can miss an axial extremum. Recover it from the
  // sampled surface when those corners agree on the same analytic ellipsoid.
  const refined = refineEllipsoid(s, initial);
  const fit = refined && ellipsoidSurface(s, refined, tol);
  return fit || ellipsoidSurface(s, initial, tol);
}

function segmentDistance2(p, a, b) {
  const ab = sub(b, a);
  const ap = sub(p, a);
  const t = Math.max(0, Math.min(1, dot(ap, ab) / (length2(ab) || 1)));
  return length2(sub(ap, mul(ab, t)));
}

function triangleDistance2(p, [a, b, c]) {
  const ab = sub(b, a);
  const bc = sub(c, b);
  const ca = sub(a, c);
  const normal = cross(ab, bc);
  const normal2 = length2(normal);
  const ap = sub(p, a);
  // The projected point is inside when it is on the inner side of all three edges.
  if (normal2 > 0 && dot(cross(ab, ap), normal) >= 0
    && dot(cross(bc, sub(p, b)), normal) >= 0 && dot(cross(ca, sub(p, c)), normal) >= 0) {
    return dot(ap, normal) ** 2 / normal2;
  }
  return Math.min(segmentDistance2(p, a, b), segmentDistance2(p, b, c), segmentDistance2(p, c, a));
}

function sectionDistance2(p, [a, b, c]) {
  if (a[2] > b[2]) [a, b] = [b, a];
  if (b[2] > c[2]) [b, c] = [c, b];
  if (a[2] > b[2]) [a, b] = [b, a];
  const z = p[2];
  if (a[2] === c[2]) return triangleDistance2(p, [a, b, c]);
  const atHeight = (u, v) => {
    const t = (z - u[2]) / (v[2] - u[2]);
    return [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, z];
  };
  const end = z < b[2] ? atHeight(a, b) : b[2] < c[2] ? atHeight(b, c) : b;
  return segmentDistance2(p, atHeight(a, c), end);
}

function triangleGrid(points, ids) {
  const triangles = [];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < ids.length; i += 3) {
    const a = points[ids[i]], b = points[ids[i + 1]], c = points[ids[i + 2]];
    const lo = a.map((v, k) => Math.min(v, b[k], c[k]));
    const hi = a.map((v, k) => Math.max(v, b[k], c[k]));
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], lo[k]);
      max[k] = Math.max(max[k], hi[k]);
    }
    triangles.push({ vertices: [a, b, c], lo, hi });
  }

  const size = Math.min(32, Math.ceil(Math.cbrt(triangles.length)));
  const scale = min.map((v, k) => size / (max[k] - v || 1));
  const cell = (v, k) => Math.min(size - 1, Math.max(0, Math.floor((v - min[k]) * scale[k])));
  const bins = Array(size ** 3);
  const broad = [];
  for (let i = 0; i < triangles.length; i++) {
    const { lo, hi } = triangles[i];
    const [x0, y0, z0] = lo.map(cell);
    const [x1, y1, z1] = hi.map(cell);
    // Large cap and wall triangles can span many cells. Store those once.
    if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > 4 * size) {
      broad.push(i);
      continue;
    }
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      (bins[(z * size + y) * size + x] ??= []).push(i);
    }
  }

  const seen = new Uint32Array(triangles.length);
  let query = 0;
  return (p, tol, { section = false, cap, sagitta } = {}) => {
    const reach = tol + (sagitta?.max ?? 0);
    const lo = p.map((v, k) => section && k === 2 ? v : v - reach);
    const hi = p.map((v, k) => section && k === 2 ? v : v + reach);
    const [x0, y0, z0] = lo.map(cell);
    const [x1, y1, z1] = hi.map(cell);
    const distance2 = section ? sectionDistance2 : triangleDistance2;
    query++;
    const close = i => {
      if (seen[i] === query) return false;
      seen[i] = query;
      const t = triangles[i];
      if (cap && (t.lo[2] < cap[0] || t.hi[2] > cap[1])) return false;
      for (let k = 0; k < 3; k++) if (t.hi[k] < lo[k] || t.lo[k] > hi[k]) return false;
      const limit = sagitta ? tol + sagitta.facets[i] : tol;
      return distance2(p, t.vertices) <= limit ** 2;
    };
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const bin = bins[(z * size + y) * size + x];
      if (bin?.some(close)) return true;
    }
    return broad.some(close);
  };
}

function flatSurfaceCovered(near, kind, { w, d, h }, tol) {
  const [base, lid] = flatRims(kind, w, d, h);
  for (const rim of [base, lid]) {
    const center = [0, 0, 0];
    for (let i = 0; i < rim.length; i++) {
      const a = rim[i], b = rim[(i + 1) % rim.length];
      if (!near(a, tol) || !near(a.map((v, k) => (v + b[k]) / 2), tol)) return false;
      for (let k = 0; k < 3; k++) center[k] += a[k] / rim.length;
    }
    if (!near(center, tol)) return false;
  }
  for (let i = 0; i < base.length; i++) {
    const j = (i + 1) % base.length;
    const edge = base[i].map((v, k) => (v + lid[i][k]) / 2);
    const face = base[i].map((v, k) => (v + lid[i][k] + base[j][k] + lid[j][k]) / 4);
    if (!near(edge, tol) || !near(face, tol)) return false;
  }
  return true;
}

function ringSurfaceCovered(near, corners, { w, d, h, top = 1, sides }, tol) {
  const zAxis = WORLD[2];
  const [lo, hi] = extent(corners, zAxis);
  const ringTol = Math.min(tol, h / 10);
  const [base, lid, side] = capRings(corners, zAxis, lo, hi, ringTol);
  const polygon = sides && Array.from({ length: sides }, (_, i) => {
    const angle = Math.PI / 2 + TAU * i / sides;
    return [w / 2 * Math.cos(angle), d / 2 * Math.sin(angle)];
  });
  const sampleRing = (z, n, options) => {
    const scale = 1 - (1 - top) * z / h;
    const radius = Math.max(w, d) / 2 * scale;
    const reach = tol + (sides ? 0 : radius * (1 - Math.cos(Math.PI / n)));
    const count = Math.max(48, 4 * n);
    for (let i = 0; i < count; i++) {
      let x, y;
      if (polygon) {
        const position = i * sides / count;
        const index = Math.floor(position);
        const fraction = position - index;
        const a = polygon[index], b = polygon[(index + 1) % sides];
        x = a[0] + (b[0] - a[0]) * fraction;
        y = a[1] + (b[1] - a[1]) * fraction;
      } else {
        const angle = TAU * i / count;
        x = w / 2 * scale * Math.cos(angle);
        y = d / 2 * scale * Math.sin(angle);
      }
      if (!near([x, y, z], reach, options)) return false;
    }
    return !options.cap || near([0, 0, z], reach, options);
  };
  const baseCap = { cap: [-Infinity, lo + ringTol] };
  const topCap = { cap: [hi - ringTol, Infinity] };
  if (!sampleRing(0, base.length, baseCap)) return false;
  if (top ? !sampleRing(h, lid.length, topCap) : !near([0, 0, h], tol)) return false;
  // A nearby ring can hide a narrow notch in unrestricted 3D distance.
  // Compare side outlines to the triangle intersections at each ring's height.
  const section = { section: true };
  for (const ring of sideRings(side, p => p[2], ringTol)) {
    if (ring.length < 3) continue;
    const z = ring[Math.floor(ring.length / 2)].z;
    if (!sampleRing(z, ring.length, section)) return false;
  }
  return true;
}

function sphereSurfaceCovered(near, points, ids, { w, d, h }, tol) {
  const rx = w / 2, ry = d / 2, rz = h / 2;
  const radius = Math.max(rx, ry, rz);
  const unit = points.map(([x, y, z]) => norm([x / rx, y / ry, (z - rz) / rz]));
  const center = [0, 0, 0];
  const facets = new Float64Array(ids.length / 3);
  let max = 0;
  for (let i = 0; i < ids.length; i += 3) {
    const triangle = [unit[ids[i]], unit[ids[i + 1]], unit[ids[i + 2]]];
    // In unit-sphere coordinates the nearest point to the center gives the
    // facet's maximum sagitta. The longest radius bounds its world distance.
    const sagitta = radius * Math.max(0, 1 - Math.sqrt(triangleDistance2(center, triangle)));
    facets[i / 3] = sagitta;
    max = Math.max(max, sagitta);
  }
  const options = { sagitta: { facets, max } };
  for (let row = 0; row < 12; row++) {
    const phi = Math.PI * row / 11;
    const z = rz * (1 - Math.cos(phi));
    const radial = Math.sin(phi);
    const columns = row === 0 || row === 11 ? 1 : 24;
    for (let i = 0; i < columns; i++) {
      const angle = TAU * i / columns;
      if (!near([rx * radial * Math.cos(angle), ry * radial * Math.sin(angle), z], tol, options)) return false;
    }
  }
  return true;
}

function verifiedFit(s, fit, tol) {
  if (!fit) return null;
  const { kind, p, m } = fit;
  const axes = [m.slice(0, 3), m.slice(4, 7), m.slice(8, 11)];
  const origin = sub(m.slice(12, 15), s.offset);
  const project = point => {
    const delta = sub(point, origin);
    return axes.map(axis => dot(axis, delta));
  };
  const points = s.points.map(project);
  const near = triangleGrid(points, s.ids);
  if (kind === "box" || kind === "wedge") return flatSurfaceCovered(near, kind, p, tol) ? fit : null;
  if (kind === "sphere") return sphereSurfaceCovered(near, points, s.ids, p, tol) ? fit : null;
  return ringSurfaceCovered(near, s.corners.map(project), p, tol) ? fit : null;
}

// Project the two end sections and the source mesh onto the body's world axes.
export function keepsRoundBounds(fit, { vertices }, placement) {
  if (fit.kind !== "cylinder" && fit.kind !== "cone") return true;
  const { m, p: { w, d, h, top = 1 } } = fit;
  const x = m.slice(0, 3);
  const y = m.slice(4, 7);
  const z = m.slice(8, 11);
  const origin = m.slice(12, 15);
  const sagittaRatio = fit.baseSides % 2 === 1 ? 1 - Math.cos(Math.PI / fit.baseSides) : 0;
  for (let axis = 0; axis < 3; axis++) {
    const row = [placement[axis], placement[axis + 4], placement[axis + 8]];
    const base = dot(row, origin);
    const rise = dot(row, z) * h;
    const radius = Math.hypot(dot(row, x) * w / 2, dot(row, y) * d / 2);
    const fittedMin = base + Math.min(-radius, rise - top * radius);
    const fittedMax = base + Math.max(radius, rise + top * radius);
    let meshMin = Infinity;
    let meshMax = -Infinity;
    for (let i = 0; i < vertices.length; i += 3) {
      const t = row[0] * vertices[i] + row[1] * vertices[i + 1] + row[2] * vertices[i + 2];
      meshMin = Math.min(meshMin, t);
      meshMax = Math.max(meshMax, t);
    }
    const lowGrowth = meshMin - fittedMin;
    const highGrowth = fittedMax - meshMax;
    // A pointed cone's odd base can miss a support point on one side.
    if (Math.abs(Math.min(lowGrowth, highGrowth)) > 0.05) return false;
    if (Math.max(lowGrowth, highGrowth) > Math.max(0.05, radius * sagittaRatio + 1e-9)) return false;
  }
  return true;
}

/** Fit one supported primitive to a closed triangle shell, in the mesh's frame. */
export function fitShape({ vertices, triangles } = {}, { tol } = {}) {
  const s = shell(vertices, triangles);
  if (!s) return null;
  const largest = Math.max(...WORLD.map(a => {
    const [lo, hi] = extent(s.corners, a);
    return hi - lo;
  }));
  const tolerance = tol ?? Math.max(0.01, 2e-5 * largest);
  if (!Number.isFinite(tolerance) || tolerance < 0) return null;
  // Allow for roundoff in exact coplanar meshes even when the caller sets tol = 0.
  const epsilon = Math.max(tolerance, largest * 1e-12);
  const groups = planarClusters(s, epsilon);
  // Axis permutations of the same flat solid can differ by Float32 roundoff.
  // Keep the first such frame, ordered by alignment to the mesh axes.
  const precision = Math.min(epsilon, WELD, largest * 2e-7);
  let best = fitFlat(s, groups, [], epsilon, precision, null);
  if (best?.err <= precision) return verifiedFit(s, best, epsilon);
  const pca = surfacePca(s);
  best = fitFlat(s, groups, pca, epsilon, precision, best);
  if (best?.err <= precision) return verifiedFit(s, best, epsilon);
  best = ringFrames(s, groups, pca, epsilon, best);
  if (!(best?.err <= 1e-9)) best = prefer(best, fitSphere(s, pca, epsilon));
  return verifiedFit(s, best, epsilon);
}
