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
  return end === faceCount ? { ids, neighbors, signs, used } : null;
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
  let longestEdge2 = 0;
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
    faces.push({ n: mul(oriented, sign / twiceArea), area: twiceArea / 2, center });
    volume += dot(a, oriented) * sign / 6;
    longestEdge2 = Math.max(longestEdge2, length2(ab), length2(ac), length2(sub(c, b)));
  }
  if (!Number.isFinite(volume) || !volume) return null;
  if (volume < 0) for (const f of faces) f.n = mul(f.n, -1);
  return { ...topo, points, corners: points.filter((_, i) => used[i]), offset, faces, volume: Math.abs(volume), longestEdge2 };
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
      group = { n: f.n, offset: dot(f.n, f.center), area: 0, normalSum: [0, 0, 0] };
      groups.push(group);
      const bin = bins.get(key);
      if (bin) bin.push(group);
      else bins.set(key, [group]);
    }
    group.area += f.area;
    for (let k = 0; k < 3; k++) group.normalSum[k] += f.n[k] * f.area;
  }
  groups.sort((a, b) => b.area - a.area);
  return groups.map(g => norm(g.normalSum));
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

function axesForZ(groups, pca) {
  return uniqueAxes([...groups.slice(0, 6), ...pca])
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
  const params = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, round(v)]));
  const { w, d, h } = params;
  if (Math.min(w, d, h) < 0.01) return null;
  const m = axes.flatMap(a => [...a, 0]);
  m.push(...origin.map((v, i) => v + s.offset[i]), 1);
  return { kind, p: params, m, err, label: `${kind}, ${w} × ${d} × ${h} mm` };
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

// Box: centered in X/Y, with the base at Z = 0.
function fitBox(s, axes, tol) {
  const { w, d, h, origin } = bounds(s, axes);
  if (!matchesVolume(s, w * d * h, 0.005)) return null;
  const distance = localDistance(axes, origin, (x, y, z) =>
    Math.min(Math.abs(w / 2 - Math.abs(x)), Math.abs(d / 2 - Math.abs(y)), Math.abs(z), Math.abs(h - z)));
  const err = surfaceError(s, distance, tol);
  return err <= tol ? result(s, "box", axes, origin, { w, d, h, r: 0, c: 0 }, err) : null;
}

function wedgeCornersMatch(s, axes, origin, w, d, h, tol) {
  for (const y of [-d / 2, d / 2]) {
    for (const [x, z] of [[-w / 2, 0], [w / 2, 0], [-w / 2, h]]) {
      const p = framePoint(axes, x, y, z).map((v, k) => v + origin[k]);
      if (!s.corners.some(c => length2(sub(c, p)) <= tol * tol)) return false;
    }
  }
  return true;
}

// Wedge: a right triangle in XZ, rising at -X, extruded across centered Y.
function fitWedge(s, axes, tol) {
  const { w, d, h, origin } = bounds(s, axes);
  if (!matchesVolume(s, w * d * h / 2, 0.005)) return null;
  if (!wedgeCornersMatch(s, axes, origin, w, d, h, tol)) return null;
  const diagonal = Math.hypot(w, h);
  const distance = localDistance(axes, origin, (x, y, z) => {
    const ramp = (h * (x - w / 2) + w * z) / diagonal;
    return ramp > 0 ? ramp : Math.min(x + w / 2, d / 2 - Math.abs(y), z, -ramp);
  });
  const err = surfaceError(s, distance, tol);
  return err <= tol ? result(s, "wedge", axes, origin, { w, d, h, r: 0, c: 0 }, err) : null;
}

function fitFlat(s, groups, pca, tol, precision, best) {
  const box = groups.length === 6;
  const wedge = s.corners.length === 6 && groups.length === 5;
  if (!box && !wedge) return best;
  for (const up of axesForZ(groups, pca)) {
    for (const right of axesForX(up, groups, pca)) {
      for (const z of wedge ? [up, mul(up, -1)] : [up]) {
        for (const x of wedge ? [right, mul(right, -1)] : [right]) {
          const axes = [x, cross(z, x), z];
          best = prefer(best, box ? fitBox(s, axes, tol) : fitWedge(s, axes, tol));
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

function capLoops(s, z, levels, lo, hi, tol) {
  const caps = new Int8Array(s.faces.length);
  for (let i = 0; i < s.faces.length; i++) {
    const alignment = dot(s.faces[i].n, z);
    if (Math.abs(alignment) < PLANE_COS) continue;
    const side = alignment > 0 ? 1 : -1;
    const plane = side > 0 ? hi : lo;
    const a = levels[s.ids[i * 3]];
    const b = levels[s.ids[i * 3 + 1]];
    const c = levels[s.ids[i * 3 + 2]];
    if (Math.max(Math.abs(a - plane), Math.abs(b - plane), Math.abs(c - plane)) <= tol) caps[i] = side;
  }
  return [capLoop(s, caps, -1), capLoop(s, caps, 1)];
}

function capLoop(s, caps, side) {
  const next = new Map();
  for (let i = 0; i < caps.length; i++) {
    if (caps[i] !== side) continue;
    for (let j = 0; j < 3; j++) {
      const slot = i * 3 + j;
      const neighbor = Math.floor((Math.abs(s.neighbors[slot]) - 1) / 3);
      if (caps[neighbor] === side) continue;
      const a = s.ids[slot];
      const b = s.ids[i * 3 + (j + 1) % 3];
      const forward = s.signs[i] > 0;
      if (next.has(forward ? a : b)) return null;
      next.set(forward ? a : b, forward ? b : a);
    }
  }
  if (!next.size) return null;
  const start = next.keys().next().value;
  const ring = [];
  let id = start;
  do {
    ring.push(s.points[id]);
    id = next.get(id);
    if (id === undefined || ring.length > next.size) return null;
  } while (id !== start);
  if (ring.length !== next.size) return null;

  // A straight polygon edge can contain extra nodes from a subdivided cap or wall.
  return ring.filter((p, i) => {
    const a = ring[(i + ring.length - 1) % ring.length];
    const b = ring[(i + 1) % ring.length];
    const ab = sub(b, a);
    const ap = sub(p, a);
    return dot(ap, sub(p, b)) >= 0 || length2(cross(ab, ap)) > 1e-16 * length2(ab);
  });
}

function apexAt(s, levels, height, tol) {
  let apex;
  for (let i = 0; i < levels.length; i++) {
    if (!s.used[i] || Math.abs(levels[i] - height) > tol) continue;
    if (apex) return null;
    apex = s.points[i];
  }
  return apex;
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
  if (major - minor < 1e-9) return { center, rx: major, ry: minor, angle: 0 };
  // Prefer the axis closest to the provisional X to break the X/Y symmetry.
  if (Math.abs(theta) <= Math.PI / 4) return { center, rx: minor, ry: major, angle: theta };
  return { center, rx: major, ry: minor, angle: theta - Math.sign(theta) * Math.PI / 2 };
}

function segmentDistance2(x, y, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2;
}

function regularFootprint(n, radius) {
  const vertices = Array.from({ length: n }, (_, i) => {
    const angle = Math.PI / 2 + TAU * i / n;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  });
  const sides = vertices.map(([ax, ay], i) => {
    const [bx, by] = vertices[(i + 1) % n];
    const length = Math.hypot(bx - ax, by - ay);
    return { ax, ay, bx, by, nx: (by - ay) / length, ny: (ax - bx) / length };
  });
  const apothem = radius * Math.cos(Math.PI / n);
  return (x, y) => {
    let outside = -Infinity;
    for (const { nx, ny } of sides) outside = Math.max(outside, x * nx + y * ny - apothem);
    if (outside <= 0) return outside;
    let d2 = Infinity;
    for (const { ax, ay, bx, by } of sides) d2 = Math.min(d2, segmentDistance2(x, y, ax, ay, bx, by));
    return Math.sqrt(d2);
  };
}

function regularRing(points, axes, origin, radius, tol) {
  const n = points.length;
  const occupied = new Set();
  for (const p of points) {
    const q = sub(p, origin);
    const x = dot(axes[0], q);
    const y = dot(axes[1], q);
    const i = Math.round((Math.atan2(y, x) - Math.PI / 2) * n / TAU);
    const angle = Math.PI / 2 + i * TAU / n;
    if (Math.hypot(x - radius * Math.cos(angle), y - radius * Math.sin(angle)) > tol) return false;
    occupied.add((i + n) % n);
  }
  return occupied.size === n;
}

// Prism: a regular circumcircle, one vertex on +Y, and straight sides along +Z.
function fitPrism(s, base, lid, axes, z0, h, tol) {
  const n = base.length;
  if (n < 3 || n > 11 || lid?.length !== n) return null;
  const [u, v, z] = axes;
  const fitted = circle(base.map(p => [dot(u, p), dot(v, p)]));
  if (!fitted) return null;
  const { center, radius } = fitted;
  const origin = framePoint(axes, ...center, z0);
  const y = inPlane(sub(base[0], origin), z);
  const frame = [cross(y, z), y, z];
  const area = n * radius * radius * Math.sin(TAU / n) / 2;
  if (!matchesVolume(s, area * h, 0.03)) return null;
  if (!regularRing(base, frame, origin, radius, tol) || !regularRing(lid, frame, origin, radius, tol)) return null;
  const footprint = regularFootprint(n, radius);
  const distance = localDistance(frame, origin, (x, y, z) => {
    const side = footprint(x, y);
    return side >= 0 ? side : Math.min(-side, Math.abs(z), Math.abs(h - z));
  });
  const err = surfaceError(s, distance, tol);
  const p = { w: 2 * radius, d: 2 * radius, h, sides: n, r: 0, c: 0 };
  return err <= tol ? result(s, "prism", frame, origin, p, err) : null;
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

function matchesRing(points, axes, origin, rx, ry, scale, tol) {
  const angles = [];
  const radii = [rx * scale, ry * scale];
  const shortest = Math.min(...radii);
  for (const p of points) {
    const q = sub(p, origin);
    const x = dot(axes[0], q);
    const y = dot(axes[1], q);
    if (ellipsoidDistance([x, y], radii, shortest) > tol) return false;
    angles.push(Math.atan2(y / radii[1], x / radii[0]));
  }
  // Angles follow the perimeter loop. The two caps have opposite winding.
  let direction = 0;
  let sum = 0;
  for (let i = 0; i < angles.length; i++) {
    const raw = angles[(i + 1) % angles.length] - angles[i];
    const gap = raw - TAU * Math.round(raw / TAU);
    if (!gap || (direction && Math.sign(gap) !== direction)) return false;
    direction = Math.sign(gap);
    sum += Math.abs(gap);
  }
  return Math.abs(sum - TAU) <= 1e-6;
}

function minimumOnInterval(value, lo, hi) {
  const ratio = (Math.sqrt(5) - 1) / 2;
  let a = hi - ratio * (hi - lo);
  let b = lo + ratio * (hi - lo);
  let fa = value(a);
  let fb = value(b);
  for (let i = 0; i < 30; i++) {
    if (fa < fb) {
      hi = b;
      b = a;
      fb = fa;
      a = hi - ratio * (hi - lo);
      fa = value(a);
    } else {
      lo = a;
      a = b;
      fa = fb;
      b = lo + ratio * (hi - lo);
      fb = value(b);
    }
  }
  return Math.min(fa, fb);
}

function coneSideDistance(x, y, z, rx, ry, top, h) {
  if (Math.abs(rx - ry) < 1e-10) {
    return Math.sqrt(segmentDistance2(Math.hypot(x, y), z, rx, 0, top * rx, h));
  }
  // Each angle defines a straight generator, from the base to the lid or apex.
  // By symmetry the nearest generator lies in the sample's quadrant.
  x = Math.abs(x);
  y = Math.abs(y);
  const distance2 = angle => {
    const a = rx * Math.cos(angle);
    const b = ry * Math.sin(angle);
    const dx = a * (top - 1);
    const dy = b * (top - 1);
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy + z * h) / (dx * dx + dy * dy + h * h)));
    return (x - a - dx * t) ** 2 + (y - b - dy * t) ** 2 + (z - h * t) ** 2;
  };
  const step = Math.PI / 16;
  const samples = Array.from({ length: 9 }, (_, i) => distance2(i * step));
  let best = Math.min(...samples);
  for (let i = 0; i < samples.length; i++) {
    if (samples[i] > (samples[i - 1] ?? Infinity) || samples[i] > (samples[i + 1] ?? Infinity)) continue;
    best = Math.min(best, minimumOnInterval(distance2, Math.max(0, i - 1) * step, Math.min(8, i + 1) * step));
  }
  return Math.sqrt(best);
}

// Cylinder and cone: a centered ellipse at Z = 0, with a scaled lid at Z = h.
function ringDistance(rx, ry, h, top) {
  const radii = [rx, ry];
  const shortest = Math.min(rx, ry);
  return (x, y, z) => {
    const level = (x / rx) ** 2 + (y / ry) ** 2;
    const base = level <= 1 ? Math.abs(z) : Infinity;
    const lid = level <= top * top ? Math.abs(h - z) : Infinity;
    const cap = Math.min(base, lid);
    if (cap < 1e-12) return cap;
    const scale = 1 + (top - 1) * z / h;
    if (Math.abs(level - scale * scale) < 1e-14) return 0;
    const side = top === 1 ? ellipsoidDistance([x, y], radii, shortest) : coneSideDistance(x, y, z, rx, ry, top, h);
    return Math.min(cap, side);
  };
}

function fitRoundRings(s, base, lid, apex, axes, z0, h, tol) {
  if (base.length < 12 || (lid && lid.length < 12)) return null;
  const [u, v] = axes;
  const project = p => [dot(u, p), dot(v, p)];
  const fitted = ellipse(base.map(project));
  if (!fitted) return null;
  const { center, rx, ry, angle } = fitted;
  const origin = framePoint(axes, ...center, z0);
  const frame = rotationInPlane(axes, angle);
  if (!matchesRing(base, frame, origin, rx, ry, 1, tol)) return null;
  let top = 0;
  if (lid) {
    const cap = ellipse(lid.map(project));
    if (!cap || Math.hypot(cap.center[0] - center[0], cap.center[1] - center[1]) > tol) return null;
    top = Math.sqrt(cap.rx * cap.ry / (rx * ry));
    if (round(top) === 1 && Math.abs(1 - top) * Math.max(rx, ry) <= tol) top = 1;
    if (top > 1 || top < 0.005) return null;
    if (top === 1 && lid.length !== base.length) return null;
    if (!matchesRing(lid, frame, origin, rx, ry, top, tol)) return null;
  } else {
    if (!apex) return null;
    const tip = sub(apex, origin);
    if (Math.hypot(dot(frame[0], tip), dot(frame[1], tip)) > tol) return null;
  }

  // Compare against the faceted ideal. Even a perfect 12-gon loses over 4% of
  // the area of a smooth circle, before any mesh error is present.
  const area = n => n * rx * ry * Math.sin(TAU / n) / 2;
  const a = area(base.length);
  const b = lid ? area(lid.length) * top * top : 0;
  if (!matchesVolume(s, h * (a + Math.sqrt(a * b) + b) / 3, 0.03)) return null;
  const n = Math.min(base.length, lid?.length ?? base.length);
  const sagitta = Math.max(rx, ry) * (1 - Math.cos(Math.PI / n));
  const err = surfaceError(s, localDistance(frame, origin, ringDistance(rx, ry, h, top)), tol + sagitta);
  if (err > tol + sagitta) return null;
  const p = { w: 2 * rx, d: 2 * ry, h };
  if (top === 1) return result(s, "cylinder", frame, origin, { ...p, r: 0, c: 0 }, err);
  return result(s, "cone", frame, origin, { ...p, top }, err);
}

function ringFrames(s, groups, pca, tol, best) {
  for (const z of axesForZ(groups, pca)) {
    if (!groups.some(n => Math.abs(dot(n, z)) >= PLANE_COS)) continue;
    const levels = s.points.map(p => dot(p, z));
    const [lo, hi] = extent(s.corners, z);
    const h = hi - lo;
    if (!(h > 0)) continue;
    const planeTol = Math.min(tol, h / 10);
    const [low, high] = capLoops(s, z, levels, lo, hi, planeTol);
    if (!low && !high) continue;
    const x = axesForX(z, [], WORLD)[0];
    const axes = [x, cross(z, x), z];
    if (low && high) best = prefer(best, fitPrism(s, low, high, axes, lo, h, tol));
    const tipTol = Math.min(planeTol, h * 1e-9);
    if (low) best = prefer(best, fitRoundRings(s, low, high, high ? null : apexAt(s, levels, hi, tipTol), axes, lo, h, tol));
    if (high) {
      const flipped = [x, mul(axes[1], -1), mul(z, -1)];
      best = prefer(best, fitRoundRings(s, high, low, low ? null : apexAt(s, levels, lo, tipTol), flipped, -hi, h, tol));
    }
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

function ellipsoidSurface(s, { axes, radii, center }, tol, exactCorners = false) {
  const [rx, ry, rz] = radii;
  if (!matchesVolume(s, 4 * Math.PI * rx * ry * rz / 3, 0.04)) return null;
  const shortest = Math.min(...radii);
  const tolerance = Math.max(tol, 1.5 * s.longestEdge2 / (8 * shortest));
  const distance = localDistance(axes, center, (x, y, z) => ellipsoidDistance([x, y, z], radii, shortest));
  // Only use analytic extrema when the sampled corners actually define a quadric.
  if (exactCorners && s.corners.some(p => distance(p) > Math.max(WELD, Math.min(tol, 0.005)))) return null;
  const err = surfaceError(s, distance, tolerance);
  if (err > tolerance) return null;
  const origin = center.map((v, i) => v - rz * axes[2][i]);
  return result(s, "sphere", axes, origin, { w: 2 * rx, d: 2 * ry, h: 2 * rz }, err);
}

// Sphere/ellipsoid: PCA axes and extents, with the origin at the bottom center.
function fitSphere(s, pca, tol) {
  const initial = ellipsoidExtents(s, pca);
  if (!matchesVolume(s, 4 * Math.PI * initial.radii.reduce((a, b) => a * b) / 3, 0.15)) return null;
  // UV and geodesic meshes can miss an axial extremum. Recover it from the
  // sampled surface when those corners agree on the same analytic ellipsoid.
  const refined = refineEllipsoid(s, initial);
  const fit = refined && ellipsoidSurface(s, refined, tol, true);
  return fit || ellipsoidSurface(s, initial, tol);
}

/** Fit one supported primitive to a closed triangle shell, in the mesh's frame. */
export function fitShape({ vertices, triangles } = {}, { tol } = {}) {
  const s = shell(vertices, triangles);
  if (!s) return null;
  const largest = Math.max(...WORLD.map(a => {
    const [lo, hi] = extent(s.corners, a);
    return hi - lo;
  }));
  const tolerance = tol ?? Math.max(0.05, 1e-4 * largest);
  if (!Number.isFinite(tolerance) || tolerance < 0) return null;
  // Allow for roundoff in exact coplanar meshes even when the caller sets tol = 0.
  const epsilon = Math.max(tolerance, largest * 1e-12);
  const groups = planarClusters(s, epsilon);
  // Axis permutations of the same flat solid can differ by Float32 roundoff.
  // Keep the first such frame, ordered by alignment to the mesh axes.
  const precision = Math.min(epsilon, WELD, largest * 2e-7);
  let best = fitFlat(s, groups, [], epsilon, precision, null);
  if (best?.err <= precision) return best;
  const pca = surfacePca(s);
  best = fitFlat(s, groups, pca, epsilon, precision, best);
  if (best?.err <= precision) return best;
  best = ringFrames(s, groups, pca, epsilon, best);
  if (best?.err <= 1e-9) return best;
  return prefer(best, fitSphere(s, pca, epsilon));
}
