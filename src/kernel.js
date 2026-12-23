// jumpstart-3d: checked STEP transfer and scoped build stages.
import { readStepShape, beginStepBuild, stepStage, denseStep } from "./stepload.js";
// Geometry kernel: turns the document's node trees into OpenCascade solids
// and meshes. Runs inside a Web Worker in the app, and directly in Node for tests.
import * as R from "replicad";
import { simplifiedResult, exportShapeSTEPBytes } from "replicad/shape-functions"; // jumpstart-3d: the round-face-safe merge after a boolean (exported for the STEP import); STEP as bytes (the Safari single file)
import { fontBytes, registerFont, dropFont } from "./fonts.js"; // jumpstart-3d: dropFont
import { capHeight } from "./textgeo.js"; // jumpstart-3d
import { facePatCells } from "./facepat.js";
import { isNearEmpty } from "./pieces.js"; // jumpstart-3d: films left by a cut
import { fillOpenings, analyseOpenings, chooseOpenings } from "./fillopen.js"; // jumpstart-3d: fill openings
import { shellField, isoSurface } from "./sdfshell.js";
import { initMeshBool, directMeshBody, meshBody, meshBrep, engineOf, qualityKey, setMeshQuality, meshQuality, clearMeshCache, setMeshBoolEnabled, meshBoolReason, retryMissingMeshOperands } from "./meshbool.js"; // jumpstart-3d: joins and cuts with an imported mesh run on Manifold
import { fullMeshAssets, MISSING_IMPORTED_ASSET } from "./fullmesh.js"; // jumpstart-3d: full-detail geometry stays indexed
import { projectViews, countFaces, FACE_LIMIT } from "./drawingprojection.js"; // jumpstart-3d: body drawing
import { bottomCentreOffset } from "./bodyplacement.js"; // jumpstart-3d: Replace
import { bendMesh, checkBendStep } from "./bendmath.js"; // jumpstart-3d: checkBendStep, a saved step is checked first
import { honeyCells, convexFromPlanes } from "./honeycomb.js";

let OC = null;
// jumpstart-3d: a step our dialogs made from build 45 on (g: 90 on the step or node). Only such a step takes the new way of making a shell, a thread, a cut's
// crumbs, a whole-body offset or raised text; a step without it (an older design, a file of the JumpStart original) keeps the shape it was saved with
const isNew = (m) => !!m && m.g === 90;
let featClock = null; // jumpstart-3d: perf panel feature timings for the current body
// a face normal as a unit vector (replicad's isn't normalized on curved faces)
const unitT = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
// module: the engine already compiled (shared by the first engine, so the next start quicker)
export async function initKernel(opencascade, wasmBinary, module = null) {
  const opts = { locateFile: (f) => f };
  let failed = null;
  const fail = new Promise((_, rej) => { failed = rej; });
  // (the engine's memory is kept, so it can say how much it holds)
  const keep = (inst) => { for (const v of Object.values(inst.exports || {})) if (v instanceof WebAssembly.Memory) wasmMem = v; return inst; };
  if (module) opts.instantiateWasm = (imports, done) => { WebAssembly.instantiate(module, imports).then((inst) => done(keep(inst), module), failed); return {}; };
  else if (typeof WebAssembly !== "undefined" && wasmBinary) opts.instantiateWasm = (imports, done) => { WebAssembly.instantiate(wasmBinary, imports).then((r) => done(keep(r.instance), r.module), failed); return {}; };
  else opts.wasmBinary = wasmBinary;
  OC = await (opts.instantiateWasm ? Promise.race([opencascade(opts), fail]) : opencascade(opts));
  R.setOC(OC);
  for (const name of ["sans", "serif", "mono"]) await R.loadFont(fontBytes(name), name, true);
}

// how much memory this engine holds, in MB
let wasmMem = null;
export function engineMemMB() { try { const n = wasmMem ? wasmMem.buffer.byteLength : OC && (OC.HEAPU8 || OC.HEAP8) ? (OC.HEAPU8 || OC.HEAP8).length : 0; return Math.round(n / 1048576); } catch (e) { return 0; } }

// ---------------------------------------------------------------- cache
const cache = new Map(); // key -> Shape (owned by cache)
const cacheNotes = new Map(); // key -> notes raised while that shape was built
const CACHE_MAX = 80;
function cacheGet(key) {
  const s = cache.get(key);
  if (!s) return null;
  cache.delete(key);
  cache.set(key, s); // LRU bump
  return s.clone();
}
function cachePut(key, shape) {
  if (cache.has(key)) return;
  cache.set(key, shape.clone());
  while (cache.size > CACHE_MAX) cacheDrop(cache.keys().next().value);
}
function cacheDrop(key) {
  const shape = cache.get(key);
  cache.delete(key);
  cacheNotes.delete(key);
  try { shape?.delete(); } catch (e) {}
}
export function clearCache() {
  for (const s of cache.values()) try { s.delete(); } catch (e) {}
  cache.clear();
  clearMeshCache(); // jumpstart-3d: Manifold results
  cacheNotes.clear();
  try { for (const h of storageMemo.values()) h.parts.forEach((q) => { try { q.shape.delete(); } catch (e) {} }); storageMemo.clear(); } catch (e) {} // jumpstart-3d: Storage from Shape's pieces too
  try { for (const h of puzzleMemo.values()) h.shapes.forEach((sh) => { try { sh.delete(); } catch (e) {} }); puzzleMemo.clear(); } catch (e) {}
}

// ---------------------------------------------------------------- helpers
const EPS = 1e-7;
function transformShape(shape, m) {
  // m: column-major 4x4 (three.js Matrix4.elements)
  if (!m) return shape;
  const isId = m.every((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) < 1e-12);
  if (isId) return shape;
  const trsf = new OC.gp_Trsf();
  trsf.SetValues(m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14]);
  const op = new OC.BRepBuilderAPI_Transform(shape.wrapped, trsf, true, false);
  const out = R.cast(op.Shape());
  op.delete(); trsf.delete(); shape.delete();
  return out;
}

function polyDrawing(pts) {
  let pen = R.draw(pts[0]);
  for (let i = 1; i < pts.length; i++) pen = pen.lineTo(pts[i]);
  return pen.close();
}
function ellipseDrawing(rx, ry) {
  if (Math.abs(rx - ry) < 1e-9) return R.drawCircle(rx);
  return rx >= ry ? R.drawEllipse(rx, ry) : R.drawEllipse(ry, rx).rotate(90, [0, 0]);
}
function ngon(n, rx, ry, rot = 0) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    pts.push([Math.cos(a) * rx, Math.sin(a) * ry]);
  }
  return pts;
}
const clampPos = (v, min = 0.01) => (v > min ? v : min);
// map 2D points so they exactly fill a w x d box centred on the origin
function fitMap(pts, w, d) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const sx = w / (x1 - x0 || 1), sy = d / (y1 - y0 || 1), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return ([x, y]) => [(x - cx) * sx, (y - cy) * sy];
}
const fitPts = (pts, w, d) => pts.map(fitMap(pts, w, d));

function roundOff(shape, p) {
  // Tinkercad-style "Radius" / "Bevel" on a primitive: applied to every edge.
  // Clamped below half the smallest dimension: OpenCascade can hang otherwise.
  const lim = Math.min(clampPos(p.w), clampPos(p.d), clampPos(p.h)) / 2 * 0.96;
  p = { ...p, r: Math.min(p.r || 0, lim), c: Math.min(p.c || 0, lim) };
  // rounded upright corners only (bins, trays, plates)
  const rv = Math.min(p.rv || 0, Math.min(clampPos(p.w), clampPos(p.d)) / 2 * 0.96);
  if (rv > 0) {
    try { const s = shape.fillet(rv, (e) => e.inDirection("Z")); shape.delete(); shape = s; } catch (e) { throw new Error("Corner radius is too large for this shape"); }
  }
  if (p.r > 0) {
    try { const s = shape.fillet(p.r); shape.delete(); return s; } catch (e) { throw new Error("Radius is too large for this shape"); }
  }
  if (p.c > 0) {
    try { const s = shape.chamfer(p.c); shape.delete(); return s; } catch (e) { throw new Error("Bevel is too large for this shape"); }
  }
  return shape;
}

// ---------------------------------------------------------------- primitives
// Local frame: centered on X/Y, resting on Z = 0, Z up.
// jumpstart-3d: half an ellipsoid as one B-spline face: a unit half-sphere around axis n with its control points
// stretched by (rx, ry, rz) and moved to c (exact: a stretch moves a B-spline's control points and nothing else)
function halfEllipsoid(rx, ry, rz, c, n) {
  const o = new OC.gp_Pnt(0, 0, 0), dn = new OC.gp_Dir(n[0], n[1], n[2]), dx = new OC.gp_Dir(n[2] ? 1 : 0, n[2] ? 0 : 1, 0);
  const ax = new OC.gp_Ax3(o, dn, dx), sph = new OC.Geom_SphericalSurface(ax, 1);
  const bs = OC.GeomConvert.SurfaceToBSplineSurface(sph);
  let mk;
  try {
    for (let u = 1; u <= bs.NbUPoles(); u++) for (let v = 1; v <= bs.NbVPoles(); v++) {
      const p = bs.Pole(u, v), q = new OC.gp_Pnt(p.X() * rx + c[0], p.Y() * ry + c[1], p.Z() * rz + c[2]);
      bs.SetPole(u, v, q);
      p.delete(); q.delete();
    }
    mk = new OC.BRepBuilderAPI_MakeShell(bs, 0, 2 * Math.PI, 0, Math.PI / 2, true);
    return mk.Shell();
  } finally { if (mk) mk.delete(); bs.delete(); sph.delete(); ax.delete(); o.delete(); dn.delete(); dx.delete(); }
}
// jumpstart-3d: faces and shells that meet edge to edge, sewn into one solid. The caller deletes the parts.
function sewnSolid(parts) {
  const sew = new OC.BRepBuilderAPI_Sewing(1e-6, true, true, true, false);
  let sewed, ex, cur, shell, fix;
  try {
    for (const p of parts) sew.Add(p);
    const pr = new OC.Message_ProgressRange();
    sew.Perform(pr); pr.delete();
    if (sew.NbFreeEdges() > 0) throw new Error("This shape couldn't be built with these sizes");
    sewed = sew.SewedShape();
    ex = new OC.TopExp_Explorer(sewed, OC.TopAbs_ShapeEnum.TopAbs_SHELL, OC.TopAbs_ShapeEnum.TopAbs_SHAPE);
    if (!ex.More()) throw new Error("This shape couldn't be built with these sizes");
    cur = ex.Current();
    shell = OC.TopoDS.Shell(cur);
    fix = new OC.ShapeFix_Solid();
    let s = R.cast(fix.SolidFromShell(shell));
    if (safeVolume(s) < 0) { const r = R.cast(s.wrapped.Reversed()); s.delete(); s = r; }
    return s;
  } finally {
    for (const x of [fix, shell, cur, ex, sewed, sew]) try { x && x.delete(); } catch (e) {}
  }
}
function buildPrim(kind, p) {
  const w = clampPos(p.w), d = clampPos(p.d), h = clampPos(p.h);
  switch (kind) {
    case "box": {
      return roundOff(R.makeBaseBox(w, d, h), p);
    }
    case "cylinder": {
      // round ones are true cylinders (one smooth side face), oval ones are extruded ellipses
      const s = Math.abs(w - d) < 1e-9 ? R.makeCylinder(w / 2, h, [0, 0, 0], [0, 0, 1]) : ellipseDrawing(w / 2, d / 2).sketchOnPlane("XY").extrude(h);
      return roundOff(s, p);
    }
    case "tube": {
      const t = Math.min(clampPos(p.wall ?? 2), Math.min(w, d) / 2 - 0.01);
      const outer = ellipseDrawing(w / 2, d / 2);
      const inner = ellipseDrawing(w / 2 - t, d / 2 - t);
      return outer.cut(inner).sketchOnPlane("XY").extrude(h);
    }
    case "cone": {
      const top = Math.max(0, Math.min(1, p.top ?? 0));
      const base = ellipseDrawing(w / 2, d / 2).sketchOnPlane("XY");
      if (top < 0.005) return base.loftWith([], { endPoint: [0, 0, h], ruled: true });
      const lid = ellipseDrawing((w / 2) * top, (d / 2) * top).sketchOnPlane("XY", h);
      return base.loftWith(lid, { ruled: true });
    }
    case "pyramid": {
      const n = Math.max(3, Math.round(p.sides ?? 4));
      const rot = n === 4 ? Math.PI / 4 : Math.PI / 2;
      const k = n === 4 ? Math.SQRT1_2 : 1;
      const pts = ngon(n, (w / 2) / k, (d / 2) / k, rot);
      if (n === 4) for (const q of pts) { q[0] = Math.sign(q[0]) * w / 2; q[1] = Math.sign(q[1]) * d / 2; }
      return polyDrawing(pts).sketchOnPlane("XY").loftWith([], { endPoint: [0, 0, h], ruled: true });
    }
    case "prism": {
      const n = Math.max(3, Math.round(p.sides ?? 6));
      const s = polyDrawing(ngon(n, w / 2, d / 2, Math.PI / 2)).sketchOnPlane("XY").extrude(h);
      return roundOff(s, p);
    }
    case "wedge": {
      // Ramp: right triangle in XZ, extruded along Y.
      const s = polyDrawing([[-w / 2, 0], [w / 2, 0], [-w / 2, h]])
        .sketchOnPlane(new R.Plane([0, d / 2, 0], [1, 0, 0], [0, -1, 0]))
        .extrude(d);
      return roundOff(s, p);
    }
    case "sphere": {
      if (Math.abs(w - d) < 1e-9 && Math.abs(w - h) < 1e-9) return R.makeSphere(w / 2).translate(0, 0, h / 2);
      return R.makeEllipsoid(w / 2, d / 2, h / 2).translate(0, 0, h / 2);
    }
    case "hemisphere": {
      const e = Math.abs(w - d) < 1e-9 && Math.abs(w / 2 - h) < 1e-9 ? R.makeSphere(h) : R.makeEllipsoid(w / 2, d / 2, h);
      const half = e.cutPlane("XY", 0, "positive");
      e.delete();
      return half;
    }
    case "torus": {
      const tube = Math.min(clampPos(p.tube ?? 5), w / 2 - 0.01);
      const R0 = w / 2 - tube / 2;
      const ring = R.drawCircle(tube / 2).translate(R0, 0)
        .sketchOnPlane(new R.Plane([0, 0, tube / 2], [1, 0, 0], [0, -1, 0]))
        .revolve([0, 0, 1], { origin: [0, 0, 0] });
      return ring;
    }
    case "text": {
      // Tinkercad-style 3D text, centred on the origin
      const curve = Math.max(-350, Math.min(350, +p.curve || 0));
      if (Math.abs(curve) > 0.5) {
        // text bent along an arc: each letter turns to follow the curve
        const gl = glyphDrawings({ str: p.text, size: p.size, font: p.font });
        const span = Math.max(1e-3, gl[gl.length - 1].u - gl[0].u + (p.size || 10) * 0.7);
        const sgn = Math.sign(curve), R0 = span / ((Math.abs(curve) * Math.PI) / 180);
        const parts = gl.map((g) => {
          const th = g.u / R0;
          const x = R0 * Math.sin(th), y = sgn * (R0 * Math.cos(th) - R0);
          return g.d.rotate((-sgn * th * 180) / Math.PI, [0, 0]).translate(x, y).sketchOnPlane("XY").extrude(clampPos(p.h || 5));
        });
        let out = parts[0];
        for (let i = 1; i < parts.length; i++) { const f = out.fuse(parts[i]); out.delete(); parts[i].delete(); out = f; }
        const bb = out.boundingBox.center;
        return out.translate(-bb[0], -bb[1], 0);
      }
      let d = textDrawing({ str: p.text, size: p.size, font: p.font });
      const c = d.boundingBox.center;
      d = d.translate(-c[0], -c[1]);
      return d.sketchOnPlane("XY").extrude(clampPos(p.h || 5));
    }
    case "star": {
      const n = Math.max(3, Math.min(24, Math.round(p.points ?? 5)));
      const k = Math.max(0.1, Math.min(0.95, p.inner ?? 0.5));
      const pts = [];
      for (let i = 0; i < 2 * n; i++) {
        const a = Math.PI / 2 + (i * Math.PI) / n, r = i % 2 ? k : 1;
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      return polyDrawing(fitPts(pts, w, d)).sketchOnPlane("XY").extrude(h);
    }
    case "heart": {
      // four cubic curves, fitted exactly to the w x d box
      const segs = [
        [[0, -1], [0.35, -0.55], [1, -0.25], [1, 0.3]],
        [[1, 0.3], [1, 0.95], [0.1, 1.05], [0, 0.6]],
        [[0, 0.6], [-0.1, 1.05], [-1, 0.95], [-1, 0.3]],
        [[-1, 0.3], [-1, -0.25], [-0.35, -0.55], [0, -1]],
      ];
      const bez = (q, t) => { const u = 1 - t; return [0, 1].map((i) => u * u * u * q[0][i] + 3 * u * u * t * q[1][i] + 3 * u * t * t * q[2][i] + t * t * t * q[3][i]); };
      const all = [];
      for (const q of segs) for (let i = 0; i <= 64; i++) all.push(bez(q, i / 64));
      const map = fitMap(all, w, d);
      let pen = R.draw(map(segs[0][0]));
      for (const q of segs) pen = pen.cubicBezierCurveTo(map(q[3]), map(q[1]), map(q[2]));
      return pen.close().sketchOnPlane("XY").extrude(h);
    }
    case "roof": {
      // gable roof: a triangle across X, run along Y
      return polyDrawing([[-w / 2, 0], [w / 2, 0], [0, h]])
        .sketchOnPlane(new R.Plane([0, d / 2, 0], [1, 0, 0], [0, -1, 0]))
        .extrude(d);
    }
    case "roundroof": {
      // half of an oval cylinder lying along Y
      const pen = R.draw([w / 2, 0]).lineTo([-w / 2, 0]);
      const half = Math.abs(w / 2 - h) < 1e-9 ? pen.threePointsArcTo([w / 2, 0], [0, h]) : pen.ellipseTo([w / 2, 0], w / 2, h, 0, false, false);
      return half.close()
        .sketchOnPlane(new R.Plane([0, d / 2, 0], [1, 0, 0], [0, -1, 0]))
        .extrude(d);
    }
    case "paraboloid": {
      if (Math.abs(w - d) < 1e-9) {
        // a parabola is exactly one quadratic curve; spin it about Z
        return R.draw([0, 0]).lineTo([w / 2, 0]).quadraticBezierCurveTo([0, h], [w / 4, h]).close()
          .sketchOnPlane("XZ").revolve([0, 0, 1], { origin: [0, 0, 0] });
      }
      const fr = [0.8, 0.6, 0.4, 0.2];
      const base = ellipseDrawing(w / 2, d / 2).sketchOnPlane("XY");
      const lids = fr.map((f) => ellipseDrawing((w / 2) * f, (d / 2) * f).sketchOnPlane("XY", h * (1 - f * f)));
      return base.loftWith(lids, { endPoint: [0, 0, h], ruled: false });
    }
    case "gem": {
      // icosahedron stretched to the box
      const g = (1 + Math.sqrt(5)) / 2;
      const V = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]];
      const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
      const P = V.map(([x, y, z]) => [(x / g) * (w / 2), (y / g) * (d / 2), ((z / g) + 1) * (h / 2)]);
      return R.makeSolid(F.map((f) => R.makePolygon(f.map((i) => P[i]))));
    }
    case "capsule": {
      // a pill lying along X: length w, section d x h, rounded ends, resting on Z = 0
      const ry = d / 2, rz = h / 2, cx = Math.min(ry, rz, w / 2);
      const L = Math.max(0, w - 2 * cx);
      if (Math.abs(ry - rz) < 1e-6 && cx >= ry - 1e-6) {
        // round section: analytic cylinder + spheres (fast booleans)
        const r = ry;
        let out = R.makeSphere(r).translate(-L / 2, 0, rz);
        const add = (b) => { const f = out.fuse(b); out.delete(); b.delete(); out = f; };
        if (L > 1e-6) add(R.makeCylinder(r, L, [-L / 2, 0, rz], [1, 0, 0]));
        add(R.makeSphere(r).translate(L / 2, 0, rz));
        return out.simplify ? out.simplify() : out;
      }
      // jumpstart-3d: two half-ellipsoid ends sewn to the oval side (fusing whole ellipsoids took 10 to 25 s, and a flat capsule came out wrong)
      const ends = [halfEllipsoid(cx, ry, rz, [L / 2, 0, rz], [1, 0, 0]), halfEllipsoid(cx, ry, rz, [-L / 2, 0, rz], [-1, 0, 0])];
      let side = null, faces = [];
      try {
        if (L > 1e-6) {
          side = ellipseDrawing(ry, rz).sketchOnPlane(new R.Plane([-L / 2, 0, rz], [0, 1, 0], [1, 0, 0])).extrude(L);
          faces = side.faces;
        }
        return sewnSolid([...ends, ...faces.filter((f) => f.geomType !== "PLANE").map((f) => f.wrapped)]);
      } finally { ends.forEach((x) => x.delete()); faces.forEach((f) => f.delete()); if (side) side.delete(); }
    }
    case "arrow": {
      // a flat arrow pointing +X, fitted to w x d, h thick
      const head = Math.min(w * 0.45, d * 1.1), shaft = d * 0.42;
      const pts = [[-w / 2, -shaft / 2], [w / 2 - head, -shaft / 2], [w / 2 - head, -d / 2], [w / 2, 0], [w / 2 - head, d / 2], [w / 2 - head, shaft / 2], [-w / 2, shaft / 2]];
      return polyDrawing(pts).sketchOnPlane("XY").extrude(h);
    }
    case "spring": {
      const wire = Math.max(0.2, Math.min(p.wire ?? 2, Math.min(w, d) / 2 - 0.05));
      const r = Math.min(w, d) / 2 - wire / 2;
      const z0 = wire / 2, len = Math.max(0.01, h - wire);
      // never let the coils touch: a short spring gets fewer turns
      const turns = Math.max(0.25, Math.min(p.turns ?? 5, len / (wire * 1.05)));
      const pitch = len / turns;
      const helix = helixWire(pitch, len, r, [0, 0, z0], [0, 0, 1], false);
      const sp = helix.startPoint.toTuple();
      const rad = [sp[0], sp[1], 0], rl = Math.hypot(...rad) || 1;
      const tan0 = [-rad[1] / rl * 2 * Math.PI * r, rad[0] / rl * 2 * Math.PI * r, pitch], tl = Math.hypot(...tan0);
      const tan = tan0.map((v) => v / tl);
      const sk = R.drawCircle(wire / 2).sketchOnPlane(new R.Plane(sp, [rad[0] / rl, rad[1] / rl, 0], tan));
      const prof = sk.wire.clone();
      sk.delete();
      try { return R.genericSweep(prof, helix, { frenet: true }, false); }
      catch (e) { throw new Error("The spring couldn't be built with these sizes"); }
      finally { prof.delete(); helix.delete(); }
    }
    default:
      throw new Error("Unknown shape: " + kind);
  }
}

// ---------------------------------------------------------------- text
// Letters from a font's outlines. Fonts draw letters in different ways: most as outlines with
// holes, but fonts made from variable fonts (Montserrat, Nunito, Oswald…) build a letter from
// pieces that overlap, and script fonts (Pacifico, Lobster…) join letters by overlapping them.
// The old way (replicad's text) took every outline as a separate shape and only sorted out
// holes, so overlapping pieces came out wrong or went missing. Here each letter's outlines are
// cleaned up (closed, no zero-length pieces), and when they cross each other they're combined
// the way the font means them (filled where the outlines wind round, the "nonzero" rule):
// biggest first, added when they run the same way as the letter's outside, cut out otherwise.
// Letters that overlap each other are joined.
function fontContours(commands) {
  const out = [];
  let segs = null, start = null, last = null;
  const budget = { left: 3e7 }; // jumpstart-3d: segment pairs one letter may compare (a font from a file can hold any outline)
  const P = (x, y) => [x, -y];
  const finish = () => {
    if (segs && segs.length) {
      // closed exactly on its start
      const e = segs[segs.length - 1];
      if (samePt(e.p, start)) e.p = start; else segs.push({ t: "L", p: start });
      // a outline that crosses itself (fonts made from variable fonts do: the two strokes of
      // an x traced as one line) is split into simple loops where it crosses
      start = trimSpurs(start, segs); // jumpstart-3d
      for (const c of splitSelf(start, segs, 0, budget)) { const k = makeContour(c.start, c.segs); if (k) out.push(k); }
    }
    segs = null;
  };
  for (const c of commands) {
    if (c.type === "M") { finish(); start = last = P(c.x, c.y); segs = []; continue; }
    if (c.type === "Z") { finish(); continue; }
    if (!segs) { start = last = P(c.x, c.y); segs = []; continue; }
    const p = P(c.x, c.y);
    if (samePt(p, last) && c.type === "L") continue;
    if (c.type === "L") segs.push({ t: "L", p });
    else if (c.type === "Q") { const c1 = P(c.x1, c.y1); segs.push(samePt(c1, last) || samePt(c1, p) ? { t: "L", p } : { t: "Q", p, c1 }); }
    else if (c.type === "C") segs.push({ t: "C", p, c1: P(c.x1, c.y1), c2: P(c.x2, c.y2) });
    if (samePt(p, last)) { segs.pop(); continue; } // a curve that goes nowhere
    last = p;
  }
  finish();
  return tidyLoops(out); // jumpstart-3d
}
// jumpstart-3d: two curves next to each other can cross just beside the corner they share (Rubik Bubbles' x), which leaves a hair-thin loop there and a solid
// that isn't closed. The loop is cut off: both curves are ended where they cross. Only a loop under a tenth of the outline's size.
// segs is changed in place; returns the outline's start, which moves when the loop is at the corner where it closes
function trimSpurs(start, segs) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const g of segs) { x0 = Math.min(x0, g.p[0]); y0 = Math.min(y0, g.p[1]); x1 = Math.max(x1, g.p[0]); y1 = Math.max(y1, g.p[1]); }
  const small = Math.max(x1 - x0, y1 - y0) / 10, N = 24;
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  // the part of a curve before t (end), or after it
  const part = (q, g, t, X, end) => {
    if (g.t === "L") return end ? { t: "L", p: X } : g;
    if (g.t === "Q") return end ? { t: "Q", p: X, c1: mix(q, g.c1, t) } : { t: "Q", p: g.p, c1: mix(g.c1, g.p, t) };
    const a = mix(q, g.c1, t), b = mix(g.c1, g.c2, t), c = mix(g.c2, g.p, t);
    return end ? { t: "C", p: X, c1: a, c2: mix(a, b, t) } : { t: "C", p: g.p, c1: mix(b, c, t), c2: c };
  };
  const at = (a, c, t) => { const m = mix(a, c.t === "L" ? c.p : c.c1, t); return c.t === "L" ? m : c.t === "Q" ? mix(m, mix(c.c1, c.p, t), t) : mix(mix(m, mix(c.c1, c.c2, t), t), mix(mix(c.c1, c.c2, t), mix(c.c2, c.p, t), t), t); };
  // points along a curve, closer and closer together toward the shared corner (the loops start within a hundredth of the curve)
  const near = [...Array(N + 1)].map((_, i) => (i / N) ** 2), far = near.map((u) => 1 - u).reverse();
  for (let k = 0; k < segs.length && segs.length > 2; k++) {
    const next = (k + 1) % segs.length, g = segs[k], h = segs[next], q = k ? segs[k - 1].p : start;
    if (g.t === "L" && h.t === "L") continue;
    const A = far.map((u) => at(q, g, u)), B = near.map((u) => at(g.p, h, u));
    let hit = null;
    // (from the shared corner outwards; the loop's far side is the last crossing)
    for (let i = A.length - 2; i >= 0 && Math.hypot(A[i + 1][0] - g.p[0], A[i + 1][1] - g.p[1]) < small; i--)
      for (let j = 0; j < B.length - 1 && Math.hypot(B[j][0] - g.p[0], B[j][1] - g.p[1]) < small; j++) {
        const X = segCross(A[i], A[i + 1], B[j], B[j + 1]);
        if (X) hit = { X, s: (far[i] + far[i + 1]) / 2, t: (near[j] + near[j + 1]) / 2 };
      }
    if (!hit) continue;
    // the exact crossing (Newton's method; the points above lie on short straight pieces)
    let { s, t } = hit;
    for (let it = 0; it < 6; it++) {
      const e = 1e-6, P = at(q, g, s), Q = at(g.p, h, t), P1 = at(q, g, s + e), Q1 = at(g.p, h, t + e);
      const a = (P1[0] - P[0]) / e, b = -(Q1[0] - Q[0]) / e, c = (P1[1] - P[1]) / e, d = -(Q1[1] - Q[1]) / e, det = a * d - b * c, x = Q[0] - P[0], y = Q[1] - P[1];
      if (Math.abs(det) < 1e-12) break;
      s += (x * d - b * y) / det; t += (a * y - c * x) / det;
    }
    if (Math.abs(s - hit.s) < 0.05 && Math.abs(t - hit.t) < 0.05 && s > 0 && s < 1 && t > 0 && t < 1) hit = { s, t, X: at(q, g, s) };
    segs[k] = part(q, g, hit.s, hit.X, true);
    segs[next] = part(g.p, h, hit.t, hit.X, false);
    if (!next) start = hit.X;
  }
  return start;
}
// jumpstart-3d: the outlines of one letter. A speck (under a two-thousandth of the letter) that touches another outline is dropped: the letter crossed itself
// beside a corner there, or the font was drawn with one (butcherman). A hole that touches the letter's outline, or another hole, at a corner (vt323's a, g and 4) is moved off it there by a five-hundredth of the
// letter's size: joined along a line without thickness, the solid counts as invalid and a cut with it can fail
function tidyLoops(loops) {
  if (loops.length < 2) return loops;
  const main = loops.reduce((a, b) => (Math.abs(b.area) > Math.abs(a.area) ? b : a)), gap = Math.max(main.box[2] - main.box[0], main.box[3] - main.box[1]) / 500;
  const off = (p, Q) => { let d = Infinity; for (let i = 0; i < Q.length; i++) { const u = Q[i], v = Q[(i + 1) % Q.length], x = v[0] - u[0], y = v[1] - u[1], t = Math.max(0, Math.min(1, ((p[0] - u[0]) * x + (p[1] - u[1]) * y) / (x * x + y * y || 1))); d = Math.min(d, Math.hypot(u[0] + t * x - p[0], u[1] + t * y - p[1])); } return d; };
  const touch = (a, b) => boxesMeet([a.box[0] - gap, a.box[1] - gap, a.box[2] + gap, a.box[3] + gap], b.box) && (a.poly.some((p) => off(p, b.poly) < gap / 10) || b.poly.some((p) => off(p, a.poly) < gap / 10));
  const speck = (c) => Math.abs(c.area) < Math.abs(main.area) / 2000;
  const list = loops.filter((c) => !speck(c) || !loops.some((o) => o !== c && !speck(o) && touch(c, o)));
  const spot = (p) => Math.round(p[0] * 1e5) + "," + Math.round(p[1] * 1e5), used = new Map();
  for (const c of list) for (const g of c.segs) used.set(spot(g.p), (used.get(spot(g.p)) || 0) + 1);
  return list.map((c) => {
    const mid = c.poly.reduce((a, p) => [a[0] + p[0] / c.poly.length, a[1] + p[1] / c.poly.length], [0, 0]);
    if (!list.some((o) => o.area * c.area < 0 && Math.abs(o.area) > Math.abs(c.area) && insidePoly(mid, o.poly))) return c;
    const P = c.segs.map((g) => g.p), n = P.length, side = Math.sign(c.area);
    const moved = P.map((p, i) => {
      if (used.get(spot(p)) < 2) return p;
      const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
      const a = dir(P[(i + n - 1) % n], p), b = dir(p, P[(i + 1) % n]), m = [-(a[1] + b[1]) * side, (a[0] + b[0]) * side], l = Math.hypot(...m); // square to the way the outline runs there, to the hole's inside
      return l > 1e-6 ? [p[0] + (m[0] / l) * gap, p[1] + (m[1] / l) * gap] : p;
    });
    if (moved.every((p, i) => p === P[i])) return c;
    return makeContour(moved[n - 1], c.segs.map((g, i) => ({ ...g, p: moved[i] }))) || c;
  });
}
const samePt = (a, b) => Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7;
function segPts(q, g, n = 8) {
  if (g.t === "L") return [g.p];
  const out = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push(g.t === "Q" ? [u * u * q[0] + 2 * u * t * g.c1[0] + t * t * g.p[0], u * u * q[1] + 2 * u * t * g.c1[1] + t * t * g.p[1]]
      : [u * u * u * q[0] + 3 * u * u * t * g.c1[0] + 3 * u * t * t * g.c2[0] + t * t * t * g.p[0], u * u * u * q[1] + 3 * u * u * t * g.c1[1] + 3 * u * t * t * g.c2[1] + t * t * t * g.p[1]]);
  }
  return out;
}
function makeContour(start, segs) {
  const poly = [start];
  let q = start;
  for (const g of segs) { poly.push(...segPts(q, g)); q = g.p; }
  poly.pop();
  if (poly.length < 3) return null;
  let a = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < poly.length; i++) { const u = poly[i], v = poly[(i + 1) % poly.length]; a += u[0] * v[1] - v[0] * u[1]; x0 = Math.min(x0, u[0]); y0 = Math.min(y0, u[1]); x1 = Math.max(x1, u[0]); y1 = Math.max(y1, u[1]); }
  a /= 2;
  const span = Math.max(x1 - x0, y1 - y0);
  if (!(Math.abs(a) > 1e-6 * span * span + 1e-9)) return null;
  return { start, segs, poly, area: a, box: [x0, y0, x1, y1] };
}
// where segments p-q and r-s cross (strictly inside both), or null
function segCross(p, q, r, s) {
  const d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]);
  if (Math.abs(d) < 1e-14) return null;
  const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d;
  const u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d;
  const e = 1e-9;
  if (t <= e || t >= 1 - e || u <= e || u >= 1 - e) return null;
  return [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])];
}
function splitSelf(start, segs, depth, budget) { // jumpstart-3d: budget; when it runs out the outline is used as it is
  if (depth > 24 || segs.length < 3 || !(budget.left > 0)) return [{ start, segs }];
  const from = (k) => (k === 0 ? start : segs[k - 1].p);
  // jumpstart-3d: an outline that comes back to one of its own corners (two pixels of vt323 that meet corner to corner) is two loops touching there: as one, the
  // solid is closed but the engine calls it invalid, and a cut with it can fail
  const seen = new Map(), spot = (p) => Math.round(p[0] * 1e5) + "," + Math.round(p[1] * 1e5);
  for (let k = 0; k < segs.length; k++) {
    const at = seen.get(spot(from(k)));
    if (at === undefined) { seen.set(spot(from(k)), k); continue; }
    const loop = segs.slice(at, k), rest = [...segs.slice(0, at), ...segs.slice(k)];
    return [...splitSelf(from(at), loop, depth + 1, budget), ...splitSelf(start, rest, depth + 1, budget)];
  }
  // flattened pieces per segment
  const pcs = segs.map((g, k) => { const a = from(k); return [a, ...segPts(a, g)]; });
  // jumpstart-3d: each segment's box, so only segments that come near each other are compared point by point
  const boxes = pcs.map((L) => L.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]));
  for (let i = 0; i < segs.length; i++) {
    if ((budget.left -= segs.length - i) <= 0) break;
    for (let j = i + 2; j < segs.length; j++) {
      if (!boxesMeet(boxes[i], boxes[j])) continue;
      if (i === 0 && j === segs.length - 1) continue; // neighbours across the start
      const A = pcs[i], B = pcs[j];
      let X = null;
      for (let a = 0; a < A.length - 1 && !X; a++) for (let b = 0; b < B.length - 1 && !X; b++) X = segCross(A[a], A[a + 1], B[b], B[b + 1]);
      if (!X) continue;
      // curves where it crosses become short lines, so it can be cut exactly
      if (segs[i].t !== "L" || segs[j].t !== "L") {
        const flat = [];
        segs.forEach((g, k) => { if ((k === i || k === j) && g.t !== "L") for (const p of segPts(from(k), g, 24)) flat.push({ t: "L", p }); else flat.push(g); });
        flat[flat.length - 1].p = start;
        return splitSelf(start, flat, depth + 1, budget);
      }
      const loop1 = [{ t: "L", p: segs[i].p }, ...segs.slice(i + 1, j), { t: "L", p: X }].filter((g, k, arr) => !samePt(g.p, k ? arr[k - 1].p : X));
      const loop2 = [{ t: "L", p: segs[j].p }, ...segs.slice(j + 1), ...segs.slice(0, i), { t: "L", p: X }].filter((g, k, arr) => !samePt(g.p, k ? arr[k - 1].p : X));
      const fix = (L) => { if (L.length) L[L.length - 1].p = X; return L; };
      return [...splitSelf(X, fix(loop1), depth + 1, budget), ...splitSelf(X, fix(loop2), depth + 1, budget)];
    }
  }
  return [{ start, segs }];
}
function contourBlueprint(c) {
  const sk = new R.BlueprintSketcher();
  sk.movePointerTo(c.start);
  for (const g of c.segs) {
    if (g.t === "L") sk.lineTo(g.p);
    else if (g.t === "Q") sk.quadraticBezierCurveTo(g.p, g.c1);
    else sk.cubicBezierCurveTo(g.p, g.c1, g.c2);
  }
  return sk.close();
}
const boxesMeet = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
function polysCross(A, B) {
  const n = A.length, m = B.length;
  for (let i = 0; i < n; i++) {
    const p = A[i], q = A[(i + 1) % n];
    const bx0 = Math.min(p[0], q[0]), bx1 = Math.max(p[0], q[0]), by0 = Math.min(p[1], q[1]), by1 = Math.max(p[1], q[1]);
    for (let j = 0; j < m; j++) {
      const r = B[j], s = B[(j + 1) % m];
      if (Math.max(r[0], s[0]) < bx0 || Math.min(r[0], s[0]) > bx1 || Math.max(r[1], s[1]) < by0 || Math.min(r[1], s[1]) > by1) continue;
      const d1 = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      const d2 = (q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]);
      const d3 = (s[0] - r[0]) * (p[1] - r[1]) - (s[1] - r[1]) * (p[0] - r[0]);
      const d4 = (s[0] - r[0]) * (q[1] - r[1]) - (s[1] - r[1]) * (q[0] - r[0]);
      if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return true;
    }
  }
  return false;
}
function insidePoly(pt, poly) {
  let w = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1]) + a[0]) w = !w;
  }
  return w;
}
// the shapes (Blueprint / CompoundBlueprint list) of one letter
function glyphShapes(cs) {
  if (!cs.length) return [];
  cs = cs.slice().sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
  let crossing = false;
  // outlines that cross, or overlap along shared edges (some of a piece inside another, some
  // out), need combining
  const insideCount = (a, b) => { let n = 0; for (const q of a.poly) if (insidePoly(q, b.poly)) n++; return n; };
  for (let i = 0; i < cs.length && !crossing; i++) for (let j = i + 1; j < cs.length; j++) {
    if (!boxesMeet(cs[i].box, cs[j].box)) continue;
    if (polysCross(cs[i].poly, cs[j].poly)) { crossing = true; break; }
    const nj = insideCount(cs[j], cs[i]);
    if (nj > 0 && nj < cs[j].poly.length) { crossing = true; break; }
    if (nj === 0) { const ni = insideCount(cs[i], cs[j]); if (ni > 0) { crossing = true; break; } }
  }
  let parent = null, depth = null;
  if (!crossing) {
    parent = cs.map((c, i) => { for (let j = i - 1; j >= 0; j--) if (boxesMeet(cs[j].box, c.box) && insidePoly(c.poly[0], cs[j].poly)) return j; return -1; });
    depth = cs.map(() => 0);
    for (let i = 0; i < cs.length; i++) depth[i] = parent[i] < 0 ? 0 : depth[parent[i]] + 1;
    // a hole that runs the same way as a filled outline (or a piece inside a piece): the font
    // means them filled by winding, not as holes
    const sign = Math.sign(cs[0].area);
    if (cs.some((c, i) => Math.sign(c.area) !== (depth[i] % 2 ? -sign : sign))) crossing = true;
  }
  if (!crossing) {
    // outlines and holes nest: depth decides (even = filled, odd = a hole in its parent)
    const shapes = [];
    for (let i = 0; i < cs.length; i++) {
      if (depth[i] % 2) continue;
      const holes = cs.map((c, k) => k).filter((k) => parent[k] === i && depth[k] % 2);
      const outer = contourBlueprint(cs[i]);
      shapes.push(holes.length ? new R.CompoundBlueprint([outer, ...holes.map((k) => contourBlueprint(cs[k]))]) : outer);
    }
    return shapes;
  }
  // outlines that cross: split them into the pieces they make, and keep the pieces the outlines
  // wind round (the font's own "nonzero" fill rule), as flat faces: OpenCascade's face booleans
  // are sturdy where replicad's 2D curve booleans fail on font curves
  try { const f = nonzeroFace(cs); if (f) return faceShapes(f); } catch (e) {}
  // (if that fails: add and cut, biggest first)
  const sign = Math.sign(cs[0].area);
  let f = null;
  for (const c of cs) {
    const piece = xyFace(contourBlueprint(c));
    if (Math.sign(c.area) === sign) f = f ? faceBool(f, piece, false) : piece;
    else if (f) f = faceBool(f, piece, true);
  }
  return f ? faceShapes(f) : [];
}
// jumpstart-3d: glyphShapes, checked. A letter whose outline touches itself in the middle of a line or curve (sigmar's h, wallpoet's @) makes a face the
// engine calls invalid. It is made again from short lines, with a corner wherever it touches, so splitSelf and tidyLoops can part it there
function soundShapes(cs) {
  const sound = (list) => list.length > 0 && list.every((bp) => { const f = xyFace(bp), ok = validSolid(f); f.delete(); return ok; });
  const shapes = glyphShapes(cs);
  try {
    if (sound(shapes)) return shapes;
    const rings = cs.map((c) => { const P = []; let q = c.start; for (const g of c.segs) { P.push(...segPts(q, g, 16)); q = g.p; } return P; });
    const box = cs.map((c) => c.box), tol = Math.max(...box.map((k) => Math.max(k[2] - k[0], k[3] - k[1]))) / 5000, corners = rings.flat();
    if (corners.length > 4000) return shapes;
    const loops = rings.flatMap((P) => {
      const out = [];
      P.forEach((b, i) => {
        const a = P[(i + P.length - 1) % P.length], x = b[0] - a[0], y = b[1] - a[1], l2 = x * x + y * y, on = [];
        for (const p of corners) {
          const t = ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / l2;
          if (t > 0 && t < 1 && Math.hypot(a[0] + t * x - p[0], a[1] + t * y - p[1]) < tol && !samePt(p, a) && !samePt(p, b)) on.push([t, p]);
        }
        on.sort((p, q) => p[0] - q[0]).forEach(([, p]) => { if (!out.length || !samePt(out[out.length - 1], p)) out.push(p); });
        out.push(b);
      });
      return splitSelf(out[out.length - 1], out.map((p) => ({ t: "L", p })), 0, { left: 3e6 });
    });
    const again = glyphShapes(tidyLoops(loops.map((c) => makeContour(c.start, c.segs)).filter(Boolean)));
    if (sound(again)) return again;
  } catch (e) {}
  return shapes;
}
function windingAt(p, cs) {
  let w = 0;
  for (const c of cs) {
    const P = c.poly;
    for (let a = 0; a < P.length; a++) {
      const u = P[a], v = P[(a + 1) % P.length];
      const side = (v[0] - u[0]) * (p[1] - u[1]) - (p[0] - u[0]) * (v[1] - u[1]);
      if (u[1] <= p[1]) { if (v[1] > p[1] && side > 0) w++; } else if (v[1] <= p[1] && side < 0) w--;
    }
  }
  return w;
}
function nonzeroFace(cs) {
  const faces = cs.map((c) => xyFace(contourBlueprint(c)));
  const L = new OC.NCollection_List_TopoDS_Shape();
  for (const f of faces) L.Append(f.wrapped);
  const op = new OC.BRepAlgoAPI_BuilderAlgo();
  let split = null;
  try {
    op.SetArguments(L); op.Build();
    if (op.HasErrors()) return null;
    split = R.cast(op.Shape());
  } finally { op.delete(); L.delete(); faces.forEach((f) => f.delete()); }
  let x0 = Infinity, x1 = -Infinity;
  for (const c of cs) { x0 = Math.min(x0, c.box[0]); x1 = Math.max(x1, c.box[2]); }
  const m = split.mesh({ tolerance: Math.max(1e-3, (x1 - x0) * 0.01), angularTolerance: 0.5 });
  const all = split.faces, keep = [], seen = new Set();
  all.forEach((f, i) => {
    const g = m.faceGroups[i];
    let ok = false;
    if (g && g.count >= 3 && !seen.has(f.hashCode)) {
      seen.add(f.hashCode);
      const T = m.triangles, P = m.vertices;
      // the middle of the face's biggest triangle: inside it, away from its edges
      let best = -1, ba = -1;
      for (let t = g.start; t < g.start + g.count; t += 3) {
        const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
        const ar = Math.abs((P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[c] - P[a]) * (P[b + 1] - P[a + 1]));
        if (ar > ba) { ba = ar; best = t; }
      }
      const a = T[best] * 3, b = T[best + 1] * 3, c = T[best + 2] * 3;
      const q = [(P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3];
      ok = windingAt(q, cs) !== 0;
    }
    if (ok) keep.push(f); else f.delete();
  });
  split.delete();
  if (!keep.length) return null;
  const comp = R.makeCompound(keep);
  const u = unified(comp);
  if (u) { comp.delete(); return u; }
  return comp;
}
// a flat face on the XY plane (u = x, v = y) from a blueprint or a blueprint with holes
function xyFace(bp) {
  const sk = new R.Drawing(bp).sketchOnPlane("XY");
  const f = sk.face();
  return f;
}
function faceBool(a, b, cut) {
  const op = cut ? new OC.BRepAlgoAPI_Cut() : new OC.BRepAlgoAPI_Fuse();
  const L1 = new OC.NCollection_List_TopoDS_Shape(); L1.Append(a.wrapped);
  const L2 = new OC.NCollection_List_TopoDS_Shape(); L2.Append(b.wrapped);
  try {
    op.SetArguments(L1); op.SetTools(L2); op.Build();
    if (op.HasErrors()) throw new Error("letter outlines didn't combine");
    const sh = op.Shape();
    if (sh.IsNull()) throw new Error("letter outlines didn't combine");
    const r = R.cast(sh);
    const u = unified(r);
    if (u) { r.delete(); return u; }
    return r;
  } finally { op.delete(); L1.delete(); L2.delete(); }
}
// flat faces back to blueprints: each face's outline, with its holes. Built from the edges'
// points (lines stay lines, curves become smooth cubic pieces through points along them), not
// from replicad's face-parameter curves, which misbehaved on faces made by booleans.
function faceShapes(shape) {
  const out = [];
  for (const f of shape.faces) {
    const loops = [];
    for (const w of f.wires) {
      const pieces = [];
      for (const e of w.edges) {
        let t = "";
        try { t = e.geomType; } catch (err) {}
        const k = t === "LINE" ? 1 : 8;
        const pts = [];
        for (let i = 0; i <= k; i++) { try { const v = e.pointAt(i / k); const q = v.toTuple(); pts.push([q[0], q[1]]); v.delete && v.delete(); } catch (err) {} }
        e.delete();
        if (pts.length >= 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) > 1e-7) pieces.push({ line: k === 1, pts });
      }
      w.delete();
      const loop = chainPieces(pieces);
      if (loop) loops.push(loop);
    }
    f.delete();
    if (!loops.length) continue;
    loops.sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
    const outer = loopBlueprint(loops[0]);
    const holes = loops.slice(1).map(loopBlueprint);
    out.push(holes.length ? new R.CompoundBlueprint([outer, ...holes]) : outer);
  }
  return out;
}
// edge pieces in any order and direction -> one closed loop
function chainPieces(pieces) {
  if (!pieces.length) return null;
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4;
  const left = pieces.slice(1), loop = [pieces[0]];
  let end = pieces[0].pts[pieces[0].pts.length - 1];
  while (left.length) {
    let k = left.findIndex((p) => near(p.pts[0], end));
    if (k < 0) { k = left.findIndex((p) => near(p.pts[p.pts.length - 1], end)); if (k >= 0) left[k].pts.reverse(); }
    if (k < 0) break;
    const p = left.splice(k, 1)[0];
    loop.push(p);
    end = p.pts[p.pts.length - 1];
  }
  const start = loop[0].pts[0];
  let area = 0, prev = start;
  for (const p of loop) for (const q of p.pts.slice(1)) { area += prev[0] * q[1] - q[0] * prev[1]; prev = q; }
  return { start, pieces: loop, area: area / 2 };
}
function loopBlueprint(L) {
  const sk = new R.BlueprintSketcher();
  sk.movePointerTo(L.start);
  let cur = L.start;
  L.pieces.forEach((p, n) => {
    const last = n === L.pieces.length - 1;
    const P = p.pts.slice(1);
    if (last) P[P.length - 1] = L.start;
    if (p.line) { sk.lineTo(P[P.length - 1]); cur = P[P.length - 1]; return; }
    // Catmull-Rom through the points, as cubic Béziers
    const Q = [cur, ...P];
    for (let i = 0; i < Q.length - 1; i++) {
      const p0 = Q[Math.max(0, i - 1)], p1 = Q[i], p2 = Q[i + 1], p3 = Q[Math.min(Q.length - 1, i + 2)];
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      sk.cubicBezierCurveTo(p2, c1, c2);
    }
    cur = P[P.length - 1];
  });
  return sk.close();
}
const shapeBox = (s) => { const [[a, b], [c, e]] = s.boundingBox.bounds; return [a, b, c, e]; };
function fontDrawing(font, str, fontSize) {
  try { return fontDrawingClean(font, str, fontSize); }
  catch (e) {
    if (/aren't in this font/.test(String(e && e.message))) throw e;
    console.warn("text: falling back to plain outlines", e);
    return new R.Drawing(R.organiseBlueprints(fontContours(font.getPath(str, 0, 0, fontSize).commands).map(contourBlueprint)));
  }
}
function fontDrawingClean(font, str, fontSize) {
  const glyphs = [];
  for (const path of font.getPaths(str, 0, 0, fontSize)) {
    const cs = fontContours(path.commands);
    if (cs.length) glyphs.push({ cs, shapes: soundShapes(cs), box: cs.reduce((b, c) => [Math.min(b[0], c.box[0]), Math.min(b[1], c.box[1]), Math.max(b[2], c.box[2]), Math.max(b[3], c.box[3])], [Infinity, Infinity, -Infinity, -Infinity]) });
  }
  if (!glyphs.length) throw new Error("These letters aren't in this font. Try another font.");
  // letters that overlap a letter before them (joined script, tight kerning) are joined to it
  const groups = [];
  for (const g of glyphs) {
    const hit = groups.find((gr) => gr.some((h) => boxesMeet(h.box, g.box) && g.cs.some((c) => h.cs.some((e) => boxesMeet(c.box, e.box) && (polysCross(c.poly, e.poly) || c.poly.some((q) => insidePoly(q, e.poly)) || e.poly.some((q) => insidePoly(q, c.poly)))))));
    if (hit) hit.push(g); else groups.push([g]);
  }
  const all = [];
  for (const gr of groups) {
    if (gr.length === 1) { all.push(...gr[0].shapes); continue; }
    let f = null;
    for (const g of gr) for (const sh of g.shapes) { const piece = xyFace(sh); f = f ? faceBool(f, piece, false) : piece; }
    if (f) all.push(...faceShapes(f));
  }
  if (!all.length) throw new Error("These letters aren't in this font. Try another font.");
  return new R.Drawing(all.length === 1 ? all[0] : new R.Blueprints(all));
}
// size = height of capital letters in mm; (x, y) = left end of the baseline.
function textDrawing(t) {
  const str = String(t.str || "").replace(/\s+$/, "");
  if (!str.trim()) throw new Error("Type some text first");
  const fontName = fontFor(t.font); // jumpstart-3d
  const font = R.getFont(fontName);
  const cap = capHeight(font, fontName); // jumpstart-3d
  const fontSize = clampPos(t.size || 10) * font.unitsPerEm / cap;
  let d = fontDrawing(font, str, fontSize);
  // line the solid up with the outline the sketch shows (baseline at y = 0, text running +x)
  const pb = font.getPath(str, 0, 0, fontSize).getBoundingBox();
  const [lo] = d.boundingBox.bounds;
  d = d.translate(pb.x1 - lo[0], -pb.y2 - lo[1]);
  if (t.angle) d = d.rotate(t.angle, [0, 0]);
  return d.translate(t.x || 0, t.y || 0);
}

// ---------------------------------------------------------------- sketch regions
function loopDrawing(loop) {
  if (loop.length === 1 && loop[0].t === "circle") {
    const c = loop[0];
    return R.drawCircle(c.r).translate(c.c[0], c.c[1]);
  }
  let pen = R.draw(loop[0].a);
  for (let i = 0; i < loop.length; i++) {
    const s = loop[i];
    const last = i === loop.length - 1;
    const end = last ? loop[0].a : s.b;
    if (s.t === "line") pen = last ? pen : pen.lineTo(end);
    else if (s.t === "arc") pen = pen.threePointsArcTo(end, s.m);
    else if (s.t === "bez") {
      // spline pieces: cubic Bezier spans (the last one lands exactly on the loop start)
      s.spans.forEach((b, k) => { pen = pen.cubicBezierCurveTo(k === s.spans.length - 1 ? end : b[3], b[1], b[2]); });
    }
  }
  return pen.close();
}
function regionDrawing(region) {
  if (region.text) return textDrawing(region.text);
  let dr = loopDrawing(region.outer);
  for (const h of region.holes || []) dr = dr.cut(loopDrawing(h));
  return dr;
}
function regionsDrawing(regions, stretch) {
  let dr = null;
  for (const r of regions) {
    const d = regionDrawing(r);
    dr = dr ? dr.fuse(d) : d;
  }
  if (stretch) {
    if (Math.abs(stretch[0] - 1) > 1e-12) dr = dr.stretch(stretch[0], [0, 1], [0, 0]); // affinity about the y axis = stretch along x
    if (Math.abs(stretch[1] - 1) > 1e-12) dr = dr.stretch(stretch[1], [1, 0], [0, 0]);
  }
  return dr;
}
function planeOf(pl, shift = 0) {
  const o = [pl.o[0] + pl.n[0] * shift, pl.o[1] + pl.n[1] * shift, pl.o[2] + pl.n[2] * shift];
  return new R.Plane(o, pl.x, pl.n);
}
// Extrude at an angle (v3.0.7). Taper: the sides lean in (positive) or out (negative) as the
// profile is pushed, like Fusion 360's taper angle; the sketch plane keeps the drawn size. Tilt:
// the whole extrusion leans over by an angle, toward a direction in the sketch plane, keeping its
// height (a slanted prism; the top stays the drawn shape).
function extrudeDir(node, sign) {
  const n = Vec.norm(node.plane.n), x = Vec.norm(node.plane.x), y = Vec.cross(n, x);
  const tilt = Math.max(-80, Math.min(80, node.tilt || 0)) * Math.PI / 180, dirA = (node.tiltDir || 0) * Math.PI / 180;
  const k = Math.tan(tilt);
  const u = [0, 1, 2].map((i) => x[i] * Math.cos(dirA) + y[i] * Math.sin(dirA));
  return { d: [0, 1, 2].map((i) => n[i] * sign + u[i] * k), cos: Math.cos(tilt) };
}
// the sides of a solid pushed along `pull` from the plane through `o`, leant by `deg` degrees
// (positive: narrower away from the plane). Only the sides are touched: faces square to the pull
// (the two ends) stay as they are.
function draftSides(solid, o, pull, deg) {
  const a = Math.abs(deg) * Math.PI / 180;
  if (a < 1e-9) return solid;
  const pn = Vec.norm(pull);
  const da = new OC.BRepOffsetAPI_DraftAngle(solid.wrapped);
  const P = new OC.gp_Pnt(o[0], o[1], o[2]), D = new OC.gp_Dir(pn[0], pn[1], pn[2]);
  const pln = new OC.gp_Pln(P, D);
  const faces = solid.faces;
  let added = 0, bad = false;
  try {
    for (const f of faces) {
      if (f.geomType === "PLANE") {
        const nv = f.normalAt(); const nt = nv.toTuple(); nv.delete();
        if (Math.abs(Vec.dot(Vec.norm(nt), pn)) > 1 - 1e-6) continue; // an end
      }
      // matter removed on the pull side for a positive angle: the shape narrows as it goes
      da.Add(f.wrapped, D, deg > 0 ? a : -a, pln, true);
      if (!da.AddDone()) { bad = true; break; }
      added++;
    }
    if (bad || !added) throw new Error("x");
    const pr = new OC.Message_ProgressRange();
    da.Build(pr); pr.delete();
    if (!da.IsDone()) throw new Error("x");
    const out = R.cast(da.Shape());
    if (!(safeVolume(out) > 1e-9) || !validSolid(out)) { try { out.delete(); } catch (e) {} throw new Error("x"); }
    solid.delete();
    return out;
  } finally {
    faces.forEach((f) => f.delete());
    da.delete(); pln.delete(); P.delete(); D.delete();
  }
}
// a taper the side faces can't take (splines, or so steep the shape closes up): built instead as
// a ruled loft from the drawn profile to the profile offset by the lean at the far end
function loftTaper(node, start, len, sign, deg, tiltDir) {
  const off = -Math.tan(deg * Math.PI / 180) * Math.abs(len);
  const bottom = regionsDrawing(node.regions, node.stretch);
  let top;
  try { top = regionsDrawing(node.regions, node.stretch).offset(off, { lineJoinType: "intersection" }); }
  catch (e) { throw new Error(`A ${Math.abs(deg)}° taper closes this profile up before it reaches ${Math.abs(len)} mm. Use a smaller angle or a shorter distance.`); }
  const p0 = planeOf(node.plane, start), shift = sign > 0 ? Math.abs(len) : -Math.abs(len);
  const n = Vec.norm(node.plane.n);
  const o1 = [0, 1, 2].map((i) => node.plane.o[i] + n[i] * (start + shift) + tiltDir[i] * Math.abs(len));
  const p1 = new R.Plane(o1, node.plane.x, node.plane.n);
  const sb = bottom.sketchOnPlane(p0), stp = top.sketchOnPlane(p1);
  const b = [].concat(sb.sketches || [sb]), t = [].concat(stp.sketches || [stp]);
  const fail = () => new Error(`This profile can't take a ${Math.abs(deg)}° taper. Try a smaller angle.`);
  if (b.length !== t.length) throw fail();
  let out = null;
  try {
    for (let i = 0; i < b.length; i++) {
      const piece = b[i].loftWith(t[i], { ruled: true });
      out = out ? out.fuse(piece) : piece;
    }
  } catch (e) { throw fail(); }
  if (!(safeVolume(out) > 1e-9)) throw fail();
  return out;
}
function buildExtrude(node) {
  if (!node.regions || !node.regions.length) throw new Error("Select a closed profile to extrude");
  const d1 = node.dist || 0;
  const mode = node.mode || "one";
  const taper = Math.max(-80, Math.min(80, node.taper || 0)), tilted = Math.abs(node.tilt || 0) > 1e-6;
  // start: where along the normal the profile sits; len (> 0): how far it goes; sign: which way
  const mk = (start, len, sign = 1) => {
    if (!tilted && Math.abs(taper) < 1e-6) {
      const dr = regionsDrawing(node.regions, node.stretch);
      return dr.sketchOnPlane(planeOf(node.plane, start)).extrude(len);
    }
    // an angled extrusion grows from the sketch plane outward, each way on its own
    const from = sign > 0 ? start : start + len;
    const { d, cos } = extrudeDir(node, sign);
    const along = len / cos;
    const plain = () => regionsDrawing(node.regions, node.stretch).sketchOnPlane(planeOf(node.plane, from)).extrude(along, { extrusionDirection: d });
    if (Math.abs(taper) < 1e-6) return plain();
    const nn = Vec.norm(node.plane.n), lean = [0, 1, 2].map((i) => (d[i] - nn[i] * sign));
    // leaning and tapered: the sides can't be drafted against the lean, so it is lofted
    if (tilted) return loftTaper(node, from, len, sign, taper, lean);
    const o = planeOf(node.plane, from).origin.toTuple();
    const pull = [0, 1, 2].map((i) => node.plane.n[i] * sign);
    try { return draftSides(plain(), o, pull, taper); }
    catch (e) { return loftTaper(node, from, len, sign, taper, lean); }
  };
  if (Math.abs(d1) < 1e-6 && mode !== "two") throw new Error("Distance can't be zero");
  const angled = tilted || Math.abs(taper) > 1e-6;
  if (mode === "sym") {
    if (!angled) return mk(-Math.abs(d1) / 2, Math.abs(d1));
    // both halves lean away from the sketch plane, mirror images of each other
    const h = Math.abs(d1) / 2, a = mk(0, h, 1), b = mk(-h, h, -1);
    const u = a.fuse(b); a.delete(); b.delete();
    return u;
  }
  if (mode === "two") {
    const a = mk(0, Math.abs(d1) || 0.001, 1);
    const d2 = Math.abs(node.dist2 || 0);
    if (d2 < 1e-6) return a;
    const b = mk(-d2, d2, -1);
    const u = a.fuse(b); a.delete(); b.delete();
    return u;
  }
  return d1 > 0 ? mk(0, d1, 1) : mk(d1, -d1, -1);
}
function buildRevolve(node) {
  if (!node.regions || !node.regions.length) throw new Error("Select a closed profile to revolve");
  if (!node.axis && !node.axisWorld) throw new Error("Pick an axis: a sketch line, or X, Y or Z");
  const pl = planeOf(node.plane);
  let a, dir;
  if (node.axisWorld) { a = node.axisWorld.o; dir = node.axisWorld.d; }
  else {
    const st = node.stretch || [1, 1];
    const to3 = (p) => pl.toWorldCoords([p[0] * st[0], p[1] * st[1]]).toTuple();
    a = to3(node.axis.a);
    const b = to3(node.axis.b);
    dir = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  }
  const n = node.plane.n, dl = Math.hypot(...dir) || 1;
  if (Math.abs((dir[0] * n[0] + dir[1] * n[1] + dir[2] * n[2]) / (dl * (Math.hypot(...n) || 1))) > 1e-6) throw new Error("The axis must lie along the sketch plane, not point out of it");
  // a profile that crosses the axis would turn inside out
  {
    const dn = dir.map((v) => v / dl);
    let pos = false, neg = false;
    const st = node.stretch || [1, 1];
    for (const r of node.regions) for (const s of r.outer || []) for (const q0 of [s.a, s.b, s.m, s.c].filter(Boolean)) {
      const w = pl.toWorldCoords([q0[0] * st[0], q0[1] * st[1]]).toTuple();
      const v = [w[0] - a[0], w[1] - a[1], w[2] - a[2]];
      const side = (v[1] * dn[2] - v[2] * dn[1]) * n[0] + (v[2] * dn[0] - v[0] * dn[2]) * n[1] + (v[0] * dn[1] - v[1] * dn[0]) * n[2];
      if (side > 1e-2) pos = true;
      if (side < -1e-2) neg = true;
    }
    if (pos && neg) throw new Error("The profile crosses the axis. Move it to one side of the axis.");
  }
  // points a hair off the axis (typed lengths and angles round a little) go right onto it, so the
  // solid closes cleanly instead of turning inside out by a few thousandths of a millimeter
  let regions = node.regions;
  {
    const dn = dir.map((v) => v / dl), st = node.stretch || [1, 1];
    const snap = (q0) => {
      if (!q0) return q0;
      const w = pl.toWorldCoords([q0[0] * st[0], q0[1] * st[1]]).toTuple();
      const v = [w[0] - a[0], w[1] - a[1], w[2] - a[2]], t = v[0] * dn[0] + v[1] * dn[1] + v[2] * dn[2];
      const off = Math.hypot(v[0] - t * dn[0], v[1] - t * dn[1], v[2] - t * dn[2]);
      if (off < 1e-9 || off > 1e-2) return q0;
      const lp = pl.toLocalCoords(new R.Vector([a[0] + t * dn[0], a[1] + t * dn[1], a[2] + t * dn[2]]));
      const out = [lp.x / st[0], lp.y / st[1]];
      lp.delete && lp.delete();
      return out;
    };
    const fix = (s0) => ({ ...s0, a: snap(s0.a), b: snap(s0.b) });
    regions = node.regions.map((r) => ({ ...r, outer: (r.outer || []).map(fix), holes: (r.holes || []).map((h) => h.map(fix)) }));
  }
  const dr = regionsDrawing(regions, node.stretch);
  return dr.sketchOnPlane(pl).revolve(dir, { origin: a, angle: node.angle ?? 360 });
}

// Sweep (Fusion-style): closed profiles swept along a path of sketch lines and arcs.
function sweepPath(segs) {
  if (!segs || !segs.length) throw new Error("Pick a path: a sketch line, arc or a chain of them");
  // jumpstart-3d: reject degenerate arcs before passing them to OpenCascade.
  for (const s of segs) if (s.t === "arc") {
    const u = s.m.map((x, i) => x - s.a[i]), v = s.b.map((x, i) => x - s.a[i]);
    const scale = Math.max(Math.hypot(...u), Math.hypot(...v));
    const cross = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    if (Math.hypot(...u) <= 1e-6 || Math.hypot(...v) <= 1e-6 || Math.hypot(...s.m.map((x, i) => x - s.b[i])) <= 1e-6 || cross <= 1e-6 * scale * scale) throw new Error("An arc in the path is too flat or too small to build: redraw it");
  }
  const edges = segs.flatMap((s) => (s.t === "line" ? [R.makeLine(s.a, s.b)] : s.t === "arc" ? [R.makeThreePointArc(s.a, s.m, s.b)] : s.t === "bez" ? s.spans.map((b) => R.makeBezierCurve(b)) : s.t === "bsp" ? [bsplineThrough(s.pts)] : [R.makeCircle(s.r, s.c, s.n)]));
  return R.assembleWire(edges);
}
function pipe(wire, spine, orient) {
  const b = new OC.BRepOffsetAPI_MakePipeShell(spine.wrapped);
  try {
    b.SetTransitionMode(OC.BRepBuilderAPI_TransitionMode.BRepBuilderAPI_RightCorner);
    if (orient === "parallel") {
      // the profile keeps its direction instead of turning with the path
      const ax = new OC.gp_Ax2(new OC.gp_Pnt(0, 0, 0), new OC.gp_Dir(0, 0, 1), new OC.gp_Dir(1, 0, 0));
      b.SetMode(ax);
      ax.delete();
    }
    b.Add(wire.wrapped, false, false);
    b.Build();
    if (!b.IsDone()) throw new Error("x");
    b.MakeSolid();
    const out = R.cast(b.Shape());
    if (!(safeVolume(out) > 1e-9)) { out.delete(); throw new Error("x"); }
    return out;
  } catch (e) {
    throw new Error("Couldn't sweep the profile along this path. Check that the profile is not wider than the path's tightest bend.");
  } finally { b.delete(); }
}
// ---------------------------------------------------------------- sweep: distance, taper, twist
// A path trimmed to a fraction of its length, and twisted/tapered sweeps built from profile
// copies placed along the path (rotation-minimizing frames), joined by one pipe shell.
const swV = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: (a) => Math.hypot(a[0], a[1], a[2]), nrm: (a) => {
  let l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}, lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] };
function swBezPt(s, t) {
  let u = 1 - t;
  return [0, 1, 2].map((i) => u * u * u * s[0][i] + 3 * u * u * t * s[1][i] + 3 * u * t * t * s[2][i] + t * t * t * s[3][i]);
}
function swBezD(s, t) {
  let u = 1 - t;
  return [0, 1, 2].map((i) => 3 * (u * u * (s[1][i] - s[0][i]) + 2 * u * t * (s[2][i] - s[1][i]) + t * t * (s[3][i] - s[2][i])));
}
function swBezSplitL(s, t) {
  let V = swV, a = V.lerp(s[0], s[1], t), b = V.lerp(s[1], s[2], t), c = V.lerp(s[2], s[3], t), d = V.lerp(a, b, t), e = V.lerp(b, c, t), f = V.lerp(d, e, t);
  return [s[0], a, d, f];
}
function swSeg(s) {
  let V = swV;
  if (s.t === "line") {
    let d = V.sub(s.b, s.a), L = V.len(d), tg2 = V.mul(d, 1 / (L || 1));
    return { s, len: L, at: (u) => ({ p: V.add(s.a, V.mul(d, u)), t: tg2 }), cut: (f) => ({ t: "line", a: s.a, b: V.add(s.a, V.mul(d, f)) }) };
  }
  if (s.t === "arc" || s.t === "circle") {
    let c, r, u02, v02, sweep;
    if (s.t === "arc") {
      let am2 = V.sub(s.m, s.a), ab = V.sub(s.b, s.a), nn = V.cross(ab, am2), d2 = V.dot(nn, nn);
      if (d2 < 1e-18) return swSeg({ t: "line", a: s.a, b: s.b });
      let num = V.cross(V.sub(V.mul(am2, V.dot(ab, ab)), V.mul(ab, V.dot(am2, am2))), nn);
      c = V.add(s.a, V.mul(num, 1 / (2 * d2)));
      let ra2 = V.sub(s.a, c);
      r = V.len(ra2);
      u02 = V.mul(ra2, 1 / r);
      let rm2 = V.sub(s.m, c), rb = V.sub(s.b, c), ax = V.nrm(V.cross(ra2, rm2));
      v02 = V.cross(ax, u02);
      let ang = (p) => {
        let a = Math.atan2(V.dot(p, v02), V.dot(p, u02));
        return a < 0 ? a + 2 * Math.PI : a;
      }, tm2 = ang(rm2), tb = ang(rb);
      sweep = tb > tm2 ? tb : tb - 2 * Math.PI;
    } else {
      let e = R.makeCircle(s.r, s.c, s.n), p02 = e.startPoint.toTuple();
      e.delete();
      c = s.c;
      r = s.r;
      u02 = V.nrm(V.sub(p02, c));
      v02 = V.cross(V.nrm(s.n), u02);
      sweep = 2 * Math.PI;
    }
    let P = (a) => V.add(c, V.add(V.mul(u02, r * Math.cos(a)), V.mul(v02, r * Math.sin(a)))), sg2 = Math.sign(sweep);
    return {
      s,
      len: r * Math.abs(sweep),
      at: (u) => {
        let a = u * sweep;
        return { p: P(a), t: V.mul(V.add(V.mul(u02, -Math.sin(a)), V.mul(v02, Math.cos(a))), sg2) };
      },
      cut: (f) => s.t === "circle" && f >= 1 - 1e-9 ? s : { t: "arc", a: P(0), b: P(f * sweep), m: P(f * sweep / 2) }
    };
  }
  if (s.t === "bez") {
    let K2 = 48, tab = [], total = 0;
    s.spans.forEach((sp, i) => {
      tab.push({ i, t: 0, l: total });
      let prev = sp[0];
      for (let j2 = 1; j2 <= K2; j2++) {
        let p = swBezPt(sp, j2 / K2);
        total += V.len(V.sub(p, prev));
        tab.push({ i, t: j2 / K2, l: total });
        prev = p;
      }
    });
    let loc = (f) => {
      let target = Math.max(0, Math.min(1, f)) * total;
      for (let k = 1; k < tab.length; k++) {
        let a = tab[k - 1], b = tab[k];
        if (a.i !== b.i) continue;
        if (b.l >= target - 1e-12) {
          let w = b.l - a.l > 1e-12 ? (target - a.l) / (b.l - a.l) : 0;
          return { i: b.i, t: a.t + (b.t - a.t) * Math.max(0, Math.min(1, w)) };
        }
      }
      let z = tab[tab.length - 1];
      return { i: z.i, t: 1 };
    };
    return {
      s,
      len: total,
      at: (u) => {
        let q2 = loc(u), sp = s.spans[q2.i], d = swBezD(sp, q2.t);
        if (V.len(d) < 1e-12) d = V.sub(sp[3], sp[0]);
        return { p: swBezPt(sp, q2.t), t: V.nrm(d) };
      },
      cut: (f) => {
        let q2 = loc(f), sp = s.spans.slice(0, q2.i);
        if (q2.t > 1e-9) sp.push(swBezSplitL(s.spans[q2.i], q2.t));
        if (!sp.length) sp.push(swBezSplitL(s.spans[0], 1e-6));
        return { t: "bez", a: sp[0][0], b: sp[sp.length - 1][3], spans: sp };
      }
    };
  }
  if (s.t === "bsp") {
    // a smooth curve through points: walked as the polyline through them (for stations and trims)
    const P = s.pts, cum = [0];
    for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + V.len(V.sub(P[i], P[i - 1])));
    const total = cum[cum.length - 1] || 1;
    const loc = (u) => { const L = Math.max(0, Math.min(1, u)) * total; let i = 1; while (i < P.length - 1 && cum[i] < L) i++; const w = (L - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return { i, w }; };
    return {
      s, len: total,
      at: (u) => { const { i, w } = loc(u); return { p: V.lerp(P[i - 1], P[i], w), t: V.nrm(V.sub(P[i], P[i - 1])) }; },
      cut: (f) => { const { i, w } = loc(f); const pts = P.slice(0, i).concat([V.lerp(P[i - 1], P[i], w)]); return pts.length < 2 ? { t: "line", a: P[0], b: P[1] } : { t: "bsp", a: pts[0], b: pts[pts.length - 1], pts }; },
    };
  }
  throw new Error("Unsupported path segment");
}
function swTrim(segs, f) {
  let ps2 = segs.map(swSeg), total = ps2.reduce((a, q2) => a + q2.len, 0), target = f * total, acc = 0, out = [];
  for (let q2 of ps2) {
    if (acc + q2.len <= target + 1e-9) {
      out.push(q2.s);
      acc += q2.len;
      if (Math.abs(acc - target) < 1e-9) break;
      continue;
    }
    out.push(q2.cut((target - acc) / q2.len));
    break;
  }
  return out;
}
function swMat3(a, b) {
  let r = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) for (let j2 = 0; j2 < 3; j2++) r[i][j2] = a[i][0] * b[0][j2] + a[i][1] * b[1][j2] + a[i][2] * b[2][j2];
  return r;
}
function swRot(ax, an2) {
  let [x, y, z] = ax, c = Math.cos(an2), s = Math.sin(an2), t = 1 - c;
  return [[t * x * x + c, t * x * y - s * z, t * x * z + s * y], [t * x * y + s * z, t * y * y + c, t * y * z - s * x], [t * x * z - s * y, t * y * z + s * x, t * z * z + c]];
}
function swApply(m, p) {
  return [m[0][0] * p[0] + m[0][1] * p[1] + m[0][2] * p[2], m[1][0] * p[0] + m[1][1] * p[1] + m[1][2] * p[2], m[2][0] * p[0] + m[2][1] * p[1] + m[2][2] * p[2]];
}
function swStations(segs, n) {
  let V = swV, ps2 = segs.map(swSeg), total = ps2.reduce((a, q2) => a + q2.len, 0), K2 = Math.max(1, Math.ceil(240 / n)), D = n * K2, seg = 0, acc = 0, T2 = [], P = [], A = [], turn = 0;
  for (let j2 = 0; j2 <= D; j2++) {
    let s = j2 / D * total;
    while (seg < ps2.length - 1 && s >= acc + ps2[seg].len - 1e-12) {
      acc += ps2[seg].len;
      seg++;
    }
    let u = ps2[seg].len > 0 ? Math.max(0, Math.min(1, (s - acc) / ps2[seg].len)) : 0, r = ps2[seg].at(u);
    T2.push(r.t);
    P.push(r.p);
    if (j2 === 0) A.push([[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
    else {
      let a = T2[j2 - 1], b = r.t, c = V.cross(a, b), sn2 = V.len(c), cs2 = V.dot(a, b);
      if (sn2 > 1e-12) {
        let an2 = Math.atan2(sn2, cs2);
        turn += an2;
        A.push(swMat3(swRot(V.mul(c, 1 / sn2), an2), A[j2 - 1]));
      } else if (cs2 < 0) throw new Error("The path doubles back on itself");
      else A.push(A[j2 - 1]);
    }
  }
  let st2 = [];
  for (let k = 0; k <= n; k++) {
    let j2 = k * K2;
    st2.push({ s: k / n * total, p: P[j2], t: T2[j2], A: A[j2] });
  }
  return { total, st: st2, turn };
}
function swDiag(w) {
  let b = w.boundingBox, [a, c] = b.bounds;
  b.delete && b.delete();
  return Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
}
function swOffset(w, d, grow) {
  let d02 = swDiag(w), pick = (sg2) => {
    let o2 = w.clone().offset2D(sg2 * d, "intersection");
    return o2;
  }, o;
  try {
    o = pick(1);
    let bigger = swDiag(o) > d02 + 1e-9;
    if (bigger !== (d > 0 === grow)) {
      o.delete();
      o = pick(-1);
    }
  } catch (e) {
    throw new Error("The taper is too large: the profile collapses before the end of the sweep.");
  }
  return o;
}
function swPipe(spine, wires) {
  let ps2 = new OC.BRepOffsetAPI_MakePipeShell(spine.wrapped);
  try {
    ps2.SetTransitionMode(OC.BRepBuilderAPI_TransitionMode.BRepBuilderAPI_RightCorner);
    for (let w of wires) ps2.Add(w.wrapped, false, false);
    ps2.Build();
    if (!ps2.IsDone()) throw new Error("x");
    ps2.MakeSolid();
    let o = R.cast(ps2.Shape()), v = safeVolume(o);
    if (v < 0) {
      let r = R.cast(o.wrapped.Reversed());
      o.delete();
      o = r;
      v = safeVolume(o);
    }
    if (!(v > 1e-9)) {
      o.delete();
      throw new Error("x");
    }
    return o;
  } catch (e) {
    throw new Error("Couldn't sweep with this twist and taper. Try a smaller angle, a shorter distance, or a gentler path.");
  } finally {
    ps2.delete();
  }
}
// A twist along one straight line (no taper): an exact helical sweep, the profile guided by a
// helix around the line. Far lighter than lofting through many turned copies of the profile,
// so patterns of these cuts (spiral fidget cones, twisted vases) build quickly.
function swHelical(wire, seg, twist) {
  const a = seg.a, b = seg.b, L = dist(a, b), tw = (twist * Math.PI) / 180;
  if (L < 1e-6 || Math.abs(tw) < 1e-9) return null;
  const dir = Vec.norm(Vec.sub(b, a));
  const pitch = (L * 2 * Math.PI) / Math.abs(tw);
  const helix = helixWire(pitch, L, 10, a, dir, tw < 0);
  const spine = sweepPath([seg]);
  const ps = new OC.BRepOffsetAPI_MakePipeShell(spine.wrapped);
  try {
    ps.SetMode(helix.wrapped, false, OC.BRepFill_TypeOfContact.BRepFill_NoContact);
    ps.Add(wire.wrapped, false, false);
    ps.Build();
    if (!ps.IsDone()) return null;
    ps.MakeSolid();
    const out = R.cast(ps.Shape());
    if (!(Math.abs(safeVolume(out)) > 1e-9)) { out.delete(); return null; }
    return out;
  } catch (e) { return null; }
  finally { ps.delete(); spine.delete(); helix.delete(); }
}
function swTwistTaper(wire, segs, taper, twist, isHole) {
  if (Math.abs(taper) < 1e-9 && segs.length === 1 && segs[0].t === "line" && !swTwistTaper.noHelix) {
    const h = swHelical(wire, segs[0], twist);
    if (h) return h;
  }
  let V = swV, tan = Math.tan(taper * Math.PI / 180), tw = twist * Math.PI / 180, ps2 = segs.map(swSeg), total = ps2.reduce((a, q2) => a + q2.len, 0);
  let nTw = Math.ceil(Math.abs(twist) / 12), n = Math.max(2, nTw, Math.min(segs.length + 1, 12)), probe = swStations(segs, n);
  n = Math.max(n, Math.ceil(probe.turn * 180 / Math.PI / 20) + 1);
  n = Math.min(n, 64);
  let S = n === probe.st.length - 1 ? probe : swStations(segs, n), P02 = S.st[0].p, wires = [], ec2 = null;
  try {
    for (let k = 0; k <= n; k++) {
      let st2 = S.st[k], d = tan * st2.s, w = wire.clone();
      if (Math.abs(d) > 1e-7) w = swOffset(w, d, !isHole);
      let ne = w.edges, cnt = ne.length;
      ne.forEach((e) => e.delete());
      if (ec2 === null) ec2 = cnt;
      else if (cnt !== ec2) throw new Error("The taper changes this profile too much (some of its edges vanish). Use a smaller taper angle or distance.");
      let Rm = swMat3(swRot(st2.t, tw * (S.total ? st2.s / S.total : 0)), st2.A), tr2 = V.sub(st2.p, swApply(Rm, P02)), m = [Rm[0][0], Rm[1][0], Rm[2][0], 0, Rm[0][1], Rm[1][1], Rm[2][1], 0, Rm[0][2], Rm[1][2], Rm[2][2], 0, tr2[0], tr2[1], tr2[2], 1];
      wires.push(transformShape(w, m));
    }
    let spine = sweepPath(segs);
    try {
      return swPipe(spine, wires);
    } finally {
      spine.delete();
    }
  } finally {
    wires.forEach((w) => w.delete && w.delete());
  }
}

// Path + guide rail (like Fusion's): the profile turns about the path to keep facing the rail and
// (with scale on) grows or shrinks with its distance from the path. At each station along the
// path the rail is found where it crosses the plane across the path there.
function railPoints(railSegs) {
  const pts = [];
  for (const s of railSegs) {
    if (s.t === "bsp") { for (const q of s.pts) pts.push(q); continue; }
    const g = swSeg(s);
    const n = s.t === "line" ? 1 : 64;
    for (let i = pts.length ? 1 : 0; i <= n; i++) pts.push(g.at(i / n).p);
  }
  return pts;
}
function railAt(R0, p, t, prev) {
  const V = swV;
  let best = null, bd = Infinity;
  for (let i = 1; i < R0.length; i++) {
    const a = R0[i - 1], b = R0[i];
    const da = V.dot(V.sub(a, p), t), db = V.dot(V.sub(b, p), t);
    if ((da > 0) === (db > 0) && Math.abs(da) > 1e-12 && Math.abs(db) > 1e-12) continue;
    const u = Math.abs(da - db) < 1e-15 ? 0 : da / (da - db);
    const q = V.lerp(a, b, Math.max(0, Math.min(1, u)));
    // nearest crossing to the path point (and to the last one, so a wavy rail is followed in order)
    const d = V.len(V.sub(q, p)) + (prev ? 0.25 * V.len(V.sub(q, prev)) : 0);
    if (d < bd) { bd = d; best = q; }
  }
  if (best) return best;
  // no crossing (the rail is shorter than the path): the nearest rail point
  for (const q of R0) { const d = V.len(V.sub(q, p)); if (d < bd) { bd = d; best = q; } }
  return best;
}
function swGuide(wire, segs, railSegs, scale) {
  const V = swV;
  const R0 = railPoints(railSegs);
  if (R0.length < 2) throw new Error("Pick a guide rail: a sketch curve or body edges");
  let n = Math.max(8, Math.min(48, segs.length * 8));
  const S = swStations(segs, n), P0 = S.st[0].p, t0 = S.st[0].t;
  const across = (v, t) => V.sub(v, V.mul(t, V.dot(v, t)));
  let q = railAt(R0, P0, t0, null);
  const v0 = across(V.sub(q, P0), t0), L0 = V.len(v0);
  if (L0 < 1e-4) throw new Error("The guide rail must not touch the path where the sweep starts");
  const wires = [];
  try {
    let prev = q;
    for (const st2 of S.st) {
      q = railAt(R0, st2.p, st2.t, prev); prev = q;
      const v = across(V.sub(q, st2.p), st2.t), L = V.len(v);
      const vt = swApply(st2.A, v0); // where the start direction is carried with no turning
      const ang = L > 1e-9 ? Math.atan2(V.dot(V.cross(vt, v), st2.t), V.dot(vt, v)) : 0;
      const k = scale && L > 1e-9 ? L / L0 : 1;
      const Rm = swMat3(swRot(st2.t, ang), st2.A);
      const RP = swApply(Rm, P0), tr = V.sub(st2.p, V.mul(RP, k));
      const m = [Rm[0][0] * k, Rm[1][0] * k, Rm[2][0] * k, 0, Rm[0][1] * k, Rm[1][1] * k, Rm[2][1] * k, 0, Rm[0][2] * k, Rm[1][2] * k, Rm[2][2] * k, 0, tr[0], tr[1], tr[2], 1];
      wires.push(transformShape(wire.clone(), m));
    }
    const spine = sweepPath(segs);
    try { return swPipe(spine, wires); }
    catch (e) { throw new Error("Couldn't sweep along this path with this guide rail. Keep the rail beside the path, about the same length, without sharp turns."); }
    finally { spine.delete(); }
  } finally { wires.forEach((w) => w.delete && w.delete()); }
}

// ---------------------------------------------------------------- sweep: any path
// a path run the other way
function swReverse(segs) {
  return segs.slice().reverse().map((x) => x.t === "bsp" ? { ...x, a: x.b, b: x.a, pts: x.pts.slice().reverse() } : x.t === "circle" ? x : { ...x, a: x.b, b: x.a, spans: x.spans && x.spans.slice().reverse().map((b) => [b[3], b[2], b[1], b[0]]) });
}
// a closed profile loop (sketch coordinates) as points
function swLoopPts(loop) {
  const out = [];
  for (const s of loop) {
    if (s.t === "circle") { for (let i = 0; i < 48; i++) { const a = (i / 48) * 2 * Math.PI; out.push([s.c[0] + s.r * Math.cos(a), s.c[1] + s.r * Math.sin(a)]); } continue; }
    if (s.spans) { for (const b of s.spans) for (let k = 0; k < 8; k++) { const t = k / 8, u = 1 - t; out.push([0, 1].map((i) => u * u * u * b[0][i] + 3 * u * u * t * b[1][i] + 3 * u * t * t * b[2][i] + t * t * t * b[3][i])); } continue; }
    if (s.t === "arc" && s.m) {
      const [ax, ay] = s.a, [mx, my] = s.m, [bx, by] = s.b, d = 2 * (ax * (my - by) + mx * (by - ay) + bx * (ay - my));
      if (Math.abs(d) > 1e-12) {
        const ux = ((ax * ax + ay * ay) * (my - by) + (mx * mx + my * my) * (by - ay) + (bx * bx + by * by) * (ay - my)) / d, uy = ((ax * ax + ay * ay) * (bx - mx) + (mx * mx + my * my) * (ax - bx) + (bx * bx + by * by) * (mx - ax)) / d;
        const r = Math.hypot(ax - ux, ay - uy), a0 = Math.atan2(ay - uy, ax - ux), am = Math.atan2(my - uy, mx - ux), a1 = Math.atan2(by - uy, bx - ux);
        const norm = (x) => ((x % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        let sweep = norm(a1 - a0);
        if (norm(am - a0) > sweep) sweep -= 2 * Math.PI;
        for (let k = 0; k < 12; k++) { const a = a0 + (sweep * k) / 12; out.push([ux + r * Math.cos(a), uy + r * Math.sin(a)]); }
        continue;
      }
    }
    out.push(s.a);
  }
  return out;
}
// ear clipping for a cap (simple polygon, counter-clockwise)
function swEars(P) {
  const n = P.length, idx = [...Array(n).keys()], tris = [];
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inTri = (p, a, b, c) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  let guard = 0;
  while (idx.length > 3 && guard++ < n * n) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const i0 = idx[(i - 1 + idx.length) % idx.length], i1 = idx[i], i2 = idx[(i + 1) % idx.length];
      if (cross(P[i0], P[i1], P[i2]) <= 1e-12) continue;
      if (idx.some((k) => k !== i0 && k !== i1 && k !== i2 && inTri(P[k], P[i0], P[i1], P[i2]))) continue;
      tris.push([i0, i1, i2]); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) tris.push(idx.slice());
  return tris;
}
// when the engine can't sweep a path (tight or wobbly bends, odd corners), build the sweep from
// copies of the profile carried along the path (no twisting), joined by triangles
function swMeshSolid(loop, toWorld, segs) {
  let P2 = swLoopPts(loop);
  let A2 = 0; for (let i = 0; i < P2.length; i++) { const a = P2[i], b = P2[(i + 1) % P2.length]; A2 += a[0] * b[1] - b[0] * a[1]; }
  if (A2 < 0) P2 = P2.reverse();
  const prof = P2.map(toWorld), m = prof.length;
  const S0 = swStations(segs, 8), total = S0.total;
  const n = Math.max(16, Math.min(600, Math.ceil(total / Math.max(0.3, Math.sqrt(Math.abs(A2)) / 4))));
  const S = swStations(segs, n), st0 = S.st[0].p;
  const first = S.st[0].p, last = S.st[S.st.length - 1].p;
  const closed = Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2]) < 1e-3;
  const rings = closed ? S.st.slice(0, -1) : S.st;
  const V = [], I = [];
  for (const s of rings) for (const q of prof) { const r = swApply(s.A, swV.sub(q, st0)); V.push(s.p[0] + r[0], s.p[1] + r[1], s.p[2] + r[2]); }
  const R = rings.length, segN = closed ? R : R - 1;
  for (let i = 0; i < segN; i++) {
    const a = i * m, b = ((i + 1) % R) * m;
    for (let j = 0; j < m; j++) { const j1 = (j + 1) % m; I.push(a + j, a + j1, b + j, a + j1, b + j1, b + j); }
  }
  if (!closed) {
    const tris = swEars(P2), L = (R - 1) * m;
    for (const [x, y, z] of tris) { I.push(x, z, y); I.push(L + x, L + y, L + z); }
  }
  // outward facing: flip if the volume comes out negative
  let vol = 0;
  for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; vol += V[a] * (V[b + 1] * V[c + 2] - V[b + 2] * V[c + 1]) - V[a + 1] * (V[b] * V[c + 2] - V[b + 2] * V[c]) + V[a + 2] * (V[b] * V[c + 1] - V[b + 1] * V[c]); }
  if (vol < 0) for (let t = 0; t < I.length; t += 3) { const x = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = x; }
  return solidFromMesh(new Float32Array(V), new Uint32Array(I));
}
// "Snap the profile to the path": the profile moved so its middle sits on the path's start, square
// to the path there (column-major matrix for transformShape)
function swSnapMatrix(pl, plane, loop, segs) {
  const c2 = loopCenter(loop), pc = pl.toWorldCoords(c2).toTuple();
  const S = swStations(segs, 8), p0 = S.st[0].p, t0 = S.st[0].t, n = Vec.norm(plane.n);
  const ax = Vec.cross(n, t0), s = Math.hypot(...ax), c = Vec.dot(n, t0);
  const Rm = s < 1e-9 ? (c > 0 ? [[1, 0, 0], [0, 1, 0], [0, 0, 1]] : swRot(perpTo(n), Math.PI)) : swRot(ax.map((v) => v / s), Math.atan2(s, c));
  const RP = swApply(Rm, pc), tr = [p0[0] - RP[0], p0[1] - RP[1], p0[2] - RP[2]];
  return { m: [Rm[0][0], Rm[1][0], Rm[2][0], 0, Rm[0][1], Rm[1][1], Rm[2][1], 0, Rm[0][2], Rm[1][2], Rm[2][2], 0, tr[0], tr[1], tr[2], 1], R: Rm, tr };
}
function buildSweep(node) {
  if (!node.regions || !node.regions.length) throw new Error("Select a closed profile to sweep");
  const pl = planeOf(node.plane);
  // run the path from the end nearest the profile, so either end can be used
  let segs = node.pathSegs || [];
  const r0 = node.regions[0];
  const seg0 = r0 && r0.outer && r0.outer[0];
  const q = seg0 ? (seg0.t === "circle" ? seg0.c : seg0.a) : [0, 0];
  const pc = pl.toWorldCoords(q).toTuple();
  if (segs.length && segs[0].t !== "circle") {
    const s0 = segs[0].a, s1 = segs[segs.length - 1].b;
    if (dist(s1, pc) < dist(s0, pc) - 1e-9) segs = segs.slice().reverse().map((x) => ({ ...x, a: x.b, b: x.a, spans: x.spans && x.spans.slice().reverse().map((b) => [b[3], b[2], b[1], b[0]]) }));
  }
  // Distance (a fraction of the path), taper and twist, like Fusion 360's sweep
  const perp = node.orient !== "parallel";
  const frac = Math.max(1e-3, Math.min(1, node.dist == null ? 1 : +node.dist || 1));
  const taper = perp ? +node.taper || 0 : 0, twist = perp ? +node.twist || 0 : 0;
  const rail = node.railSegs && node.railSegs.length ? node.railSegs : null;
  const special = !!rail || Math.abs(taper) > 1e-9 || Math.abs(twist) > 1e-9;
  if (frac < 1 - 1e-9 && segs.length) segs = swTrim(segs, frac);
  const snap = node.snap && segs.length ? swSnapMatrix(pl, node.plane, r0.outer, segs) : null;
  if (special && !snap) {
    const what = rail ? "A guide rail needs" : "Twist and taper need";
    if (segs.length === 1 && segs[0].t === "circle") throw new Error(what + " an open path. Set Distance below 1, or use a path that is not a closed loop.");
    const start = segs[0].a;
    if (Math.abs(Vec.dot(Vec.sub(start, node.plane.o), Vec.norm(node.plane.n))) > 1e-3) throw new Error((rail ? "For a guide rail" : "For twist and taper") + ", the profile must sit at the start of the path.");
  }
  const spine = sweepPath(segs);
  let out = null;
  try {
    for (const r of node.regions) {
      if (r.text) throw new Error("Text profiles can't be swept yet");
      const solidOf = (loop, hole) => {
        const sk = loopDrawing(loop).sketchOnPlane(pl);
        const wire = snap ? transformShape(sk.wire.clone(), snap.m) : sk.wire;
        try { return rail ? swGuide(wire, segs, rail, node.railScale !== false) : special ? swTwistTaper(wire, segs, taper, twist, hole) : pipe(wire, spine, node.orient); }
        catch (err) {
          // the engine couldn't: carry the profile along the path ourselves (plain sweeps only)
          if (rail || special || node.orient === "parallel") throw err;
          const toW = (q) => { const w = pl.toWorldCoords(q).toTuple(); return snap ? swV.add(swApply(snap.R, w), snap.tr) : w; };
          try { return swMeshSolid(loop, toW, segs); } catch (e2) { throw err; }
        }
        finally { if (snap && wire.delete) wire.delete(); sk.delete(); }
      };
      let s1 = solidOf(r.outer, false);
      if (Math.abs(R.measureVolume(s1)) < 1e-9) throw new Error("Couldn't sweep");
      for (const h of r.holes || []) { const hs = solidOf(h, true); const c = s1.cut(hs); s1.delete(); hs.delete(); s1 = c; }
      if (!out) out = s1; else { const u = out.fuse(s1); out.delete(); s1.delete(); out = u; }
    }
  } finally { spine.delete(); }
  return out;
}

// ---------------------------------------------------------------- loft
// sections: [{ plane, region: { outer, holes } } | { pt: [x,y,z] }] in order; points only at the ends
function loopArea(loop) {
  // signed area of a closed loop of segments (sampled), in its sketch plane
  const pts = [];
  for (const s of loop) {
    if (s.t === "circle") { for (let i = 0; i < 24; i++) { const a = (i / 24) * 2 * Math.PI; pts.push([s.c[0] + s.r * Math.cos(a), s.c[1] + s.r * Math.sin(a)]); } continue; }
    pts.push(s.a);
    if (s.m) pts.push(s.m);
  }
  let A = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; A += p[0] * q[1] - q[0] * p[1]; }
  return A / 2;
}
function buildLoft(node) {
  let secs = (node.sections || []).filter((s) => s && (s.region || s.pt));
  const regs = secs.filter((s) => s.region);
  if (secs.length < 2 || !regs.length) throw new Error("Pick at least two profiles (or a profile and a point)");
  if (secs.some((s, i) => s.pt && i !== 0 && i !== secs.length - 1)) throw new Error("A point can only be the first or last section");
  if (regs.some((s) => s.region.text)) throw new Error("Text profiles can't be lofted");
  // one consistent winding: every loop faces the same way along the loft
  const centroid = (s) => { const b = planeOf(s.plane); const c = b.toWorldCoords(loopCenter(s.region.outer)).toTuple(); b.delete && b.delete(); return c; };
  const nrm = (s, loop) => { const a = loopArea(loop) >= 0 ? 1 : -1; return s.plane.n.map((v) => v * a); };
  const keep = [];
  const wireFor = (s, loop, ref) => {
    const sk = loopDrawing(loop).sketchOnPlane(planeOf(s.plane));
    keep.push(sk);
    let w = sk.wire.wrapped;
    const n = nrm(s, loop);
    if (ref && n[0] * ref[0] + n[1] * ref[1] + n[2] * ref[2] < 0) w = OC.TopoDS.Wire(w.Reversed());
    return w;
  };
  // each section faces along the loft: the direction from the section before it to the one after it
  const along = (i) => {
    const cents = secs.map((s) => s.pt || centroid(s));
    const n = cents.length, closed = node.closed && n >= 3;
    const a = cents[i > 0 ? i - 1 : closed ? n - 1 : 0], b = cents[i < n - 1 ? i + 1 : closed ? 0 : n - 1];
    return [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  };
  const vtx = (p) => { const mk = new OC.BRepBuilderAPI_MakeVertex(new OC.gp_Pnt(p[0], p[1], p[2])); const v = mk.Vertex(); mk.delete(); return v; };
  const loftOf = (loopOf) => {
    if (node.railSegs && node.railSegs.length) {
      // centerline loft: the sections ride along a path
      const spine = sweepPath(node.railSegs);
      const b = new OC.BRepOffsetAPI_MakePipeShell(spine.wrapped);
      try {
        b.SetMode(false);
        secs.forEach((s, i) => {
          if (s.pt) b.Add(vtx(s.pt), false, false);
          else b.Add(wireFor(s, loopOf(s), along(i)), false, false);
        });
        b.Build();
        if (!b.IsDone()) throw new Error("x");
        b.MakeSolid();
        return R.cast(b.Shape());
      } catch (e) { throw new Error("Couldn't loft along this centerline. Check that the profiles sit on the path, in order."); }
      finally { b.delete(); spine.delete(); }
    }
    const b = new OC.BRepOffsetAPI_ThruSections(true, !!node.ruled, 1e-6);
    try {
      b.CheckCompatibility(true);
      
      const wires = [];
      secs.forEach((s, i) => {
        if (s.pt) b.AddVertex(vtx(s.pt));
        else { const w = wireFor(s, loopOf(s), along(i)); wires.push(w); b.AddWire(w); }
      });
      b.Build();
      if (!b.IsDone()) throw new Error("x");
      return upright(R.cast(b.Shape()));
    } catch (e) { throw new Error("Couldn't loft these profiles. Try the Straight option, or profiles with similar shapes."); }
    finally { b.delete(); }
  };
  try {
    const closedLoop = node.closed && !secs[0].pt && !secs[secs.length - 1].pt && secs.length >= 3 && !(node.railSegs && node.railSegs.length);
    // a closed loop: the open loft through every section, plus a piece from the last back to the first
    const loftAll = (loopOf) => {
      if (!closedLoop) return loftOf(loopOf);
      const a = loftOf(loopOf);
      const keepSecs = secs;
      secs = [keepSecs[keepSecs.length - 1], keepSecs[0]];
      let b;
      try { b = loftOf(loopOf); } finally { secs = keepSecs; }
      const u = a.fuse(b); a.delete(); b.delete();
      return u;
    };
    let out = loftAll((s) => s.region.outer);
    if (!(Math.abs(safeVolume(out)) > 1e-9)) throw new Error("The loft came out empty. Check the profile order.");
    // holes that line up through every section are lofted too, then cut away
    const nh = regs[0].region.holes ? regs[0].region.holes.length : 0;
    if (nh && !secs.some((s) => s.pt) && regs.every((s) => (s.region.holes || []).length === nh)) {
      for (let h = 0; h < nh; h++) {
        try {
          const hs = loftAll((s) => s.region.holes[h]);
          const c = out.cut(hs); out.delete(); hs.delete(); out = c;
        } catch (e) { /* a hole that can't be lofted is left solid */ }
      }
    }
    return out;
  } finally { for (const k of keep) k.delete(); }
}
// a solid whose skin faces inward measures negative: turn it right side out
function centerOfMass(sh) {
  const props = new OC.GProp_GProps();
  OC.BRepGProp.VolumeProperties(sh.wrapped, props, false, false, false);
  const c = props.CentreOfMass();
  const out = [c.X(), c.Y(), c.Z()];
  props.delete();
  return out;
}
function upright(sh) {
  if (safeVolume(sh) < 0) { const r = R.cast(sh.wrapped.Reversed()); sh.delete(); return r; }
  return sh;
}
function loopCenter(loop) {
  let x = 0, y = 0, n = 0;
  for (const s of loop) { const p = s.t === "circle" ? s.c : s.a; x += p[0]; y += p[1]; n++; }
  return [x / n, y / n];
}
// ---------------------------------------------------------------- mirror
// a body mirrored across a plane (world space): node.src is the source body's node, node.srcM its placement
function buildMirror(node) {
  if (!node.src) throw new Error("The body to mirror is gone");
  const shape = transformShape(evalNode(node.src), node.srcM);
  const p = node.plane;
  const trsf = new OC.gp_Trsf();
  const ax = new OC.gp_Ax2(new OC.gp_Pnt(p.o[0], p.o[1], p.o[2]), new OC.gp_Dir(p.n[0], p.n[1], p.n[2]));
  trsf.SetMirror(ax);
  const op = new OC.BRepBuilderAPI_Transform(shape.wrapped, trsf, true, false);
  const out = R.cast(op.Shape());
  op.delete(); trsf.delete(); ax.delete(); shape.delete();
  return out;
}

// ---------------------------------------------------------------- edge / face matching
function edgeSig(edge, bb) {
  const a = edge.startPoint.toTuple(), b = edge.endPoint.toTuple();
  const m = edge.pointAt(0.5).toTuple();
  const n = m.map((v, i) => (bb.size[i] > 1e-9 ? (v - bb.min[i]) / bb.size[i] : 0.5));
  return { a, b, m, n, t: edge.geomType };
}
function bboxOf(shape) {
  const bb = shape.boundingBox;
  const [min, max] = bb.bounds;
  bb.delete();
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}
function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
// radius for a chord-length fillet on each edge: chord = 2 r sin(a / 2), a being the
// angle between the two faces' normals at the middle of the edge
// jumpstart-3d: the normal of face f at the middle of its edge e, read through e's own curve on f. Replaces
// f.normalAt(point), whose projection of the point onto a B-spline ellipsoid face corrupts the engine's memory: after
// about eight oval spheres the engine fails every ellipsoid with "Expected null or instance of gp_Dir, got an instance
// of gp_XYZ" until the page is reloaded.
function normalOnEdge(f, e) {
  let c2, uv, pr, p, n;
  try {
    c2 = new OC.BRepAdaptor_Curve2d(e.wrapped, f.wrapped);
    uv = c2.Value((c2.FirstParameter() + c2.LastParameter()) / 2);
    pr = new OC.BRepGProp_Face(f.wrapped, false); p = new OC.gp_Pnt(); n = new OC.gp_Vec();
    pr.Normal(uv.X(), uv.Y(), p, n);
    return [n.X(), n.Y(), n.Z()];
  } finally { for (const x of [c2, uv, pr, p, n]) try { x && x.delete(); } catch (err) {} }
}
// jumpstart-3d: the point and the outward normal of face f at u, v (each 0 to 1 over the face's range), read straight off the surface: no
// projection, which leaks (see normalOnEdge; engine 1.2.1 still does it: 34 ellipsoids filled its 4 GB)
function pointNormal(f, u, v) {
  let pr, p, n;
  try {
    const b = OC.BRepTools.UVBounds(f.wrapped, 0, 0, 0, 0);
    pr = new OC.BRepGProp_Face(f.wrapped, false); p = new OC.gp_Pnt(); n = new OC.gp_Vec();
    pr.Normal(b.UMin + u * (b.UMax - b.UMin), b.VMin + v * (b.VMax - b.VMin), p, n);
    return { p: [p.X(), p.Y(), p.Z()], n: Vec.norm([n.X(), n.Y(), n.Z()]) };
  } finally { for (const x of [pr, p, n]) try { x && x.delete(); } catch (err) {} }
}
function chordRadii(shape, radius) {
  const out = new Map();
  const faces = shape.faces;
  const owners = new Map();
  for (const f of faces) for (const e of f.edges) { const h = e.hashCode; if (radius.has(h)) { if (!owners.has(h)) owners.set(h, { e, fs: [] }); else e.delete(); owners.get(h).fs.push(f); } else e.delete(); }
  for (const [h, { e, fs }] of owners) {
    const set = radius.get(h);
    if (set.rt !== "chord" || fs.length < 2) continue;
    try {
      const n1 = Vec.norm(normalOnEdge(fs[0], e)), n2 = Vec.norm(normalOnEdge(fs[1], e)); // jumpstart-3d: was normalAt(e.pointAt(0.5))
      const dot = Math.max(-1, Math.min(1, n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2]));
      const a = Math.acos(Math.abs(dot) > 0.99999 ? Math.sign(dot) : dot);
      const sn = Math.sin(a / 2);
      if (sn > 1e-6) out.set(h, set.r / (2 * sn));
    } catch (err) {}
  }
  for (const { e } of owners.values()) e.delete();
  faces.forEach((f) => f.delete());
  return out;
}
// a chamfer by distance and angle (or two distances) is measured from one of the two faces at the
// edge: the upper one (the one facing up most), or the other one when flipped
function chamferFaces(shape, radius) {
  const out = new Map(), owners = new Map(), faces = shape.faces;
  for (const f of faces) for (const e of f.edges) { const h = e.hashCode; if (radius.has(h)) { if (!owners.has(h)) owners.set(h, { e, fs: [] }); else e.delete(); owners.get(h).fs.push(f); } else e.delete(); }
  for (const [h, { e, fs }] of owners) {
    const set = radius.get(h);
    if (!set.ct || set.ct === "equal" || !fs.length) continue;
    let pick = fs[0];
    if (fs.length > 1) {
      try {
        const p = e.pointAt(0.5), z = fs.map((f) => unitT(f.normalAt(p).toTuple())[2]);
        let i = Math.abs(z[0] - z[1]) > 1e-6 ? (z[0] >= z[1] ? 0 : 1) : 0;
        if (set.flip) i = 1 - i;
        pick = fs[i];
      } catch (err) {}
    }
    out.set(h, pick.hashCode);
  }
  for (const { e } of owners.values()) e.delete();
  faces.forEach((f) => f.delete());
  return out;
}
function matchEdges(shape, sigs) {
  // Returns a Set of edge hashCodes matching the stored signatures. Exact
  // positional match first; otherwise the closest edge in the shape's
  // normalized bounding box, so fillets survive resizing.
  const bb = bboxOf(shape);
  const edges = shape.edges;
  const cand = edges.map((e) => ({ e, s: edgeSig(e, bb), h: e.hashCode }));
  const tol = Math.max(1e-3, Math.max(...bb.size) * 1e-5);
  const out = new Set();
  for (const sig of sigs) {
    let best = null, bd = Infinity;
    for (const c of cand) {
      const d = dist(c.s.m, sig.m);
      if (d < bd) { bd = d; best = c; }
    }
    if (best && bd < tol) { out.add(best.h); continue; }
    best = null; bd = Infinity;
    for (const c of cand) {
      if (sig.t && c.s.t !== sig.t) continue;
      const d = dist(c.s.n, sig.n);
      if (d < bd) { bd = d; best = c; }
    }
    if (best && bd < 0.04) out.add(best.h);
  }
  edges.forEach((e) => e.delete());
  return out;
}

// ---------------------------------------------------------------- fillet builder
// Notes the engine wants shown to the person (a fillet that only partly fit, and so on). They are
// collected while one body is built and returned with its mesh.
let NOTES = null;
const note = (msg) => { if (NOTES && !NOTES.includes(msg)) NOTES.push(msg); };

// Polyline of one tangent contour of a fillet, in order along the spine, so a point anywhere on
// it can be turned into the spine's relative position 0..1 that OpenCascade's radius law uses.
function contourPolyline(mf, ic) {
  const n = mf.NbEdges(ic);
  const runs = [];
  for (let j = 1; j <= n; j++) {
    const e = R.cast(mf.Edge(ic, j));
    const run = [];
    for (let i = 0; i <= 48; i++) run.push(e.pointAt(i / 48).toTuple());
    runs.push(run);
  }
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const v = mf.FirstVertex(ic);
  const fp = OC.BRep_Tool.Pnt(v);
  const first = [fp.X(), fp.Y(), fp.Z()];
  fp.delete();
  // chain the runs end to end, starting at the spine's first vertex
  const line = [];
  let cur = first;
  for (let j = 0; j < runs.length; j++) {
    let run = runs[j];
    if (d2(run[run.length - 1], cur) < d2(run[0], cur)) run = run.slice().reverse();
    if (j === 0 && runs.length > 1) {
      // a closed or awkward start: orient the first run toward the second
      const nx = runs[1];
      const end = run[run.length - 1], st = run[0];
      const near = (p) => Math.min(d2(p, nx[0]), d2(p, nx[nx.length - 1]));
      if (near(st) < near(end) && d2(st, first) > 1e-6) run = run.slice().reverse();
    }
    for (const p of line.length ? run.slice(1) : run) line.push(p);
    cur = run[run.length - 1];
  }
  const acc = [0];
  for (let i = 1; i < line.length; i++) acc.push(acc[i - 1] + Math.sqrt(d2(line[i], line[i - 1])));
  return { line, acc, len: acc[acc.length - 1] || 1, closed: mf.Closed(ic) };
}
function relAlong(poly, p, withDist) {
  const { line, acc, len } = poly;
  let best = Infinity, at = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1e-12;
    let t = ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2;
    t = Math.max(0, Math.min(1, t));
    const q = [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t];
    const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2;
    if (d < best) { best = d; at = (acc[i - 1] + (acc[i] - acc[i - 1]) * t) / len; }
  }
  return withDist ? [at, Math.sqrt(best)] : at;
}
// The (u, r) pairs of a freeform radius: the person's points, sorted along the contour, with the
// ends filled in (an open contour keeps the nearest radius to its end, a closed one wraps round
// so its start and end agree).
function radiusLaw(poly, pts, k) {
  // only the points that sit on this contour (a set can hold several separate edges)
  const tol = Math.max(0.5, poly.len * 0.02);
  let uv = pts.map((q) => { const [u, d] = relAlong(poly, q.p, true); return d <= tol ? [u, Math.max(0.05, q.r * k)] : null; }).filter(Boolean).sort((a, b) => a[0] - b[0]);
  const clean = [];
  for (const q of uv) {
    if (clean.length && q[0] - clean[clean.length - 1][0] < 1e-3) clean[clean.length - 1][1] = q[1];
    else clean.push(q);
  }
  uv = clean;
  if (!uv.length) return null;
  if (poly.closed) {
    const a = uv[0], b = uv[uv.length - 1];
    const gap = 1 - b[0] + a[0];
    const r0 = gap > 1e-6 ? b[1] + (a[1] - b[1]) * ((1 - b[0]) / gap) : a[1];
    if (a[0] > 1e-3) uv.unshift([0, r0]); else uv[0] = [0, r0];
    if (b[0] < 1 - 1e-3) uv.push([1, r0]); else uv[uv.length - 1] = [1, r0];
  } else {
    if (uv[0][0] > 1e-3) uv.unshift([0, uv[0][1]]); else uv[0][0] = 0;
    if (uv[uv.length - 1][0] < 1 - 1e-3) uv.push([1, uv[uv.length - 1][1]]); else uv[uv.length - 1][0] = 1;
  }
  return uv;
}
// Fillet with OpenCascade directly: a number is a constant radius, [r1, r2] runs from one end to
// the other, and {pts} is a freeform radius set at points along the edge's tangent contour.
function filletWith(shape, fn) {
  const mf = new OC.BRepFilletAPI_MakeFillet(shape.wrapped, OC.ChFi3d_FilletShape.ChFi3d_Rational);
  const edges = shape.edges;
  let count = 0;
  try {
    const free = [];
    for (const e of edges) {
      const v = fn(e);
      if (v == null) continue;
      if (typeof v === "number") mf.Add(v, e.wrapped);
      else if (Array.isArray(v)) mf.Add(v[0], v[1], e.wrapped);
      else {
        if (mf.Contour(e.wrapped) > 0) continue; // already part of a contour added before
        mf.Add(v.r, e.wrapped);
        free.push([e, v]);
      }
      count++;
    }
    if (!count) throw new Error("no edge was selected");
    for (const [e, v] of free) {
      const ic = mf.Contour(e.wrapped);
      if (ic < 1) continue;
      const uv = radiusLaw(contourPolyline(mf, ic), v.pts, v.k);
      if (!uv || uv.length < 2) continue;
      const arr = new OC.NCollection_Array1_gp_Pnt2d(1, uv.length);
      uv.forEach(([u, r], i) => { const p = new OC.gp_Pnt2d(u, r); arr.SetValue(i + 1, p); p.delete(); });
      for (let j = 1; j <= mf.NbEdges(ic); j++) mf.SetRadius(arr, ic, j);
      arr.delete();
    }
    const pr = new OC.Message_ProgressRange();
    mf.Build(pr);
    pr.delete();
    if (!mf.IsDone()) throw new Error("fillet failed");
    const out = R.cast(mf.Shape());
    if (!out || !out.wrapped || out.wrapped.IsNull()) throw new Error("fillet failed");
    return out;
  } finally {
    edges.forEach((e) => e.delete());
    mf.delete();
  }
}
// An edge of a partly filleted shape that is what is left of the original edge `sig`: the same
// kind of curve, lying along the original (fillets at its ends only shorten it).
function edgeAlong(shape, sig) {
  const edges = shape.edges;
  const path = [sig.a, sig.m, sig.b];
  const segD = (p, a, b) => {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1e-12;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2));
    return Math.hypot(a[0] + ab[0] * t - p[0], a[1] + ab[1] * t - p[1], a[2] + ab[2] * t - p[2]);
  };
  const off = (p) => Math.min(segD(p, path[0], path[1]), segD(p, path[1], path[2]));
  const len = Math.hypot(sig.a[0] - sig.m[0], sig.a[1] - sig.m[1], sig.a[2] - sig.m[2]) + Math.hypot(sig.b[0] - sig.m[0], sig.b[1] - sig.m[1], sig.b[2] - sig.m[2]);
  // a curved edge's chords sit inside the curve, so allow for the sag
  const tol = sig.t === "LINE" ? 1e-3 : Math.max(1e-3, len * 0.15);
  let best = null, bd = Infinity;
  for (const e of edges) {
    if (sig.t && e.geomType !== sig.t) continue;
    const pts = [e.startPoint.toTuple(), e.pointAt(0.5).toTuple(), e.endPoint.toTuple()];
    if (sig.t !== "LINE" && Math.hypot(pts[1][0] - sig.m[0], pts[1][1] - sig.m[1], pts[1][2] - sig.m[2]) > tol) continue;
    const d = Math.max(...pts.map(off));
    if (d < bd) { bd = d; best = e.hashCode; }
  }
  edges.forEach((e) => e.delete());
  return best != null && bd < tol ? best : null;
}
// A fillet or chamfer result worth keeping: a valid solid, as many solids as before, and a volume
// close to the original (rounding only shaves or fills along the edges).
function roundingSane(out, before) {
  try {
    if (!out || !out.wrapped || out.wrapped.IsNull()) return false;
    const n = (sh) => { let k = 0; const ex = new OC.TopExp_Explorer(sh.wrapped, OC.TopAbs_ShapeEnum.TopAbs_SOLID, OC.TopAbs_ShapeEnum.TopAbs_SHAPE); for (; ex.More(); ex.Next()) k++; ex.delete(); return k; };
    if (n(out) !== n(before)) return false;
    if (!validSolid(out)) return false;
    const v0 = R.measureVolume(before), v1 = R.measureVolume(out);
    return v1 > 0 && Math.abs(v1 - v0) <= Math.abs(v0) * 0.6;
  } catch (e) { return true; }
}
// Fallback when a whole fillet fails: each edge on its own, in turn, on the result so far. Edges
// are found again after every step, since earlier fillets renumber and shorten them.
function filletOneByOne(shape, sets, valueOf) {
  const jobs = [];
  for (const set of sets) {
    for (const sig of set.edges || []) {
      const h = [...matchEdges(shape, [sig])];
      if (!h.length) continue;
      jobs.push({ sig, v: (k) => valueOf(h[0], k) });
    }
  }
  // bigger radii first: they are the ones most likely to clash, and small ones blend into them
  const size = (j) => { const v = j.v(1); return typeof v === "number" ? v : Array.isArray(v) ? Math.max(...v) : v ? v.r : 0; };
  jobs.sort((a, b) => size(b) - size(a));
  let cur = shape.clone();
  let done = 0;
  const failed = [];
  const t0 = Date.now();
  for (const j of jobs) {
    if (Date.now() - t0 > 12000) { failed.push(j); continue; }
    const h = edgeAlong(cur, j.sig);
    if (h == null) { done++; continue; } // taken in by a tangent neighbour's fillet
    const v = j.v(1);
    try {
      const out = typeof v === "object" && v && !Array.isArray(v) ? filletWith(cur, (e) => (e.hashCode === h ? v : null)) : cur.fillet((e) => (e.hashCode === h ? v : null));
      if (!roundingSane(out, cur)) { out.delete(); throw new Error("broken"); }
      cur.delete(); cur = out; done++;
    } catch (err) {
      failed.push(j);
    }
  }
  if (!done || done === failed.length) { cur.delete(); return null; }
  if (failed.length) {
    const sizes = [...new Set(failed.map((j) => +size(j).toFixed(2)))].join(", ");
    note(`Fillet: ${done} edge${done === 1 ? "" : "s"} rounded; ${failed.length} left sharp because ${sizes} mm is too large there. Lower that size or leave those edges out.`);
  }
  return cur;
}

// Smart fillet / chamfer (v3.0.7): every picked edge gets the biggest size up to the one asked
// for that it can take. The edges go one at a time on the result so far (biggest first, since
// they clash most); an edge that can't take the full size tries 3/4, 1/2, 1/3 and 1/6 of it, and
// one that takes none stays sharp. Notes say which edges were made smaller or left.
function smartRound(shape, sets, valueOf, isF) {
  const jobs = [];
  for (const set of sets) for (const sig of set.edges || []) {
    const h = [...matchEdges(shape, [sig])];
    if (h.length) jobs.push({ sig, v: (k) => valueOf(h[0], k), set });
  }
  const size = (j) => { const v = j.v(1); return typeof v === "number" ? v : Array.isArray(v) ? Math.max(...v) : v && v.r != null ? v.r : v && v.distance != null ? v.distance : v && v.distances ? Math.max(...v.distances) : 0; };
  jobs.sort((a, b) => size(b) - size(a));
  const one = (cur, h, v, faceHash) => {
    if (isF && v && typeof v === "object" && !Array.isArray(v) && v.pts) return filletWith(cur, (e) => (e.hashCode === h ? v : null));
    if (!isF && v && typeof v === "object" && !Array.isArray(v)) {
      // The original face hash may have changed after chamfering an adjacent edge.
      if (v.distances) v = { distances: v.distances, selectedFace: (f) => f.when(({ element }) => element.hashCode === faceHash) };
      else v = v.distance ?? 1;
    }
    return isF ? cur.fillet((e) => (e.hashCode === h ? v : null)) : cur.chamfer((e) => (e.hashCode === h ? v : null));
  };
  let cur = shape.clone();
  const full = [], smaller = [], sharp = [];
  const t0 = Date.now();
  for (const j of jobs) {
    if (Date.now() - t0 > 20000) { sharp.push(j); continue; }
    const h = edgeAlong(cur, j.sig);
    if (h == null) { full.push(j); continue; } // taken in by a neighbour's rounding
    const twoDistances = !isF && j.set.ct === "two";
    const faceHash = twoDistances ? chamferFaces(cur, new Map([[h, j.set]])).get(h) : null;
    if (twoDistances && faceHash == null) { sharp.push(j); continue; }
    let done = false;
    for (const k of [1, 0.75, 0.5, 1 / 3, 1 / 6]) {
      try {
        const out = one(cur, h, j.v(k), faceHash);
        if (!roundingSane(out, cur)) { out.delete(); continue; }
        cur.delete(); cur = out; done = true;
        (k === 1 ? full : smaller).push({ ...j, k });
        break;
      } catch (e) { /* smaller next */ }
    }
    if (!done) sharp.push(j);
  }
  if (!full.length && !smaller.length) { cur.delete(); return null; }
  const what = isF ? "Smart fillet" : "Smart chamfer", unit = (v) => `${+v.toFixed(2)} mm`;
  if (smaller.length || sharp.length) {
    const parts = [`${full.length} edge${full.length === 1 ? "" : "s"} at full size`];
    if (smaller.length) {
      const sizes = [...new Set(smaller.map((j) => unit(size(j) * j.k)))].join(", ");
      parts.push(`${smaller.length} made smaller to fit (${sizes})`);
    }
    if (sharp.length) parts.push(`${sharp.length} left sharp (no room for even a small ${isF ? "rounding" : "bevel"})`);
    note(`${what}: ${parts.join("; ")}.`);
  }
  return cur;
}

// ---------------------------------------------------------------- Puzzlefier (v2.9.9.9.15)
// Any solid cut into a 3D puzzle. The solid is turned by the chosen angle about Z, cut on a grid
// of planes (layers along X, Y or Z, columns, blocks) or into wedges round its middle, and each
// pair of pieces that meet gets a lock: a jigsaw knob or a dovetail (a ridge on one piece that
// slides into a groove, with clearance, in the other) or pegs in holes. Every lock goes together
// the same way (straight down, or along X for flat layers), so the puzzle can always be built,
// bottom up. The pieces are worked out once per (shape, settings) and kept; each piece body asks
// for its own.
const puzzleMemo = new Map(); // key -> { shapes: [Shape|null] }
function pointInMeshPar(mesh, p) {
  // ray parity along a slightly skewed direction (no hits on shared triangle edges)
  const dir = Vec.norm([1, 0.0173, 0.0091]);
  const V = mesh.vertices, T = mesh.triangles;
  let hits = 0;
  for (let k = 0; k < T.length; k += 3) {
    const a = T[k] * 3, b = T[k + 1] * 3, c = T[k + 2] * 3;
    const e1x = V[b] - V[a], e1y = V[b + 1] - V[a + 1], e1z = V[b + 2] - V[a + 2];
    const e2x = V[c] - V[a], e2y = V[c + 1] - V[a + 1], e2z = V[c + 2] - V[a + 2];
    const px = dir[1] * e2z - dir[2] * e2y, py = dir[2] * e2x - dir[0] * e2z, pz = dir[0] * e2y - dir[1] * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det, tx = p[0] - V[a], ty = p[1] - V[a + 1], tz = p[2] - V[a + 2];
    const u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (dir[0] * qx + dir[1] * qy + dir[2] * qz) * inv; if (v < 0 || u + v > 1) continue;
    if ((e2x * qx + e2y * qy + e2z * qz) * inv > 1e-9) hits++;
  }
  return hits % 2 === 1;
}
// how many cuts along each axis for about n pieces, in proportion to the sizes
function puzzleCounts(style, n, L) {
  n = Math.max(2, Math.min(200, Math.round(n)));
  if (style === "layers-x") return [n, 1, 1];
  if (style === "layers-y") return [1, n, 1];
  if (style === "layers-z") return [1, 1, n];
  if (style === "columns") {
    let best = [n, 1, 1], bs = Infinity;
    for (let x = 1; x <= n; x++) for (let y = 1; x * y <= n * 1.25; y++) {
      const prod = x * y; if (prod < n * 0.8) continue;
      const e = [L[0] / x, L[1] / y];
      const score = Math.log(Math.max(...e) / Math.min(...e)) + Math.abs(Math.log(prod / n)) * 3;
      if (score < bs) { bs = score; best = [x, y, 1]; }
    }
    return best;
  }
  // blocks: every split with about n pieces, the one whose blocks are closest to cubes
  let best = null, bs = Infinity;
  for (let x = 1; x <= n; x++) for (let y = 1; x * y <= n * 1.25; y++) for (let z = 1; x * y * z <= n * 1.25; z++) {
    const prod = x * y * z;
    if (prod < n * 0.8) continue;
    const e = [L[0] / x, L[1] / y, L[2] / z];
    const score = Math.log(Math.max(...e) / Math.min(...e)) + Math.abs(Math.log(prod / n)) * 3;
    if (score < bs) { bs = score; best = [x, y, z]; }
  }
  return best || [n, 1, 1];
}
// the cross-section of a lock, in (across, into the other piece): a closed polygon
function lockSection(kind, w, h, c = 0) {
  if (kind === "dovetail") {
    const flare = h * Math.tan((18 * Math.PI) / 180);
    return [[-w / 2 - c, -0.05], [w / 2 + c, -0.05], [w / 2 + flare + c, h + c], [-w / 2 - flare - c, h + c]];
  }
  // jigsaw knob: a neck, then a round head
  const rH = w / 2 + c, neck = w * 0.56 + 2 * c;
  const cN = h - w / 2; // centre of the head (h is to the far side of the head before clearance)
  const nAt = cN - Math.sqrt(Math.max(0, rH * rH - (neck / 2) ** 2));
  const a0 = Math.atan2(nAt - cN, -neck / 2), a1 = Math.atan2(nAt - cN, neck / 2);
  const pts = [[-neck / 2, -0.05], [-neck / 2, nAt]];
  // round the far side of the head, from the left of the neck to the right
  let span = a1 - a0; while (span > 0) span -= 2 * Math.PI;
  for (let i = 1; i < 28; i++) { const a = a0 + (span * i) / 28; pts.push([Math.cos(a) * rH, cN + Math.sin(a) * rH]); }
  pts.push([neck / 2, nAt], [neck / 2, -0.05]);
  return pts;
}
// a prism of that section: the plane point o, n into the other piece, u across, s along, s0..s1
function lockPrism(sec, o, n, u, s, s0, s1) {
  const P = (a, b, t) => [0, 1, 2].map((i) => o[i] + u[i] * a + n[i] * b + s[i] * t);
  const w = R.assembleWire(sec.map((q, i) => { const r = sec[(i + 1) % sec.length]; return R.makeLine(P(q[0], q[1], s0), P(r[0], r[1], s0)); }));
  const f = R.makeFace(w);
  w.delete();
  const out = R.basicFaceExtrusion(f, new R.Vector(s.map((x) => x * (s1 - s0))));
  f.delete();
  return out;
}
function puzzleBuild(shape0, p) {
  const ang = +p.angle || 0;
  const bb0 = bboxOf(shape0);
  const ctr = [0, 1, 2].map((i) => (bb0.min[i] + bb0.max[i]) / 2);
  // work square to the cuts: turned so the cuts run along X, Y and Z
  const shape = ang ? shape0.clone().rotate(-ang, ctr, [0, 0, 1]) : shape0.clone();
  const bb = bboxOf(shape);
  const lo = bb.min, hi = bb.max, L = bb.size;
  const vTot = safeVolume(shape);
  const clear = Math.max(0, p.clear ?? 0.25);
  const lock = p.lock || "jigsaw";
  const mesh = shape.mesh({ tolerance: Math.max(0.05, Math.max(...L) / 400), angularTolerance: 0.3 });
  const inside = (q) => pointInMeshPar(mesh, q);
  const pad = Math.max(...L) * 0.02 + 1;
  const cells = []; // { solid, box:[lo,hi] | null, idx }
  const ifaces = []; // { a, b, o, n, u, s, ur:[u0,u1], sr:[s0,s1], tB, tA, slab }
  let counts = null;
  if (p.style === "wedges") {
    const N = Math.max(2, Math.min(36, Math.round(p.n || 6)));
    const Rb = Math.hypot(L[0], L[1]) + pad;
    const c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
    const z0 = lo[2] - pad, z1 = hi[2] + pad;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * 2 * Math.PI, a1 = ((i + 1) / N) * 2 * Math.PI;
      const steps = Math.max(2, Math.ceil((a1 - a0) / (Math.PI / 6)));
      const poly = [[c[0], c[1]]];
      for (let k = 0; k <= steps; k++) { const a = a0 + ((a1 - a0) * k) / steps; poly.push([c[0] + Rb * Math.cos(a), c[1] + Rb * Math.sin(a)]); }
      const w = R.assembleWire(poly.map((q, k) => { const r = poly[(k + 1) % poly.length]; return R.makeLine([q[0], q[1], z0], [r[0], r[1], z0]); }));
      const f = R.makeFace(w); w.delete();
      const sol = R.basicFaceExtrusion(f, new R.Vector([0, 0, z1 - z0])); f.delete();
      cells.push({ solid: sol, idx: i });
      // the face between wedge i and i+1: the half plane at angle a1, the lock sliding down
      const nrm = [-Math.sin(a1), Math.cos(a1), 0], rad = [Math.cos(a1), Math.sin(a1), 0];
      ifaces.push({ a: i, b: (i + 1) % N, o: [c[0], c[1], 0], n: nrm, u: rad, s: [0, 0, 1], ur: [0, Rb], sr: [z0, z1], tA: null, tB: null, wedge: true, N });
    }
    if (N === 2) ifaces.pop(); // two halves meet on one plane (the other half of it is the same face)
  } else {
    counts = puzzleCounts(p.style || "blocks", p.n || 8, L);
    const cuts = [0, 1, 2].map((k) => Array.from({ length: counts[k] + 1 }, (_, i) => (i === 0 ? lo[k] - pad : i === counts[k] ? hi[k] + pad : lo[k] + (L[k] * i) / counts[k])));
    const id = (i, j, k) => (i * counts[1] + j) * counts[2] + k;
    for (let i = 0; i < counts[0]; i++) for (let j = 0; j < counts[1]; j++) for (let k = 0; k < counts[2]; k++) {
      const a = [cuts[0][i], cuts[1][j], cuts[2][k]], b = [cuts[0][i + 1], cuts[1][j + 1], cuts[2][k + 1]];
      cells.push({ solid: R.makeBox(a, b), box: [a, b], idx: id(i, j, k) });
    }
    const AX = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const flatLayers = p.style === "layers-z";
    for (let ax = 0; ax < 3; ax++) for (let i = 0; i < counts[0]; i++) for (let j = 0; j < counts[1]; j++) for (let k = 0; k < counts[2]; k++) {
      const ijk = [i, j, k];
      if (ijk[ax] + 1 >= counts[ax]) continue;
      const nb = ijk.slice(); nb[ax]++;
      const A = cells[id(...ijk)], B = cells[id(...nb)];
      const at = cuts[ax][ijk[ax] + 1];
      // slide direction: straight down (Z) on upright faces; along X on flat ones (layers)
      const sAx = ax === 2 ? 0 : 2;
      const uAx = 3 - ax - sAx;
      const o = [0, 0, 0]; o[ax] = at;
      ifaces.push({ a: A.idx, b: B.idx, o, n: AX[ax], u: AX[uAx], s: AX[sAx], ax, uAx, sAx,
        ur: [Math.max(A.box[0][uAx], lo[uAx]), Math.min(A.box[1][uAx], hi[uAx])], sr: [Math.max(A.box[0][sAx], lo[sAx]), Math.min(A.box[1][sAx], hi[sAx])],
        tA: at - Math.max(A.box[0][ax], lo[ax]), tB: Math.min(B.box[1][ax], hi[ax]) - at, pegs: ax === 2 && !flatLayers });
    }
  }
  // the pieces
  const piece = new Map();
  for (const c of cells) {
    let sh = null;
    try { sh = shape.clone().intersect(c.solid.clone()); } catch (e) { sh = null; }
    if (sh && safeVolume(sh) > vTot * 1e-4) piece.set(c.idx, sh); else if (sh) sh.delete();
  }
  // the locks
  let made = 0, skipped = 0;
  const cellOf = new Map(cells.map((c) => [c.idx, c]));
  for (const f of ifaces) {
    if (lock === "none") break;
    const PA = piece.get(f.a), PB = piece.get(f.b);
    if (!PA || !PB) continue;
    // where the two pieces meet: a thin slab on the cut plane
    let cu0, cu1, cs0, cs1;
    try {
      let sl;
      if (f.wedge) {
        // a thin plate along the half plane
        const P = (a, b, t) => [0, 1, 2].map((i) => f.o[i] + f.u[i] * a + f.n[i] * b + f.s[i] * t);
        const w = R.assembleWire([[0, -0.01], [f.ur[1], -0.01], [f.ur[1], 0.01], [0, 0.01]].map((q, i, arr) => { const r = arr[(i + 1) % 4]; return R.makeLine(P(q[0], q[1], f.sr[0]), P(r[0], r[1], f.sr[0])); }));
        const fc = R.makeFace(w); w.delete(); sl = R.basicFaceExtrusion(fc, new R.Vector(f.s.map((x) => x * (f.sr[1] - f.sr[0])))); fc.delete();
      } else {
        const a = [0, 0, 0], b = [0, 0, 0];
        a[f.ax] = f.o[f.ax] - 0.01; b[f.ax] = f.o[f.ax] + 0.01;
        a[f.uAx] = f.ur[0]; b[f.uAx] = f.ur[1]; a[f.sAx] = f.sr[0]; b[f.sAx] = f.sr[1];
        sl = R.makeBox(a, b);
      }
      const con = shape.clone().intersect(sl);
      const v = safeVolume(con);
      if (!(v > 1e-6)) { con.delete(); continue; }
      const cb = bboxOf(con); con.delete();
      const proj = (q, d) => q[0] * d[0] + q[1] * d[1] + q[2] * d[2];
      const corners = [];
      for (const x of [cb.min[0], cb.max[0]]) for (const y of [cb.min[1], cb.max[1]]) for (const z of [cb.min[2], cb.max[2]]) corners.push([x, y, z]);
      const rel = corners.map((q) => [proj(Vec.sub(q, f.o), f.u), proj(Vec.sub(q, f.o), f.s)]);
      cu0 = Math.min(...rel.map((r) => r[0])); cu1 = Math.max(...rel.map((r) => r[0]));
      cs0 = Math.min(...rel.map((r) => r[1])); cs1 = Math.max(...rel.map((r) => r[1]));
    } catch (e) { skipped++; continue; }
    const U = cu1 - cu0, S = cs1 - cs0;
    // how thick each piece is behind the face (wedges: the narrower, near the middle)
    const tA = f.tA ?? U, tB = f.tB ?? U;
    let w = p.tab > 0 ? p.tab : Math.min(U * 0.3, S * 0.6, 30);
    const usePegs = lock === "pegs" || f.pegs;
    let h = usePegs ? Math.min(w * 0.8, tA * 0.4, tB * 0.4) : Math.min(lock === "dovetail" ? w * 0.55 : w * 1.05, tB * 0.45);
    if (usePegs) w = Math.min(w, Math.max(2, Math.min(U, S) * 0.25));
    if (w < 1.6 || h < 1) { skipped++; continue; }
    // a spot where both pieces are solid round the lock: from the middle out
    const P3 = (a, b, t) => [0, 1, 2].map((i) => f.o[i] + f.u[i] * a + f.n[i] * b + f.s[i] * t);
    let spot = null;
    const uc = (cu0 + cu1) / 2, sc = (cs0 + cs1) / 2;
    const tries = [];
    for (let r = 0; r <= 4; r++) for (const du of r ? [-r, r] : [0]) for (const ds of usePegs ? (r ? [0, -r, r] : [0]) : [0]) tries.push([uc + (du * U) / 10, sc + (ds * S) / 10]);
    for (const [ua, sa] of tries) {
      const half = w / 2 + 0.6;
      const pts = usePegs
        ? [[ua, sa, h * 0.5], [ua, sa, -h * 0.5], [ua - half, sa, h * 0.5], [ua + half, sa, h * 0.5], [ua, sa - half, h * 0.5], [ua, sa + half, h * 0.5], [ua - half, sa, -h * 0.5], [ua + half, sa, -h * 0.5]]
        : [[ua, sc, h * 0.5], [ua, sc, -h * 0.5], [ua - half - h * 0.4, sc, h], [ua + half + h * 0.4, sc, h], [ua - half, sc, -1], [ua + half, sc, -1]];
      if (pts.every(([a, t, b]) => inside(P3(a, b, t)))) { spot = [ua, sa]; break; }
    }
    if (!spot) { skipped++; continue; }
    try {
      let ridge, groove;
      const cellB = cellOf.get(f.b).solid;
      if (usePegs) {
        const base = P3(spot[0], 0, spot[1]);
        const r = w / 2;
        ridge = R.makeCylinder(r, h + 0.05, Vec.sub(base, f.n.map((x) => x * 0.05)), f.n);
        groove = R.makeCylinder(r + clear, h + clear + 0.3, Vec.sub(base, f.n.map((x) => x * 0.02)), f.n);
      } else {
        const o2 = P3(spot[0], 0, 0);
        ridge = lockPrism(lockSection(lock, w, h), o2, f.n, f.u, f.s, cs0 - 0.01, cs1 + 0.01);
        groove = lockPrism(lockSection(lock, w, h, clear), o2, f.n, f.u, f.s, cs0 - 1, cs1 + 1);
      }
      const rIn = ridge.intersect(shape.clone()).intersect(cellB.clone());
      const gIn = groove.intersect(cellB.clone());
      const nA = PA.fuse(rIn), nB = PB.cut(gIn);
      if (safeVolume(nA) > 0 && safeVolume(nB) > 0) { piece.set(f.a, nA); piece.set(f.b, nB); made++; }
      else { skipped++; }
    } catch (e) { skipped++; }
  }
  cells.forEach((c) => c.solid.delete());
  const ids = [...piece.keys()].sort((a, b) => a - b);
  const shapes = ids.map((k) => { const sh = piece.get(k); if (!ang) return sh; const r = sh.rotate(ang, ctr, [0, 0, 1]); return r; });
  shape.delete();
  return { shapes, made, skipped, counts };
}
function puzzleGet(node) {
  const key = stableKey({ src: node.src, p: node.p });
  let hit = puzzleMemo.get(key);
  if (!hit) {
    const src = evalNode(node.src);
    hit = puzzleBuild(src, node.p || {});
    puzzleMemo.set(key, hit);
    while (puzzleMemo.size > 3) { const k0 = puzzleMemo.keys().next().value; puzzleMemo.get(k0).shapes.forEach((sh) => { try { sh.delete(); } catch (e) {} }); puzzleMemo.delete(k0); }
  }
  return hit;
}
function puzzlePiece(node) {
  const hit = puzzleGet(node);
  const sh = hit.shapes[node.idx | 0];
  if (!sh) throw new Error("This puzzle piece is no longer there: make the puzzle again.");
  return sh.clone();
}
// for the Puzzlefier panel: how many pieces, their boxes, and how many locks were made
export function puzzleInfo(node) {
  const hit = puzzleGet({ src: node.src, p: node.p });
  return { count: hit.shapes.length, made: hit.made, skipped: hit.skipped, counts: hit.counts, boxes: hit.shapes.map((sh) => { const b = bboxOf(sh); return [b.min, b.max]; }), vols: hit.shapes.map((sh) => safeVolume(sh)) };
}

// ---------------------------------------------------------------- storage from a shape
// The shape made into storage with exact solid modelling (clean, true faces and exact
// clearances), not a grid: stacked bins that lock with a lip, or a case with shelves and drawers
// that pull out of the front (-Y) whose fronts are the shape's own front. Works in the world's
// directions (p.rot: the body's turn), and gives each piece back in the body's own coordinates.
// Shapes that stand straight up (an extruded outline, a box, a cylinder…) are worked in 2D: the
// outline moved in by the wall, exactly. Other shapes use a 3D offset; if even that can't be
// made, it says so and the app falls back to the older grid method.
const storageMemo = new Map();
function storageGet(node) {
  const key = stableKey({ src: node.src, p: node.p });
  let hit = storageMemo.get(key);
  if (!hit) {
    hit = storageBuild(evalNode(node.src), node.p || {});
    storageMemo.set(key, hit);
    while (storageMemo.size > 3) { const k0 = storageMemo.keys().next().value; storageMemo.get(k0).parts.forEach((q) => { try { q.shape.delete(); } catch (e) {} }); storageMemo.delete(k0); }
  }
  return hit;
}
function storagePiece(node) {
  const hit = storageGet(node);
  const q = hit.parts[node.idx | 0];
  if (!q) throw new Error("This storage piece is no longer there: make the storage again.");
  return q.shape.clone();
}
export function storageInfo(node) {
  const hit = storageGet({ src: node.src, p: node.p });
  const nSolids = (sh) => { let k = 0; try { for (const x of sh.solids || []) { k++; x.delete && x.delete(); } } catch (e) { k = 1; } return k || 1; };
  return { parts: hit.parts.map((q) => ({ name: q.name, color: q.color, vol: safeVolume(q.shape), solids: nSolids(q.shape) })), info: hit.info, how: hit.how };
}
const slabZ = (a, b, B) => R.makeBox([B.min[0] - 50, B.min[1] - 50, a], [B.max[0] + 50, B.max[1] + 50, b]);
function cutOK(a, b) { if (!b) return a; const r = a.cut(b); return r; }
function fuseOK(a, b) { if (!b) return a; return a.fuse(b); }
function commonOK(a, b) { const r = commonAll(a, b); if (!r) throw new Error("Storage: a cut didn't work on this shape"); return r; }
// jumpstart-3d: a merge that changes the volume is wrong (it took a quarter off a trophy's baseball: a sphere with a split seam), so the shape stays as it was
function cleanSolid(sh) {
  const v = safeVolume(sh); // measured first: the merge can touch the shape it is given
  const u = unified(sh);
  if (!u) return sh;
  if (Math.abs(safeVolume(u) - v) > 1e-3 * Math.abs(v)) { u.delete(); return sh; }
  return u;
}
// the flat outline at the bottom of a shape that stands straight up, or null
function uprightProfile(S, B) {
  const eps = 1e-4 * Math.max(1, B.max[2] - B.min[2]);
  const caps = [];
  for (const f of S.faces) {
    let ok = false;
    try {
      const plane = f.geomType === "PLANE";
      const n = f.normalAt(); const nz = n.z; n.delete && n.delete();
      const c = f.center; const cz = c.z; c.delete && c.delete();
      if (plane && Math.abs(Math.abs(nz) - 1) < 1e-6) {
        if (Math.abs(cz - B.min[2]) < eps) { caps.push(f); continue; }
        if (Math.abs(cz - B.max[2]) < eps) ok = true;
      } else {
        ok = true;
        for (const [u, v] of [[0.2, 0.2], [0.8, 0.5], [0.5, 0.8], [0.5, 0.5]]) if (Math.abs(pointNormal(f, u, v).n[2]) > 1e-5) { ok = false; break; } // jumpstart-3d: pointNormal, was normalAt(q)
      }
    } catch (e) { ok = false; }
    f.delete();
    if (!ok) { caps.forEach((x) => x.delete()); return null; }
  }
  if (caps.length !== 1) { caps.forEach((x) => x.delete()); return null; }
  return caps[0];
}
// the turn that brings each side to the front (-Y), column-major
export const STORAGE_SIDE_ROT = {
  back: [-1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  left: [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  right: [0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  top: [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1],
  bottom: [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1],
};
const STORAGE_SIDE_NAME = { front: "front", back: "back", left: "left side", right: "right side", top: "top", bottom: "bottom" };
function storageBuild(src, p) {
  const o = { style: "bins", n: 3, wall: 2.4, floor: 2, clear: 0.3, lip: 5, lid: true, finger: true, ...p };
  // drawers out of another side: the shape is turned so that side faces the front (-Y), worked
  // out, and turned back
  // (the top and the bottom: the shape is tipped forward or back so that face is the front; the
  // drawers then stack front to back and pull straight up or down)
  let rot = p.rot || null;
  // jumpstart-3d: from a file it could be anything; the way back assumes a pure turn
  if (rot) {
    const col = (i) => [rot[i * 4], rot[i * 4 + 1], rot[i * 4 + 2]], [a, b, c] = [0, 1, 2].map(col), near = (x, y) => Math.abs(x - y) < 1e-4;
    if (!(rot.length === 16 && rot.every(Number.isFinite) && near(Vec.dot(a, a), 1) && near(Vec.dot(b, b), 1) && near(Vec.dot(c, c), 1) && near(Vec.dot(a, b), 0) && near(Vec.dot(a, c), 0) && near(Vec.dot(b, c), 0)
      && near(a[0] * (b[1] * c[2] - b[2] * c[1]) - b[0] * (a[1] * c[2] - a[2] * c[1]) + c[0] * (a[1] * b[2] - a[2] * b[1]), 1) && near(rot[12], 0) && near(rot[13], 0) && near(rot[14], 0))) throw new Error("Storage: this body's turn is damaged. Make the storage again.");
  }
  const Rz = o.style === "drawers" ? STORAGE_SIDE_ROT[o.side || "front"] || null : null;
  if (Rz) {
    const Rb = rot || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    // Rz · Rb (column-major)
    const m = new Array(16).fill(0);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let v = 0; for (let k = 0; k < 4; k++) v += Rz[k * 4 + i] * Rb[j * 4 + k]; m[j * 4 + i] = v; }
    rot = m;
  }
  let S = rot ? transformShape(src, rot) : src;
  S = cleanSolid(S);
  const B = bboxOf(S);
  const z0 = B.min[2], z1 = B.max[2], H = z1 - z0;
  const t = Math.max(0.8, +o.wall || 2.4), c = Math.max(0.05, +o.clear || 0.3), fl = Math.max(0.8, +o.floor || 2), n = Math.max(1, Math.min(10, Math.round(+o.n || 3))), L = Math.max(2, +o.lip || 5);
  const vS = safeVolume(S);
  let F = uprightProfile(S, B);
  // an outline made of long free-form curves (a traced or freehand outline) is too much for the
  // exact offset: it's redrawn as a fine chain of straight pieces (0.3 mm long at most, within
  // a few thousandths of a mm of the curve), which offsets quickly and exactly. Where the
  // pieces meet smoothly the display hides the joins.
  if (F && profileHeavy(F)) {
    const P = polygonFace(F, 0.15);
    // the shape itself is then the same straight-sided outline, so every cut works on flat faces
    if (P) { F.delete(); F = P; S.delete(); S = prism2(F, z0, H); }
  }
  // the inside, moved in by d from the outside (exactly, in 2D, for upright shapes)
  const innerCache = new Map();
  const inner = (d) => {
    const k = d.toFixed(5);
    if (innerCache.has(k)) return innerCache.get(k).clone();
    let sh = null;
    if (F) {
      const f2 = moveFace(F, d); // jumpstart-3d: was insetFace
      if (!f2) throw new Error(`The wall (${d.toFixed(1)} mm) is too thick for this shape: make it thinner.`);
      const base = f2.translate([0, 0, -1]);
      sh = R.basicFaceExtrusion(base, new R.Vector([0, 0, H + 2]));
      base.delete();
    } else {
      const dc = clearOfRadii(S, d); // jumpstart-3d: shell hang guard
      sh = dc ? offsetSolid(S, -dc, vS, false) : null;
      if (!sh) throw new Error("GRID: this shape's inside can't be offset exactly");
    }
    innerCache.set(k, sh);
    return sh.clone();
  };
  const parts = [];
  const colors = ["#5b8fd6", "#e0a43a", "#6cbf84", "#d46a8c", "#8a7fd6", "#4fb8b3", "#d9875b", "#9bb85a"];
  // An upright outline without holes: every piece is a stack of flat slabs (the outline, a ring
  // between two outlines…) extruded and glued together: exact, and many times quicker than
  // cutting solids, so even a traced outline with hundreds of edges takes seconds.
  let holesInF = 0;
  if (F) { for (const w of F.wires) { holesInF++; w.delete(); } holesInF--; }
  // (drawers out of the top or the bottom are worked out by the general way, which opens them
  // toward the top)
  const upDown = o.style === "drawers" && (o.side === "top" || o.side === "bottom");
  if (F && !holesInF && !upDown) {
    const r = storageStacked(S, F, B, o, { t, c, fl, n, L, z0, z1, H, colors });
    S.delete(); F.delete();
    innerCache.forEach((x) => x.delete());
    finish(r.parts, rot);
    return r;
  }
  if (o.style !== "drawers") try { // jumpstart-3d: try
    if (!F && !o.lid) throw new Error("GRID: an open top on a shape that isn't upright");
    if (H < n * (L + c + fl + 2)) throw new Error(`These ${n} bins would be too short to hold anything: use fewer bins or a shorter lip.`);
    const cut = (m) => z0 + (H * m) / n, lid = o.lid && n > 1;
    for (let tier = 0; tier < n; tier++) {
      const a = tier ? cut(tier) : z0 - 1, b = tier < n - 1 ? cut(tier + 1) : z1 + 1, top = tier === n - 1, isLid = top && lid;
      const floorZ = tier ? a + L + c + fl : z0 + fl;
      let piece = commonOK(S.clone(), slabZ(a, b, B));
      // the hollow: open on top (a lid is open underneath and closed by the skin on top)
      const cavTop = isLid ? z1 - (F ? fl : 0) : (top ? z1 + 2 : b + 1);
      const cav = commonOK(inner(t), slabZ(isLid ? a - 1 : floorZ, cavTop, B));
      piece = cutOK(piece, cav);
      // above a lower bin: a rebate (the inner half of the wall taken off) for its lip
      if (tier) piece = cutOK(piece, commonOK(inner(t / 2), slabZ(a - 1, a + L + c, B)));
      // the lip: the inner half of the wall standing up into the bin above, less the clearance
      if (!top) { const ring = cutOK(commonOK(inner(t / 2 + c), slabZ(b - 0.01, b + L, B)), inner(t)); piece = fuseOK(piece, ring); }
      parts.push({ name: isLid ? "Lid" : `Bin ${tier + 1}`, color: colors[tier % colors.length], shape: cleanSolid(piece) });
      if (!validSolid(parts[tier].shape)) throw new Error("GRID: a bin of this shape didn't come out sound"); // jumpstart-3d
    }
    innerCache.forEach((x) => x.delete()); S.delete(); if (F) F.delete();
    finish(parts, rot);
    return { parts, how: F ? "exact" : "exact3d", info: `${n} ${lid ? "pieces: " + (n - 1) + " bin" + (n > 2 ? "s" : "") + " and a lid" : "bins"}, each locking onto the one below with a ${L} mm lip.` };
  } catch (e) {
    // jumpstart-3d: an engine exception (it has no words) or a broken bin means this shape needs the grid method, which the app tries for "GRID:"
    parts.forEach((q) => q.shape.delete()); innerCache.forEach((x) => x.delete()); S.delete(); if (F) F.delete();
    throw e instanceof Error && e.message && !(e instanceof WebAssembly.RuntimeError) ? e : new Error("GRID: this shape's bins can't be cut exactly");
  }
  // ---------------- drawers in a case (upright shapes)
  if (!F || holesInF || upDown) {
    const r = storageGeneral(S, B, o, { t, c, fl, n, z0, z1, H, colors, vS });
    S.delete(); if (F) F.delete();
    innerCache.forEach((x) => x.delete());
    finish(r.parts, rot);
    return r;
  }
  const Fi = insetFace(F, t);
  if (!Fi) throw new Error(`The wall (${t} mm) is too thick for this shape: make it thinner.`);
  // where the drawers go: the inside, plus everything in front of it (-Y) inside the outline:
  // the case can have nothing there, or the drawers couldn't slide out. That front part of the
  // outline becomes the drawer fronts.
  const sweep = sweepFrontFace(Fi);
  const openF = commonAll(prism2(F, z0 - 1, 1), prism2(sweep, z0 - 1, 1));
  sweep.delete();
  if (!openF) throw new Error("No drawer fits: the inside of this shape doesn't reach the front (-Y).");
  const openFace = bottomFaceOf(openF, z0 - 1); openF.delete();
  // the case's walls (sides and back) in 2D, and the same grown by the clearance
  const zi0 = z0 + t, zi1 = z1 - t;
  if (!(zi1 - zi0 > n * (fl + 2 * c + 4) + (n - 1) * t)) throw new Error(`${n} drawers don't fit in this height: use fewer drawers.`);
  const levels = [];
  const gap = (zi1 - zi0 - (n - 1) * t) / n;
  for (let m = 0; m < n; m++) { const lo = zi0 + m * (gap + t); levels.push([lo, lo + gap]); }
  // the case: the shape less each level's opening
  let caseS = S.clone();
  const openSolids = levels.map(([lo, hi]) => prism2(openFace, lo, hi - lo));
  for (const os of openSolids) caseS = cutOK(caseS, os);
  parts.push({ name: "Case", color: "#9aa3ad", shape: cleanSolid(caseS) });
  // the walls the drawer must clear: outline less the opening, grown by the clearance
  const wallsBig = (() => {
    const w = prism2(F, z0 - 2, H + 4).cut(prism2(openFace, z0 - 3, H + 6));
    // grown sideways only: offset in 3D by c then cut to height (the walls are upright)
    const g = offsetSolid(w, c, safeVolume(w), true);
    w.delete();
    return g;
  })();
  levels.forEach(([lo, hi], m) => {
    let d = prism2(openFace, lo + c, hi - lo - 2 * c);
    if (wallsBig) d = cutOK(d, wallsBig);
    // hollow: the drawer's own walls; open on top
    const dFace = bottomFaceOf(d, lo + c);
    const cavF = dFace ? moveFace(dFace, t) : null; // jumpstart-3d: was insetFace
    if (dFace) dFace.delete();
    if (cavF) { const cv = prism2(cavF, lo + c + fl, hi - lo + 1); cavF.delete(); d = cutOK(d, cv); }
    // a finger hole through the front, a little above the middle
    if (o.finger !== false) {
      const bb = bboxOf(d), hz = hi - lo - 2 * c, r = Math.max(4, Math.min(13, hz * 0.17));
      const cx = frontX(d, S, (bb.min[0] + bb.max[0]) / 2), cz = lo + c + hz * 0.62;
      const cyl = R.makeCylinder(r, (bb.max[1] - bb.min[1]) * 0.5 + 2, [cx, bb.min[1] - 1, cz], [0, 1, 0]);
      const keep = prism2(Fi, z0 - 2, H + 4); // only through the front, not the inside
      const hole = cyl.cut(keep); keep.delete();
      d = cutOK(d, hole);
    }
    parts.push({ name: "Drawer " + (m + 1), color: colors[m % colors.length], shape: cleanSolid(d) });
  });
  if (wallsBig) wallsBig.delete();
  openSolids.forEach((x) => x.delete());
  openFace.delete(); Fi.delete(); F.delete();
  innerCache.forEach((x) => x.delete());
  finish(parts, rot);
  return { parts, how: "exact", info: `A case with ${n} drawer${n > 1 ? "s" : ""} that pull out of the ${STORAGE_SIDE_NAME[o.side || "front"] || "front"}${o.finger !== false ? ", each with a finger hole" : ""}.` };
  function finish(list, r) {
    if (!r) return;
    // back into the body's own directions (r is a pure turn: its inverse is its transpose)
    const inv = [r[0], r[4], r[8], 0, r[1], r[5], r[9], 0, r[2], r[6], r[10], 0, 0, 0, 0, 1];
    for (const q of list) q.shape = transformShape(q.shape, inv);
  }
}
function profileHeavy(face) {
  let n = 0, free = 0;
  for (const e of face.edges) { n++; let g = ""; try { g = e.geomType; } catch (err) {} if (g === "BSPLINE_CURVE" || g === "BEZIER_CURVE" || g === "OTHER_CURVE") free++; e.delete(); }
  return n > 60 || free > 4;
}
// Douglas–Peucker on a closed ring: drop points within tol of the line through their neighbours
function simplifyRing(ring, tol) {
  const n = ring.length;
  if (n < 8) return ring;
  // split at the point farthest from the first, so each half is an open run
  let far = 0, fd = -1;
  for (let i = 1; i < n; i++) { const d = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]); if (d > fd) { fd = d; far = i; } }
  const run = (a, b) => { // indices a..b (wrapping), returns kept indices excluding b
    const idx = []; for (let i = a; ; i = (i + 1) % n) { idx.push(i); if (i === b) break; }
    const keep = new Uint8Array(idx.length); keep[0] = keep[idx.length - 1] = 1;
    const stack = [[0, idx.length - 1]];
    while (stack.length) {
      const [s0, e0] = stack.pop(); const A = ring[idx[s0]], Bp = ring[idx[e0]];
      const dx = Bp[0] - A[0], dy = Bp[1] - A[1], L = Math.hypot(dx, dy) || 1e-12;
      let md = -1, mi = -1;
      for (let i = s0 + 1; i < e0; i++) { const P = ring[idx[i]]; const d = Math.abs((P[0] - A[0]) * dy - (P[1] - A[1]) * dx) / L; if (d > md) { md = d; mi = i; } }
      if (md > tol) { keep[mi] = 1; stack.push([s0, mi], [mi, e0]); }
    }
    return idx.filter((_, i) => keep[i] && i < idx.length - 1);
  };
  return [...run(0, far), ...run(far, 0)].map((i) => ring[i]);
}
function polygonFace(face, step) {
  const z = face.center.z;
  { let len = 0; for (const e of face.edges) { try { len += e.length; } catch (err) {} e.delete(); } step = Math.max(step, len / 6000); } // jumpstart-3d: at most about 6000 pieces round a very long outline
  const rings = [];
  for (const w of face.wires) {
    // the wire's edges in order round the loop
    const pieces = [];
    for (const e of w.edges) {
      let g = "", len = 0;
      try { g = e.geomType; len = e.length; } catch (err) {}
      const k = g === "LINE" ? 1 : Math.max(4, Math.ceil(len / step));
      const pts = [];
      for (let i = 0; i <= k; i++) { try { const v = e.pointAt(i / k); pts.push([v.x, v.y]); v.delete && v.delete(); } catch (err) {} }
      e.delete();
      if (pts.length > 1) pieces.push({ line: true, pts });
    }
    w.delete();
    const loop = chainPieces(pieces);
    if (!loop) continue;
    const ring = [loop.start];
    for (const pc of loop.pieces) for (const q of pc.pts.slice(1)) { const l = ring[ring.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 1e-6) ring.push(q); }
    if (Math.hypot(ring[0][0] - ring[ring.length - 1][0], ring[0][1] - ring[ring.length - 1][1]) < 1e-6) ring.pop();
    // fewer pieces where the outline is nearly straight (stays within 0.01 mm of the curve)
    const simple = simplifyRing(ring, 0.01);
    if (simple.length >= 3) rings.push({ ring: simple, area: Math.abs(loop.area) });
  }
  if (!rings.length) return null;
  rings.sort((a, b) => b.area - a.area);
  const wire = (ring) => { const sk = new R.BlueprintSketcher(); sk.movePointerTo(ring[0]); for (let i = 1; i < ring.length; i++) sk.lineTo(ring[i]); return sk.close(); };
  const bp = rings.length === 1 ? wire(rings[0].ring) : new R.CompoundBlueprint(rings.map((r) => wire(r.ring)));
  try { return new R.Drawing(bp).sketchOnPlane("XY", z).face(); } catch (e) { return null; }
}


// Drawers in any shape (a ball, an egg, a figure…): each drawer is an upright box-like piece
// that fits inside the shape all the way up its level (the overlap of the shape's slices at
// that level, moved in by the wall), so it can slide straight out; its front is the shape's own
// surface. Levels go where the shape is wide enough: on a round shape the drawers don't reach
// the narrow top and bottom. The rest of the case is hollowed out (when the shape's inside can
// be offset) so it isn't a solid lump.
function sectionFaceAt(S, z, B) {
  const d = 0.05;
  const r = commonAll(S.clone(), slabZ(z, z + d, B));
  if (!r) return null;
  let best = null, ba = 0;
  for (const f of r.faces) {
    let keep = false, a = 0;
    try { const c = f.center; keep = f.geomType === "PLANE" && Math.abs(c.z - z) < 1e-4; if (keep) a = R.measureArea(f); } catch (e) {}
    if (keep && a > ba) { if (best) best.delete(); best = f; ba = a; } else f.delete();
  }
  r.delete();
  return best ? { f: best, a: ba } : null;
}
function storageGeneral(S, B, o, k) {
  const { t, c, fl, n, z0, z1, H, colors } = k;
  if (!o.pull) o.pull = o.finger === false ? "none" : "finger";
  // the shape's slices up its height: where it's wide enough for drawers
  const K = 28, areas = [];
  for (let i = 0; i <= K; i++) { const z = z0 + t + ((H - 2 * t) * i) / K; const sf = sectionFaceAt(S, z, B); areas.push({ z, a: sf ? sf.a : 0 }); if (sf) sf.f.delete(); }
  const amax = Math.max(...areas.map((q) => q.a));
  if (!(amax > 0)) throw new Error("No drawer fits in this shape.");
  let iMax = areas.findIndex((q) => q.a === amax), lo = iMax, hi = iMax;
  const enough = (q) => q.a >= amax * 0.45;
  while (lo > 0 && enough(areas[lo - 1])) lo--;
  while (hi < K && enough(areas[hi + 1])) hi++;
  const zA = areas[lo].z, zB = areas[hi].z;
  if (!(zB - zA > n * (fl + 2 * c + 4) + (n - 1) * t)) throw new Error(`${n} drawers don't fit in this shape's wide part: use fewer drawers.`);
  const gap = (zB - zA - (n - 1) * t) / n, levels = [];
  for (let m = 0; m < n; m++) { const a = zA + m * (gap + t); levels.push([a, a + gap]); }
  const parts = [], knobs = [], opens = [];
  levels.forEach(([a, b], m) => {
    // the room that's inside the shape (by a wall) at every height of the level
    let D = null;
    for (let s2 = 0; s2 <= 4; s2++) {
      const z = a + ((b - a) * s2) / 4;
      const sf = sectionFaceAt(S, Math.min(z, b - 0.06), B);
      if (!sf) { if (D) D.delete(); D = null; break; }
      const inF = moveFace(sf.f, t); // jumpstart-3d: was insetFace
      sf.f.delete();
      if (!inF) { if (D) D.delete(); D = null; break; }
      if (!D) D = inF; else { const zz = D.center.z; const moved = prism2(inF, zz, 0.001); inF.delete(); const fl2 = bottomFaceOf(moved, zz); moved.delete(); const nd = fl2 ? faceOp2(D, fl2, "common") : null; if (fl2) fl2.delete(); D.delete(); D = nd; if (!D) break; }
    }
    if (!D) return;
    const Dz = prism2(D, 0, 0.001); const Df = bottomFaceOf(Dz, 0); Dz.delete(); D.delete(); D = Df;
    if (!D) return;
    D = frontWindow(D);
    const open = sweepFrontFace(D);
    opens.push([open, a, b, D]);
  });
  if (!opens.length) throw new Error("No drawer fits in this shape.");
  // the case: the shape less the openings, hollowed inside away from them when it can be
  let caseS = S.clone();
  for (const [open, a, b] of opens) { const P = prism2(open, a, b - a); const nc = caseS.cut(P); P.delete(); caseS.delete(); caseS = nc; }
  try {
    const tc = clearOfRadii(S, t); // jumpstart-3d: shell hang guard
    const inner = tc ? offsetSolid(S, -tc, k.vS, false) : null;
    if (inner) {
      let hollow = inner;
      for (const [open, a, b] of opens) { const g = moveFace(open, -t); const P = prism2(g || open, a - t, b - a + 2 * t); if (g) g.delete(); const nh = hollow.cut(P); P.delete(); hollow.delete(); hollow = nh; }
      const nc = caseS.cut(hollow); hollow.delete();
      if (safeVolume(nc) > 1) { caseS.delete(); caseS = nc; } else nc.delete();
    }
  } catch (e) {}
  parts.push({ name: "Case", color: "#9aa3ad", shape: cleanSolid(caseS) });
  opens.forEach(([open, a, b, D], m) => {
    // the drawer: the shape inside its opening less the clearance (its front is the shape's own
    // surface), hollowed: a floor, its own walls, open on top
    const oc = moveFace(open, c);
    const outerP = prism2(oc || open, a + c, b - a - 2 * c);
    if (oc) oc.delete();
    let d = commonAll(S.clone(), outerP);
    if (!d) return;
    // (the work is done turned so the drawers come out toward -Y; out of the top, a drawer is a
    // lift-out bin open at the top: open toward -Y here; out of the bottom, a cup whose floor is
    // the shape's bottom, open at the top: open toward +Y here)
    const hz = b - a - 2 * c;
    if (o.side === "top" || o.side === "bottom") {
      const cav = moveFace(open, c + t);
      if (cav) {
        let P = prism2(cav, a + c + t, hz - 2 * t);
        cav.delete();
        if (o.side === "bottom") {
          // open at the back: the cavity runs on out of the back; its floor is the shape's own
          // surface moved in by the floor thickness
          const bbP = bboxOf(P), back = R.makeBox([bbP.min[0], (bbP.min[1] + bbP.max[1]) / 2, a + c + t], [bbP.max[0], bbP.max[1] + 500, b - c - t]);
          const ext = P.fuse(back); back.delete(); P.delete();
          const Sb = S.clone().translate([0, fl, 0]);
          P = commonAll(ext, Sb) || ext; if (P !== ext) ext.delete(); Sb.delete();
        }
        const nd = d.cut(P); P.delete(); d.delete(); d = nd;
      }
    } else {
      const cav = moveFace(D, t + c);
      if (cav) { const P = prism2(cav, a + c + fl, b - a + 1); cav.delete(); const nd = d.cut(P); P.delete(); d.delete(); d = nd; }
    }
    const bb = bboxOf(d);
    if (o.side === "top" && o.pull !== "none") {
      // a lift-out bin: a handle bar across its open top, just under the rim
      const bar = handleBar(d, S, B, a + c + hz / 2, hz, t);
      if (bar) { const nd = d.fuse(bar); bar.delete(); d.delete(); d = nd; }
    } else if (o.pull === "knob" || o.pull === "knobOff") {
      const r2 = addPull(d, [(bb.min[0] + bb.max[0]) / 2, bb.min[1] - 50, a + c + hz * 0.5], [0, 1, 0], o.pull, { c, hz, thick: t, S, z: a + c + hz * 0.5 });
      d = r2.shape;
      if (r2.extra) knobs.push({ name: "Knob " + (m + 1), color: "#d9875b", shape: r2.extra });
    } else if (o.pull === "finger") {
      const r = Math.max(4, Math.min(13, hz * 0.17)), cx = frontX(d, S, (bb.min[0] + bb.max[0]) / 2), cz = a + c + hz * 0.62;
      const cyl = R.makeCylinder(r, (bb.max[1] - bb.min[1]) / 2, [cx, bb.min[1] - 1, cz], [0, 1, 0]);
      const keepIn = prism2(D, z0 - 2, H + 4); const hole = cyl.cut(keepIn); keepIn.delete(); cyl.delete();
      const nd = d.cut(hole); hole.delete(); d.delete(); d = nd;
    }
    parts.push({ name: "Drawer " + (m + 1), color: colors[m % colors.length], shape: cleanSolid(d) });
  });
  parts.push(...knobs);
  opens.forEach(([open, , , D]) => { open.delete(); D.delete(); });
  const sideName = STORAGE_SIDE_NAME[o.side || "front"] || "front";
  const pullTxt = o.side === "top" ? (o.pull !== "none" ? ": lift-out bins, open at the top, each with a handle bar" : ": lift-out bins, open at the top") : o.side === "bottom" ? ": cups open at the top, their floor the shape's bottom" + (o.pull === "finger" ? ", each with a finger hole" : o.pull === "knob" ? ", each with a knob" : o.pull === "knobOff" ? ", with knobs that push in (print them separately)" : "") : o.pull === "finger" ? ", each with a finger hole" : o.pull === "knob" ? ", each with a knob" : o.pull === "knobOff" ? ", with knobs that push into their fronts (print them separately)" : "";
  return { parts, how: "exact", info: `A case with ${opens.length} drawer${opens.length > 1 ? "s" : ""} that pull out of the ${sideName}${pullTxt}, in the shape's wide middle.` };
}
// ---- storage as stacks of slabs (upright outlines)
function outerWireOf(face) { return face.clone().outerWire(); }
// the band between two outlines (inner inside outer): the inner wire must run the other way
function ringFace(outer, inner) {
  const want = R.measureArea(outer) - R.measureArea(inner);
  for (const flip of [true, false]) {
    const w = outerWireOf(inner);
    const h = flip ? R.cast(w.wrapped.Reversed()) : w;
    const f = R.makeFace(outerWireOf(outer), [h]);
    if (Math.abs(R.measureArea(f) - want) < Math.max(1e-6, want * 1e-4)) return f;
    f.delete();
  }
  throw new Error("Storage: couldn't make a wall from the outline");
}
// a flat face moved out (d > 0) or in (d < 0) by |d|
function offsetFace(face, d) {
  if (d < 0) return insetFace(face, -d);
  let a0 = 0; try { a0 = R.measureArea(face); } catch (e) { return null; }
  for (const sgn of [1, -1]) {
    let mk = null;
    try {
      mk = new OC.BRepOffsetAPI_MakeOffset(face.wrapped, OC.GeomAbs_JoinType.GeomAbs_Arc, false);
      mk.Perform(sgn * d, 0);
      if (!mk.IsDone()) continue;
      const sh = R.cast(mk.Shape());
      const wires = sh instanceof R.Wire ? [sh] : [...(sh.wires || [])];
      const made = [];
      for (const w of wires) { try { const f = R.makeFace(w); made.push({ w, a: R.measureArea(f) }); f.delete(); } catch (e) {} }
      if (!made.length) continue;
      made.sort((p, q) => q.a - p.a);
      if (!(made[0].a > a0 + 1e-6)) continue;
      return R.makeFace(made[0].w, made.slice(1).map((x) => x.w));
    } catch (e) { continue; } finally { if (mk) mk.delete(); }
  }
  return null;
}
// jumpstart-3d: a level flat face moved in (d > 0) or out (d < 0) with its holes: the outline and each hole are moved on their own, the holes the other way,
// and the holes are cut out again. (OpenCascade's own offset of a face with holes grew a hole it had to shrink, lost one that met the outline, and gave
// round holes that no later cut could use: Storage from Shape of a box with a hole failed.) Null when nothing is left
function moveFace(face, d) {
  const step = (f, by) => (by > 0 ? insetFace(f, by) : offsetFace(f, -by));
  const outer = outerWireOf(face), all = face.wires, holes = all.filter((w) => !w.isSame(outer)).map((w) => R.makeFace(w));
  all.forEach((w) => w.delete());
  let out = null;
  try {
    if (!holes.length) return step(face, d);
    const whole = R.makeFace(outer);
    out = step(whole, d); whole.delete();
    for (const h of holes) {
      if (!out) break;
      const g = step(h, -d);
      if (!g) { if (d > 0) { out.delete(); out = null; } continue; } // (a hole that closes up when the face grows is gone)
      const next = faceOp2(out, g, "cut");
      g.delete(); out.delete(); out = next;
    }
    return out;
  } finally { holes.forEach((h) => h.delete()); outer.delete(); }
}
// prisms of [face, z from, z to] glued into one solid
function stackSlabs(list) {
  const solids = list.filter(([f, a, b]) => f && b - a > 1e-6).map(([f, a, b]) => prism2(f, a, b - a));
  if (!solids.length) throw new Error("Storage: nothing to make");
  if (solids.length === 1) return solids[0];
  const op = new OC.BRepAlgoAPI_Fuse();
  const L1 = new OC.NCollection_List_TopoDS_Shape(); L1.Append(solids[0].wrapped);
  const L2 = new OC.NCollection_List_TopoDS_Shape(); for (const x of solids.slice(1)) L2.Append(x.wrapped);
  try {
    op.SetArguments(L1); op.SetTools(L2);
    // the slabs only touch at their flat ends: "glue" mode joins them much faster
    try { op.SetGlue(OC.BOPAlgo_GlueEnum.BOPAlgo_GlueShift); } catch (e) {}
    op.Build();
    if (op.HasErrors()) throw new Error("Storage: the layers didn't join");
    const sh = R.cast(op.Shape());
    const u = unified(sh);
    if (u) { sh.delete(); return u; }
    return sh;
  } finally { op.delete(); L1.delete(); L2.delete(); solids.forEach((x) => x.delete()); }
}
// a 2D boolean of two flat faces (cut or common), done on thin slabs
function faceOp2(a, b, kind) {
  const z = a.center.z;
  const A = prism2(a, z, 1), Bs = prism2(b, z - 1, 3);
  let r = null;
  try { r = kind === "cut" ? A.cut(Bs) : commonAll(A, Bs); } finally { if (kind !== "cut") A.delete(); Bs.delete(); }
  if (!r) return null;
  const u = unified(r); if (u) { r.delete(); r = u; }
  const f = bottomFaceOf(r, z);
  r.delete();
  return f;
}
// the middle of a drawer's front: the drawer's faces that face forward and are the shape's own
// outside, their middle by area and the way they face on average. A knob there is centred on the
// front you see (on any shape, not where the drawer's box is centred), at the height asked for.
function frontMiddle(part, S, zAt) {
  let A = 0, cx = 0, cy = 0, cz = 0, nx = 0, ny = 0, nz = 0;
  for (const f of part.faces) {
    try {
      const { p: qa, n: na } = pointNormal(f, 0.5, 0.5); // jumpstart-3d: was normalAt(pointOnSurface(0.5, 0.5))
      // facing the front (not up or down), and the shape's own outside: just out from it is
      // 0.3 from the shape
      if (na[1] < -0.05 && Math.abs(na[2]) < 0.85) {
        const o = [qa[0] + na[0] * 0.3, qa[1] + na[1] * 0.3, qa[2] + na[2] * 0.3];
        const h = nearestOnBody(S, o), d = h ? Math.hypot(h.p[0] - o[0], h.p[1] - o[1], h.p[2] - o[2]) : 0;
        if (Math.abs(d - 0.3) < 0.08) {
          const a = R.measureArea(f), c = f.center;
          A += a; cx += c.x * a; cy += c.y * a; cz += c.z * a; nx += na[0] * a; ny += na[1] * a; nz += na[2] * a;
          c.delete && c.delete();
        }
      }
    } catch (e) {}
    f.delete();
  }
  if (!(A > 1e-6)) return null;
  const L = Math.hypot(nx, ny, nz) || 1;
  const N = [nx / L, ny / L, nz / L], C = [cx / A, cy / A, zAt != null ? zAt : cz / A];
  return { C, N, q: [C[0] + N[0] * 40, C[1] + N[1] * 40, zAt != null ? zAt : C[2] + N[2] * 40] };
}
// the x of a drawer's middle across its front (for a finger hole); the box middle if not found
function frontX(part, S, fallback) {
  try { const m = frontMiddle(part, S, null); if (m) return m.C[0]; } catch (e) {}
  return fallback;
}
// a pull on a drawer front or a lid: a finger hole, a knob made with it, or a knob that comes
// off (a peg through a hole in the front, the hole a clearance bigger). q: a point just in front
// of the surface; dirIn: the direction into the surface. Returns { shape, extra } (extra: the
// loose knob, or null).
function addPull(part, q, dirIn, mode, k) {
  const { c, hz, thick } = k;
  if (k.S) { try { const m = frontMiddle(part, k.S, k.z); if (m) q = m.q; } catch (e) {} }
  const at = nearestOnBody(part, q);
  if (!at) return { shape: part, extra: null };
  const n = at.n, p = at.p; // n: outward
  const r = Math.max(3, Math.min(6, hz * 0.09)), stem = Math.max(5, r * 1.4), head = r * 1.9;
  const make = (len, from) => {
    const st = R.makeCylinder(r, len, from, n);
    const hd = R.makeCylinder(head, r * 0.9, [from[0] + n[0] * len, from[1] + n[1] * len, from[2] + n[2] * len], n);
    const knob = fuseAllTools(st, [hd]); st.delete(); hd.delete();
    // soft edges on the knob when they can be made
    try { const f = knob.fillet(r * 0.3); if (f && safeVolume(f) > 0) { knob.delete(); return f; } } catch (err) {}
    return knob;
  };
  if (mode === "knob") {
    const kn = make(stem + 1, [p[0] - n[0], p[1] - n[1], p[2] - n[2]]);
    const f = fuseAllTools(part, [kn]); kn.delete();
    if (!f) return { shape: part, extra: null };
    part.delete();
    return { shape: cleanSolid(f), extra: null };
  }
  // detachable: a peg right through the front wall, its hole a clearance bigger
  const depth = thick + 0.01;
  const hole = R.makeCylinder(r + c, depth + 2, [p[0] - n[0] * (depth + 1), p[1] - n[1] * (depth + 1), p[2] - n[2] * (depth + 1)], n);
  const cut = part.cut(hole); hole.delete(); part.delete();
  const kn = make(stem + depth, [p[0] - n[0] * depth, p[1] - n[1] * depth, p[2] - n[2] * depth]);
  void dirIn;
  return { shape: cut, extra: kn };
}
function storageStacked(S, F, B, o, k) {
  const { t, c, fl, n, L, z0, z1, H, colors } = k;
  const memo = new Map();
  const In = (d) => { const key = d.toFixed(5); if (!memo.has(key)) { const f = insetFace(F, d); if (!f) throw new Error(`The wall (${d.toFixed(1)} mm) is too thick for this shape: make it thinner.`); memo.set(key, f); } return memo.get(key); };
  const parts = [], knobs = [];
  if (!o.pull) o.pull = o.finger === false ? "none" : "finger";
  try {
    if (o.style !== "drawers") {
      if (H < n * (L + c + fl + 2)) throw new Error(`These ${n} bins would be too short to hold anything: use fewer bins or a shorter lip.`);
      const cut = (m) => z0 + (H * m) / n, lid = o.lid && n > 1;
      const wall = ringFace(F, In(t)), rebate = ringFace(F, In(t / 2)), lip = ringFace(In(t / 2 + c), In(t));
      for (let tier = 0; tier < n; tier++) {
        const a = cut(tier), b = cut(tier + 1), top = tier === n - 1, isLid = top && lid;
        const list = [];
        if (isLid) list.push([rebate, a, a + L + c], [wall, a + L + c, z1 - fl], [F, z1 - fl, z1]);
        else {
          const floorZ = tier ? a + L + c + fl : z0 + fl;
          if (tier) list.push([rebate, a, a + L + c], [F, a + L + c, floorZ]);
          else list.push([F, z0, floorZ]);
          list.push([wall, floorZ, b]);
          if (!top) list.push([lip, b, b + L]);
        }
        let sh = stackSlabs(list);
        if (isLid && (o.pull === "knob" || o.pull === "knobOff")) {
          const bb = bboxOf(sh), cx = (bb.min[0] + bb.max[0]) / 2, cy = (bb.min[1] + bb.max[1]) / 2;
          const r2 = addPull(sh, [cx, cy, z1 + 50], [0, 0, -1], o.pull, { c, hz: Math.min(bb.max[0] - bb.min[0], bb.max[1] - bb.min[1]) * 0.6, thick: fl });
          sh = r2.shape;
          if (r2.extra) knobs.push({ name: "Lid knob", color: "#d9875b", shape: r2.extra });
        }
        parts.push({ name: isLid ? "Lid" : `Bin ${tier + 1}`, color: colors[tier % colors.length], shape: sh });
      }
      parts.push(...knobs);
      [wall, rebate, lip].forEach((f) => f.delete());
      return { parts, how: "exact", info: `${n} ${lid ? "pieces: " + (n - 1) + " bin" + (n > 2 ? "s" : "") + " and a lid" : "bins"}, each locking onto the one below with a ${L} mm lip.` };
    }
    // drawers in a case
    const Fi = In(t);
    const openFace = sweepFrontFace(Fi);
    const open = faceOp2(openFace, F, "common");
    openFace.delete();
    if (!open) throw new Error("No drawer fits: the inside of this shape doesn't reach the front (-Y).");
    const zi0 = z0 + t, zi1 = z1 - t;
    if (!(zi1 - zi0 > n * (fl + 2 * c + 4) + (n - 1) * t)) throw new Error(`${n} drawers don't fit in this height: use fewer drawers.`);
    const gap = (zi1 - zi0 - (n - 1) * t) / n, levels = [];
    for (let m = 0; m < n; m++) { const lo = zi0 + m * (gap + t); levels.push([lo, lo + gap]); }
    // the case: floor, walls round each opening, shelves, top
    const walls = faceOp2(F, open, "cut");
    if (!walls) throw new Error("Storage: couldn't make the case's walls");
    const caseList = [[F, z0, zi0]];
    levels.forEach(([lo, hi], m) => { caseList.push([walls, lo, hi]); caseList.push([F, hi, m < n - 1 ? levels[m + 1][0] : z1]); });
    parts.push({ name: "Case", color: "#9aa3ad", shape: stackSlabs(caseList) });
    // a drawer: the opening less the walls grown by the clearance; a floor, then its own walls
    const grown = offsetFace(walls, c);
    const dFace = grown ? faceOp2(open, grown, "cut") : insetFace(open, c);
    if (grown) grown.delete();
    if (!dFace) throw new Error("Storage: the clearance doesn't leave room for a drawer");
    const cav = insetFace(dFace, t);
    const dRing = cav ? ringFace(dFace, cav) : null;
    levels.forEach(([lo, hi], m) => {
      let d = stackSlabs(dRing ? [[dFace, lo + c, lo + c + fl], [dRing, lo + c + fl, hi - c]] : [[dFace, lo + c, hi - c]]);
      if (o.pull === "knob" || o.pull === "knobOff") {
        const bb = bboxOf(d), hz = hi - lo - 2 * c;
        const r2 = addPull(d, [(bb.min[0] + bb.max[0]) / 2, bb.min[1] - 50, lo + c + hz * 0.5], [0, 1, 0], o.pull, { c, hz, thick: t, S, z: lo + c + hz * 0.5 });
        d = r2.shape;
        if (r2.extra) knobs.push({ name: "Knob " + (m + 1), color: "#d9875b", shape: r2.extra });
      } else if (o.pull === "finger") {
        const bb = bboxOf(d), hz = hi - lo - 2 * c, r = Math.max(4, Math.min(13, hz * 0.17));
        const cx = frontX(d, S, (bb.min[0] + bb.max[0]) / 2), cz = lo + c + hz * 0.62;
        let ymax = bb.min[1];
        // through the front only: up to the inside
        const cyl = R.makeCylinder(r, Math.max(1, (bb.max[1] - bb.min[1]) / 2), [cx, bb.min[1] - 1, cz], [0, 1, 0]);
        const keep = prism2(Fi, z0 - 2, H + 4);
        const hole = cyl.cut(keep); keep.delete(); void ymax;
        d = d.cut(hole);
      }
      parts.push({ name: "Drawer " + (m + 1), color: colors[m % colors.length], shape: d });
    });
    parts.push(...knobs);
    [walls, dFace, open].forEach((f) => f.delete()); if (cav) cav.delete(); if (dRing) dRing.delete();
    const sideName = STORAGE_SIDE_NAME[o.side || "front"] || "front";
    const pullTxt = o.pull === "finger" ? ", each with a finger hole" : o.pull === "knob" ? ", each with a knob" : o.pull === "knobOff" ? ", with knobs that push into their fronts (print them separately)" : "";
    return { parts, how: "exact", info: `A case with ${n} drawer${n > 1 ? "s" : ""} that pull out of the ${sideName}${pullTxt}.` };
  } finally { memo.forEach((f) => f.delete()); }
}
// a handle bar across the open top of a lift-out bin (worked out turned, its top toward -Y): a
// round bar from side wall to side wall at height z, set in under the rim where the rim is
// lowest so it never stands out of the shape
function handleBar(d, S, B, z, hz, t) {
  try {
    const sf = sectionFaceAt(S, z, B);
    if (!sf) return null;
    const segs = [];
    for (const w of sf.f.wires) { for (const e of w.edges) { let prev = null; for (let i = 0; i <= 48; i++) { try { const v = e.pointAt(i / 48), q = [v.x, v.y]; v.delete && v.delete(); if (prev) segs.push([prev, q]); prev = q; } catch (err) {} } e.delete(); } w.delete(); }
    sf.f.delete();
    const frontAt = (x) => { let best = Infinity; for (const [a, b] of segs) { if ((a[0] - x) * (b[0] - x) > 0 || a[0] === b[0]) continue; const u = (x - a[0]) / (b[0] - a[0]); best = Math.min(best, a[1] + u * (b[1] - a[1])); } return best; };
    const bb = bboxOf(d), xa = bb.min[0] + t * 0.5, xb = bb.max[0] - t * 0.5;
    const r = Math.max(1.6, Math.min(3.5, hz * 0.1));
    let deep = -Infinity;
    for (let i = 0; i <= 40; i++) { const f = frontAt(xa + ((xb - xa) * i) / 40); if (f < Infinity) deep = Math.max(deep, f); }
    if (!(deep > -Infinity)) return null;
    const y = deep + r + 1.5;
    if (y + r > bb.max[1] - t - 2) return null;
    const cyl = R.makeCylinder(r, xb - xa, [xa, y, z], [1, 0, 0]);
    // only where the drawer is (its walls hold the ends)
    const keep = R.makeBox([bb.min[0], bb.min[1] - 1, bb.min[2]], [bb.max[0], bb.max[1] + 1, bb.max[2]]);
    const Sc = S.clone(), inS = commonAll(cyl, Sc); cyl.delete(); Sc.delete();
    if (!inS) { keep.delete(); return null; }
    const out = commonAll(inS, keep); keep.delete();
    return out;
  } catch (e) { return null; }
}
// a flat face extruded straight up from z by h
function prism2(face, z, h) {
  const bz = face.center.z;
  const f = face.clone().translate([0, 0, z - bz]); // (translate uses up its shape)
  const sh = R.basicFaceExtrusion(f, new R.Vector([0, 0, h]));
  f.delete();
  return sh;
}
function bottomFaceOf(solid, z) {
  let best = null;
  for (const f of solid.faces) {
    let keep = false;
    try { const c = f.center; keep = f.geomType === "PLANE" && Math.abs(c.z - z) < 1e-4; } catch (e) {}
    if (keep && !best) best = f; else f.delete();
  }
  return best;
}
// a flat face (on a horizontal plane) and everything in front of it (toward -Y), as one face:
// the room a drawer needs to slide out. Built from the face's top edge, column by column; it is
// kept a hair below that edge, so the face itself (joined to it later) gives the exact back.
// A drawer on a round shape: only the part of the room whose front is near the front-most
// point, so the drawer's front faces forward (on a ball, about 45° each way, not right round
// the sides) and a knob or finger hole in its middle is plainly the middle. A flat-fronted room
// is kept whole.
function frontWindow(D) {
  try {
    const segs = [];
    for (const w of D.wires) { for (const e of w.edges) { let prev = null; for (let i = 0; i <= 48; i++) { try { const v = e.pointAt(i / 48), q = [v.x, v.y]; v.delete && v.delete(); if (prev) segs.push([prev, q]); prev = q; } catch (err) {} } e.delete(); } w.delete(); }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [a] of segs) { x0 = Math.min(x0, a[0]); x1 = Math.max(x1, a[0]); y0 = Math.min(y0, a[1]); y1 = Math.max(y1, a[1]); }
    const W = x1 - x0, Dp = y1 - y0;
    if (!(W > 1 && Dp > 1)) return D;
    // the front of the room above x: its lowest crossing
    const frontAt = (x) => { let best = Infinity; for (const [a, b] of segs) { if ((a[0] - x) * (b[0] - x) > 0 || a[0] === b[0]) continue; const t = (x - a[0]) / (b[0] - a[0]); best = Math.min(best, a[1] + t * (b[1] - a[1])); } return best; };
    const N = 120, xs = [], fy = [];
    for (let i = 0; i <= N; i++) { const x = x0 + 1e-6 + ((W - 2e-6) * i) / N; xs.push(x); fy.push(frontAt(x)); }
    let iF = 0; for (let i = 1; i <= N; i++) if (fy[i] < fy[iF] - 1e-9) iF = i;
    // the front-most stretch: the run of x round the front-most point (the middle of it, if the
    // front is flat) whose front is within 18% of the room's depth
    const lim = fy[iF] + Dp * 0.18;
    let iA = iF, iB = iF;
    while (iB < N && fy[iB + 1] <= lim) iB++;
    // (the middle of a flat front, not its first point)
    let iM = iF; { let i = iF, j = iF; const f1 = fy[iF] + Dp * 0.01; while (i > 0 && fy[i - 1] <= f1) i--; while (j < N && fy[j + 1] <= f1) j++; iM = Math.round((i + j) / 2); }
    iA = iM; iB = iM;
    while (iA > 0 && fy[iA - 1] <= lim) iA--;
    while (iB < N && fy[iB + 1] <= lim) iB++;
    let xa = xs[iA], xb = xs[iB];
    if (xb - xa > W * 0.9) return D;
    // never narrower than half the room, kept round the front-most point
    const xm = xs[iM], half = Math.max((xb - xa) / 2, W * 0.27);
    xa = Math.max(x0, Math.min(xa, xm - half)); xb = Math.min(x1, Math.max(xb, xm + half));
    const z = D.center.z;
    const sk = new R.BlueprintSketcher(); sk.movePointerTo([xa, y0 - 10]); sk.lineTo([xb, y0 - 10]); sk.lineTo([xb, y1 + 10]); sk.lineTo([xa, y1 + 10]);
    const rect = new R.Drawing(sk.close()).sketchOnPlane("XY", z).face();
    const nd = faceOp2(D, rect, "common"); rect.delete();
    if (nd) { D.delete(); return nd; }
  } catch (e) {}
  return D;
}
function sweepFrontFace(face) {
  // the face's outline as a fine polyline
  const loops = [];
  for (const w of face.wires) {
    const ring = [];
    for (const e of w.edges) { const seg = []; for (let i = 0; i <= 48; i++) { try { const v = e.pointAt(i / 48); seg.push([v.x, v.y]); v.delete && v.delete(); } catch (err) {} } e.delete(); ring.push(seg); }
    w.delete();
    loops.push(ring);
  }
  const segs = [];
  for (const ring of loops) for (const seg of ring) for (let i = 0; i + 1 < seg.length; i++) segs.push([seg[i], seg[i + 1]]);
  const z = face.center.z;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity;
  for (const [a] of segs) { x0 = Math.min(x0, a[0]); x1 = Math.max(x1, a[0]); y0 = Math.min(y0, a[1]); }
  // the top of the face above x: the highest crossing of the outline
  const topAt = (x) => {
    let best = -Infinity;
    for (const [a, b] of segs) {
      if ((a[0] - x) * (b[0] - x) > 0 || a[0] === b[0]) { if (a[0] === x) best = Math.max(best, a[1]); continue; }
      const t = (x - a[0]) / (b[0] - a[0]);
      best = Math.max(best, a[1] + t * (b[1] - a[1]));
    }
    return best;
  };
  // columns whose step stays under the top everywhere along them (so they never reach behind
  // the face into the back wall); the face itself, joined on, gives the exact back
  const K = 200, step = (x1 - x0) / K, low = [];
  for (let k = 0; k < K; k++) {
    let m = Infinity;
    for (let s2 = 0; s2 <= 6; s2++) { const x = Math.min(x1 - 1e-9, Math.max(x0 + 1e-9, x0 + (k + s2 / 6) * step)); const tp = topAt(x); if (tp > -Infinity) m = Math.min(m, tp); }
    low.push(m === Infinity ? y0 : m - 0.02);
  }
  const poly = [[x0, y0 - 50]];
  for (let k = 0; k < K; k++) { poly.push([x0 + k * step, low[k]]); poly.push([x0 + (k + 1) * step, low[k]]); }
  poly.push([x1, y0 - 50]);
  const sk = new R.BlueprintSketcher();
  sk.movePointerTo(poly[0]);
  for (let i = 1; i < poly.length; i++) if (Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]) > 1e-9) sk.lineTo(poly[i]);
  const sweep = new R.Drawing(sk.close()).sketchOnPlane("XY", z).face();
  // joined in 3D (thin slabs), which merges cleanly, then the bottom face taken back
  const a = prism2(sweep, z, 1), b = prism2(face, z, 1);
  sweep.delete();
  const both = fuseAllTools(a, [b]);
  a.delete(); b.delete();
  if (!both) throw new Error("Storage: couldn't work out where the drawers slide");
  const u = unified(both); if (u) both.delete();
  const sol = u || both;
  const f = bottomFaceOf(sol, z);
  sol.delete();
  if (!f) throw new Error("Storage: couldn't work out where the drawers slide");
  return f;
}

// ---------------------------------------------------------------- freehand router
// A groove cut along strokes drawn on the body. Each stroke stores, per point, where it lies on
// the surface (p), the surface's outward normal there (n) and how deep to cut (d), all in the
// body's own coordinates. Bits: "ball" (round bottom, sweeps a circle: works on any surface and
// any change of depth), "flat" (square bottom and straight walls) and "v" (a V-groove, like a
// scalpel or a V-bit; ang is the half angle). Strokes are split where they turn sharply, each
// piece is swept, and the ends and corners get the bit's own shape (a ball, a round end mill
// plunge or a cone), so the groove is clean wherever the bit stopped or turned.
const rV = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};
function routeSpine(pts) {
  if (pts.length === 2) return R.assembleWire([R.makeLine(pts[0], pts[1])]);
  try { return R.assembleWire([R.makeBSplineApproximation(pts, { tolerance: 0.005, degMin: 3, degMax: 3 })]); }
  catch (e) { return R.assembleWire([R.makeBSplineApproximation(pts, { tolerance: 0.05, degMin: 2, degMax: 3 })]); }
}
// thin out points closer than `gap` (a sweep's spline wiggles through bunched points)
function routeThin(st, gap) {
  const out = [st[0]];
  for (let i = 1; i < st.length - 1; i++) if (rV.len(rV.sub(st[i].p, out[out.length - 1].p)) >= gap) out.push(st[i]);
  const last = st[st.length - 1];
  if (rV.len(rV.sub(last.p, out[out.length - 1].p)) < gap * 0.5 && out.length > 1) out[out.length - 1] = last; else out.push(last);
  return out;
}
function routeSweep(bit, piece, r, ang, H) {
  const tan0 = rV.norm(rV.sub(piece[1].c, piece[0].c));
  const spine = routeSpine(piece.map((q) => q.c));
  let prof = null, aux = null;
  const ps = new OC.BRepOffsetAPI_MakePipeShell(spine.wrapped);
  try {
    if (bit === "ball") {
      prof = R.assembleWire([R.makeCircle(r, piece[0].c, tan0)]);
      // guided like the other bits: the plain (corrected Frenet) sweep of a circle along a
      // curve in space makes a tube the booleans misread on curved bodies
      aux = routeSpine(piece.map((q) => rV.add(q.c, rV.mul(q.n, H))));
      ps.SetMode(aux.wrapped, false, OC.BRepFill_TypeOfContact.BRepFill_NoContact);
    } else {
      const n0 = piece[0].n;
      const u = rV.norm(rV.cross(tan0, n0));
      const up = rV.norm(rV.cross(u, tan0)); // n0 made square to the path
      const b = piece[0].c;
      const top = rV.add(b, rV.mul(up, H));
      const half = bit === "v" ? Math.max(r, H * Math.tan(ang)) : r;
      const corners = bit === "v" ? [b, rV.add(top, rV.mul(u, half)), rV.add(top, rV.mul(u, -half))] : [rV.add(b, rV.mul(u, -r)), rV.add(b, rV.mul(u, r)), rV.add(top, rV.mul(u, r)), rV.add(top, rV.mul(u, -r))];
      const edges = corners.map((c, i) => R.makeLine(c, corners[(i + 1) % corners.length]));
      prof = R.assembleWire(edges);
      // the profile stays upright to the surface: guided by a copy of the path lifted along the normals
      aux = routeSpine(piece.map((q) => rV.add(q.c, rV.mul(q.n, H))));
      ps.SetMode(aux.wrapped, false, OC.BRepFill_TypeOfContact.BRepFill_NoContact);
    }
    ps.Add(prof.wrapped, false, false);
    const pr = new OC.Message_ProgressRange();
    ps.Build(pr); pr.delete();
    if (!ps.IsDone()) throw new Error("sweep failed");
    ps.MakeSolid();
    let o = R.cast(ps.Shape());
    let v = safeVolume(o);
    if (v < 0) { const rr = R.cast(o.wrapped.Reversed()); o.delete(); o = rr; v = safeVolume(o); }
    if (!(v > 1e-9)) { o.delete(); throw new Error("sweep failed"); }
    return o;
  } finally {
    ps.delete(); spine.delete();
    if (prof) prof.delete();
    if (aux) aux.delete();
  }
}
// the bit standing at one spot: what it cuts if it plunges there
// (a hair smaller than the sweep, so its surface never lies exactly on the sweep's: booleans
// misread surfaces that coincide, and 0.3% is far below what a printer can show)
function routeCap(bit, q, r0, ang, H) {
  const r = r0 * 0.997;
  if (bit === "ball") return R.makeSphere(r).translate(q.c);
  if (bit === "flat") return R.makeCylinder(r, H * 0.999, q.c, q.n);
  // a cone, apex down: a triangle turned about the normal
  const n = q.n, side = rV.norm(Math.abs(n[0]) < 0.9 ? rV.cross(n, [1, 0, 0]) : rV.cross(n, [0, 1, 0]));
  const top = rV.add(q.c, rV.mul(n, H));
  const half = Math.max(r, H * Math.tan(ang)) * 0.997;
  const w = R.assembleWire([R.makeLine(q.c, top), R.makeLine(top, rV.add(top, rV.mul(side, half))), R.makeLine(rV.add(top, rV.mul(side, half)), q.c)]);
  const f = R.makeFace(w);
  w.delete();
  const out = R.revolution(f, q.c, n, 360);
  f.delete();
  return out;
}
function routeTools(mod) {
  const bit = mod.bit === "flat" || mod.bit === "v" ? mod.bit : "ball";
  const r = Math.max(0.1, (mod.w || 3) / 2);
  const ang = (Math.max(5, Math.min(75, mod.ang ?? 30)) * Math.PI) / 180;
  const groups = []; // one list of tools per stroke
  for (const s of mod.strokes || []) {
    const P = s.p || [];
    if (!P.length) continue;
    const tools = [];
    groups.push(tools);
    const dMax = Math.max(...P.map((_, i) => (s.d && s.d[i] != null ? s.d[i] : mod.depth || 1)));
    // the bit reaches this far above the surface, so the groove opens cleanly at the top
    const H = dMax + Math.max(1, r * 2);
    let st = P.map((p, i) => {
      const n = rV.norm(s.n && s.n[i] ? s.n[i] : [0, 0, 1]);
      const d = Math.max(0.02, s.d && s.d[i] != null ? s.d[i] : mod.depth || 1);
      // ball: the centre of the ball; flat and V: the bottom of the cut
      const c = bit === "ball" ? rV.sub(p, rV.mul(n, d - r)) : rV.sub(p, rV.mul(n, d));
      return { p, n, d, c };
    });
    st = routeThin(st, Math.max(0.05, r * 0.35));
    // a loop that nearly meets itself is closed exactly (two caps almost on top of each other
    // trip up the booleans)
    if (st.length > 3 && rV.len(rV.sub(st[0].c, st[st.length - 1].c)) < Math.max(r, 0.2)) st[st.length - 1] = { ...st[0] };
    // split where the path turns sharply: one smooth sweep per piece, the bit's shape at the joins
    const pieces = [];
    let cur = [st[0]];
    for (let i = 1; i < st.length; i++) {
      cur.push(st[i]);
      if (i < st.length - 1) {
        const a = rV.norm(rV.sub(st[i].c, st[i - 1].c)), b = rV.norm(rV.sub(st[i + 1].c, st[i].c));
        if (rV.dot(a, b) < Math.cos((40 * Math.PI) / 180)) { pieces.push(cur); cur = [st[i]]; }
      }
    }
    pieces.push(cur);
    const caps = [];
    // a sweep that comes out broken (a closed loop, a twist) is tried again in two halves, and
    // if a short piece still won't sweep, the bit is stood at each of its points
    const sweepPiece = (pc, depth) => {
      const len = pc.reduce((L, q, i) => (i ? L + rV.len(rV.sub(q.c, pc[i - 1].c)) : 0), 0);
      caps.push(pc[0], pc[pc.length - 1]);
      if (pc.length < 2 || len <= 1e-3) return;
      const closed = pc.length > 3 && rV.len(rV.sub(pc[0].c, pc[pc.length - 1].c)) < 1e-6;
      if (!closed) {
        try {
          const o = routeSweep(bit, pc, r, ang, H);
          if (validSolid(o)) { tools.push(o); return; }
          o.delete();
        } catch (e) {}
      }
      if (depth < 3 && pc.length >= 4) {
        const mid = Math.floor(pc.length / 2);
        sweepPiece(pc.slice(0, mid + 1), depth + 1);
        sweepPiece(pc.slice(mid), depth + 1);
        return;
      }
      for (const q of routeThin(pc, r * 0.5)) caps.push(q);
    };
    for (const pc of pieces) sweepPiece(pc, 0);
    const seen = [];
    for (const q of caps) {
      if (seen.some((o) => rV.len(rV.sub(o.c, q.c)) < 1e-4)) continue;
      seen.push(q);
      tools.push(routeCap(bit, q, r, ang, H));
    }
  }
  return groups.filter((g) => g.length);
}
// One cut with all of a stroke's pieces as tools (the caps are a hair smaller than the sweeps, so
// no two tool surfaces coincide). If that quietly takes nothing away, the pieces go one by one.
function cutWithTools(shape, tools) {
  if (!tools.length) return shape;
  const v0 = safeVolume(shape);
  const args = new OC.NCollection_List_TopoDS_Shape(), tl = new OC.NCollection_List_TopoDS_Shape();
  args.Append(shape.wrapped);
  for (const t of tools) tl.Append(t.wrapped);
  const op = new OC.BRepAlgoAPI_Cut();
  try {
    op.SetArguments(args); op.SetTools(tl); op.SetRunParallel(false);
    const pr = new OC.Message_ProgressRange();
    op.Build(pr); pr.delete();
    if (op.IsDone() && !op.HasErrors()) {
      const out = solidsOnly(R.cast(op.Shape()));
      const v = safeVolume(out);
      if (v > 1e-9 && v < v0 - 1e-7) return out;
      out.delete();
    }
  } catch (e) {
  } finally { op.delete(); args.delete(); tl.delete(); }
  let cur = shape.clone();
  for (const t of tools) {
    try { const o = cur.clone().cut(t.clone()); const v = safeVolume(o); if (v > 1e-9 && v <= safeVolume(cur) + 1e-6) { cur.delete(); cur = o; } else o.delete(); } catch (e) {}
  }
  return cur;
}

// ---------------------------------------------------------------- modifiers
// jumpstart-3d: fill openings
let lastFillReport;
const fillReports = new Map();
// Retain reports recovered after eviction as well as reports made during a fill.
function rememberFillReport(key, report) {
  fillReports.set(key, report);
  if (fillReports.size > 30) fillReports.delete(fillReports.keys().next().value);
}
// The key evalNode caches a node's B-rep under (it includes the mesh detail for a body with a Manifold result in it); every fill report is stored and read
// under this one key, so a build never analyses twice and never returns another detail's report.
const fillKey = (node) => stableKey(node) + qualityKey(node);
// The report of every Fill openings feature of a built body, on both routes (OpenCascade and Manifold).
function attachFillReports(node, mesh) {
  for (const [i, mod] of (node.mods || []).entries()) if (mod.t === "fillopen" && !NOTES.includes("ℹskip:" + (mod.id || ""))) { // jumpstart-3d: skipped steps must not get reports
    const prefix = { ...node, mods: node.mods.slice(0, i + 1) }, key = fillKey(prefix);
    let report = fillReports.get(key);
    if (!report) {
      const before = evalNode({ ...prefix, mods: prefix.mods.slice(0, -1) });
      try {
        report = chooseOpenings(analyseOpenings(before, mod.plane), mod.keep);
        rememberFillReport(key, report);
      } catch (e) {
        report = null; // jumpstart-3d: his 3.0 skips a broken step and builds the rest: an analysis that throws here must not fail the whole body
      } finally {
        before.delete();
      }
    }
    if (report) (mesh.fillReports ||= {})[mod.id] = report; // jumpstart-3d: no report for a skipped step
  }
}
const BEND_TOO_DETAILED = "Bend: this shape has too many triangles to bend smoothly. Choose a lower detail for the bend, or bend a simpler part."; // jumpstart-3d
function applyMod(shape, mod, node) { // jumpstart-3d: STEP parts (#173). node: only keeppiece with src "import" reads it
  switch (mod.t) {
    // jumpstart-3d: fill openings
    case "fillopen": {
      const result = fillOpenings(shape, mod, fixSolid);
      lastFillReport = result.report;
      return result.shape;
    }
    case "honeycomb": {
      const out = paperHoneycomb(shape, mod);
      if (out !== shape) shape.delete();
      return out;
    }
    case "bend": {
      // Bender (fold like sheet metal, or curve into an arc): the exact shape is meshed (closed,
      // shared points), sliced finely across the bend, every point moved, and a solid made again
      checkBendStep(mod); // jumpstart-3d: a damaged step (u: -1e12, NaN, q: "constructor") is a friendly error, not a hang
      if (!(Math.abs(+mod.angle || 0) > 1e-6)) return shape;
      const ms = meshForExport(shape, mod.q || "standard");
      const out = bendMesh(ms.vertices, ms.triangles, mod);
      if (out.capped) throw new Error(BEND_TOO_DETAILED); // jumpstart-3d: the zone could not be cut finer at all: a coarse bend would be wrong, so say so
      const s2 = solidFromMesh(out.V, out.I);
      if (!(safeVolume(s2) > 1e-9)) { s2.delete(); throw new Error("Bend: this shape couldn't be bent into a solid. Try a smaller angle or a bigger radius."); }
      shape.delete();
      return s2;
    }
    case "route": {
      // stroke by stroke: each stroke's pieces fused into one tool, then cut
      const groups = routeTools(mod);
      let cur = shape;
      for (const tools of groups) {
        try {
          const out = cutWithTools(cur, tools);
          if (out !== cur) { cur.delete(); cur = out; }
        } finally { tools.forEach((t) => { try { t.delete(); } catch (e) {} }); }
      }
      return cur;
    }
    case "fillet":
    case "chamfer": {
      // one or more selection sets, each with its own size; a fillet's radius can be
      // constant, variable (start to end) or set by chord length, like Fusion 360
      const isF = mod.t === "fillet";
      const sets = mod.sets && mod.sets.length ? mod.sets : [{ edges: mod.edges || [], r: isF ? mod.r : mod.d }];
      const radius = new Map(); // edge hash -> radius config
      for (const set of sets) {
        const hits = matchEdges(shape, set.edges || []);
        for (const h of hits) radius.set(h, set);
      }
      if (!radius.size) throw new Error(`${isF ? "Fillet" : "Chamfer"}: its edges no longer exist`);
      const chordOf = isF && sets.some((x) => x.rt === "chord") ? chordRadii(shape, radius) : null;
      const refFace = !isF && sets.some((x) => x.ct && x.ct !== "equal") ? chamferFaces(shape, radius) : null;
      const valueOf = (h, k) => {
        const set = radius.get(h);
        if (!set) return null;
        if (!isF) {
          const fh = refFace && refFace.get(h);
          if (fh != null && set.ct === "angle") return { distance: set.r * k, angle: Math.max(1, Math.min(89, set.ang ?? 45)), selectedFace: (f) => f.when(({ element }) => element.hashCode === fh) };
          if (fh != null && set.ct === "two") return { distances: [set.r * k, (set.r2 ?? set.r) * k], selectedFace: (f) => f.when(({ element }) => element.hashCode === fh) };
          return set.r * k;
        }
        if (set.rt === "variable") return [set.r * k, (set.r2 ?? set.r) * k];
        if (set.rt === "chord") return (chordOf.get(h) || set.r) * k;
        if (set.rt === "points" && set.pts && set.pts.length) return { pts: set.pts, k, r: set.r * k };
        return set.r * k;
      };
      const free = isF && sets.some((x) => x.rt === "points" && x.pts && x.pts.length);
      const attempt = (k) => {
        const fn = (e) => valueOf(e.hashCode, k);
        const out = free ? filletWith(shape, fn) : isF ? shape.fillet(fn) : shape.chamfer(fn);
        // OpenCascade sometimes "succeeds" with a broken solid (loose faces, gaps) when the size
        // is too big: count that as a failure, so the fallback and the size hint take over
        if (!roundingSane(out, shape)) { out.delete(); throw new Error("fillet made a broken solid"); }
        return out;
      };
      let out;
      try {
        out = attempt(1);
      } catch (e) {
        // the whole set failed together: round the edges one at a time instead, keep every edge
        // that works, and say which ones stayed sharp (a fillet that only partly fits is far more
        // useful than none). Only when not one edge works does the size message below appear.
        let part = null;
        // Smart: each edge gets the biggest size that fits (or is left sharp), fillet or chamfer
        if (mod.smart) { try { part = smartRound(shape, sets, valueOf, isF); } catch (err) { part = null; } }
        else try { part = isF && radius.size > 1 ? filletOneByOne(shape, sets, valueOf) : null; } catch (err) { part = null; }
        if (part) { shape.delete(); return part; }
        // find roughly the largest size that does fit, so the message can say what to use
        let lo = 0, hi = 1;
        const t0 = Date.now();
        for (let n = 0; n < 7 && Date.now() - t0 < 2500; n++) {
          const mid = (lo + hi) / 2;
          try { const r = attempt(mid); r.delete(); lo = mid; } catch (err) { hi = mid; }
        }
        const main = sets[0].r;
        const fit = Math.floor(main * lo * 0.98 * 10) / 10;
        const what = isF ? "Fillet radius" : "Chamfer distance";
        throw new Error(`${what} ${main} mm is too large for the selected edges.` + (fit > 0 ? ` The largest that fits is about ${fit} mm.` : " Try a much smaller size."));
      }
      shape.delete();
      return out;
    }
    case "hole": {
      const spots = mod.at && mod.at.length ? mod.at : [{ p: mod.p, n: mod.n }];
      let cur = shape;
      for (const s of spots) {
        const tool = holeTool(cur, { ...mod, p: s.p, n: s.n });
        const out = cur.cut(tool);
        tool.delete(); cur.delete();
        cur = out;
      }
      // tapped holes: a modeled thread on each hole's wall
      if (mod.tapped && mod.pitch > 0) {
        for (const s of spots) {
          const c = holeWallCenter(cur, s.p, s.n, mod.dia / 2);
          if (!c) continue;
          cur = applyMod(cur, { t: "thread", face: { c, t: "CYLINDRE" }, pitch: mod.pitch, length: mod.through ? 0 : mod.depth, clear: mod.clear || 0, g: mod.g }); // jumpstart-3d: g
        }
      }
      return cur;
    }
    case "bool": {
      const tool = transformShape(evalNode(mod.tool), mod.m);
      let out;
      // Clearance: the gap must take away at least what the part itself takes away; on very
      // complex free-form parts the grown part can come out wrong and remove far too little
      if (mod.op === "cut" && mod.src === "clearance") {
        out = shape.cut(tool);
        const plainTool = { ...mod.tool, children: (mod.tool.children || []).map((c) => ({ ...c, node: { ...c.node, mods: (c.node.mods || []).filter((q) => !(q.t === "offset" && q.all)) } })) };
        let vPlain = NaN;
        try { const pt = transformShape(evalNode(plainTool), mod.m); const pc = shape.cut(pt); vPlain = safeVolume(pc); pc.delete(); pt.delete(); } catch (e) {}
        if (isFinite(vPlain) && safeVolume(out) > vPlain + Math.max(1e-3, vPlain * 1e-4)) {
          out.delete(); tool.delete();
          throw new Error(`Clearance: the geometry engine couldn't make the ${mod.gap || ""} mm gap around ${mod.other || "the other part"} (that part is too complex to grow). Delete this Clearance and offset the touching faces with Offset face instead.`);
        }
      } else if (mod.op === "cut") out = robustCut(shape, tool);
      else if (mod.op === "intersect") { try { out = shape.intersect(tool); } catch (e) { tool.delete(); throw new Error("The geometry engine couldn't intersect these shapes. Try moving or resizing one slightly, so their faces don't line up exactly."); } }
      else {
        // join: a tool made of many solids (a pattern of ribs, say) is fused in one go, and the
        // result is checked, so the tools can never just disappear
        const parts = solidsOf(tool);
        out = fuseMany([shape.clone(), ...parts.map((x) => x.clone())]);
        for (const x of parts) x.delete();
      }
      tool.delete();
      if (out) { const c = dropSheets(out); if (c) { out.delete(); out = c; } }
      if (out && mod.op === "cut" && isNew(mod)) { const c = dropCrumbs(out, shape); if (c) { out.delete(); out = c; } }
      shape.delete(); // jumpstart-3d: after dropCrumbs, which looks at the solids it had
      return out;
    }
    case "piece": {
      // one piece of a body a cut went right through (the others became their own bodies): the
      // solid whose middle is nearest the one recorded, of a like size
      if (!Array.isArray(mod.c) || !(mod.c.length === 3 && mod.c.every(Number.isFinite))) throw new Error("This piece step is damaged. Delete it from the timeline."); // jumpstart-3d
      { const c = dropSheets(shape); if (c) { shape.delete(); shape = c; } } // jumpstart-3d: mesh.pieces was counted without zero-thickness sheets too
      const parts = solidsOf(shape);
      shape.delete();
      // jumpstart-3d: n: how many pieces the cut made when they were separated; all: every piece's { c, v } (the same list on each body), i: this body's.
      // The pieces are matched to the list one to one, so after an edit no two bodies show the same piece and none is lost without a word
      const count = Array.isArray(mod.all) ? mod.all.length : mod.n;
      if (count > 0 && parts.length !== count) {
        const now = parts.length;
        parts.forEach((x) => x.delete());
        throw new Error(`This cut now leaves ${now} piece${now === 1 ? "" : "s"}, it left ${count} when they were separated. Undo the change, or delete the separated pieces and separate them again.`);
      }
      if (Array.isArray(mod.all) && mod.all[mod.i]) {
        const at = matchPieces(parts.map((x) => ({ c: centerOfMass(x), v: Math.abs(safeVolume(x)) || 0 })), mod.all)[mod.i];
        const mine = parts[at].clone();
        parts.forEach((x) => x.delete());
        return mine;
      }
      let best = null, bd = Infinity;
      for (const x of parts) {
        const v = Math.abs(safeVolume(x)) || 0, c = centerOfMass(x);
        const ratio = mod.v > 0 ? Math.max(v / mod.v, mod.v / Math.max(v, 1e-12)) : 1;
        const d = Math.hypot(c[0] - mod.c[0], c[1] - mod.c[1], c[2] - mod.c[2]) + (ratio > 3 ? 1e6 : 0) + Math.log(ratio);
        if (d < bd) { bd = d; best = x; }
      }
      const out = best ? best.clone() : null;
      parts.forEach((x) => x.delete());
      if (!out) throw new Error("This piece is no longer there");
      return out;
    }
    // jumpstart-3d: a persisted piece selector re-evaluates the copied history.
    case "keeppiece": {
      if (mod.src === "import" && node) return importPart(shape, mod, node); // jumpstart-3d: STEP parts (#173)
      const pieces = solidPieces(shape);
      shape.delete();
      if (mod.sole && pieces.length !== mod.count) {
        // jumpstart-3d: a lone kept piece (the rest were near-empty films): keep the significant solids, whatever the count is now
        let keep = pieces.filter(p => !isNearEmpty(Math.abs(safeVolume(p)), (() => { try { return R.measureArea(p); } catch (e) { return 0; } })()));
        if (!keep.length) keep = pieces;
        pieces.forEach(p => { if (!keep.includes(p)) p.delete(); });
        return keep.length === 1 ? keep[0] : R.makeCompound(keep);
      }
      if (pieces.length !== mod.count || !Number.isInteger(mod.piece) || mod.piece < 0 || mod.piece >= pieces.length) {
        pieces.forEach(p => p.delete());
        throw new Error(`Keep piece ${mod.piece + 1}: expected ${mod.count} separate solids, found ${pieces.length}. Undo the upstream change or recreate Combine/Group.`);
      }
      const keep = pieces[mod.piece];
      pieces.forEach(p => { if (p !== keep) p.delete(); });
      return keep;
    }
    case "halfspace": {
      // Split body: keep the part of the body on one side of a plane (body coordinates)
      const p = mod.plane, n = Vec.norm(p.n).map((v) => v * (mod.side < 0 ? -1 : 1));
      const B = 1e4;
      const x = perpTo(n, null);
      const sk = R.drawRectangle(2 * B, 2 * B).sketchOnPlane(new R.Plane(p.o, x, n));
      const slab = sk.extrude(B);
      const out = shape.intersect(slab);
      shape.delete(); slab.delete();
      if (!(Math.abs(safeVolume(out)) > 1e-9)) { out.delete(); throw new Error("Split body: nothing of the body is on this side of the plane"); }
      return out;
    }
    case "sketchsplit": {
      // Split body with a sketch: the curves are pushed straight through the body (along the
      // sketch's normal) and cut it apart. Pieces are sorted to a side: inside / outside a closed
      // shape, or left / right of an open line. This body keeps mod.side.
      const w = sweepPath(mod.curves);
      const L = 4e3, n = Vec.norm(mod.plane.n);
      const moved = R.cast(w.translate(-n[0] * L / 2, -n[1] * L / 2, -n[2] * L / 2).wrapped);
      const pr = new OC.BRepPrimAPI_MakePrism(moved.wrapped, new OC.gp_Vec(n[0] * L, n[1] * L, n[2] * L), false, true);
      const sheet = R.cast(pr.Shape());
      pr.delete();
      const sp = new OC.BRepAlgoAPI_Splitter();
      const args = new OC.NCollection_List_TopoDS_Shape(); args.Append(shape.wrapped);
      const tools = new OC.NCollection_List_TopoDS_Shape(); tools.Append(sheet.wrapped);
      sp.SetArguments(args); sp.SetTools(tools); sp.Build();
      const all = R.cast(sp.Shape());
      sp.delete(); sheet.delete();
      const pieces = [];
      const ex = new OC.TopExp_Explorer(all.wrapped, OC.TopAbs_ShapeEnum.TopAbs_SOLID, OC.TopAbs_ShapeEnum.TopAbs_SHAPE);
      for (; ex.More(); ex.Next()) pieces.push(R.cast(OC.TopoDS.Solid(ex.Current())));
      ex.delete();
      if (pieces.length < 2) { pieces.forEach((p) => p.delete()); throw new Error("Split body: the sketch doesn't cut through the body"); }
      // which side of the sketch a piece is on, measured in the sketch plane
      const P = mod.plane, y = Vec.cross(n, Vec.norm(P.x)), x = Vec.norm(P.x);
      const to2 = (q) => { const d = Vec.sub(q, P.o); return [Vec.dot(d, x), Vec.dot(d, y)]; };
      const poly = mod.poly;
      const inside = (pt) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if (a[1] > pt[1] !== b[1] > pt[1] && pt[0] < ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
      const leftOf = (pt) => {
        let bd = Infinity, side = 0;
        for (let i = 0; i < poly.length - 1; i++) {
          const a = poly[i], b = poly[i + 1], dx = b[0] - a[0], dy = b[1] - a[1];
          const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
          const d = Math.hypot(a[0] + dx * t - pt[0], a[1] + dy * t - pt[1]);
          if (d < bd) { bd = d; side = dx * (pt[1] - a[1]) - dy * (pt[0] - a[0]); }
        }
        return side > 0;
      };
      const distTo = (pt) => { let bd = Infinity; const m = mod.closed ? poly.length : poly.length - 1; for (let i = 0; i < m; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1]; const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); bd = Math.min(bd, Math.hypot(a[0] + dx * t - pt[0], a[1] + dy * t - pt[1])); } return bd; };
      const keep = [];
      for (const pc of pieces) {
        // a corner of the piece far from the sketch tells which side the whole piece is on
        let q = to2(centerOfMass(pc));
        try {
          const ms = pc.mesh({ tolerance: 2, angularTolerance: 0.6 });
          let bd = distTo(q); // the centre counts too (a solid inside a closed shape has no far corners)
          for (let i = 0; i < ms.vertices.length; i += 3) { const v = to2([ms.vertices[i], ms.vertices[i + 1], ms.vertices[i + 2]]); const d = distTo(v); if (d > bd) { bd = d; q = v; } }
        } catch (e) { /* keep the centre */ }
        const a = mod.closed ? inside(q) : leftOf(q);
        if ((mod.side === "a") === a) keep.push(pc); else pc.delete();
      }
      all.delete(); shape.delete();
      if (!keep.length) throw new Error("Split body: nothing of the body is on this side of the sketch");
      let out = keep[0];
      for (let i = 1; i < keep.length; i++) { const f = out.fuse(keep[i]); out.delete(); keep[i].delete(); out = f; }
      return out;
    }
    case "splitface": {
      // Split face: draw dividing edges onto the picked faces; the body stays one solid
      const faces = shape.faces;
      const picked = [];
      for (const q of mod.faces || []) {
        let best = null, bd = Infinity;
        for (const f of faces) {
          if (q.t && f.geomType !== q.t) continue;
          if (f.geomType === "PLANE" && q.n) { let nn; try { nn = unitT(f.normalAt().toTuple()); } catch (e) { continue; } if (nn[0] * q.n[0] + nn[1] * q.n[1] + nn[2] * q.n[2] < 0.999) continue; }
          const d = dist(f.center.toTuple(), q.c);
          if (d < bd) { bd = d; best = f; }
        }
        if (best && !picked.includes(best)) picked.push(best);
      }
      if (!picked.length) { faces.forEach((f) => f.delete()); throw new Error("Split face: the picked face no longer exists"); }
      // the splitting tool: a plane, or sketch curves pushed along their sketch's normal into a sheet
      let sheet = null;
      if (mod.curves && mod.curves.length) {
        const w = sweepPath(mod.curves);
        const L = 2e3, n = Vec.norm(mod.dir || [0, 0, 1]);
        const moved = R.cast(w.translate(-n[0] * L, -n[1] * L, -n[2] * L).wrapped);
        const pr = new OC.BRepPrimAPI_MakePrism(moved.wrapped, new OC.gp_Vec(n[0] * 2 * L, n[1] * 2 * L, n[2] * 2 * L), false, true);
        sheet = R.cast(pr.Shape());
        pr.delete();
      }
      const edges = new OC.NCollection_List_TopoDS_Shape();
      let count = 0;
      for (const f of picked) {
        const sec = mod.plane
          ? new OC.BRepAlgoAPI_Section(f.wrapped, new OC.gp_Pln(new OC.gp_Pnt(mod.plane.o[0], mod.plane.o[1], mod.plane.o[2]), new OC.gp_Dir(mod.plane.n[0], mod.plane.n[1], mod.plane.n[2])), true)
          : new OC.BRepAlgoAPI_Section(f.wrapped, sheet.wrapped, true);
        const res = R.cast(sec.Shape());
        const ne = res.edges.length;
        if (ne) { edges.Append(res.wrapped); count += ne; }
        sec.delete();
      }
      faces.forEach((f) => f.delete());
      if (sheet) sheet.delete();
      if (!count) throw new Error("Split face: the splitting tool doesn't cross the picked faces");
      const sp = new OC.BRepAlgoAPI_Splitter();
      const args = new OC.NCollection_List_TopoDS_Shape();
      args.Append(shape.wrapped);
      sp.SetArguments(args); sp.SetTools(edges);
      sp.Build();
      let out = R.cast(sp.Shape());
      sp.delete();
      // the splitter wraps its result in a compound: take the solid back out
      if (out.wrapped.ShapeType() === OC.TopAbs_ShapeEnum.TopAbs_COMPOUND) {
        const ex = new OC.TopExp_Explorer(out.wrapped, OC.TopAbs_ShapeEnum.TopAbs_SOLID, OC.TopAbs_ShapeEnum.TopAbs_SHAPE);
        if (ex.More()) { const so = R.cast(OC.TopoDS.Solid(ex.Current())); ex.delete(); out = so; } else ex.delete();
      }
      shape.delete();
      return out;
    }
    case "smartremove": { const out = smartRemove(shape, mod); shape.delete(); return out; }
    case "offset": {
      // Offset face (Fusion's Press Pull): push a face out (+) or in (-). Works on flat
      // and curved faces: the face is thickened into a slab that is added or removed.
      const dist0 = mod.d || 0;
      if (Math.abs(dist0) < 1e-6) return shape;
      // every face (picked with a selection window): the whole body grows or shrinks, with
      // round outside corners when it grows, like a solid offset in other CAD apps. Slabs face by
      // face would leave notches at every edge and corner.
      if (mod.all) {
        const vIn = safeVolume(shape);
        const out = offsetSolid(shape, dist0, vIn, dist0 > 0, false, !isNew(mod)); // jumpstart-3d: isNew
        if (!out) throw new Error(dist0 > 0 ? "Offset face couldn't grow the whole body by this distance. Try a smaller distance." : "Offset face couldn't shrink the whole body by this distance: it may be thinner than twice the distance somewhere.");
        // the engine can return a wrong shape for very complex free-form bodies: the volume must
        // change by about the surface area × the distance (corners and narrow parts change it
        // somewhat, so a wide margin)
        let area = NaN;
        try { area = R.measureArea(shape); } catch (e) {}
        const change = safeVolume(out) - vIn, expect = area * dist0;
        if (isFinite(expect) && Math.abs(expect) > 1e-6 && !(change / expect > 0.5 && change / expect < 1.6)) {
          out.delete();
          throw new Error("The geometry engine couldn't offset this whole body correctly (it is too complex). Offset some of its faces instead, or use a smaller distance.");
        }
        return out;
      }
      // New body: just the material the offset adds (pushed out) or takes away (pulled in), as a
      // body of its own; the original body is left as it was
      const slabOnly = mod.out === "slab";
      let slabs = null;
      let cur = shape;
      for (const q of mod.faces || []) {
        const faces = cur.faces;
        let best = null, bd = Infinity;
        for (const f of faces) {
          const t = f.geomType;
          if (q.t && t !== q.t) continue;
          if (t === "PLANE" && q.n) {
            let n;
            try { n = unitT(f.normalAt().toTuple()); } catch (e) { continue; }
            if (n[0] * q.n[0] + n[1] * q.n[1] + n[2] * q.n[2] < 0.999) continue;
          }
          const d = dist(f.center.toTuple(), q.c);
          if (d < bd) { bd = d; best = f; }
        }
        if (!best) { faces.forEach((f) => f.delete()); throw new Error("Offset face: the picked face no longer exists"); }
        // a cylinder or sphere split into several faces is offset as one surface, like Fusion
        const sig = surfaceSig(best);
        const group = sig ? faces.filter((f) => f === best || sameSurface(surfaceSig(f), sig)) : [best];
        let slab = null;
        for (const f of group) {
          const piece = thickenFace(f, dist0, q);
          if (!slab) slab = piece;
          else { const u = slab.fuse(piece); slab.delete(); piece.delete(); slab = u; }
        }
        faces.forEach((f) => f.delete());
        if (slabOnly) {
          if (!slabs) slabs = slab;
          else { const u = slabs.fuse(slab); slabs.delete(); slab.delete(); slabs = u; }
          continue;
        }
        let out;
        try { out = dist0 > 0 ? cur.fuse(slab) : cur.cut(slab); }
        catch (e) { slab.delete(); throw new Error("Offset face couldn't be built with this distance"); }
        slab.delete();
        cur.delete();
        cur = out;
      }
      if (slabOnly) {
        if (!slabs) throw new Error("Offset face: pick at least one face");
        // pulled in: what is cut away (the slab inside the body); pushed out: what is added
        const out = dist0 > 0 ? slabs.cut(shape.clone()) : slabs.intersect(shape.clone());
        shape.delete();
        if (!(safeVolume(out) > 1e-9)) { out.delete(); throw new Error("Offset face: the new body came out empty. Try the other direction (a positive or negative distance)."); }
        return out;
      }
      return cur;
    }
    case "shell": {
      const t = Math.abs(mod.th || 1);
      const dir = mod.dir === "out" || mod.dir === "both" ? mod.dir : "in";
      // faces to remove are stored by their center; pick the nearest face for each
      const bb = bboxOf(shape);
      const faces = shape.faces;
      const cands = faces.map((f) => ({ h: f.hashCode, c: f.center.toTuple() }));
      faces.forEach((f) => f.delete());
      const open = new Set();
      for (const q of mod.faces || []) {
        let best = null, bd = Infinity;
        for (const c of cands) { const d = dist(c.c, q.c); if (d < bd) { bd = d; best = c; } }
        if (best && bd < Math.max(0.5, Math.hypot(...bb.size) * 0.05)) open.add(best.h);
      }
      if ((mod.faces || []).length && !open.size) throw new Error("Shell: the faces to remove weren't found. Edit the shell and pick them again.");
      if (mod.chain) tangentChain(shape, open);
      // removing every face leaves nothing to keep: make a closed, hollow body instead
      if (open.size >= cands.length) open.clear();
      const vIn = safeVolume(shape);
      let out = shellSolid(shape, t, open, dir, vIn, mod.method || "auto", mod.detail || 1, isNew(mod));
      if (!out) throw new Error(`Shell: couldn't make a ${t} mm wall here. Try a thinner wall${dir === "in" ? ", or Outside" : ""}${mod.method && mod.method !== "auto" && mod.method !== "field" ? ", or the Any shape method" : ""}.`);
      // drain holes through the bottom of a closed hollow
      if (mod.drain && !open.size) {
        const d = drainHoles(out, shape, t, dir, mod.drain);
        if (d) { out.delete(); out = d; }
      }
      shape.delete();
      return out;
    }
    case "emboss": {
      const tool = embossTool(mod, shape);
      // jumpstart-3d: narrow cylinder letters are separate tools, including overlapping pairs.
      const tools = Array.isArray(tool) ? tool : [tool];
      let out;
      try {
        if (mod.mode === "deboss") out = cutAll(shape, tools);
        else out = Array.isArray(tool) ? fuseAllTools(shape, tools) : shape.fuse(tool);
      } finally { tools.forEach((t) => t.delete()); }
      if (!out) throw new Error("The text couldn't be cut into this face");
      shape.delete();
      return out;
    }
    case "wrap": {
      const r = wrapTool(shape, mod);
      let out;
      const op = (a, list) => (mod.mode === "cut" ? cutAll(a, list) : fuseAllTools(a, list));
      try {
        out = op(shape, r.tools);
        if (!out || !(safeVolume(out) > 1e-9)) {
          // one awkward piece can spoil the lot: add them one at a time, leaving out any that fail
          if (out) out.delete();
          let acc = shape, bad = 0;
          for (const t of r.tools) {
            const nx = op(acc, [t]);
            if (nx && safeVolume(nx) > 1e-9) { if (acc !== shape) acc.delete(); acc = nx; } else { if (nx) nx.delete(); bad++; }
          }
          out = acc === shape ? null : acc;
          if (out && bad) note(`Wrap: ${bad} small piece${bad > 1 ? "s" : ""} of the drawing couldn't be ${mod.mode === "cut" ? "cut" : "raised"} on this curved face and ${bad > 1 ? "were" : "was"} left out. A slightly larger size or smaller depth usually helps.`);
        }
      } finally { r.tools.forEach((t) => t.delete()); }
      if (!out || !(safeVolume(out) > 1e-9)) { if (out) out.delete(); throw new Error("Wrap: couldn't " + (mod.mode === "cut" ? "cut the drawing into" : "raise the drawing on") + " this face"); }
      r.notes.forEach(note);
      shape.delete();
      // the tiles' seams: faces on the same surface become one again
      { const v0 = safeVolume(out), u = unifiedTol(out, 1e-4, 1e-4); if (u && Math.abs(safeVolume(u) - v0) < Math.max(1e-6, v0 * 1e-4) && u.faces && u.faces.length) { out.delete(); out = u; } else if (u && u !== out) u.delete(); }
      return out;
    }
    case "facepat": {
      // a lattice on a solid body can be a lattice shell: the body is hollowed to a skin first
      // (unless it is already thin there, like a tube or a shelled part), so the cells go
      // through the skin only and the lattice follows the curved surface
      if (mod.lattice && mod.skin > 0) {
        const hollow = latticeSkin(shape, mod);
        if (hollow) { shape.delete(); shape = hollow; }
      }
      // a sphere (a ball, a dome, a hollow sphere): a geodesic lattice
      const sph = mod.lattice ? sphereLattice(shape, mod) : null;
      if (sph) {
        const out = cutAll(shape, [sph]);
        sph.delete();
        if (!out || !(safeVolume(out) > 1e-9) || safeVolume(out) > safeVolume(shape) - 1e-6) { if (out) out.delete(); throw new Error("Lattice: couldn't cut the cells into this sphere. Try a bigger cell size or a thicker skin."); }
        shape.delete();
        return out;
      }
      const tool = facePatTool(shape, mod);
      const v0 = safeVolume(shape);
      let out;
      try { out = mod.mode === "cut" ? cutAll(shape, [tool]) : fuseAllTools(shape, [tool]); } finally { tool.delete(); }
      if (!out || !(safeVolume(out) > 1e-9)) { if (out) out.delete(); throw new Error("Pattern: couldn't " + (mod.mode === "cut" ? "cut it into" : "raise it on") + " this face"); }
      void v0;
      shape.delete();
      return out;
    }
    case "thread": {
      const { groove, clipped } = threadGroove(shape, mod);
      const v0 = safeVolume(shape);
      // a cut must remove material; anything else is a broken boolean
      const good = (r) => { if (!r) return false; const v = safeVolume(r); return v > 1e-9 && v < v0 - 1e-6; };
      let out = cutAll(shape, [groove]);
      if (!good(out)) {
        if (out) out.delete();
        const g2 = clipped();
        out = cutAll(shape, [g2]);
        g2.delete();
      }
      groove.delete();
      if (!good(out)) { if (out) out.delete(); throw new Error("Thread couldn't be cut here. Try a larger pitch or a shorter length."); }
      shape.delete();
      return out;
    }
    case "scale": return scaleShape(shape, mod.k, mod.o);
    case "pattern": return applyPattern(shape, mod); // jumpstart-3d: pattern
    default:
      throw new Error("Unknown feature " + mod.t);
  }
}

// jumpstart-3d: which of the solids now ({ c, v }) is which of the pieces recorded (as many): the pairing with the smallest total of distance moved
// and change of size. Returns the solid's index for each recorded piece
function matchPieces(now, was) {
  const cost = was.map((w) => now.map((s) => Math.hypot(s.c[0] - w.c[0], s.c[1] - w.c[1], s.c[2] - w.c[2]) + Math.cbrt(Math.max(s.v, w.v)) * Math.abs(Math.log(Math.max(s.v, 1e-9) / Math.max(w.v, 1e-9)))));
  const at = was.map((_, i) => i);
  // nearest pairs first, then swaps while they help
  const pairs = cost.flatMap((row, i) => row.map((d, j) => [d, i, j])).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const doneI = new Set(), doneJ = new Set();
  for (const [, i, j] of pairs) if (!doneI.has(i) && !doneJ.has(j)) { at[i] = j; doneI.add(i); doneJ.add(j); }
  for (let better = true, pass = 0; better && pass < 50; pass++) {
    better = false;
    for (let a = 0; a < at.length; a++) for (let b = a + 1; b < at.length; b++) {
      if (cost[a][at[b]] + cost[b][at[a]] < cost[a][at[a]] + cost[b][at[b]] - 1e-9) { [at[a], at[b]] = [at[b], at[a]]; better = true; }
    }
  }
  return at;
}
// ---------------------------------------------------------------- pattern (jumpstart-3d: pattern)
// A Pattern mod repeats features (mod.feats: resolved copies of earlier mods, filled in by resolveNode) or
// the whole shape so far (mod.what "shape"). Vectors are in the body's own coordinates, so the copies follow
// the body when it moves. Matrices are column-major 4x4, like transformShape takes.
const m4Mul = (a, b) => {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
};
const m4Move = (v) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, v[0], v[1], v[2], 1];
const m4Turn = (axis, deg, c) => {
  const [x, y, z] = Vec.norm(axis), a = (deg * Math.PI) / 180, co = Math.cos(a), s = Math.sin(a), t = 1 - co;
  const R = [t * x * x + co, t * x * y + s * z, t * x * z - s * y, 0, t * x * y - s * z, t * y * y + co, t * y * z + s * x, 0, t * x * z + s * y, t * y * z - s * x, t * z * z + co, 0, 0, 0, 0, 1];
  return m4Mul(m4Move(c), m4Mul(R, m4Move(c.map((v) => -v))));
};
const m4Pt = (m, p) => [0, 1, 2].map((i) => +(m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]).toFixed(9));
const m4Dir = (m, v) => Vec.norm([0, 1, 2].map((i) => m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2])).map((x) => +x.toFixed(9));
// the copies' transforms (the original is not included)
function patternTransforms(mod) {
  // the dialog's own limits: a parameter that runs away would otherwise freeze the worker
  const count = (v, min, max) => Math.min(max, Math.max(min, Math.round(v) || min));
  const out = [];
  if (mod.kind === "circ") {
    if (!mod.cax) throw new Error("Pattern: missing axis");
    const angle = mod.angle ?? 360, n = count(mod.cn, 2, 360), step = angle >= 359.999 ? 360 / n : angle / (n - 1);
    for (let i = 1; i < n; i++) out.push(m4Turn(mod.cax, i * step, mod.center || [0, 0, 0]));
    return out;
  }
  if (!mod.ax1) throw new Error("Pattern: missing axis");
  const n1 = count(mod.n1, 1, 200), n2 = count(mod.n2, 1, 200);
  const r1 = mod.sym ? [-(n1 - 1), n1 - 1] : [0, n1 - 1], r2 = mod.sym ? [-(n2 - 1), n2 - 1] : [0, n2 - 1];
  const a1 = Vec.norm(mod.ax1), a2 = Vec.norm(mod.ax2 || [0, 0, 0]);
  for (let i = r1[0]; i <= r1[1]; i++) for (let j = r2[0]; j <= r2[1]; j++) {
    if (i === 0 && j === 0) continue;
    out.push(m4Move([0, 1, 2].map((k) => i * mod.s1 * a1[k] + j * (mod.s2 || 0) * a2[k])));
  }
  return out;
}
// a feature mod moved by L: the same maths as movedFeature in advanced.js
function movedMod(f, L) {
  const c = { ...f };
  if (f.t === "hole") {
    if (f.at) c.at = f.at.map((x) => ({ ...x, p: m4Pt(L, x.p), n: m4Dir(L, x.n) }));
    if (f.p) c.p = m4Pt(L, f.p);
    if (f.n) c.n = m4Dir(L, f.n);
  } else if (f.t === "emboss") {
    for (const k of ["p", "o", "c"]) if (f[k]) c[k] = m4Pt(L, f[k]);
    for (const k of ["n", "x", "ax", "up"]) if (f[k]) c[k] = m4Dir(L, f[k]);
  } else c.m = m4Mul(L, f.m || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return c;
}
function applyPattern(shape, mod) {
  const T = patternTransforms(mod), total = T.length + 1;
  let cur = shape;
  if (mod.what === "shape") {
    cur = shape.clone();
    T.forEach((L, i) => {
      try {
        const copy = transformShape(shape.clone(), L), out = cur.fuse(copy);
        copy.delete(); cur.delete();
        cur = out;
      } catch (e) { throw new Error(`Pattern copy ${i + 2} of ${total} could not be built: ${friendly(e)}`); }
    });
    shape.delete();
    return cur;
  }
  T.forEach((L, i) => {
    try { for (const f of mod.feats || []) cur = applyMod(cur, movedMod(f, L)); }
    catch (e) { throw new Error(`Pattern copy ${i + 2} of ${total} could not be built: ${friendly(e)}`); }
  });
  return cur;
}

// Try OpenCascade's thick-solid with a few join styles and tolerances; keep the
// first result that really hollowed the body.
// ---------------------------------------------------------------- shell
// Shell a solid: walls of thickness t, inside (in), outside (out) or centered (both) on the
// surface, with the chosen faces left open (none: a closed, hollow body). OpenCascade's
// thick-solid first; when that can't cope (complex blends, booleans, many surface types),
// offset copies of the whole body are subtracted and the openings cut through.
// jumpstart-3d: fresh: a step made from build 45 on (isNew). An older one never uses prismShell, whose edges and rim height differ
function shellSolid(shape, t, open, dir, vIn, method = "auto", detail = 1, fresh = false) {
  const T0 = Date.now();
  // a straight-sided shape (an extruded outline, however curvy) opened at its top or bottom:
  // the wall is the outline moved in exactly, in 2D, so its edges are as clean as the shape's
  if (fresh && (method === "auto" || method === "exact")) { // jumpstart-3d: fresh
    const p = prismShell(shape, t, open, dir, vIn);
    if (typeof process !== "undefined" && process.env && process.env.SHELL_T) console.log("prism shell", p ? "ok" : "no", Date.now() - T0, "ms");
    if (p) return p;
  }
  // a method picked by the user
  if (method === "exact") return shellSolidOffset(shape, t, open, dir, vIn, false, fresh);
  if (method === "slices") return sliceShell(shape, t, open, dir);
  if (method === "field") return sdfShell(shape, t, open, dir, detail);
  // free-form sides (lofts, sweeps): the offset engine rarely manages them and takes long to give
  // up, so the slice method goes first there
  let freeform = false, nf = 0, odd = 0;
  for (const f of shape.faces) { nf++; const g = f.geomType; if (g === "BSPLINE_SURFACE" || g === "BEZIER_SURFACE" || g === "OFFSET_SURFACE" || g === "OTHER_SURFACE") freeform = true; if (g !== "PLANE" && g !== "CYLINDRE" && g !== "CONE" && g !== "SPHERE") odd++; f.delete(); }
  // a busy body (patterns, text, many cut-outs, swept or free-form sides): the offset engine can
  // spend minutes and still fail there, so the distance-field wall (seconds) goes first
  if (nf > 60 || odd > 12) {
    const w = sdfShell(shape, t, open, dir, detail);
    if (typeof process !== "undefined" && process.env && process.env.SHELL_T) console.log("busy body: field shell", w ? "ok" : "failed", Date.now() - T0, "ms");
    if (w) return w;
    if (nf > 150) return sliceShell(shape, t, open, dir);
  }
  // jumpstart-3d: for closed hollows the order above is replaced: the offset goes first (only its quick attempts, no Intersection join;
  // 1 s on the oval capsule against 20-30 s for slices, whose walls came out as thin as 0.9 mm for 2) and is kept only
  // when every curve is wider than the wall (curvature gate) and it passes the wall check; then slices, then the field. With open faces the slices still go first: the check
  // needs the offset hollow, which the open-face path (a thick solid) does not build.
  let offsetTried = false;
  if (freeform && !open.size) {
    offsetTried = true;
    // a curve bending the dangerous way (convex for an inward wall, concave for an outward one) as tight as the wall
    // (radius within 3%) pinches the offset into a broken solid that still measures right (capsule 40 x 36 x 12): no offset
    const radius = tightestRadius(shape, dir), wide = radius * 0.97 > (dir === "both" ? t / 2 : t);
    const r0 = wide ? shellSolidOffset(shape, t, open, dir, vIn, true, fresh) : null;
    if (typeof process !== "undefined" && process.env && process.env.SHELL_T) console.log("offset shell first", wide ? (r0 ? "ok" : "failed") : "skipped, tightest curve radius " + radius.toFixed(3), Date.now() - T0, "ms");
    if (r0) return r0;
  }
  // end jumpstart-3d
  if (freeform) {
    const s0 = sliceShell(shape, t, open, dir);
    if (typeof process !== "undefined" && process.env && process.env.SHELL_T) console.log("slice shell first", s0 ? "ok" : "failed", Date.now() - T0, "ms");
    if (s0) return s0;
  }
  // jumpstart-3d: the offset already ran (failed or was rejected by the wall check): straight to the field
  if (offsetTried) return sdfShell(shape, t, open, dir);
  // end jumpstart-3d
  const r = shellSolidOffset(shape, t, open, dir, vIn, false, fresh);
  if (typeof process !== "undefined" && process.env && process.env.SHELL_T) console.log("offset shell", r ? "ok" : "failed", Date.now() - T0, "ms");
  if (r) return r;
  if (!freeform) {
    const T1 = Date.now();
    const s = sliceShell(shape, t, open, dir);
    if (typeof process !== "undefined" && process.env && process.env.SHELL_T) console.log("slice shell", s ? "ok" : "failed", Date.now() - T1, "ms");
    if (s) return s;
  }
  // anything else: the distance-field wall
  return sdfShell(shape, t, open, dir);
}
// The shell of a straight-sided shape (an outline pushed straight out, along any direction), with
// any open faces being its flat ends: the shape is turned so its sides stand upright, the wall is
// worked out from the end outline moved in (or out) exactly in 2D, then turned back. Outlines of
// long free-form curves (traced or drawn by hand) are moved in as a fine chain of straight
// pieces (within a few thousandths of a mm of the curve). Null when the shape isn't like that.
function prismShell(shape, t, open, dir, vIn) {
  // the ways the shape could stand: along an open face's normal, else along x, y or z
  const axes = [];
  const opens = [];
  for (const f of shape.faces) {
    if (!open.has(f.hashCode)) { f.delete(); continue; }
    try {
      if (f.geomType !== "PLANE") { f.delete(); return null; }
      const n = f.normalAt(), c = f.center; opens.push({ n: [n.x, n.y, n.z], c: [c.x, c.y, c.z] }); n.delete && n.delete(); c.delete && c.delete();
    } catch (e) { f.delete(); return null; }
    f.delete();
  }
  if (opens.length > 2) return null;
  let keptArea = 0;
  for (const f of shape.faces) { if (!open.has(f.hashCode)) try { keptArea += R.measureArea(f); } catch (e) {} f.delete(); }
  // jumpstart-3d: the normal turned to point up, right or back (the absolute value of each part turned a sloping normal into another direction)
  if (opens.length) { const n = opens[0].n, big = n.reduce((a, b) => (Math.abs(b) > Math.abs(a) + 1e-9 ? b : a)); axes.push(n.map((v) => (big < 0 ? -v : v))); } else axes.push([0, 0, 1], [1, 0, 0], [0, 1, 0]);
  for (const ax of axes) {
    // a turn taking ax to +z (column-major)
    const z = ax, L = Math.hypot(...z); z[0] /= L; z[1] /= L; z[2] /= L;
    const ref = Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    let x = [ref[1] * z[2] - ref[2] * z[1], ref[2] * z[0] - ref[0] * z[2], ref[0] * z[1] - ref[1] * z[0]];
    const xl = Math.hypot(...x); x = x.map((v) => v / xl);
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    const isZ = Math.abs(z[2] - 1) < 1e-12;
    // rows x, y, z: world -> standing
    const rot = isZ ? null : [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, 0, 0, 0, 1];
    const inv = isZ ? null : [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, 0, 0, 0, 1];
    const toS = (p) => (isZ ? p : [x[0] * p[0] + x[1] * p[1] + x[2] * p[2], y[0] * p[0] + y[1] * p[1] + y[2] * p[2], z[0] * p[0] + z[1] * p[1] + z[2] * p[2]]);
    let S = null, F = null, made = [];
    try {
      S = isZ ? shape.clone() : transformShape(shape.clone(), rot);
      const B = bboxOf(S), z0 = B.min[2], z1 = B.max[2], H = z1 - z0;
      if (!(H > 2 * t + 0.2)) { S.delete(); continue; }
      F = uprightProfile(S, B);
      if (!F) { S.delete(); continue; }
      // jumpstart-3d: an outline with holes goes to the offset path: moved in or out here, its holes went the wrong way or gave a broken solid
      { const ws = F.wires, n = ws.length; ws.forEach((w) => w.delete()); if (n > 1) { S.delete(); F.delete(); return null; } }
      // which ends are open
      let openBot = false, openTop = false, okEnds = true;
      const eps = Math.max(1e-3, H * 1e-4);
      for (const o of opens) { const cz = toS(o.c)[2]; if (Math.abs(cz - z0) < eps) openBot = true; else if (Math.abs(cz - z1) < eps) openTop = true; else okEnds = false; }
      if (!okEnds) { S.delete(); F.delete(); continue; }
      // (each flat end is one face, or the open face would be only part of the end)
      let nTop = 0, nBot = 0;
      for (const f of S.faces) { try { if (f.geomType === "PLANE") { const c = f.center, cz = c.z; c.delete && c.delete(); if (Math.abs(cz - z0) < eps) nBot++; else if (Math.abs(cz - z1) < eps) nTop++; } } catch (e) {} f.delete(); }
      if ((openBot && nBot !== 1) || (openTop && nTop !== 1)) { S.delete(); F.delete(); continue; }
      // the outline moved exactly (smooth walls); an outline of very many pieces, or one the
      // exact offset can't do, as a fine chain of straight pieces instead
      // (lines, arcs and drawn curves of a few pieces each, as sketches make, offset well;
      // long free-form curves, as traced outlines have, can take very long, so they go as pieces)
      let nE = 0, easy = true;
      for (const e of F.edges) { nE++; let g = ""; try { g = e.geomType; } catch (er) {} if (g !== "LINE" && g !== "CIRCLE" && g !== "ELLIPSE" && g !== "BEZIER_CURVE") easy = false; e.delete(); }
      const tries = easy && nE <= 150 ? ["exact", "poly"] : ["poly"];
      const prismZ = (face, a, b) => prism2(face, a, b - a);
      let out = null, P = F;
      for (const how of tries) {
      if (P !== F) P.delete();
      P = how === "exact" ? F : polygonFace(F, 0.15) || F;
      if (how === "poly" && P === F && tries.length > 1) break;
      try {
      if (dir === "in") {
        // the shape less its inside (the outline moved in), through any open end
        const Fi = insetFace(P, t);
        if (!Fi) throw new Error("too thick");
        made.push(Fi);
        const a = openBot ? z0 - 1 : z0 + t, b = openTop ? z1 + 1 : z1 - t;
        if (!(b - a > 0.05)) throw new Error("too thin");
        const cav = prismZ(Fi, a, b);
        out = S.cut(cav); cav.delete();
      } else {
        // a wall outside the shape (or half out, half in): flat slabs of the outline, the ring
        // between the outlines, and the outline again, glued (quick and exact)
        const ho = dir === "both" ? t / 2 : t, hi = dir === "both" ? t / 2 : 0;
        const Fo = offsetFace(P, ho);
        if (!Fo) throw new Error("no outset");
        made.push(Fo);
        const Fi = hi ? insetFace(P, hi) : P;
        if (!Fi) throw new Error("too thick");
        if (hi) made.push(Fi);
        const ring = ringFace(Fo, Fi);
        if (!ring) throw new Error("no ring");
        made.push(ring);
        const list = [];
        const lo = openBot ? z0 : z0 + hi, up = openTop ? z1 : z1 - hi;
        if (!openBot) list.push([Fo, z0 - ho, z0 + hi]);
        list.push([ring, lo, up]);
        if (!openTop) list.push([Fo, z1 - hi, z1 + ho]);
        out = stackSlabs(list);
      }
        // the wall holds about (the kept surface) x (the thickness): a wrong offset doesn't
        const v0 = out ? safeVolume(out) : 0;
        if (out && !(v0 > keptArea * t * 0.6 && v0 < keptArea * t * 1.4 && (dir !== "in" || v0 < vIn * 0.999))) { out.delete(); out = null; }
      } catch (e) { out = null; }
      if (!out) { made.forEach((m) => { try { m.delete(); } catch (er) {} }); made = []; }
      if (out) break;
      }
      if (!out) throw new Error("no shell");
      const u = unified(out); if (u) { out.delete(); out = u; }
      const v = safeVolume(out);
      // a wall: less than the shape inside, more than nothing
      let sane = dir === "in" ? v > 1e-3 && v < vIn * 0.999 : v > 1e-3;
      // jumpstart-3d: and a sound solid, that reaches as far as the shape did (an inside wall leaves the outside alone)
      if (sane) { const O = bboxOf(out); sane = validSolid(out) && (dir !== "in" || [0, 1, 2].every((i) => Math.abs(O.min[i] - B.min[i]) < 0.01 + 1e-3 * B.size[i] && Math.abs(O.max[i] - B.max[i]) < 0.01 + 1e-3 * B.size[i])); }
      if (!sane) { out.delete(); out = null; }
      const res = out && !isZ ? transformShape(out, inv) : out;
      made.forEach((m) => m.delete()); made = [];
      if (P !== F) P.delete();
      F.delete(); S.delete();
      if (res) return res;
    } catch (e) {
      made.forEach((m) => { try { m.delete(); } catch (er) {} });
      try { if (F) F.delete(); } catch (er) {}
      try { if (S) S.delete(); } catch (er) {}
    }
  }
  return null;
}
// jumpstart-3d: shell hang guard (wall equals a fillet radius). When the offset distance matches the radius of a round
// face (a fillet's cylinder, a corner's sphere, a torus tube), that face shrinks to nothing and OpenCascade's offset
// loops for minutes while it eats gigabytes. Within 0.25% of a radius the wall is made 0.5% thinner, or 0.5% thicker
// when the thinner wall meets another round face's radius. The slice method is 5x slower there, with rough fillet walls
// and a kernel volume about 11% low; the distance field took 30 s.
function offsetHitsRadius(shape, d) {
  let hit = false;
  for (const f of shape.faces) {
    if (!hit && f.geomType !== "PLANE") {
      const ad = new OC.BRepAdaptor_Surface(f.wrapped, true);
      try {
        const ST = OC.GeomAbs_SurfaceType, k = ad.GetType(), near = (r) => Math.abs(r - d) <= d * 0.0025;
        if (k === ST.GeomAbs_Cylinder) hit = near(ad.Cylinder().Radius());
        else if (k === ST.GeomAbs_Sphere) hit = near(ad.Sphere().Radius());
        else if (k === ST.GeomAbs_Torus) { const tr = ad.Torus(); hit = near(tr.MinorRadius()) || near(tr.MajorRadius()); }
      } catch (e) {} finally { ad.delete(); }
    }
    f.delete();
  }
  return hit;
}
// jumpstart-3d: the same guard for an offset of the whole body (Storage from Shape, raised text on a curved face): the distance to use, or 0 when every one meets a radius
function clearOfRadii(shape, d) {
  const w = [1, 0.995, 1.005].find((k) => !offsetHitsRadius(shape, Math.abs(d) * k));
  return w ? d * w : 0;
}
// end jumpstart-3d
// jumpstart-3d: an offset by d is only regular where every curve is wider than d; at d equal to a curve's radius the offset
// pinches and the solid is broken even though it measures right (capsule 40 x 36 x 12). Only curves that bend the dangerous
// way pinch: an inward offset (side "in") folds where the surface is convex, an outward one ("out") where it is concave,
// and "both" counts every curve. The smallest such principal radius of curvature over the non-planar faces: a 17 x 17 grid
// per face, then the worst sample refined twice (a 9 x 9 grid over its neighbouring cells), since a coarse grid misses the
// tight tip of a stretched ellipsoid or paraboloid. Infinity when no curve bends that way. With the outward normal
// (D1U x D1V, reversed on a REVERSED face) a convex curve has a negative curvature and a concave one a positive.
// The outputs of D2 are made once: EvalD2 leaks wasm memory on every call.
function tightestRadius(shape, side = "both") {
  const P = new OC.gp_Pnt(), V = [0, 1, 2, 3, 4].map(() => new OC.gp_Vec()), [D1U, D1V, D2U, D2V, D2UV] = V;
  let kmax = 0;
  try {
    for (const f of shape.faces) {
      if (f.geomType !== "PLANE") {
        const sg = f.wrapped.Orientation() === OC.TopAbs_Orientation.TopAbs_REVERSED ? -1 : 1;
        const ad = new OC.BRepAdaptor_Surface(f.wrapped, true);
        try {
          const danger = (u, v) => {
            ad.D2(u, v, P, D1U, D1V, D2U, D2V, D2UV);
            const nn = D1U.Crossed(D1V);
            try {
              const nl = nn.Magnitude(), E = D1U.Dot(D1U), F = D1U.Dot(D1V), G = D1V.Dot(D1V), den = E * G - F * F;
              if (nl < 1e-9 || den < 1e-12) return 0;
              const L = sg * D2U.Dot(nn) / nl, M = sg * D2UV.Dot(nn) / nl, N = sg * D2V.Dot(nn) / nl;
              const K = (L * N - M * M) / den, H = (E * N - 2 * F * M + G * L) / (2 * den), q = Math.sqrt(Math.max(0, H * H - K));
              return side === "in" ? -(H - q) : side === "out" ? H + q : Math.max(Math.abs(H + q), Math.abs(H - q));
            } finally { nn.delete(); }
          };
          let u0 = ad.FirstUParameter(), u1 = ad.LastUParameter(), v0 = ad.FirstVParameter(), v1 = ad.LastVParameter(), best = 0;
          // a grid over [u0, u1] x [v0, v1] with n cells a side; returns the worst sample's cell indices
          const scan = (n) => {
            let bi = 0, bj = 0, bk = -Infinity;
            for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
              const k = danger(u0 + (u1 - u0) * i / n, v0 + (v1 - v0) * j / n);
              if (k > bk) { bk = k; bi = i; bj = j; }
            }
            best = Math.max(best, bk);
            return [bi, bj, n];
          };
          for (let pass = 0; pass < 3; pass++) {
            const [i, j, n] = scan(pass ? 8 : 16);
            if (pass < 2) { // the next, finer grid covers the cells next to the worst sample
              const du = (u1 - u0) / n, dv = (v1 - v0) / n, nu0 = Math.max(u0, u0 + (i - 1) * du), nv0 = Math.max(v0, v0 + (j - 1) * dv);
              u1 = Math.min(u1, u0 + (i + 1) * du); v1 = Math.min(v1, v0 + (j + 1) * dv); u0 = nu0; v0 = nv0;
            }
          }
          kmax = Math.max(kmax, best);
        } catch (e) {} finally { ad.delete(); }
      }
      f.delete();
    }
  } finally { P.delete(); V.forEach((v) => v.delete()); }
  return kmax > 0 ? 1 / kmax : Infinity;
}
// an offset wall is right when the offset surface stays the full distance d from the original surface
// everywhere; where a curve is tighter than d the offset folds and comes closer (oval capsule ends: 1.3-1.9 mm for 2).
// Measured between shells: between nested solids the distance is 0.
function wallClear(a, b, d) {
  const shellsOf = (solid) => { const ex = new OC.TopExp_Explorer(solid.wrapped, OC.TopAbs_ShapeEnum.TopAbs_SHELL, OC.TopAbs_ShapeEnum.TopAbs_SHAPE), list = []; for (; ex.More(); ex.Next()) list.push(ex.Current()); ex.delete(); return list; };
  const made = [];
  let builder = null, dss = null;
  try {
    builder = new OC.TopoDS_Builder();
    const compound = (solid) => { const c = new OC.TopoDS_Compound(); made.push(c); builder.MakeCompound(c); for (const sh of shellsOf(solid)) { made.push(sh); builder.Add(c, sh); } return c; };
    const ca = compound(a), cb = compound(b);
    dss = new OC.BRepExtrema_DistShapeShape();
    dss.LoadS1(ca); dss.LoadS2(cb);
    return !!(dss.Perform() && dss.IsDone() && dss.Value() >= d * 0.99);
  } catch (e) {
    return false;
  } finally {
    if (dss) dss.delete();
    if (builder) builder.delete();
    made.forEach((x) => x.delete && x.delete());
  }
}
// end jumpstart-3d
// jumpstart-3d: fresh: see shellSolid; an older step gets the offset, and the checks, it was made with
function shellSolidOffset(shape, t, open, dir, vIn, check = false, fresh = false) {
  // jumpstart-3d: shell hang guard (wall equals a fillet radius): 0.5% thinner, else 0.5% thicker; both hit another
  // radius: leave it to the slice and field methods
  const hits = (w) => offsetHitsRadius(shape, dir === "both" ? w / 2 : w);
  if (hits(t)) {
    if (!hits(t * 0.995)) t *= 0.995;
    else if (!hits(t * 1.005)) t *= 1.005;
    else return null;
  }
  // end jumpstart-3d
  const ok = (sh, more) => { const v = safeVolume(sh); return v > 1e-6 && (more ? v > vIn * 1.002 : v < vIn * 0.998); };
  // a wall can't hold much more than (area of the kept surface) x thickness; OpenCascade
  // sometimes "succeeds" by hollowing only part of a body, which this catches
  let keptArea = 0;
  for (const f of shape.faces) { if (!open.has(f.hashCode)) try { keptArea += R.measureArea(f); } catch (e) {} f.delete(); }
  const sane = (sh) => {
    if (!sh) return null;
    const v = safeVolume(sh);
    if (dir === "in" && keptArea > 0 && !(v < keptArea * t * 1.25 && v > keptArea * t * 0.25)) { sh.delete(); return null; }
    return sh;
  };
  if (open.size && dir !== "both") {
    const r = sane(thickSolid(shape, dir === "out" ? t : -t, open, vIn, dir === "out"));
    if (r) return r;
    // split coplanar faces (left by booleans) confuse it: merge them and retry
    const u = unified(shape);
    if (u) {
      const open2 = remapFaces(shape, u, open);
      const r2 = open2.size ? sane(thickSolid(u, dir === "out" ? t : -t, open2, vIn, dir === "out")) : null;
      if (r2) { u.delete(); return r2; }
      u.delete();
    }
  }
  // offset-and-subtract
  let outer = null, inner = null, walls = null;
  try {
    // jumpstart-3d: the checked first try (check) runs only offsetSolid's quick attempts (firstOnly), in the calls below;
    // and a closed wall must hold what the bigger solid has over the smaller one inside it (a cut that took nothing out is no hollow)
    if (dir === "in") { inner = offsetSolid(shape, -t, vIn, false, check, !fresh); if (!inner) return null; walls = shape.cut(inner); }
    else if (dir === "out") { outer = offsetSolid(shape, t, vIn, true, check, !fresh); if (!outer) return null; walls = outer.cut(shape); }
    else {
      outer = offsetSolid(shape, t / 2, vIn, true, check, !fresh); inner = offsetSolid(shape, -t / 2, vIn, false, check, !fresh);
      if (!outer || !inner) return null;
      walls = outer.cut(inner);
    }
    if (!walls || !(safeVolume(walls) > 1e-6)) return null;
    if (fresh && !open.size && !check) {
      const want = safeVolume(outer || shape) - safeVolume(inner || shape);
      if (Math.abs(safeVolume(walls) - want) > Math.abs(want) * 0.05) return null;
    }
    // jumpstart-3d: the wall check of the closed free-form hollow (t is the guard-adjusted wall the offset used)
    if (check) {
      const clear = dir === "in" ? wallClear(inner, shape, t) : dir === "out" ? wallClear(outer, shape, t) : wallClear(inner, shape, t / 2) && wallClear(outer, shape, t / 2);
      if (!clear) return null;
    }
    // end jumpstart-3d
    // jumpstart-3d: a cut can "work" and leave a broken wall: loose pieces the body didn't have, or far more or less than the kept surface times the thickness
    const solidN = (sh) => { const l = solidsOf(sh), n = l.length; l.forEach((x) => x.delete()); return n; };
    const whole = (sh) => { if (!fresh) return true; const v = safeVolume(sh); return validSolid(sh) && solidN(sh) <= solidN(shape) && (dir !== "both" || (v > keptArea * t * 0.6 && v < keptArea * t * 1.4)); };
    if (!open.size) { if (!fresh) { const w = walls; walls = null; return w; } if (!whole(walls)) return null; const w = sane(walls); walls = null; return w; }
    // the hollow inside, which each opening reaches
    const cavity = dir === "out" ? shape : inner;
    const tools = [];
    for (const f of shape.faces) {
      if (!open.has(f.hashCode)) { f.delete(); continue; }
      try { tools.push(openingTool(f, t, dir, cavity)); } catch (e) {}
      f.delete();
    }
    const cut = tools.length ? cutAll(walls, tools) : null;
    tools.forEach((x) => x && x.delete && x.delete());
    if (cut && ok(cut) && whole(cut)) { walls.delete(); walls = null; return cut; }
    if (cut) cut.delete();
    return null;
  } catch (e) {
    return null;
  } finally {
    if (walls) walls.delete();
    if (inner) inner.delete();
    if (outer) outer.delete();
  }
}
// 2D offset of a closed outline (CCW points [u, v]): d > 0 grows it, d < 0 shrinks it. Each
// point moves along its normal; points that end up nearer than |d| to the outline (the folds
// at corners) are dropped, and arcs fill the gaps round corners on the growing side.
function polyOffset(P, d) {
  const n = P.length, ad = Math.abs(d), out = [];
  const nrm = (i) => { const a = P[i], b = P[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; };
  for (let i = 0; i < n; i++) {
    const n0 = nrm((i - 1 + n) % n), n1 = nrm(i), p = P[i];
    // turning at p: positive is a left (convex) turn for a CCW outline
    const cr = n0[0] * n1[1] - n0[1] * n1[0];
    if ((cr > 1e-9 && d > 0) || (cr < -1e-9 && d < 0)) {
      const a0 = Math.atan2(n0[1], n0[0]);
      let sw = Math.atan2(n1[1], n1[0]) - a0;
      while (sw > Math.PI) sw -= 2 * Math.PI; while (sw < -Math.PI) sw += 2 * Math.PI;
      const k = Math.max(1, Math.ceil(Math.abs(sw) / 0.2));
      for (let j = 0; j <= k; j++) { const t = a0 + (sw * j) / k; out.push([p[0] + Math.cos(t) * d, p[1] + Math.sin(t) * d]); }
    } else {
      const m = [n0[0] + n1[0], n0[1] + n1[1]], ml = Math.hypot(m[0], m[1]) || 1;
      out.push([p[0] + (m[0] / ml) * d, p[1] + (m[1] / ml) * d]);
    }
  }
  const dist = (q) => { let best = Infinity; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)); best = Math.min(best, Math.hypot(a[0] + t * dx - q[0], a[1] + t * dy - q[1])); } return best; };
  return out.filter((q) => dist(q) >= ad * 0.97 - 1e-6);
}
// a closed outline sampled at k even angles round a center (so corners stay at the same angle
// from slice to slice and the loft through them doesn't twist); null when a ray from the center
// crosses the outline more than once
function angleLoop(P, k, c) {
  const n = P.length, out = [];
  for (let i = 0; i < k; i++) {
    const a = (2 * Math.PI * i) / k, dx = Math.cos(a), dy = Math.sin(a);
    let hits = 0, best = 0;
    for (let j = 0; j < n; j++) {
      const p = P[j], q = P[(j + 1) % n], ex = q[0] - p[0], ey = q[1] - p[1];
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const wx = p[0] - c[0], wy = p[1] - c[1];
      const t = (wx * ey - wy * ex) / den, u = (wx * dy - wy * dx) / den;
      if (t > 0 && u >= 0 && u < 1) { hits++; best = t; }
    }
    if (hits !== 1) return null;
    out.push([c[0] + dx * best, c[1] + dy * best]);
  }
  return out;
}
// a closed outline resampled to k points evenly along it, starting where it crosses +u
function resampleLoop(P, k) {
  const n = P.length, cum = [0];
  for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + Math.hypot(P[i % n][0] - P[i - 1][0], P[i % n][1] - P[i - 1][1]));
  const L = cum[n];
  let c = [0, 0]; for (const p of P) { c[0] += p[0] / n; c[1] += p[1] / n; }
  let s0 = 0, best = -Infinity;
  for (let i = 0; i < n; i++) { const p = P[i], sc = (p[0] - c[0]) - Math.abs(p[1] - c[1]) * 4; if (sc > best) { best = sc; s0 = cum[i]; } }
  const out = [];
  let j = 0;
  for (let i = 0; i < k; i++) {
    let s = s0 + (L * i) / k; if (s >= L) s -= L;
    while (j > 0 && cum[j] > s) j--;
    while (cum[j + 1] < s) j++;
    const f = (s - cum[j]) / Math.max(1e-12, cum[j + 1] - cum[j]), a = P[j % n], b = P[(j + 1) % n];
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    if (i + 1 < k && s0 + (L * (i + 1)) / k >= L && s < L) j = 0;
  }
  return out;
}
// Last resort for shells the offset engine can't make (lofts that run from corners into curves,
// like a hexagon into a circle, are the usual case): the body is cut into slices across an axis
// (the open face's normal, or Z), each slice's outline is offset in its own plane, and the
// outlines are lofted back into the inside (or outside) of the wall. The wall is measured across
// each slice, so it matches the thickness on sides that run along the axis.
// Any shape at all (the last resort, or chosen as the method): the wall from a distance field
// (see sdfshell.js). Inside: the shape minus the hollow, so the outside stays exact. Outside: the
// grown shape minus the shape, so the original surface stays exact inside. Both: the wall itself.
function meshPartsSolid(parts) {
  // closed pieces facing outward are solids; ones facing inward are hollows inside them
  const info = parts.map((p) => {
    let v = 0;
    const P = p.V, T = p.I, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < T.length; i += 3) { const a = T[i] * 3, b = T[i + 1] * 3, c = T[i + 2] * 3; v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]); }
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); }
    return { p, v: v / 6, lo, hi };
  });
  const outers = info.filter((x) => x.v > 0).sort((a, b) => a.v - b.v), holes = info.filter((x) => x.v < 0);
  if (!outers.length) return null;
  const inside = (h, o) => h.lo.every((v, k) => v >= o.lo[k] - 1e-6) && h.hi.every((v, k) => v <= o.hi[k] + 1e-6);
  const B = new OC.TopoDS_Builder();
  const solids = outers.map((o) => {
    const so = new OC.TopoDS_Solid();
    B.MakeSolid(so);
    B.Add(so, solidFromMesh(o.p.V, o.p.I, 1, false, true));
    o.so = so;
    return so;
  });
  // each hollow goes in the smallest solid round it
  for (const h of holes) { const o = outers.find((x) => inside(h, x)); if (o) B.Add(o.so, solidFromMesh(h.p.V, h.p.I, 1, false, true)); }
  if (solids.length === 1) return R.cast(solids[0]);
  const comp = new OC.TopoDS_Compound();
  B.MakeCompound(comp);
  for (const so of solids) B.Add(comp, so);
  return R.cast(comp);
}
function sdfShell(shape, t, open, dir, detail = 1) {
  const DBG = typeof process !== "undefined" && process.env && process.env.SHELL_T;
  const T0 = Date.now();
  const gc = [];
  try {
    const faces = shape.faces, openIdx = new Set();
    faces.forEach((f, i) => { if (open.has(f.hashCode)) openIdx.add(i); f.delete(); });
    // a busy body: the hollow is cut out as a lighter shape (a cut against thousands of little
    // faces takes minutes); its inside surface is a little smoother, the outside stays exact
    const busy = faces.length > 60;
    const bb = bboxOf(shape), diag = Math.hypot(...bb.size) || 1;
    const tol = Math.max(0.005, Math.min(t / 8, diag * 0.0006)), ang = 0.12;
    const m = shape.mesh({ tolerance: tol, angularTolerance: ang });
    try { repairFaceMeshes(shape, m, tol, ang); } catch (e) {}
    const nt = m.triangles.length / 3, faceOf = new Int32Array(nt);
    m.faceGroups.forEach((g, fi) => { for (let k = g.start / 3; k < (g.start + g.count) / 3; k++) faceOf[k] = fi; });
    const mesh = { V: Float32Array.from(m.vertices), I: Uint32Array.from(m.triangles), faceOf };
    const part = (kind) => {
      const r = shellField(mesh, openIdx, t, kind, { detail, limit: Math.round((kind === "cavity" || kind === "outer") && busy ? 2000 * Math.sqrt(detail) : 9000 * detail) });
      if (DBG) console.log("sdf", kind, "cell", r.h.toFixed(3), "pieces", r.parts.length, "tris", r.parts.reduce((a, p) => a + p.I.length / 3, 0), Date.now() - T0, "ms");
      const sol = meshPartsSolid(r.parts);
      if (sol) gc.push(sol);
      return sol;
    };
    // flat and round (cylinder, cone) faces: cut the hollow out with the geometry engine, so the
    // shape's own surface stays exact; anything else: the wall straight from the field (quick)
    let simple = true, nf = 0;
    for (const f of shape.faces) { nf++; const g = f.geomType; if (g !== "PLANE" && g !== "CYLINDRE" && g !== "CONE") simple = false; f.delete(); }
    let walls = null;
    // the outside stays exact wherever the engine can cut the hollow out of the body (flat and
    // round faces always; busy bodies too when the cut works and looks right)
    let keptA = 0;
    for (const f of shape.faces) { if (!open.has(f.hashCode)) try { keptA += R.measureArea(f); } catch (e) {} f.delete(); }
    const sane = (w) => { if (!w) return false; const v = safeVolume(w); return v > 1e-6 && v < safeVolume(shape) * 0.999 && (!busy || !(keptA > 0) || (v > keptA * t * 0.6 && v < keptA * t * 1.5)); };
    // jumpstart-3d: a few curved faces that are not flat or round (a torus, a sphere) keep the field wall: cutting a full-detail
    // cavity (about 9000 triangles) out of them took 140 s for a 40 mm torus; busy bodies cut a lighter cavity, which is quick
    const tryCut = simple || busy;
    if (!tryCut) { /* the wall straight from the field, below */ }
    else if (dir === "in") { const c = part("cavity"); if (c) { try { walls = shape.cut(c); } catch (e) { walls = null; } if (walls && !sane(walls)) { walls.delete(); walls = null; } } if (!walls && simple) return null; }
    else if (dir === "out") { const o = part("outer"); if (o) { try { walls = o.cut(shape); } catch (e) { walls = null; } if (walls && !(safeVolume(walls) > 1e-6)) { walls.delete(); walls = null; } } if (!walls && simple) return null; }
    if (walls) { /* exact outside */ }
    else { walls = part(dir === "in" ? "win" : dir === "out" ? "wout" : "wboth"); if (!walls) return null; gc.splice(gc.indexOf(walls), 1); }
    const v = safeVolume(walls);
    let kept = 0;
    for (const f of shape.faces) { if (!open.has(f.hashCode)) try { kept += R.measureArea(f); } catch (e) {} f.delete(); }
    if (DBG) console.log("sdf walls", v.toFixed(0), "expected about", (kept * t).toFixed(0), Date.now() - T0, "ms");
    if (!(v > 1e-6) || (kept > 0 && !(v > kept * t * 0.4 && v < kept * t * 2))) { walls.delete(); return null; }
    return walls;
  } catch (e) {
    if (DBG) console.log("sdf err", e && (e.message || e));
    return null;
  } finally {
    for (const g of gc) try { g.delete(); } catch (e) {}
  }
}
// holes up through the bottom wall of a hollow (to let resin or powder out): under the middle of
// the lowest downward face, or under the middle of the shape
function drainHoles(walls, shape, t, dir, dr) {
  const bb = bboxOf(shape);
  let best = null;
  for (const f of shape.faces) {
    try {
      if (f.geomType === "PLANE") {
        const n = unitT(f.normalAt().toTuple());
        if (n[2] < -0.9) {
          const c = f.center.toTuple(), fb = f.boundingBox, [lo, hi] = fb.bounds;
          if (!best || c[2] < best.c[2] - 1e-6) best = { c, w: [hi[0] - lo[0], hi[1] - lo[1]] };
          fb.delete && fb.delete();
        }
      }
    } catch (e) {}
    f.delete();
  }
  if (!best) best = { c: [(bb.min[0] + bb.max[0]) / 2, (bb.min[1] + bb.max[1]) / 2, bb.min[2]], w: [bb.size[0] * 0.5, bb.size[1] * 0.5] };
  const r = Math.max(0.25, (dr.d || 3) / 2), n = dr.n || 1;
  const below = dir === "out" ? t : dir === "both" ? t / 2 : 0, above = dir === "in" ? t : dir === "both" ? t / 2 : 0;
  const m = Math.max(1, t * 0.01); // jumpstart-3d: covers the shell hang guard's 0.5% thicker wall
  const z0 = best.c[2] - below - m, h = below + above + 2 * m; // jumpstart-3d: was - 1 and + 2
  const dx = Math.min(best.w[0] / 4, 30), dy = Math.min(best.w[1] / 4, 30);
  const spots = n >= 4 ? [[-dx, -dy], [dx, -dy], [dx, dy], [-dx, dy]] : n === 2 ? [[-dx, 0], [dx, 0]] : [[0, 0]];
  const v0 = safeVolume(walls);
  let cur = walls.clone();
  for (const [ox, oy] of spots) {
    try {
      const cyl = R.makeCylinder(r, h, [best.c[0] + ox, best.c[1] + oy, z0], [0, 0, 1]);
      const c2 = cur.cut(cyl); cyl.delete(); cur.delete(); cur = c2;
    } catch (e) {}
  }
  if (!(safeVolume(cur) < v0 - 1e-9) || !(safeVolume(cur) > v0 * 0.5)) { cur.delete(); return null; }
  return cur;
}
// A cut that doesn't give up: the plain boolean first; if the engine throws (faces that line up
// exactly, a tool that only grazes the body, or a body that is slightly out of tolerance), try
// again with growing fuzzy tolerances, then with the tool nudged a hair, then with both shapes
// healed. Only if all of that fails is there an error, in words a person can act on.
function robustCut(shape, tool) {
  const ok = (o) => { if (!o) return false; const v = safeVolume(o); return isFinite(v) && v >= 0; };
  try { const o = shape.cut(tool); if (ok(o)) return o; o && o.delete && o.delete(); } catch (e) {}
  for (const fz of [1e-5, 1e-4, 1e-3, 1e-2]) {
    try { const o = R.cast(fuzzyCut(shape.wrapped, tool.wrapped, fz)); if (ok(o)) return o; o && o.delete && o.delete(); } catch (e) {}
  }
  for (const d of [[0, 0, 2e-3], [2e-3, 1e-3, 0], [-1e-3, 2e-3, -2e-3]]) {
    try { const t2 = tool.clone().translate(d); const o = shape.cut(t2); t2.delete(); if (ok(o)) return o; o && o.delete && o.delete(); } catch (e) {}
  }
  try {
    const a = fixSolid(shape.clone()), b = fixSolid(tool.clone());
    const o = a.cut(b); a.delete(); b.delete(); if (ok(o)) return o;
  } catch (e) {}
  throw new Error("The geometry engine couldn't make this cut. Try making it a little longer or shorter, or moving it slightly, so its faces don't line up exactly with the body's faces. If the body came from another app, Repair it first.");
}
function fuzzyCut(a, b, fz) {
  // jumpstart-3d: use the list binding shipped with our engine and protect cached inputs
  const args = new OC.NCollection_List_TopoDS_Shape(), tools = new OC.NCollection_List_TopoDS_Shape();
  const op = new OC.BRepAlgoAPI_Cut(), progress = new OC.Message_ProgressRange();
  try {
    args.Append(a); tools.Append(b);
    op.SetArguments(args); op.SetTools(tools); op.SetFuzzyValue(fz); op.SetRunParallel(false); op.SetNonDestructive(true);
    op.Build(progress);
    if (!op.IsDone() || op.HasErrors()) throw new Error("Fuzzy cut failed");
    return op.Shape();
  } finally { progress.delete(); op.delete(); args.delete(); tools.delete(); }
}
function sliceShell(shape, t, open, dir) {
  const gc = [], TS = Date.now();
  const keep = (s) => { if (s) gc.push(s); return s; };
  try {
    // the axis, and which ends are open
    let axis = null;
    const ends = [];
    for (const f of shape.faces) {
      if (open.has(f.hashCode)) {
        if (f.geomType !== "PLANE") { f.delete(); return null; }
        const n = unitT(f.normalAt().toTuple()), c = f.center.toTuple();
        ends.push({ n, c });
      }
      f.delete();
    }
    if (ends.length) {
      axis = ends[0].n;
      for (const e of ends) if (Math.abs(e.n[0] * axis[0] + e.n[1] * axis[1] + e.n[2] * axis[2]) < 0.999) return null;
    } else axis = [0, 0, 1];
    const L = Math.hypot(...axis); axis = axis.map((v) => v / L);
    const dot = (p) => p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2];
    const bb = bboxOf(shape), [a, b] = [bb.min, bb.max];
    let smin = Infinity, smax = -Infinity;
    for (const x of [a[0], b[0]]) for (const y of [a[1], b[1]]) for (const z of [a[2], b[2]]) { const s = dot([x, y, z]); smin = Math.min(smin, s); smax = Math.max(smax, s); }
    // the real ends: the open faces sit exactly on them
    for (const e of ends) { const s = dot(e.c); if (dot(e.n) > 0) smax = Math.min(smax, s); else smin = Math.max(smin, s); }
    const openHi = ends.some((e) => dot(e.n) > 0), openLo = ends.some((e) => dot(e.n) < 0);
    const span = smax - smin;
    if (!(span > 3 * t)) return null;
    const diag = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 2 + 10;
    const xd = Math.abs(axis[2]) < 0.9 ? [axis[1], -axis[0], 0] : [1, 0, 0];
    const xl = Math.hypot(...xd), xDir = xd.map((v) => v / xl);
    const c0 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], s0 = dot(c0);
    const at = (s) => c0.map((v, i) => v + axis[i] * (s - s0));
    const planeFace = (s) => keep(R.drawRectangle(diag, diag).sketchOnPlane(new R.Plane(at(s), xDir, axis)).face());
    // the outline of the slice at s (a slice in two pieces, or with a hole in it, can't be done
    // this way), as points in its plane, counter-clockwise
    const eps = Math.min(0.05, span * 0.002);
    const yDir = [axis[1] * xDir[2] - axis[2] * xDir[1], axis[2] * xDir[0] - axis[0] * xDir[2], axis[0] * xDir[1] - axis[1] * xDir[0]];
    const sectionAt = (s) => {
      s = Math.max(smin + eps, Math.min(smax - eps, s));
      const sec = keep(keep(shape.clone()).intersect(planeFace(s)));
      const fs = sec.faces;
      if (fs.length !== 1) { fs.forEach((f) => f.delete()); throw new Error("slice in " + fs.length + " pieces"); }
      const f = fs[0];
      const nw = f.wires.length;
      if (nw !== 1) { f.delete(); throw new Error("slice with a hole"); }
      const w = keep(f.outerWire()); // (outerWire uses up the face)
      const M = 480, pts = [];
      for (let i = 0; i < M; i++) { const q = w.pointAt(i / M), v = q.toTuple(); q.delete && q.delete(); const r = [v[0] - c0[0], v[1] - c0[1], v[2] - c0[2]]; pts.push([r[0] * xDir[0] + r[1] * xDir[1] + r[2] * xDir[2], r[0] * yDir[0] + r[1] * yDir[1] + r[2] * yDir[2]]); }
      let A2 = 0; for (let i = 0; i < M; i++) { const p = pts[i], q = pts[(i + 1) % M]; A2 += p[0] * q[1] - q[0] * p[1]; }
      if (A2 < 0) pts.reverse();
      return { s, P: pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-6) };
    };
    // an outline offset in its plane (+ grows), as a smooth closed curve at height s
    const K = 120;
    // one center for every slice: the middle of the first slice
    let cen = null;
    const curve = (o, d, s) => {
      const Q = d ? polyOffset(o.P, d) : o.P;
      if (Q.length < 12) throw new Error("collapsed");
      if (!cen) { cen = [0, 0]; for (const p of o.P) { cen[0] += p[0] / o.P.length; cen[1] += p[1] / o.P.length; } }
      const R2 = angleLoop(Q, K, cen) || resampleLoop(Q, K), base = at(s);
      const p3 = R2.map(([u, v]) => [base[0] + u * xDir[0] + v * yDir[0], base[1] + u * xDir[1] + v * yDir[1], base[2] + u * xDir[2] + v * yDir[2]]);
      p3.push(p3[0]);
      try { return keep(R.assembleWire([keep(R.makeBSplineApproximation(p3, { tolerance: 0.01, degMin: 3, degMax: 3 }))])); }
      catch (err) { return keep(R.makePolygon(p3.slice(0, -1)).outerWire()); }
    };
    // a solid through slices from lo to hi, offset by d, run on straight past either end
    const N = 14;
    const lofted = (d, lo, hi, extLo, extHi) => {
      const ws = [], os = [];
      for (let k = 0; k < N; k++) os.push(sectionAt(lo + ((hi - lo) * k) / (N - 1)));
      if (extLo) ws.push(curve(os[0], d, lo - extLo));
      for (let k = 0; k < N; k++) ws.push(curve(os[k], d, lo + ((hi - lo) * k) / (N - 1)));
      if (extHi) ws.push(curve(os[N - 1], d, hi + extHi));
      return keep(R.loft(ws, { ruled: false }));
    };
    const tin = dir === "in" ? t : dir === "both" ? t / 2 : 0, tout = dir === "out" ? t : dir === "both" ? t / 2 : 0;
    // the outside of the wall: past closed ends by the wall
    const outer = tout ? lofted(tout, smin + eps, smax - eps, eps + (openLo ? 0 : tout), eps + (openHi ? 0 : tout)) : shape;
    // the hollow inside: short of closed ends by the wall, out through open ones
    const lo = openLo ? smin + eps : smin + tin, hi = openHi ? smax - eps : smax - tin;
    let inner = lofted(-tin, lo, hi, 0, 0);
    // open ends: a straight plug out through the opening (fused on: a loft that runs on past
    // the end can trip up the cut)
    const plug = (s, len) => { const f = keep(R.makeFace(curve(sectionAt(s), -tin, s))); return keep(R.basicFaceExtrusion(f, new R.Vector(axis).multiply(len))); };
    if (openLo) inner = keep(inner.fuse(plug(lo, -(eps + tout + 2))));
    if (openHi) inner = keep(inner.fuse(plug(hi, eps + tout + 2)));
    if (typeof process !== "undefined" && process.env && process.env.SHELL_T) console.log("solids ms", Date.now() - TS);
    let walls = outer.cut(inner);
    let v = safeVolume(walls);
    const vo = safeVolume(outer);
    // the boolean engine sometimes gives up on the loft as it is: a fuzzy cut usually does it
    if (!(v < vo * 0.999)) {
      walls.delete();
      for (const fz of [1e-4, 1e-3, 1e-2]) {
        try { walls = R.cast(fuzzyCut(outer.wrapped, inner.wrapped, fz)); v = safeVolume(walls); if (v > 1e-6 && v < vo * 0.999) break; } catch (e) {}
      }
    }
    if (typeof process !== "undefined" && process.env && process.env.SHELL_T) { const ib = bboxOf(inner); console.log("slice: outer", vo.toFixed(0), "inner", safeVolume(inner).toFixed(0), "inner z", ib.min[2].toFixed(2), ib.max[2].toFixed(2), "walls", v.toFixed(0), "openLo/Hi", openLo, openHi, "smin/smax", smin.toFixed(2), smax.toFixed(2)); }
    if (!(v > 1e-6) || !(v < vo * 0.999)) { walls.delete(); return null; }
    // a wall of thickness t round the kept surface holds about area x t: much less means the
    // slices thinned it somewhere (a dome, a steep overhang), so this method isn't right here
    let kept = 0;
    for (const f of shape.faces) { if (!open.has(f.hashCode)) try { kept += R.measureArea(f); } catch (e) {} f.delete(); }
    if (kept > 0 && !(v > kept * t * 0.6 && v < kept * t * 1.7)) { if (typeof process !== "undefined" && process.env && process.env.SHELL_T) console.log("slice wall check failed", v, kept * t); walls.delete(); return null; }
    return walls;
  } catch (e) {
    if (typeof process !== "undefined" && process.env && process.env.SHELL_T) console.log("slice err", e && (e.stack || e.message || e));
    return null;
  } finally {
    for (const s of gc) if (s !== shape) try { s.delete(); } catch (e) {}
  }
}
function thickSolid(shape, d, openHashes, vIn, grows) {
  const faces = shape.faces.filter((f) => openHashes.has(f.hashCode));
  const tries = [
    [OC.GeomAbs_JoinType.GeomAbs_Arc, 1e-3, false],
    [OC.GeomAbs_JoinType.GeomAbs_Intersection, 1e-3, false],
    [OC.GeomAbs_JoinType.GeomAbs_Arc, 1e-4, true],
    [OC.GeomAbs_JoinType.GeomAbs_Intersection, 1e-2, true],
  ];
  try {
    for (const [join, tol, inter] of tries) {
      const list = new OC.NCollection_List_TopoDS_Shape();
      for (const f of faces) list.Append(f.wrapped);
      const b = new OC.BRepOffsetAPI_MakeThickSolid();
      let res = null;
      try {
        b.MakeThickSolidByJoin(shape.wrapped, list, d, tol, OC.BRepOffset_Mode.BRepOffset_Skin, inter, false, join, false);
        if (b.IsDone()) {
          const sh = R.cast(b.Shape());
          const v = safeVolume(sh);
          // inside walls: less than the body; outside walls: more than... the walls alone are
          // smaller than the grown body, so only check they're a sensible solid
          if (v > 1e-6 && (grows ? validSolid(sh) : v < vIn * 0.995)) res = inFixedOrder(sh, v); else sh.delete();
        }
      } catch (e) { res = null; }
      b.delete(); list.delete();
      if (res) return res;
    }
    return null;
  } finally { faces.forEach((f) => f.delete()); }
}
function validSolid(sh) {
  try { const a = new OC.BRepCheck_Analyzer(sh.wrapped, true, false); const v = a.IsValid(); a.delete(); return v; } catch (e) { return true; }
}
// The whole body grown (d > 0) or shrunk (d < 0) by |d|, as a solid. (jumpstart-3d: firstOnly = only the two Arc joins and the simple offset, not the Intersection join;
// old = a step from before build 45: the shape first, its merged copy last, and only the simple volume check, so it gets the solid it was saved with)
function offsetSolid(shape, d, vIn, grows, firstOnly = false, old = false) {
  // the volume an offset adds or takes is about (surface area) x distance: OpenCascade sometimes
  // "succeeds" with a piece of the body (a filleted, joined block came back missing a sliver
  // instead of a whole skin), which made a hollow that wasn't hollow and looked bent out of shape
  let area = 0;
  for (const f of shape.faces) { try { area += R.measureArea(f); } catch (e) {} f.delete(); }
  const span = area * Math.abs(d);
  let vol; // jumpstart-3d: the volume good() measured last, for inFixedOrder
  // jumpstart-3d: a wall about as thick as the body itself adds more than 3 x area x distance (a 10 mm cube grown by 10 mm: 3.3 x);
  // it is right as long as it stays inside the body's box grown by the distance
  const bb = bboxOf(shape), boxMax = (Math.min(...bb.size) < 4 * Math.abs(d)) ? bb.size.reduce((a, s) => a * (s + 2 * Math.abs(d)), 1) * 1.001 : 0;
  const good = (sh) => {
    const v = vol = safeVolume(sh); // jumpstart-3d: vol
    if (!(v > 1e-6 && (grows ? v > vIn * 1.0005 : v < vIn * 0.9995))) return false;
    if (old || !(span > 0)) return true;
    const ch = Math.abs(v - vIn) / span;
    return grows ? ch > 0.5 && (ch < 3 || v <= boxMax) : ch > 0.3 && ch < 1.6;
  };
  const attempts = [
    (b, w) => b.PerformByJoin(w, d, 1e-3, OC.BRepOffset_Mode.BRepOffset_Skin, false, false, OC.GeomAbs_JoinType.GeomAbs_Arc, false),
    (b, w) => b.PerformByJoin(w, d, 1e-3, OC.BRepOffset_Mode.BRepOffset_Skin, true, false, OC.GeomAbs_JoinType.GeomAbs_Arc, false),
    (b, w) => b.PerformByJoin(w, d, 1e-2, OC.BRepOffset_Mode.BRepOffset_Skin, true, false, OC.GeomAbs_JoinType.GeomAbs_Intersection, false),
    (b, w) => b.PerformBySimple(w, d),
  ];
  // faces split by joins and cuts (a flat top in two pieces) trip the offset: the merged copy
  // goes first when merging changed anything
  // jumpstart-3d: a merged copy with a face that has no edges left (a whole torus becomes one) is not used: OpenCascade cuts nothing with it
  const nFaces = (sh) => { let n = 0; for (const f of sh.faces) { n++; const es = f.edges; if (!es.length) n = Infinity; es.forEach((e) => e.delete()); f.delete(); } return n; };
  // jumpstart-3d: firstOnly (the checked first try of a free-form hollow) stops before the merged copy and the Intersection join (20+ s to fail on lofts)
  let u = firstOnly || old ? null : unified(shape);
  const runs = firstOnly ? [attempts[0], attempts[1], attempts[3]] : attempts;
  const plan = (u && nFaces(u) < nFaces(shape) ? [u, shape] : [shape]).flatMap((src) => runs.map((run) => [src, run]));
  if (old && !firstOnly) plan.push([null, (b, w) => b.PerformByJoin(w, d, 1e-2, OC.BRepOffset_Mode.BRepOffset_Skin, true, false, OC.GeomAbs_JoinType.GeomAbs_Arc, false)]); // jumpstart-3d: the merged copy, made only when it is needed
  try {
    for (const [from, run] of plan) {
      const src = from || (u = unified(shape));
      if (!src) continue;
      const b = new OC.BRepOffsetAPI_MakeOffsetShape();
      let res = null;
      try {
        run(b, src.wrapped);
        if (b.IsDone()) {
          let sh = R.cast(b.Shape());
          sh = asSolid(sh);
          if (sh && good(sh)) res = inFixedOrder(sh, vol); else if (sh) sh.delete();
        }
      } catch (e) { res = null; }
      b.delete();
      if (res) return res;
    }
  } finally { if (u) u.delete(); }
  return null;
}
// jumpstart-3d: OpenCascade's offset builder returns a solid's faces (and shells) in an order that depends on where its
// objects sit in memory, so the same shell exported different STL/OBJ/3MF bytes depending on what had been built before
// (same shape, same triangles, other order). The solid is put back together with its shells and faces sorted by
// position. Anything that is not a plain solid, or whose volume changes, is left as it was.
function inFixedOrder(sh, v0) {
  if (!(sh instanceof R.Solid)) return sh; // not by constructor name: the build renames classes
  const O = OC.TopAbs_Orientation, o = sh.wrapped.Orientation();
  if (o !== O.TopAbs_FORWARD && o !== O.TopAbs_REVERSED) return sh;
  const owned = []; // everything made here that is not handed back
  const grab = (parent, kind, wrap) => {
    const out = [], ex = new OC.TopExp_Explorer(parent, OC.TopAbs_ShapeEnum[kind], OC.TopAbs_ShapeEnum.TopAbs_SHAPE);
    try { for (; ex.More(); ex.Next()) out.push(wrap(ex.Current())); } finally { ex.delete(); }
    owned.push(...out);
    return out;
  };
  const byKey = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
  const area = (f) => { try { return Math.round(R.measureArea(f) * 1e3); } catch (e) { return 0; } };
  const parts = [];
  let out = null;
  try {
    for (const shell of grab(sh.wrapped, "TopAbs_SHELL", (x) => OC.TopoDS.Shell(x))) {
      const faces = grab(shell, "TopAbs_FACE", (x) => R.cast(OC.TopoDS.Face(x)));
      const keyed = faces.map((f) => { const bb = f.boundingBox, [lo, hi] = bb.bounds; bb.delete(); return { f, k: [...lo, ...hi].map((v) => Math.round(v * 1e3)), t: f.geomType, a: null }; });
      // faces equal on box, type and area keep OpenCascade's order (rare)
      keyed.sort((p, q) => byKey(p.k, q.k) || (p.t < q.t ? -1 : p.t > q.t ? 1 : 0) || (p.a ??= area(p.f)) - (q.a ??= area(q.f)));
      parts.push({ keyed, closed: shell.Closed() });
    }
    parts.sort((p, q) => { for (let i = 0; i < Math.min(p.keyed.length, q.keyed.length); i++) { const d = byKey(p.keyed[i].k, q.keyed[i].k); if (d) return d; } return p.keyed.length - q.keyed.length; });
    const B = new OC.TopoDS_Builder(), solid = new OC.TopoDS_Solid();
    owned.push(B, solid);
    B.MakeSolid(solid);
    for (const { keyed, closed } of parts) {
      const shell = new OC.TopoDS_Shell();
      owned.push(shell);
      B.MakeShell(shell);
      // the explorer hands out faces with the solid's own orientation folded in: fold it back out
      for (const { f } of keyed) {
        let w = f.wrapped;
        if (o === O.TopAbs_REVERSED) { w = w.Reversed(); owned.push(w); }
        B.Add(shell, w);
      }
      shell.Closed(closed); // MakeShell starts open; the offset builder's shells are closed, and STEP writes that
      B.Add(solid, shell);
    }
    if (o === O.TopAbs_REVERSED) solid.Orientation(O.TopAbs_REVERSED);
    out = R.cast(solid);
    const v1 = safeVolume(out), v = v0 ?? safeVolume(sh);
    if (!(Math.abs(v1 - v) <= 1e-6 * Math.abs(v))) { out.delete(); return sh; }
    sh.delete();
    return out;
  } catch (e) { if (out) out.delete(); return sh; } finally { owned.forEach((x) => x.delete()); }
}
// ---------------------------------------------------------------- Smart Remove
// Removes a feature (a hole, pocket, boss, pin, rib, fillet, chamfer, tab…) from a body without
// the user building booleans. mod.faces: the picked faces ({c, n, t}); mod.grow: "feature" finds
// every face of the feature, "faces" uses only the picked ones; mod.size: how big a feature may be
// ("small" | "medium" | "large"); mod.method: "auto" | "exact" (rebuild the faces around it) |
// "fill" (fill or cut it away with flat faces).
// Two methods:
//  exact: the feature meets the rest of the body along closed loops that are inner loops (holes)
//    of the faces around it. Those faces are rebuilt without the loops, the feature's faces are
//    left out and the rest is sewn back into a solid. Exact for holes, pockets, bosses, pins and
//    anything else sitting inside a face.
//  fill: the flat faces next to the feature are extended: material outside them (a bump, a tab,
//    a rounded inside corner) is cut away; a dip inside all of them (a rounded or bevelled
//    outside edge, a notch, a step) is filled.
const SR_AREA = { small: 0.15, medium: 0.35, large: 0.6 };
function smartRemove(shape, mod) {
  const T = OC.TopAbs_ShapeEnum;
  const faces = shape.faces; // replicad faces
  const W = faces.map((f) => f.wrapped);
  const area = faces.map((f) => { try { return R.measureArea(f); } catch (e) { return 0; } });
  const total = area.reduce((a, b) => a + b, 0) || 1;
  const P = (p) => [p.X(), p.Y(), p.Z()];
  try {
    // ---- the picked faces
    const picked = new Set();
    for (const q of mod.faces || []) {
      let best = -1, bd = Infinity;
      faces.forEach((f, i) => {
        if (q.t && f.geomType !== q.t) return;
        if (f.geomType === "PLANE" && q.n) { let n; try { n = unitT(f.normalAt().toTuple()); } catch (e) { return; } if (n[0] * q.n[0] + n[1] * q.n[1] + n[2] * q.n[2] < 0.999) return; }
        const d = dist(f.center.toTuple(), q.c);
        if (d < bd) { bd = d; best = i; }
      });
      if (best >= 0) picked.add(best);
    }
    if (!picked.size) throw new Error("Smart Remove: the picked face no longer exists. Pick it again.");
    // ---- topology: each face's wires and edges; edges matched by midpoint, then IsSame
    const eKey = (e) => { const c = new OC.BRepAdaptor_Curve(e); const t = (c.FirstParameter() + c.LastParameter()) / 2, p = c.Value(t); const k = P(p).map((v) => Math.round(v * 1000)).join(","); p.delete(); c.delete(); return k; };
    const edges = []; // { e, key, faces: Set }
    const byKey = new Map();
    const edgeId = (e) => {
      const k = eKey(e);
      const list = byKey.get(k) || [];
      for (const id of list) if (edges[id].e.IsSame(e)) return id;
      edges.push({ e, faces: new Set() }); list.push(edges.length - 1); byKey.set(k, list);
      return edges.length - 1;
    };
    const wires = W.map((fw, fi) => {
      const out = [];
      const outer = OC.BRepTools.OuterWire(OC.TopoDS.Face(fw));
      const ex = new OC.TopExp_Explorer(fw, T.TopAbs_WIRE, T.TopAbs_SHAPE);
      for (; ex.More(); ex.Next()) {
        const w = OC.TopoDS.Wire(ex.Current());
        const ids = [];
        const ee = new OC.TopExp_Explorer(w, T.TopAbs_EDGE, T.TopAbs_SHAPE);
        for (; ee.More(); ee.Next()) { const id = edgeId(OC.TopoDS.Edge(ee.Current())); edges[id].faces.add(fi); ids.push(id); }
        ee.delete();
        out.push({ w, outer: !outer.IsNull() && w.IsSame(outer), ids });
      }
      ex.delete();
      return out;
    });
    const nb = W.map((_, fi) => { const s = new Set(); for (const w of wires[fi]) for (const id of w.ids) for (const g of edges[id].faces) if (g !== fi) s.add(g); return s; });
    const kindOf = (i) => { const k = faces[i].geomType; return k === "CYLINDRE" ? "CYLINDER" : k; };
    const maxArea = (SR_AREA[mod.size] || SR_AREA.medium) * total;
    // a face that can be rebuilt with a loop left out: flat, round (cylinder) or a sphere
    const canBase = (i) => ["PLANE", "CYLINDER", "SPHERE"].includes(kindOf(i));
    // ---- exact: grow the feature until it is closed off by inner loops of the faces around it
    function growExact() {
      const F = new Set(picked);
      const drop = new Map(); // base face -> Set of wire indexes to leave out
      for (let guard = 0; guard < 400; guard++) {
        let changed = false;
        for (const fi of [...F]) for (const g of nb[fi]) {
          if (F.has(g)) continue;
          // the wires of g that touch the feature
          const touching = wires[g].map((w, k) => [w, k]).filter(([w]) => w.ids.some((id) => [...edges[id].faces].some((h) => F.has(h))));
          const isBase = canBase(g) && touching.length && touching.every(([w]) => !w.outer);
          if (isBase && mod.grow !== "faces") {
            // every face along that loop belongs to the feature
            for (const [w, k] of touching) {
              (drop.get(g) || drop.set(g, new Set()).get(g)).add(k);
              for (const id of w.ids) for (const h of edges[id].faces) if (h !== g && !F.has(h)) { F.add(h); changed = true; }
            }
          } else if (isBase) {
            for (const [, k] of touching) (drop.get(g) || drop.set(g, new Set()).get(g)).add(k);
          } else if (mod.grow !== "faces") { F.add(g); changed = true; }
          else return null; // just the picked faces, and they don't close off: not exact
        }
        if (!changed) break;
        let a = 0; for (const i of F) a += area[i];
        if (a > maxArea || F.size > 300) return null;
      }
      // every base loop must be made only of feature edges, and no feature face may touch a
      // base face along its outer boundary
      for (const [g, ks] of drop) for (const k of ks) if (!wires[g][k].ids.every((id) => [...edges[id].faces].every((h) => h === g || F.has(h)))) return null;
      for (const fi of F) for (const g of nb[fi]) if (!F.has(g) && !drop.has(g)) return null;
      if (F.size >= W.length) return null;
      return { F, drop };
    }
    function buildExact({ F, drop }) {
      const sew = new OC.BRepBuilderAPI_Sewing(1e-4, true, true, true, false);
      const B = new OC.TopoDS_Builder();
      W.forEach((fw, i) => {
        if (F.has(i)) return;
        if (!drop.has(i)) { sew.Add(fw); return; }
        const nf = fw.EmptyCopied();
        wires[i].forEach((w, k) => { if (!drop.get(i).has(k)) B.Add(nf, w.w); });
        sew.Add(nf);
      });
      sew.Perform(new OC.Message_ProgressRange());
      const free = sew.NbFreeEdges();
      const sewn = R.cast(sew.SewedShape());
      sew.delete(); B.delete();
      if (free > 0) { sewn.delete(); return null; }
      const solid = asSolid(sewn);
      if (!solid) return null;
      let ok = false;
      try { const an = new OC.BRepCheck_Analyzer(solid.wrapped, true, false); ok = an.IsValid(); an.delete(); } catch (e) {}
      const v = safeVolume(solid);
      if (!ok || !(Math.abs(v) > 1e-9)) { solid.delete(); return null; }
      // inside out (the shell came out reversed)
      if (v < 0) { const r = R.cast(solid.wrapped.Reversed()); return r; }
      return solid;
    }
    // ---- fill: the feature is the picked faces plus small faces next to them
    function sampleFaces(F) {
      const pts = [];
      for (const i of F) {
        try { pts.push(faces[i].center.toTuple()); } catch (e) {}
        for (const w of wires[i]) for (const id of w.ids) {
          const c = new OC.BRepAdaptor_Curve(edges[id].e);
          const a = c.FirstParameter(), b = c.LastParameter();
          for (let s = 0; s <= 6; s++) { const p = c.Value(a + ((b - a) * s) / 6); pts.push(P(p)); p.delete(); }
          c.delete();
        }
      }
      return pts;
    }
    function growFill() {
      const F = new Set(picked);
      let a0 = 0; for (const i of F) a0 += area[i];
      if (a0 > maxArea) return null;
      // a big flat face that is larger than everything next to it is the body itself, not a feature
      for (const i of picked) if (kindOf(i) === "PLANE" && area[i] > 0.08 * total && [...nb[i]].every((g) => area[g] <= area[i] * 1.001)) throw new Error("Smart Remove: this face is a main part of the body, not a feature on it. Pick a face of the feature itself (a hole's wall, a bump's side, a rounded edge).");
      const small = Math.max(...[...picked].map((i) => area[i])) * 1.5 + 0.03 * total;
      if (mod.grow !== "faces") {
        for (let guard = 0; guard < 200; guard++) {
          let added = false;
          for (const fi of [...F]) for (const g of nb[fi]) {
            if (F.has(g)) continue;
            // curved faces next to the feature (its rounded edges) and small flat ones belong to it
            // (a picked rounded edge grows only along the same kind of surface: one fillet, not every
            // rounded edge of the body)
            const allCurved = [...picked].every((i) => kindOf(i) !== "PLANE");
            if (allCurved ? kindOf(g) !== "PLANE" && [...picked].some((i) => kindOf(i) === kindOf(g)) && area[g] < small * 2 : (kindOf(g) !== "PLANE" && area[g] < small * 2) || area[g] < small * 0.6) { F.add(g); added = true; }
          }
          let a = 0; for (const i of F) a += area[i];
          if (a > maxArea) return null;
          if (!added) break;
        }
      }
      // the flat faces around it, as planes with their outward normals
      const planes = [];
      for (const fi of F) for (const g of nb[fi]) {
        if (F.has(g) || kindOf(g) !== "PLANE" || planes.some((p) => p.i === g)) continue;
        try { planes.push({ i: g, o: faces[g].center.toTuple(), n: unitT(faces[g].normalAt().toTuple()) }); } catch (e) {}
      }
      if (!planes.length) return null;
      return { F, planes };
    }
    function buildFill({ F, planes }) {
      const pts = sampleFaces(F);
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const p of pts) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
      const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
      const tol = Math.max(1e-4, size * 1e-4);
      const sides = planes.map((pl) => { let mn = Infinity, mx = -Infinity; for (const p of pts) { const s = (p[0] - pl.o[0]) * pl.n[0] + (p[1] - pl.o[1]) * pl.n[1] + (p[2] - pl.o[2]) * pl.n[2]; mn = Math.min(mn, s); mx = Math.max(mx, s); } return { pl, mn, mx }; });
      const outside = sides.filter((s) => s.mx > tol && s.mn > -tol);
      const cut = outside.length > 0;
      const use = cut ? outside : sides.filter((s) => s.mx <= tol);
      if (!use.length) return null;
      const e = cut ? Math.max(0.02, size * 0.01) : 0;
      // the feature's box: flat directions get a little extra so faces don't just touch
      const a = lo.map((v, k) => v - (hi[k] - lo[k] < tol ? 0.5 : e)), b = hi.map((v, k) => v + (hi[k] - lo[k] < tol ? 0.5 : e));
      let tool = R.makeBox(a, b);
      const BIG = 1e4;
      for (const { pl } of use) {
        const n = cut ? pl.n : pl.n.map((v) => -v); // the side to keep in the tool
        const x = perpTo(n, null);
        const slab = R.drawRectangle(2 * BIG, 2 * BIG).sketchOnPlane(new R.Plane(pl.o, x, n)).extrude(BIG);
        const t2 = tool.intersect(slab); tool.delete(); slab.delete(); tool = t2;
      }
      if (!(safeVolume(tool) > 1e-9)) { tool.delete(); return null; }
      const out = cut ? shape.clone().cut(tool) : shape.clone().fuse(tool);
      tool.delete();
      return { out, cut };
    }
    const describe = (F, grew) => {
      const ks = [...F].map(kindOf);
      const round = ks.some((k) => k === "CYLINDER" || k === "CONE");
      if (grew > 0) return round ? "a round hole or pocket" : "a pocket or cut-out";
      if (grew < 0) return round ? "a round boss or pin" : "a raised part";
      return "a feature";
    };
    const method = mod.method || "auto";
    const v0 = safeVolume(shape);
    if (method !== "fill") {
      const g = growExact();
      if (g) {
        const s = buildExact(g);
        if (s) {
          const u = unified(s) || s; if (u !== s) s.delete();
          const dv = safeVolume(u) - v0;
          note(`ℹ Smart Remove: found ${describe(g.F, dv)} (${g.F.size} face${g.F.size > 1 ? "s" : ""}) and rebuilt the faces around it.`);
          return u;
        }
      }
      if (method === "exact") throw new Error("Smart Remove couldn't rebuild the faces around this feature exactly. Try Method: Automatic or Fill / cut, or a larger Feature size.");
    }
    const g = growFill();
    if (!g) {
      const a0 = [...picked].reduce((s, i) => s + area[i], 0);
      throw new Error(a0 > maxArea ? "Smart Remove: this face is a main part of the body, not a feature on it. Pick the faces of the feature (a hole's wall, a bump's side), or raise Feature size." : "Smart Remove couldn't find flat faces around this feature to rebuild from. Try picking a different face of it, or a larger Feature size.");
    }
    const r = buildFill(g);
    if (!r) throw new Error("Smart Remove couldn't work out whether this feature sticks out or dips in. Try picking a different face of it.");
    const u = unified(r.out) || r.out; if (u !== r.out) r.out.delete();
    const one = g.F.size === 1 ? kindOf([...g.F][0]) : "";
    const what = r.cut ? (one === "CYLINDER" || one === "TORUS" ? "a rounded inside corner" : "a part sticking out") : (one === "CYLINDER" || one === "TORUS" || one === "BSPLINE_SURFACE" ? "a rounded edge (fillet)" : one === "PLANE" ? "a bevelled edge (chamfer) or notch" : "a dip or notch");
    note(`ℹ Smart Remove: found ${what} (${g.F.size} face${g.F.size > 1 ? "s" : ""}) and ${r.cut ? "cut it away" : "filled it"} by extending the flat faces next to it.`);
    return u;
  } finally {
    faces.forEach((f) => f.delete());
  }
}
// offset results can come back as a shell or compound: make a solid of them
function asSolid(sh) {
  if (!sh) return null;
  if (sh instanceof R.Solid) return sh; // not by constructor name: the build renames classes
  try {
    const ex = new OC.TopExp_Explorer(sh.wrapped, OC.TopAbs_ShapeEnum.TopAbs_SOLID, OC.TopAbs_ShapeEnum.TopAbs_SHAPE);
    if (ex.More()) { const s = R.cast(OC.TopoDS.Solid(ex.Current())); ex.delete(); return s; }
    ex.delete();
  } catch (e) {}
  try {
    const ex = new OC.TopExp_Explorer(sh.wrapped, OC.TopAbs_ShapeEnum.TopAbs_SHELL, OC.TopAbs_ShapeEnum.TopAbs_SHAPE);
    if (ex.More()) {
      const mk = new OC.BRepBuilderAPI_MakeSolid(OC.TopoDS.Shell(ex.Current()));
      ex.delete();
      if (mk.IsDone()) { const s = R.cast(mk.Solid()); mk.delete(); const fx = fixSolid(s); return fx; }
      mk.delete();
    } else ex.delete();
  } catch (e) {}
  return null;
}
// A boolean (join, cut) between faces that touch or line up can leave loose faces or shells
// beside the solid: thin sheets you can see but can't pick or delete. Keep only the solids.
function solidsOnly(shape) {
  try {
    const T = OC.TopAbs_ShapeEnum;
    const ex = new OC.TopExp_Explorer(shape.wrapped, T.TopAbs_FACE, T.TopAbs_SOLID);
    const loose = ex.More();
    ex.delete();
    if (!loose) return shape;
    const solids = [];
    const es = new OC.TopExp_Explorer(shape.wrapped, T.TopAbs_SOLID, T.TopAbs_SHAPE);
    for (; es.More(); es.Next()) solids.push(OC.TopoDS.Solid(es.Current()));
    es.delete();
    if (!solids.length) return shape;
    let out;
    if (solids.length === 1) out = R.cast(solids[0]);
    else {
      const b = new OC.TopoDS_Builder(), c = new OC.TopoDS_Compound();
      b.MakeCompound(c);
      for (const x of solids) b.Add(c, x);
      b.delete();
      out = R.cast(c);
    }
    shape.delete();
    return out;
  } catch (e) { return shape; }
}
function fixSolid(s) {
  // jumpstart-3d: the fixer and the progress range are freed on every path (they leaked when ShapeFix threw)
  let f, p;
  try { f = new OC.ShapeFix_Solid(); p = new OC.Message_ProgressRange(); f.Init(s.wrapped); f.Perform(p); const r = R.cast(f.Solid()); s.delete(); return r; } catch (e) { return s; } finally { if (f) f.delete(); if (p) p.delete(); }
}
function unified(shape) {
  try {
    const u = new OC.ShapeUpgrade_UnifySameDomain(shape.wrapped, true, true, false);
    u.Build();
    const s2 = R.cast(u.Shape());
    u.delete();
    return s2;
  } catch (e) { return null; }
}
function unifiedTol(shape, lin, ang) {
  try {
    const u = new OC.ShapeUpgrade_UnifySameDomain(shape.wrapped, true, true, false);
    u.SetLinearTolerance(lin);
    u.SetAngularTolerance(ang);
    u.Build();
    const s2 = R.cast(u.Shape());
    u.delete();
    return s2;
  } catch (e) { return null; }
}
// faces of b at the same places as the chosen faces of a (by center and normal)
function remapFaces(a, b, hashes) {
  const want = [];
  for (const f of a.faces) { if (hashes.has(f.hashCode)) want.push(f.center.toTuple()); f.delete(); }
  const out = new Set();
  const fb = b.faces;
  for (const f of fb) {
    const c = f.center.toTuple();
    // a merged face's center can move: keep it when a wanted center lies on it
    if (want.some((w) => dist(w, c) < 1e-3 || onFace(f, w))) out.add(f.hashCode);
    f.delete();
  }
  return out;
}
function onFace(f, p) {
  try { const v = R.makeVertex(p); const d = R.measureDistanceBetween ? R.measureDistanceBetween(v, f) : NaN; v.delete(); return d < 1e-4; } catch (e) { return false; }
}
// Add the faces that run smoothly (tangent) on from the chosen ones, like Fusion's
// "Tangent chain": clicking a rounded rim takes the whole rim.
function tangentChain(shape, open) {
  const faces = shape.faces;
  const byHash = new Map(faces.map((f) => [f.hashCode, f]));
  const edgeFaces = new Map(); // edge hash -> [{face hash, edge}]
  for (const f of faces) for (const e of f.edges) {
    const k = e.hashCode;
    if (!edgeFaces.has(k)) edgeFaces.set(k, []);
    edgeFaces.get(k).push({ f: f.hashCode, e });
  }
  const queue = [...open];
  try {
    while (queue.length) {
      const h = queue.pop();
      const f = byHash.get(h);
      if (!f) continue;
      for (const e of f.edges) {
        const list = edgeFaces.get(e.hashCode) || [];
        for (const o of list) {
          if (o.f === h || open.has(o.f)) continue;
          try {
            const n1 = Vec.norm(normalOnEdge(f, e)), n2 = Vec.norm(normalOnEdge(byHash.get(o.f), o.e)); // jumpstart-3d: was normalAt(e.pointAt(0.5))
            const dot = n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2];
            if (Math.abs(dot) > 0.9995) { open.add(o.f); queue.push(o.f); }
          } catch (err) {}
        }
        e.delete();
      }
    }
  } finally {
    for (const l of edgeFaces.values()) for (const o of l) try { o.e.delete(); } catch (e) {}
    faces.forEach((f) => f.delete());
  }
}
// The piece of wall to cut away so a removed face becomes an opening: a slab through the
// wall at that face, limited (on flat faces) to the area over the hollow inside.
function openingTool(face, t, dir, cavity) {
  const eps = Math.max(0.05, t * 0.05);
  const n = unitT(face.normalAt().toTuple()); // outward
  const span = dir === "in" ? [-(t + eps), eps] : dir === "out" ? [-eps, t + eps] : [-(t / 2 + eps), t / 2 + eps];
  const slabOf = (a, b) => {
    // slab from a to b along the normal (a < b)
    if (face.geomType === "PLANE") {
      const base = face.clone().translate(n.map((v) => v * a));
      const s = R.basicFaceExtrusion(base, new R.Vector(n).multiply(b - a));
      base.delete();
      return s;
    }
    const lo = a < 0 ? thickenFace(face, a) : null, hi = b > 0 ? thickenFace(face, b) : null;
    if (lo && hi) return lo.fuse(hi);
    return lo || hi;
  };
  const slab = slabOf(span[0], span[1]);
  if (face.geomType !== "PLANE") return slab;
  // only over the hollow: the inside pushed out through this face
  const reach = cavity.clone().translate(n.map((v) => v * (t + eps * 2)));
  const pushed = cavity.clone().fuse(reach);
  reach.delete();
  const tool = slab.intersect(pushed);
  slab.delete(); pushed.delete();
  return tool;
}
// axis/center + radius of a cylindrical or spherical face, for grouping split faces
function surfaceSig(face) {
  const t = face.geomType;
  if (t === "PLANE") return null;
  const ad = new OC.BRepAdaptor_Surface(face.wrapped, true);
  try {
    const ST = OC.GeomAbs_SurfaceType, k = ad.GetType();
    const P = (p) => [p.X(), p.Y(), p.Z()];
    if (k === ST.GeomAbs_Cylinder) { const c = ad.Cylinder(), a = c.Position(); return { k: "cyl", o: P(a.Location()), d: P(a.Direction()), r: c.Radius() }; }
    if (k === ST.GeomAbs_Sphere) { const c = ad.Sphere(); return { k: "sph", o: P(c.Position().Location()), r: c.Radius() }; }
    return null;
  } catch (e) { return null; } finally { ad.delete(); }
}
function sameSurface(a, b) {
  if (!a || !b || a.k !== b.k || Math.abs(a.r - b.r) > 1e-6) return false;
  if (a.k === "sph") return dist(a.o, b.o) < 1e-6;
  const dot = a.d[0] * b.d[0] + a.d[1] * b.d[1] + a.d[2] * b.d[2];
  if (Math.abs(Math.abs(dot) - 1) > 1e-9) return false;
  // same axis line: the offset between origins runs along the axis
  const w = [b.o[0] - a.o[0], b.o[1] - a.o[1], b.o[2] - a.o[2]];
  const along = w[0] * a.d[0] + w[1] * a.d[1] + w[2] * a.d[2];
  return Math.hypot(w[0] - along * a.d[0], w[1] - along * a.d[1], w[2] - along * a.d[2]) < 1e-6;
}
// A solid between a face and its offset copy (d along the face's outward normal).
// Flat faces: a prism. Cylinders and spheres: an exact revolved slab. Anything else:
// a thickened copy, checked against the face area so a bad result is rejected.
function thickenFace(face, d, q) {
  const t = face.geomType;
  if (t === "PLANE") {
    let n = q && q.n;
    if (!n) n = unitT(face.normalAt().toTuple());
    return R.basicFaceExtrusion(face, new R.Vector(n).multiply(d));
  }
  const ad = new OC.BRepAdaptor_Surface(face.wrapped, true);
  try {
    const kind = ad.GetType();
    const ST = OC.GeomAbs_SurfaceType;
    const uv = OC.BRepTools.UVBounds(face.wrapped, 0, 0, 0, 0);
    const reversed = face.wrapped.Orientation() === OC.TopAbs_Orientation.TopAbs_REVERSED;
    const P = (p) => [p.X(), p.Y(), p.Z()];
    if (kind === ST.GeomAbs_Cylinder || kind === ST.GeomAbs_Sphere) {
      const surf = kind === ST.GeomAbs_Cylinder ? ad.Cylinder() : ad.Sphere();
      const pos = surf.Position();
      const r = surf.Radius();
      const direct = pos.Direct();
      const loc = P(pos.Location()), dir = P(pos.Direction()), xd = P(pos.XDirection()), yd = P(pos.YDirection());
      const s = (direct ? 1 : -1) * (reversed ? -1 : 1); // outward of the material, in radius terms
      const r2 = r + s * d;
      if (r2 <= 1e-6) throw new Error(`Offset face: ${Math.abs(d)} mm would close this ${kind === ST.GeomAbs_Cylinder ? "hole or cylinder" : "sphere"} completely`);
      const lo = Math.min(r, r2), hi = Math.max(r, r2);
      const u0 = uv.UMin, u1 = uv.UMax;
      const radial = [0, 1, 2].map((i) => Math.cos(u0) * xd[i] + Math.sin(u0) * yd[i]);
      const axis = direct ? dir : dir.map((v) => -v);
      const normal = [radial[1] * dir[2] - radial[2] * dir[1], radial[2] * dir[0] - radial[0] * dir[2], radial[0] * dir[1] - radial[1] * dir[0]];
      let dr;
      if (kind === ST.GeomAbs_Cylinder) {
        const v0 = uv.VMin, v1 = uv.VMax;
        dr = R.draw([lo, v0]).lineTo([hi, v0]).lineTo([hi, v1]).lineTo([lo, v1]).close();
      } else {
        const v0 = uv.VMin, v1 = uv.VMax, vm = (v0 + v1) / 2;
        const pt = (rr, v) => [rr * Math.cos(v), rr * Math.sin(v)];
        let pen = R.draw(pt(lo, v0)).lineTo(pt(hi, v0)).threePointsArcTo(pt(hi, v1), pt(hi, vm)).lineTo(pt(lo, v1));
        dr = lo > 1e-6 ? pen.threePointsArcTo(pt(lo, v0), pt(lo, vm)).close() : pen.close();
      }
      const sweep = ((u1 - u0) * 180) / Math.PI;
      const sk = dr.sketchOnPlane(new R.Plane(loc, radial, normal));
      return sk.revolve(axis, { origin: loc, angle: Math.min(360, sweep) });
    }
  } finally { ad.delete(); }
  // other curved faces: thicken, then make sure the result is about the right size
  const b = new OC.BRepOffsetAPI_MakeThickSolid();
  let out = null;
  try {
    b.MakeThickSolidBySimple(face.wrapped, d);
    if (b.IsDone()) {
      let sh = R.cast(b.Shape());
      let v = safeVolume(sh);
      // thickening outward can come back inside-out: turn it the right way round
      if (v < 0) { const r = R.cast(sh.wrapped.Reversed()); sh.delete(); sh = r; v = safeVolume(sh); }
      let area = NaN;
      try { area = R.measureArea(face); } catch (e) {}
      const expect = area * Math.abs(d);
      if (v > 1e-9 && (!(expect > 0) || (v > expect * 0.6 && v < expect * 1.6))) out = sh; else sh.delete();
    }
  } catch (e) { out = null; }
  b.delete();
  if (!out) throw new Error("Offset face works on flat, cylindrical and spherical faces. This face shape isn't supported yet.");
  return out;
}
// ---------------------------------------------------------------- threads
// Is point p inside the solid? (a tiny cube intersected with the body)
function insideAt(shape, p, e = 0.01) {
  const cube = R.makeBox([p[0] - e, p[1] - e, p[2] - e], [p[0] + e, p[1] + e, p[2] + e]);
  let v = 0;
  try { const c = shape.intersect(cube); v = safeVolume(c); c.delete(); } catch (err) { v = 0; }
  cube.delete();
  return v > 1e-9;
}
// Axis, radius, axial range and material side of the cylinder a thread goes on.
// jumpstart-3d: touching: a thread made from build 45 on (isNew) or by a maker (it gives the radius) goes only on the faces that run on from the picked one;
// an older thread goes on every face of that cylinder, through a slot or both ears of a bracket, as it did
export function cylinderInfo(shape, q, touching = q.r > 0) {
  const faces = shape.faces;
  try {
    let best = null, bd = Infinity;
    for (const f of faces) {
      if (f.geomType !== "CYLINDRE") continue;
      let d = dist(f.center.toTuple(), q.c);
      // a radius hint (makers that thread several faces on one axis) picks the right one of
      // faces whose middles sit at the same spot
      if (q.r > 0) { const s = surfaceSig(f); if (s) d += 4 * Math.abs(s.r - q.r); }
      if (d < bd) { bd = d; best = f; }
    }
    if (!best) throw new Error("Thread: pick a cylindrical face (a round hole or a round boss)");
    const sig = surfaceSig(best);
    const group = faces.filter((f) => f === best || sameSurface(surfaceSig(f), sig));
    const o = sig.o, d = sig.d;
    let t0 = Infinity, t1 = -Infinity, side = 0;
    const P = (p) => [p.X(), p.Y(), p.Z()];
    // each face's span along the axis; touching: only the faces that run on from the picked one count
    // (a spigot and a socket of the same size on one axis, far apart, are two threads, not one)
    const spans = [];
    for (const f of group) {
      const ad = new OC.BRepAdaptor_Surface(f.wrapped, true);
      try {
        const pos = ad.Cylinder().Position();
        const loc = P(pos.Location()), dir = P(pos.Direction());
        const uv = OC.BRepTools.UVBounds(f.wrapped, 0, 0, 0, 0);
        const base = (loc[0] - o[0]) * d[0] + (loc[1] - o[1]) * d[1] + (loc[2] - o[2]) * d[2];
        const k = dir[0] * d[0] + dir[1] * d[1] + dir[2] * d[2];
        let a0 = Infinity, a1 = -Infinity;
        for (const v of [uv.VMin, uv.VMax]) { const t = base + v * k; a0 = Math.min(a0, t); a1 = Math.max(a1, t); }
        spans.push({ f, a0, a1 });
        t0 = Math.min(t0, a0); t1 = Math.max(t1, a1); // jumpstart-3d
        const reversed = f.wrapped.Orientation() === OC.TopAbs_Orientation.TopAbs_REVERSED;
        if (f === best) side = (pos.Direct() ? 1 : -1) * (reversed ? -1 : 1);
      } finally { ad.delete(); }
    }
    if (touching) {
      const b0 = spans.find((s) => s.f === best);
      t0 = b0.a0; t1 = b0.a1;
      const tol = 1e-4;
      for (let grew = true; grew; ) {
        grew = false;
        for (const s of spans) if (!s.used && s.a1 >= t0 - tol && s.a0 <= t1 + tol) { s.used = true; if (s.a0 < t0 || s.a1 > t1) { t0 = Math.min(t0, s.a0); t1 = Math.max(t1, s.a1); grew = true; } }
      }
    }
    // a radial direction perpendicular to the axis
    const a = Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    let x = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
    const xl = Math.hypot(...x); x = x.map((v) => v / xl);
    return { o, d, x, r: sig.r, t0, t1, external: side > 0 };
  } finally { faces.forEach((f) => f.delete()); }
}
// A helix wire made of one edge per turn: a single long helical edge makes sweeps
// and booleans slow and unreliable after a dozen turns.
// jumpstart-3d: the edges are cut at (k - shift) * pitch, never within 1e-3 pitch of either end (no tiny edge).
function helixWire(pitch, height, radius, center, dir, left, shift = 0) {
  const surf = new OC.Geom_CylindricalSurface(R.makeAx3(center, dir), radius);
  const mw = new OC.BRepBuilderAPI_MakeWire();
  const tiny = 1e-3 * pitch, cuts = [0];
  for (let k = Math.floor(shift); (k - shift) * pitch < height - tiny; k++) if ((k - shift) * pitch > tiny) cuts.push((k - shift) * pitch);
  cuts.push(height);
  const sgn = left ? -1 : 1;
  for (let k = 0; k + 1 < cuts.length; k++) {
    const h0 = cuts[k], h1 = cuts[k + 1];
    const a = new OC.gp_Pnt2d((sgn * 2 * Math.PI * h0) / pitch, h0), b = new OC.gp_Pnt2d((sgn * 2 * Math.PI * h1) / pitch, h1);
    const seg = new OC.GC_MakeSegment2d(a, b);
    const me = new OC.BRepBuilderAPI_MakeEdge(seg.Value(), surf);
    const e = me.Edge();
    OC.BRepLib.BuildCurves3d(e, 1e-6, OC.GeomAbs_Shape.GeomAbs_C1, 14, 40);
    mw.Add(e);
    me.delete(); seg.delete(); a.delete(); b.delete();
  }
  const w = new R.Wire(mw.Wire());
  mw.delete();
  return w;
}
// ---------------------------------------------------------------- emboss / deboss text
// one drawing per letter, each centred on its own middle; u = its middle along the line
// a traced picture ({ loops in pixels, y down; W, H }) as a drawing size mm tall, centred
function picDrawing(pic, size) {
  const k = size / Math.max(1, pic.H);
  const bps = [];
  for (const r of pic.loops || []) {
    const pts = r.map((q) => [(q[0] - pic.W / 2) * k, (pic.H / 2 - q[1]) * k]);
    if (pts.length < 3) continue;
    const sk = new R.BlueprintSketcher();
    sk.movePointerTo(pts[0]);
    for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) > 1e-6) sk.lineTo(pts[i]);
    try { bps.push(sk.close()); } catch (e) {}
  }
  if (!bps.length) throw new Error("The picture has no outlines to raise");
  return new R.Drawing(R.organiseBlueprints(bps));
}
// the picture cut into upright strips, each placed on the surface like a letter, so it wraps
// round a curved face (one piece on a flat one would do, the strips simply line up there)
function picGlyphs(pic, size) {
  const d = picDrawing(pic, size);
  const [[x0, y0], [x1, y1]] = d.boundingBox.bounds;
  const w = x1 - x0, K = Math.max(1, Math.min(24, Math.round(w / Math.max(2, size / 5))));
  if (K === 1) return [{ d, u: 0 }];
  const sw = w / K, out = [];
  for (let i = 0; i < K; i++) {
    const cx = x0 + (i + 0.5) * sw;
    try {
      const rect = R.drawRectangle(sw + 0.002, (y1 - y0) + 2).translate(cx, (y0 + y1) / 2);
      const part = d.clone().intersect(rect);
      if (part && part.innerShape) out.push({ d: part.translate(-cx, 0), u: cx });
    } catch (e) {}
  }
  return out.length ? out : [{ d, u: 0 }];
}
function glyphDrawings(t) {
  const str = String(t.str || "");
  if (!str.trim()) throw new Error("Type some text first");
  const fontName = fontFor(t.font); // jumpstart-3d
  const font = R.getFont(fontName);
  const cap = capHeight(font, fontName); // jumpstart-3d
  const fontSize = clampPos(t.size || 10) * font.unitsPerEm / cap;
  const total = font.getAdvanceWidth(str, fontSize);
  const out = [];
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (!ch.trim()) continue;
    const adv = font.getAdvanceWidth(str.slice(0, i), fontSize);
    const pb = font.getPath(ch, 0, 0, fontSize).getBoundingBox();
    if (!(pb.x2 > pb.x1)) continue;
    let d = fontDrawing(font, ch, fontSize);
    const [lo] = d.boundingBox.bounds;
    d = d.translate(pb.x1 - lo[0], -pb.y2 - lo[1]);
    const mx = (pb.x1 + pb.x2) / 2;
    out.push({ d: d.translate(-mx, -(t.size || 10) / 2), u: adv + mx - total / 2 });
  }
  if (!out.length) throw new Error("Type some text first");
  return out;
}
// mirror a 2D drawing left-to-right about its own centre line
const flipX = (d) => d.mirror([0, 1], [0, 0], "plane");
// the point of a body nearest to q, and the outward direction there (q is just outside the body)
function nearestOnBody(shape, q) {
  const pnt = new OC.gp_Pnt(q[0], q[1], q[2]), mv = new OC.BRepBuilderAPI_MakeVertex(pnt), v = mv.Vertex();
  let out = null;
  try {
    const ds = new OC.BRepExtrema_DistShapeShape(); ds.LoadS1(v); ds.LoadS2(shape.wrapped);
    const pr = new OC.Message_ProgressRange();
    if (ds.Perform(pr) && ds.IsDone() && ds.NbSolution() > 0) {
      const P = ds.PointOnShape2(1), s = [P.X(), P.Y(), P.Z()];
      const d = Math.hypot(q[0] - s[0], q[1] - s[1], q[2] - s[2]);
      if (d > 1e-6) out = { p: s, n: [(q[0] - s[0]) / d, (q[1] - s[1]) / d, (q[2] - s[2]) / d] };
      P.delete && P.delete();
    }
    pr.delete(); ds.delete();
  } catch (e) { out = null; }
  v.delete(); mv.delete(); pnt.delete(); // jumpstart-3d: the vertex handle too
  return out;
}
function embossTool(m, body = null) {
  if (m.reverse) m = { ...m, str: Array.from(String(m.str || "")).reverse().join("") };
  const depth = clampPos(m.depth ?? 1), emb = m.mode !== "deboss", size = clampPos(m.size || 10);
  const N = Vec.norm;
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const rot = (v, axis, ang) => { // Rodrigues
    const k = N(axis), c = Math.cos(ang), s = Math.sin(ang), d = Vec.dot(k, v), x = Vec.cross(k, v);
    return [0, 1, 2].map((i) => v[i] * c + x[i] * s + k[i] * d * (1 - c));
  };
  const fuseAll = (list) => { let acc = list[0]; for (let i = 1; i < list.length; i++) { const f = acc.fuse(list[i]); acc.delete(); list[i].delete(); acc = f; } return acc; };
  if (m.kind === "cyl" || m.kind === "sphere") {
    const center = m.kind === "cyl" ? m.o : m.c, r = m.r;
    const s = m.ext === false ? -1 : 1; // inside a hole the "outside" points to the axis
    let up, e1;
    if (m.kind === "cyl") {
      up = N(m.ax);
      const v = Vec.sub(m.p, m.o), h = Vec.dot(v, up);
      e1 = N(Vec.sub(v, up.map((q) => q * h)));
    } else {
      e1 = N(Vec.sub(m.p, m.c));
      const z = m.up ? N(m.up) : [0, 0, 1];
      up = Vec.sub(z, e1.map((q) => q * Vec.dot(z, e1)));
      if (Math.hypot(...up) < 1e-6) up = Vec.sub([1, 0, 0], e1.map((q) => q * e1[0]));
      up = N(up);
    }
    const T = N(Vec.cross(up, e1)).map((q) => q * s);
    const base = m.kind === "cyl" ? add(m.o, up, Vec.dot(Vec.sub(m.p, m.o), up)) : m.c;
    const tilt = ((m.angle || 0) * Math.PI) / 180;
    const prisms = [];
    let glyphs = m.along && m.kind === "cyl" ? [{ d: centered(textDrawing({ str: m.str, size, font: m.font })), u: 0, whole: true }] : glyphDrawings({ str: m.str, size, font: m.font });
    if (m.mirror) glyphs = glyphs.map((g) => ({ ...g, d: flipX(g.d), u: -g.u }));
    // jumpstart-3d: choose tangent prisms separately for each nearly flat letter.
    const sags = glyphs.map((g) => {
      const b = g.d.boundingBox;
      const w = Math.abs(Math.cos(tilt)) * b.width + Math.abs(Math.sin(tilt)) * b.height;
      return w < 2 * r ? r - Math.sqrt(r * r - w * w / 4) : Infinity;
    });
    const around = m.kind === "cyl" && !m.along;
    const fast = sags.map((sag) => around && (sag < depth * 0.1 || (emb && sag < 0.02)));
    for (const [i, g] of glyphs.entries()) {
      // a tilted line of text: each letter moves along the rotated baseline, not just around
      const ua = g.whole ? 0 : g.u * Math.cos(tilt), va = g.whole ? 0 : g.u * Math.sin(tilt);
      const phi = (s * ua) / r;
      let nr = N([0, 1, 2].map((i) => e1[i] * Math.cos(phi) + T[i] * s * Math.sin(phi)));
      let lift = va;
      if (m.kind === "sphere" && Math.abs(va) > 1e-9) { nr = N(rot(nr, Vec.cross(nr, up), va / r)); lift = 0; }
      let xd = N(Vec.cross(up, nr)).map((q) => q * s);
      let yd = up;
      if (g.whole) { xd = up; yd = null; } // running along the axis
      if (tilt && !g.whole) { xd = rot(xd, nr, tilt); }
      // the letter's plane faces whoever looks at this surface (outside a peg, inside a hole)
      // jumpstart-3d: extend across the curved surface by the letter sag.
      const start = fast[i] ? (emb ? r - s * (sags[i] + 0.02) : r - s * depth) : r - s * (depth + 1);
      const length = fast[i] ? (emb ? depth + sags[i] + 0.02 : depth + 0.5 + sags[i]) : 2 * depth + 2;
      const origin = add(add(base, nr, start), up, lift);
      const sk = g.d.sketchOnPlane(new R.Plane(origin, xd, nr.map((q) => q * s)));
      prisms.push(sk.extrude(length));
      void yd;
    }
    // jumpstart-3d: pass individual solids to the multi-tool boolean.
    if (around && fast.every(Boolean)) return prisms;
    const prism = around ? null : fuseAll(prisms);
    // the shell the letters live in: just outside the surface (emboss) or just inside (deboss)
    let r0, r1;
    if (emb) { r0 = s > 0 ? r - 0.02 : r - depth; r1 = s > 0 ? r + depth : r + 0.02; }
    else { r0 = s > 0 ? r - depth : r - 0.5; r1 = s > 0 ? r + 0.5 : r + depth; }
    let shell;
    if (m.kind === "cyl") {
      // jumpstart-3d: Along uses one drawing for the whole line, not one glyph per letter.
      const H = m.along ? glyphs[0].d.boundingBox.width + 2 * size + 2 * depth : size * 4 + 2 * depth + Math.abs(glyphs.length * size), b0 = add(base, up, -H / 2);
      const outer = R.makeCylinder(r1, H, b0, up);
      if (r0 > 1e-3) { const inner = R.makeCylinder(r0, H, b0, up); shell = outer.cut(inner); outer.delete(); inner.delete(); } else shell = outer;
    } else {
      const outer = R.makeSphere(r1).translate(...center);
      if (r0 > 1e-3) { const inner = R.makeSphere(r0).translate(...center); shell = outer.cut(inner); outer.delete(); inner.delete(); } else shell = outer;
    }
    // jumpstart-3d: trim only wide Around letters, keeping all tools separate.
    if (around) {
      const tools = prisms.map((p, i) => { if (fast[i]) return p; const clipped = p.intersect(shell); p.delete(); return clipped; });
      shell.delete();
      return tools;
    }
    const tool = prism.intersect(shell);
    prism.delete(); shell.delete();
    return tool;
  }
  // flat faces (and a straight push for other curved faces)
  const n = N(m.n);
  let x = m.x ? N(m.x) : perpTo(n, null);
  if (m.angle) x = rot(x, n, (m.angle * Math.PI) / 180);
  // other curved faces (a cone, an oval or stretched cylinder, a curved surface): each letter goes
  // on the surface where it lands, facing straight out from it, walking along the surface from the
  // point clicked (so the words wrap round it instead of floating off its sides)
  // jumpstart-3d: isNew; raised text saved before is pushed straight on, as it was
  if (m.kind === "other" && body && isNew(m)) {
    try {
      let glyphs = m.pic ? picGlyphs(m.pic, size) : glyphDrawings({ str: m.str, size, font: m.font });
      if (m.mirror) glyphs = glyphs.map((g) => ({ ...g, d: flipX(g.d), u: -g.u }));
      const probe = Math.max(2, size);
      const at0 = nearestOnBody(body, add(m.p, n, probe));
      if (at0) {
        const step = Math.max(0.5, size / 3);
        // walk from the middle out, one way then the other
        const place = new Map();
        for (const sgn of [1, -1]) {
          let cur = { p: at0.p, n: at0.n, x: N(Vec.sub(x, at0.n.map((q) => q * Vec.dot(x, at0.n)))), u: 0 };
          const list = glyphs.filter((g) => (sgn > 0 ? g.u >= 0 : g.u < 0)).sort((a, b) => Math.abs(a.u) - Math.abs(b.u));
          for (const g of list) {
            while (Math.abs(g.u) - cur.u > 1e-6) {
              const du = Math.min(step, Math.abs(g.u) - cur.u);
              const guess = add(add(cur.p, cur.x, sgn * du), cur.n, probe);
              const nx = nearestOnBody(body, guess);
              if (!nx) throw new Error("off");
              const xd = N(Vec.sub(cur.x, nx.n.map((q) => q * Vec.dot(cur.x, nx.n))));
              cur = { p: nx.p, n: nx.n, x: xd, u: cur.u + du };
            }
            place.set(g, { p: cur.p, n: cur.n, x: cur.x });
          }
        }
        const prisms = [];
        const start = size * 0.35;
        for (const g of glyphs) {
          const q = place.get(g); if (!q) continue;
          const pl = emb ? new R.Plane(add(q.p, q.n, -start), q.x, q.n) : new R.Plane(add(q.p, q.n, -depth), q.x, q.n);
          prisms.push(g.d.sketchOnPlane(pl).extrude(emb ? depth + start : depth + 0.5));
        }
        if (prisms.length) {
          const all = fuseAll(prisms);
          if (!emb) return all;
          // raised letters: their tops follow the surface too (the body grown by the height)
          let grown = null;
          // jumpstart-3d: not on a busy body (over 60 faces the offset engine can spend minutes and still fail: the letters keep flat tops), and with the shell hang guard
          let nf = 0; for (const f of body.faces) { nf++; f.delete(); }
          const dc = nf > 60 ? 0 : clearOfRadii(body, depth);
          try { grown = dc ? offsetSolid(body, dc, safeVolume(body), true) : null; } catch (e) { grown = null; }
          if (!grown) return all;
          let cut = null;
          try { cut = all.intersect(grown); } catch (e) { cut = null; }
          grown.delete();
          if (cut && safeVolume(cut) > 1e-6) { all.delete(); return cut; }
          if (cut) cut.delete();
          return all;
        }
      }
    } catch (e) { /* fall back to a straight push */ }
  }
  let dr = m.pic ? picDrawing(m.pic, size) : centered(textDrawing({ str: m.str, size, font: m.font }));
  if (m.mirror) dr = flipX(dr);
  const curved = m.kind === "other";
  if (emb) {
    const start = curved ? size * 0.6 : 0.02; // reach into a curved face so every letter touches it
    return dr.sketchOnPlane(new R.Plane(add(m.p, n, -start), x, n)).extrude(depth + start);
  }
  return dr.sketchOnPlane(new R.Plane(add(m.p, n, -depth), x, n)).extrude(depth + 0.5);
}
// ---------------------------------------------------------------- face patterns
// A pattern of shapes (hexagons, diamond-plate bars, screen-mesh squares, ...) raised from or cut
// into one flat face. Parametric: it is rebuilt from its settings every time, centered on the face
// it was put on (found again by its direction and the point that was clicked, so it follows the
// face when the body is resized).
function facePatFace(shape, m) {
  const n = Vec.norm(m.n), p = m.p;
  let best = null, bd = Infinity;
  const faces = shape.faces;
  for (const f of faces) {
    if (f.geomType !== "PLANE") continue;
    let nf;
    try { nf = unitT(f.normalAt().toTuple()); } catch (e) { continue; }
    if (Vec.dot(nf, n) < 0.999) continue;
    let d;
    try { const v = R.makeVertex(p); d = R.measureDistanceBetween(v, f); v.delete(); } catch (e) { d = Infinity; }
    if (d < bd) { bd = d; best = f; }
  }
  for (const f of faces) if (f !== best) f.delete();
  return best;
}
// the face's outline (outer edge and holes) as 2D segments in the pattern's frame
function faceSegments2D(face, O, X, Y) {
  const segs = [];
  const to2 = (q) => { const d = Vec.sub(q, O); return [Vec.dot(d, X), Vec.dot(d, Y)]; };
  for (const w of face.wires) {
    for (const e of w.edges) {
      let k = 1;
      try { const t = e.geomType; k = t === "LINE" ? 1 : t === "CIRCLE" ? 48 : 32; } catch (err) { k = 24; }
      let prev = null;
      for (let i = 0; i <= k; i++) {
        let q;
        try { const v = e.pointAt(i / k); q = to2(v.toTuple()); v.delete && v.delete(); } catch (err) { continue; }
        if (prev) segs.push([prev[0], prev[1], q[0], q[1]]);
        prev = q;
      }
      e.delete();
    }
    w.delete();
  }
  return segs;
}
const segDist = (x, y, s) => {
  const dx = s[2] - s[0], dy = s[3] - s[1], L = dx * dx + dy * dy;
  let t = L > 0 ? ((x - s[0]) * dx + (y - s[1]) * dy) / L : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(x - (s[0] + t * dx), y - (s[1] + t * dy));
};
function insideSegs(x, y, segs) {
  let c = false;
  for (const s of segs) {
    if ((s[1] > y) !== (s[3] > y) && x < s[0] + ((y - s[1]) * (s[2] - s[0])) / (s[3] - s[1])) c = !c;
  }
  return c;
}
function inPoly(x, y, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    if ((P[i][1] > y) !== (P[j][1] > y) && x < P[i][0] + ((y - P[i][1]) * (P[j][0] - P[i][0])) / (P[j][1] - P[i][1])) c = !c;
  }
  return c;
}
// ---- lattice shells and sphere lattices (v2.9.9.9.14)
// How thick the body is straight in from a point on its surface (to the next surface inside).
function wallAt(shape, p, n) {
  let mesh = null;
  try { mesh = shape.mesh({ tolerance: 0.05, angularTolerance: 0.2 }); } catch (e) { return Infinity; }
  const N = Vec.norm(n);
  return rayMeshDepth(mesh, p.map((x, i) => x - N[i] * 0.02), N.map((x) => -x)) + 0.02;
}
// The body hollowed to a closed skin of the chosen thickness, so a lattice on a curved face goes
// through the skin, not right through the solid. Not done where the body is already that thin.
function latticeSkin(shape, m) {
  const t = Math.max(0.4, +m.skin || 2);
  const w = wallAt(shape, m.p, m.n);
  if (isFinite(w) && w <= t * 2.2) return null;
  const v0 = safeVolume(shape);
  const out = shellSolid(shape.clone(), t, new Set(), "in", v0);
  if (!out) throw new Error("Lattice: couldn't hollow this body to a " + t + " mm skin. Try a thinner skin, or Cut right through.");
  return out;
}
// The spherical face clicked (by the stored point), with its centre and radius.
function sphereOf(shape, m) {
  const face = curvedPatFace(shape, m);
  if (!face) return null;
  try {
    const ad = new OC.BRepAdaptor_Surface(face.wrapped, true);
    try {
      if (ad.GetType() !== OC.GeomAbs_SurfaceType.GeomAbs_Sphere) return null;
      const sp = ad.Sphere(), loc = sp.Location();
      const out = { c: [loc.X(), loc.Y(), loc.Z()], r: sp.Radius() };
      sp.delete(); loc.delete();
      return { ...out, face: face.clone() };
    } finally { ad.delete(); }
  } finally { face.delete(); }
}
// Geodesic cells on a unit sphere: an icosahedron split n times along each edge. Returns the
// vertices and triangles. Cells: "hex" (the hexagons and twelve pentagons around each vertex,
// like a football), "triangles", "circles" and "mesh" (round and square holes at each vertex).
function geodesic(n) {
  const t = (1 + Math.sqrt(5)) / 2;
  const V0 = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(Vec.norm);
  const F0 = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const verts = [], key = new Map(), tris = [];
  const add = (p) => { const q = Vec.norm(p); const k = q.map((x) => Math.round(x * 1e6)).join(","); let i = key.get(k); if (i == null) { i = verts.length; verts.push(q); key.set(k, i); } return i; };
  for (const [a, b, c] of F0) {
    const A = V0[a], B = V0[b], C = V0[c], id = [];
    for (let i = 0; i <= n; i++) { id.push([]); for (let j = 0; j <= n - i; j++) { const k = n - i - j; id[i].push(add([0, 1, 2].map((d) => (A[d] * k + B[d] * i + C[d] * j) / n))); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
      tris.push([id[i][j], id[i + 1][j], id[i][j + 1]]);
      if (j < n - i - 1) tris.push([id[i + 1][j], id[i + 1][j + 1], id[i][j + 1]]);
    }
  }
  return { verts, tris };
}
// Shrink a convex polygon (in a tangent plane, 2D) inward by d.
function insetPoly(P, d) {
  const n = P.length;
  let area = 0; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const sgn = area > 0 ? 1 : -1;
  const lines = [];
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    const nx = (-dy / L) * sgn, ny = (dx / L) * sgn; // inward
    lines.push({ p: [a[0] + nx * d, a[1] + ny * d], d: [dx / L, dy / L] });
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const A = lines[(i - 1 + n) % n], B = lines[i];
    const den = A.d[0] * B.d[1] - A.d[1] * B.d[0];
    if (Math.abs(den) < 1e-9) return null;
    const tt = ((B.p[0] - A.p[0]) * B.d[1] - (B.p[1] - A.p[1]) * B.d[0]) / den;
    out.push([A.p[0] + A.d[0] * tt, A.p[1] + A.d[1] * tt]);
  }
  // still the same way round and not turned inside out
  let a2 = 0; for (let i = 0; i < n; i++) { const a = out[i], b = out[(i + 1) % n]; a2 += a[0] * b[1] - b[0] * a[1]; }
  return a2 * sgn > 1e-6 && Math.abs(a2) < Math.abs(area) ? out : null;
}
// The lattice cells for a sphere: each cell a solid wedge reaching from inside the skin (rIn) to
// past the surface (rOut), its sides running toward the centre, so the ribs between cells stay
// the same width all the way through.
function sphereLattice(shape, m) {
  const S = sphereOf(shape, m);
  if (!S) return null;
  const { c: C, r: Rs, face } = S;
  try {
    const size = Math.max(1, +m.size || 10), gap = Math.max(0.3, +m.gap || 2);
    const wall = wallAt(shape, m.p, m.n);
    if (!isFinite(wall) || wall > Rs * 0.85) throw new Error("Lattice: this sphere is solid. Choose Lattice shell (a hollow ball with a lattice skin), or shell it first.");
    const rIn = Math.max(Rs * 0.05, Rs - wall - 0.6), rOut = Rs + 0.6;
    // how finely to split: neighbouring vertices about one cell size apart
    const n = Math.max(1, Math.min(40, Math.round((1.1071 * Rs) / size)));
    const g = geodesic(n);
    // turn the layout so a cell sits right where the face was clicked (then by the angle)
    const up = Vec.norm(Vec.sub(m.p, C));
    const rot = rotBetween([0, 1, 0].map((x, i) => g.verts[0][i]), up);
    const ang = ((+m.angle || 0) * Math.PI) / 180;
    const spin = (v) => { if (!ang) return v; const k = up, ca = Math.cos(ang), sa = Math.sin(ang), d = Vec.dot(k, v), x = Vec.cross(k, v); return [0, 1, 2].map((i) => v[i] * ca + x[i] * sa + k[i] * d * (1 - ca)); };
    const V = g.verts.map((v) => spin(rot(v)));
    // the cells, each as directions (unit vectors) round its outline
    const cells = [];
    const tangentFrame = (u) => { const a = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; const e1 = Vec.norm(Vec.cross(u, a)), e2 = Vec.cross(u, e1); return [e1, e2]; };
    // a polygon of directions around centre direction u: into the tangent plane at radius Rs
    // (gnomonic), inset by half a rib, back out to directions
    const cellFrom = (u, dirs) => {
      const [e1, e2] = tangentFrame(u);
      const flat = dirs.map((d) => { const k = Rs / Vec.dot(d, u); return [Vec.dot(d, e1) * k, Vec.dot(d, e2) * k]; });
      const ins = insetPoly(flat, gap / 2);
      if (!ins) return null;
      return ins.map(([x, y]) => Vec.norm([0, 1, 2].map((i) => u[i] * Rs + e1[i] * x + e2[i] * y)));
    };
    const kind = m.kind || "hex";
    if (kind === "triangles") {
      for (const [a, b, c2] of g.tris) { const u = Vec.norm([0, 1, 2].map((i) => V[a][i] + V[b][i] + V[c2][i])); const q = cellFrom(u, [V[a], V[b], V[c2]]); if (q) cells.push({ u, q }); }
    } else if (kind === "hex") {
      // around each vertex: the middles of the triangles that meet there, in order
      const around = V.map(() => []);
      g.tris.forEach((t, ti) => t.forEach((vi) => around[vi].push(ti)));
      const mid = g.tris.map(([a, b, c2]) => Vec.norm([0, 1, 2].map((i) => V[a][i] + V[b][i] + V[c2][i])));
      V.forEach((u, vi) => {
        const [e1, e2] = tangentFrame(u);
        const ring = around[vi].map((ti) => mid[ti]).sort((p, q) => Math.atan2(Vec.dot(p, e2), Vec.dot(p, e1)) - Math.atan2(Vec.dot(q, e2), Vec.dot(q, e1)));
        const q = cellFrom(u, ring);
        if (q) cells.push({ u, q });
      });
    } else {
      // round holes (or square ones for the screen mesh) at each vertex
      const sides = kind === "mesh" ? 4 : 20;
      const rr = Math.max(0.3, (((1.1071 * Rs) / n) - gap) / (kind === "mesh" ? Math.SQRT2 : 2));
      for (const u of V) {
        const [e1, e2] = tangentFrame(u);
        const q = [];
        for (let i = 0; i < sides; i++) { const a = (i / sides) * 2 * Math.PI + (kind === "mesh" ? Math.PI / 4 : 0); q.push(Vec.norm([0, 1, 2].map((d) => u[d] * Rs + (e1[d] * Math.cos(a) + e2[d] * Math.sin(a)) * rr))); }
        cells.push({ u, q });
      }
    }
    // a sphere with edges (a dome, a ball cut flat): keep cells that lie on the face, a frame's
    // width in from its edges
    let edges = [];
    for (const e of face.edges) { let deg = false; try { deg = e.length < 1e-6; } catch (er) {} if (!deg) edges.push(e); else e.delete(); }
    const frame = Math.max(0, +m.border || 0);
    // how far inside the frame a direction lands: + inside, - in the frame or off the face
    const gAt = (d) => {
      const P = [0, 1, 2].map((i) => C[i] + d[i] * Rs);
      const vx = R.makeVertex(P);
      try {
        const off = R.measureDistanceBetween(vx, face);
        if (off > 0.02) return -off - frame;
        let near = Infinity;
        for (const e of edges) near = Math.min(near, R.measureDistanceBetween(vx, e));
        return near - frame;
      } finally { vx.delete(); }
    };
    const lerpDir = (a, b, t) => Vec.norm([0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t));
    const kept = [];
    const whole = m.edge === "whole";
    for (const cl of cells) {
      if (!edges.length) { kept.push(cl); continue; }
      const g0 = cl.q.map(gAt);
      if (g0.every((x) => x >= 0)) { kept.push(cl); continue; }
      if (whole || g0.every((x) => x < 0)) continue;
      // trimmed at the frame: the outline clipped where it crosses the frame's edge
      const out = [];
      for (let i = 0; i < cl.q.length; i++) {
        const j = (i + 1) % cl.q.length, A = cl.q[i], B = cl.q[j], ga = g0[i], gb = g0[j];
        if (ga >= 0) out.push(A);
        if ((ga >= 0) !== (gb >= 0)) {
          let lo = 0, hi = 1, glo = ga;
          for (let k = 0; k < 9; k++) { const mid = (lo + hi) / 2, gm = gAt(lerpDir(A, B, mid)); if ((gm >= 0) === (glo >= 0)) { lo = mid; glo = gm; } else hi = mid; }
          out.push(lerpDir(A, B, (lo + hi) / 2));
        }
      }
      if (out.length < 3) continue;
      // too thin a sliver to print: left solid
      const u = Vec.norm(out.reduce((acc, d) => [acc[0] + d[0], acc[1] + d[1], acc[2] + d[2]], [0, 0, 0]));
      const [e1, e2] = tangentFrame(u);
      const fl = out.map((d) => { const k = Rs / Vec.dot(d, u); return [Vec.dot(d, e1) * k, Vec.dot(d, e2) * k]; });
      let ar = 0; for (let i = 0; i < fl.length; i++) { const p0 = fl[i], p1 = fl[(i + 1) % fl.length]; ar += p0[0] * p1[1] - p1[0] * p0[1]; }
      if (Math.abs(ar) / 2 < Math.max(0.6, gap * gap)) continue;
      kept.push({ u, q: out });
    }
    edges.forEach((e) => e.delete());
    if (!kept.length) throw new Error("Lattice: no cells fit on this sphere. Make the cells smaller or the frame thinner.");
    if (kept.length > 3000) throw new Error(`Lattice: that would be ${kept.length} cells. Make the cell size bigger.`);
    // trimmed cells at a dome's edge: the frame itself trims them (the frame stays solid)
    const solids = [];
    for (const cl of kept) {
      const k = cl.q.length;
      const O = cl.q.map((d) => [0, 1, 2].map((i) => C[i] + d[i] * rOut)), I = cl.q.map((d) => [0, 1, 2].map((i) => C[i] + d[i] * rIn));
      const mo = [0, 1, 2].map((i) => C[i] + cl.u[i] * rOut / Math.max(0.5, Math.min(...cl.q.map((d) => Vec.dot(d, cl.u))))), mi = [0, 1, 2].map((i) => C[i] + cl.u[i] * rIn);
      const faces = [];
      try {
        for (let i = 0; i < k; i++) {
          const j = (i + 1) % k;
          faces.push(R.makePolygon([O[i], O[j], I[j], I[i]]));
          faces.push(R.makePolygon([mo, O[j], O[i]]));
          faces.push(R.makePolygon([mi, I[i], I[j]]));
        }
        const sol = R.makeSolid(faces);
        if (safeVolume(sol) < 0) { const r2 = R.cast(sol.wrapped.Reversed()); sol.delete(); solids.push(r2); } else solids.push(sol);
      } catch (e) {
      } finally { faces.forEach((f) => { try { f.delete(); } catch (er) {} }); }
    }
    if (!solids.length) throw new Error("Lattice: couldn't make the cells");
    // the frame round a dome's edge: cells reaching into it are trimmed by a shell kept solid there
    return R.makeCompound(solids);
  } finally { face.delete(); }
}
// a rotation taking unit vector a to unit vector b
function rotBetween(a, b) {
  const v = Vec.cross(a, b), c = Vec.dot(a, b), s = Math.hypot(...v);
  if (s < 1e-9) return c > 0 ? (x) => x : (x) => { const p = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; const k = Vec.norm(Vec.cross(a, p)); const d = Vec.dot(k, x); return [0, 1, 2].map((i) => -x[i] + 2 * k[i] * d); };
  const k = v.map((x) => x / s);
  return (x) => { const d = Vec.dot(k, x), cr = Vec.cross(k, x); return [0, 1, 2].map((i) => x[i] * c + cr[i] * s + k[i] * d * (1 - c)); };
}

// ---- patterns and lattices on curved faces (cylinders, cones, spheres, fillets, freeform)
// The pattern is laid out flat in the face's own surface coordinates, measured in mm along the
// surface (s round, t along), then each shape is stood on the surface where its middle lands:
// a prism square to the surface there, reaching far enough past it to allow for the curve.
// Faces that wrap all the way round get a whole number of shapes round, so there is no seam.
function curvedPatFace(shape, m) {
  const p = m.p, n = Vec.norm(m.n);
  let best = null, bd = Infinity;
  for (const f of shape.faces) {
    let d;
    try { const v = R.makeVertex(p); d = R.measureDistanceBetween(v, f); v.delete(); } catch (e) { d = Infinity; }
    if (d < 1e-3) { try { const nn = unitT(f.normalAt(p).toTuple()); if (Vec.dot(nn, n) < 0.5) d += 1; } catch (e) {} }
    if (d < bd) { if (best) best.delete(); bd = d; best = f; } else f.delete();
  }
  return bd < 2 ? best : (best && best.delete(), null);
}
function rayMeshDepth(mesh, o, dir) {
  // the first surface along the ray (further than a hair): Möller–Trumbore over every triangle
  const V = mesh.vertices, T = mesh.triangles;
  let best = Infinity;
  for (let k = 0; k < T.length; k += 3) {
    const a = T[k] * 3, b = T[k + 1] * 3, c = T[k + 2] * 3;
    const e1x = V[b] - V[a], e1y = V[b + 1] - V[a + 1], e1z = V[b + 2] - V[a + 2];
    const e2x = V[c] - V[a], e2y = V[c + 1] - V[a + 1], e2z = V[c + 2] - V[a + 2];
    const px = dir[1] * e2z - dir[2] * e2y, py = dir[2] * e2x - dir[0] * e2z, pz = dir[0] * e2y - dir[1] * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det, tx = o[0] - V[a], ty = o[1] - V[a + 1], tz = o[2] - V[a + 2];
    const u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (dir[0] * qx + dir[1] * qy + dir[2] * qz) * inv; if (v < 0 || u + v > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (t > 0.08 && t < best) best = t;
  }
  return best;
}
function clipPolyRect(P, x0, x1, y0, y1) {
  const clipE = (pts, inside, cross) => { const out = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], ia = inside(a), ib = inside(b); if (ia) out.push(a); if (ia !== ib) out.push(cross(a, b)); } return out; };
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  let q = P;
  if (x0 > -Infinity) q = clipE(q, (a) => a[0] >= x0, (a, b) => lerp(a, b, (x0 - a[0]) / (b[0] - a[0])));
  if (q.length && x1 < Infinity) q = clipE(q, (a) => a[0] <= x1, (a, b) => lerp(a, b, (x1 - a[0]) / (b[0] - a[0])));
  if (q.length && y0 > -Infinity) q = clipE(q, (a) => a[1] >= y0, (a, b) => lerp(a, b, (y0 - a[1]) / (b[1] - a[1])));
  if (q.length && y1 < Infinity) q = clipE(q, (a) => a[1] <= y1, (a, b) => lerp(a, b, (y1 - a[1]) / (b[1] - a[1])));
  return q;
}
function facePatCurved(shape, m) {
  if (m.kind === "slots" || m.kind === "waves") throw new Error(`Pattern: ${m.kind === "waves" ? "waves" : "ribs"} only go on flat faces. Pick another pattern for a curved face.`);
  if (m.lines) throw new Error("Pattern: “lines between” only works on flat faces. Choose “the shapes” for a curved face.");
  const face = curvedPatFace(shape, m);
  if (!face) throw new Error("Pattern: the curved face it was on is gone. Edit it and click a face again.");
  const bp = new OC.BRepGProp_Face(face.wrapped, false), gpt = new OC.gp_Pnt(), gvec = new OC.gp_Vec();
  try {
    let { uMin, uMax, vMin, vMax } = face.UVBounds;
    // a round surface split into pieces (a cone or sphere is often two half faces): the pattern
    // goes all the way round the surface, on whichever piece each shape lands
    let extended = false;
    try {
      const ad = new OC.BRepAdaptor_Surface(face.wrapped, true);
      if (ad.IsUPeriodic()) { const per = ad.UPeriod(); if (uMax - uMin < per - 1e-6) { uMax = uMin + per; extended = true; } }
      if (ad.IsVPeriodic()) { const per = ad.VPeriod(); if (vMax - vMin < per - 1e-6) { vMax = vMin + per; extended = true; } }
      ad.delete();
    } catch (e) {}
    const ev = (u, v) => { bp.Normal(u, v, gpt, gvec); const N = [gvec.X(), gvec.Y(), gvec.Z()], L = Math.hypot(...N) || 1; return { P: [gpt.X(), gpt.Y(), gpt.Z()], N: N.map((x) => x / L) }; };
    const NS = 96, um = (uMin + uMax) / 2, vm = (vMin + vMax) / 2;
    // arc length tables: along v at the middle u, and along u at any v (cached)
    const table = (f) => { const L = [0]; let prev = f(0); for (let i = 1; i <= NS; i++) { const q = f(i / NS); L.push(L[i - 1] + Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2])); prev = q; } return L; };
    const inv = (L, x) => { if (x <= 0) return 0; const tot = L[NS]; if (x >= tot) return 1; let lo = 0, hi = NS; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (L[mid] <= x) lo = mid; else hi = mid; } return (lo + (x - L[lo]) / Math.max(1e-12, L[hi] - L[lo])) / NS; };
    const Lv = table((a) => ev(um, vMin + a * (vMax - vMin)).P), H = Lv[NS];
    const rows = new Map();
    const rowAt = (v) => { const key = Math.round(v * 1e6); let r = rows.get(key); if (!r) { r = table((a) => ev(uMin + a * (uMax - uMin), v).P); rows.set(key, r); } return r; };
    const W = rowAt(vm)[NS];
    if (!(W > 0.5 && H > 0.5)) throw new Error("Pattern: this face is too small for a pattern");
    const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    let isCyl = false; try { isCyl = face.geomType === "CYLINDRE"; } catch (e) {}
    const uClosed = dist3(ev(uMin, vm).P, ev(uMax, vm).P) < 1e-3 * Math.max(1, W);
    const vClosed = dist3(ev(um, vMin).P, ev(um, vMax).P) < 1e-3 * Math.max(1, H);
    // where a point of the flat layout lands: t along, s round (squeezed in proportion on rows
    // that are shorter or longer than the middle one, e.g. toward the top of a sphere or a cone)
    const vOf = (t) => vMin + inv(Lv, t) * (vMax - vMin);
    const land = (sx, t) => {
      const v = vOf(t), L = rowAt(v), k = L[NS] / W;
      let sl = sx * k;
      if (uClosed) { sl = ((sl % L[NS]) + L[NS]) % L[NS]; }
      return { u: uMin + inv(L, sl) * (uMax - uMin), v, k };
    };
    // pattern size: on a face that wraps round, a whole number of shapes round
    let size = Math.max(0.5, +m.size || 6);
    if (uClosed && !(+m.angle)) { const nr = Math.max(3, Math.round(W / size)); size = W / nr; }
    const mm = { ...m, size };
    const ang = ((+m.angle || 0) * Math.PI) / 180, ca = Math.cos(ang), sa = Math.sin(ang);
    const ox = +m.ox || 0, oy = +m.oy || 0;
    // lay out over the whole face (and a bit), centered on it (from the seam on a wrapped face)
    const cxD = uClosed ? 0 : W / 2, cyD = H / 2;
    const R2 = Math.hypot(W, H) / 2 + size * 2;
    let cells = facePatCells(mm, uClosed && !ang ? [0, -cyD - size, W - 1e-6, cyD + size] : [-R2, -R2, R2, R2]);
    const toDom = ([x, y]) => [cxD + ox + x * ca - y * sa, cyD + oy + x * sa + y * ca];
    cells = cells.map((c) => ({ ...c, c: toDom(c.c), pts: c.r ? null : c.pts.map(toDom) }));
    if (uClosed && !ang) cells = cells.filter((c) => c.c[0] - ox >= -1e-6 && c.c[0] - ox < W - 1e-6);
    // edges: whole shapes inside the border, or shapes trimmed at the edge / the lattice frame
    const clip = m.edge === "clip";
    const fr = clip ? (m.through ? Math.max(0, +m.border || 0) : 0) : Math.max(0, +m.border || 0);
    const sx0 = uClosed ? -Infinity : fr, sx1 = uClosed ? Infinity : W - fr, ty0 = vClosed ? -Infinity : fr, ty1 = vClosed ? Infinity : H - fr;
    const circ = (c, k = 24) => { const o = []; for (let i = 0; i < k; i++) { const a = (i / k) * 2 * Math.PI; o.push([c.c[0] + c.r * Math.cos(a), c.c[1] + c.r * Math.sin(a)]); } return o; };
    const kept = [];
    for (const c of cells) {
      let pts = c.r ? circ(c) : c.pts;
      const inR = (q) => q[0] >= sx0 - 1e-9 && q[0] <= sx1 + 1e-9 && q[1] >= ty0 - 1e-9 && q[1] <= ty1 + 1e-9;
      if (clip) {
        if (pts.every(inR)) { kept.push(c); continue; }
        const q = clipPolyRect(pts, sx0, sx1, ty0, ty1);
        if (q.length >= 3) { let a2 = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; a2 += a[0] * b[1] - b[0] * a[1]; } if (Math.abs(a2) / 2 > 0.04 * size * size) kept.push({ c: c.c, pts: q }); }
      } else if (pts.every(inR)) kept.push(c);
    }
    cells = kept;
    // shapes squeezed to nothing (near the pole of a sphere) are left off
    cells = cells.filter((c) => land(c.c[0], Math.max(0, Math.min(H, c.c[1]))).k > 0.3);
    // a face with holes or trimmed edges: only shapes whose middle is on the face
    let a0 = 0; try { a0 = R.measureArea(face); } catch (e) {}
    let est = 0; for (let i = 0; i < 24; i++) { const t0 = (i / 24) * H, t1 = ((i + 1) / 24) * H; est += rowAt(vOf((t0 + t1) / 2))[NS] * (t1 - t0); }
    const trimmed = extended || (a0 > 0 && Math.abs(a0 - est) / est > 0.03);
    // the faces of the body on this surface: a shape is kept when its middle lands on one of them
    const onFaces = [];
    if (trimmed) {
      let gt = null; try { gt = face.geomType; } catch (e) {}
      for (const f of shape.faces) { let g = null; try { g = f.geomType; } catch (e) {} if (g === gt) onFaces.push(f); else f.delete(); }
    }
    if (!cells.length) throw new Error("Pattern: no shapes fit on this face. Make the pattern smaller or the border thinner.");
    if (cells.length > 2500) throw new Error(`Pattern: that would be ${cells.length} shapes. Make the pattern size bigger (or pick a smaller face).`);
    const cut = m.mode === "cut" || !!m.through;
    const depth = clampPos(+m.depth || 1, 0.05), e = 0.05;
    let mesh = null;
    if (m.through) { try { mesh = shape.mesh({ tolerance: 0.05, angularTolerance: 0.2 }); } catch (err) { mesh = null; } }
    const [blo, bhi] = shape.boundingBox.bounds, diag = Math.hypot(bhi[0] - blo[0], bhi[1] - blo[1], bhi[2] - blo[2]);
    const prisms = [];
    try {
      for (const c of cells) {
        const ct = Math.max(0, Math.min(H, c.c[1]));
        const L0 = land(c.c[0], ct), A = ev(L0.u, L0.v), P = A.P, N = A.N;
        if (trimmed) {
          let d = 1; const vx = R.makeVertex(P);
          for (const f of onFaces) { try { d = Math.min(d, R.measureDistanceBetween(vx, f)); } catch (err) {} if (d <= 0.05) break; }
          vx.delete();
          if (d > 0.05) continue;
        }
        // the surface's directions here: round (Tu) and along (Tv)
        const du = (uMax - uMin) * 1e-4, dv = (vMax - vMin) * 1e-4;
        const Pu = ev(Math.min(uMax, L0.u + du), L0.v).P, Pu0 = ev(Math.max(uMin, L0.u - du), L0.v).P;
        const Pv = ev(L0.u, Math.min(vMax, L0.v + dv)).P, Pv0 = ev(L0.u, Math.max(vMin, L0.v - dv)).P;
        let Tu = Vec.norm(Vec.sub(Pu, Pu0)); Tu = Vec.norm(Vec.sub(Tu, N.map((x) => x * Vec.dot(Tu, N))));
        let Tv = Vec.cross(N, Tu); if (Vec.dot(Tv, Vec.sub(Pv, Pv0)) < 0) Tv = Tv.map((x) => -x);
        const k = L0.k;
        // true circles (squeezed ones toward a sphere's poles become 16-sided ovals)
        const pts = c.r && (isCyl || k > 0.85) ? null : (c.r ? circ(c, 16) : c.pts);
        // how far the surface curves away from this flat shape: the shape reaches past it
        let dmin = 0, dmax = 0;
        for (const q of pts || circ(c, 8)) { const Lq = land(q[0], Math.max(0, Math.min(H, q[1]))), S = ev(Lq.u, Lq.v).P, d = Vec.dot(Vec.sub(S, P), N); dmin = Math.min(dmin, d); dmax = Math.max(dmax, d); }
        let z0, len;
        if (cut) {
          let dd = depth;
          if (m.through) { const t = mesh ? rayMeshDepth(mesh, P.map((x, i) => x - N[i] * 0.02), N.map((x) => -x)) : Infinity; dd = (isFinite(t) ? t : diag) + 0.5 - dmin; }
          z0 = -dd; len = dd + dmax + e + 0.3;
        } else { z0 = dmin - e; len = depth - z0; }
        const P3 = ([x, y]) => { const dx = (x - c.c[0]) * k, dy = y - c.c[1]; return [0, 1, 2].map((i) => P[i] + Tu[i] * dx + Tv[i] * dy + N[i] * z0); };
        let f;
        if (!pts) { const w = R.assembleWire([R.makeCircle(c.r, P.map((x, i) => x + N[i] * z0), N)]); f = R.makeFace(w); w.delete(); }
        else f = R.makePolygon(pts.map(P3));
        prisms.push(R.basicFaceExtrusion(f, new R.Vector(N.map((x) => x * len))));
        f.delete();
      }
    } catch (err) { prisms.forEach((q) => q.delete()); throw new Error("Pattern: couldn't make the shapes (" + (err.message || err) + ")"); }
    onFaces.forEach((f) => f.delete());
    if (!prisms.length) throw new Error("Pattern: no shapes fit on this face. Make the pattern smaller or the border thinner.");
    return R.makeCompound(prisms);
  } finally { bp.delete(); gpt.delete(); gvec.delete(); face.delete(); }
}
// ---------------------------------------------------------------- SVG / DXF wrapped on a curved face
// The drawing is laid on the surface by arc length (like a label round a can): across = round the
// surface, up = along it. It is cut into small tiles, each laid flat on the surface where it lands
// and pushed out along the surface's normal; on a cylinder the result is trimmed to an exact skin,
// so the raised (or cut) faces follow the curve.
function wrapTool(shape, m) {
  const notes = [];
  const face = curvedPatFace(shape, m);
  if (!face) throw new Error("Wrap: the curved face it was on is gone. Edit it and click a face again.");
  const bp = new OC.BRepGProp_Face(face.wrapped, false), gpt = new OC.gp_Pnt(), gvec = new OC.gp_Vec();
  try {
    let { uMin, uMax, vMin, vMax } = face.UVBounds;
    try {
      const ad = new OC.BRepAdaptor_Surface(face.wrapped, true);
      if (ad.IsUPeriodic()) { const per = ad.UPeriod(); if (uMax - uMin < per - 1e-6) uMax = uMin + per; }
      ad.delete();
    } catch (e) {}
    let sN = 1; // the surface's normal can point into the body (a reversed face): turned to point out
    const ev = (u, v) => { bp.Normal(u, v, gpt, gvec); const N = [gvec.X(), gvec.Y(), gvec.Z()], L = (Math.hypot(...N) || 1) * sN; return { P: [gpt.X(), gpt.Y(), gpt.Z()], N: N.map((x) => x / L) }; };
    const NS = 128;
    const table = (f) => { const L = [0]; let prev = f(0); for (let i = 1; i <= NS; i++) { const q = f(i / NS); L.push(L[i - 1] + Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2])); prev = q; } return L; };
    const inv = (L, x) => { if (x <= 0) return 0; const tot = L[NS]; if (x >= tot) return 1; let lo = 0, hi = NS; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (L[mid] <= x) lo = mid; else hi = mid; } return (lo + (x - L[lo]) / Math.max(1e-12, L[hi] - L[lo])) / NS; };
    const fwd = (L, a) => { a = Math.max(0, Math.min(1, a)) * NS; const i = Math.min(NS - 1, Math.floor(a)); return L[i] + (L[i + 1] - L[i]) * (a - i); };
    const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    // where it was clicked, in (u, v): a coarse search, then finer around the best
    const p = m.p;
    let bu = (uMin + uMax) / 2, bv = (vMin + vMax) / 2, bd = Infinity;
    const G = 40;
    for (let i = 0; i <= G; i++) for (let j = 0; j <= G; j++) { const u = uMin + ((uMax - uMin) * i) / G, v = vMin + ((vMax - vMin) * j) / G, d = dist3(ev(u, v).P, p); if (d < bd) { bd = d; bu = u; bv = v; } }
    let su = (uMax - uMin) / G, sv = (vMax - vMin) / G;
    for (let it = 0; it < 6; it++) {
      for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const u = Math.max(uMin, Math.min(uMax, bu + (su * i) / 4)), v = Math.max(vMin, Math.min(vMax, bv + (sv * j) / 4)), d = dist3(ev(u, v).P, p); if (d < bd) { bd = d; bu = u; bv = v; } }
      su /= 3; sv /= 3;
    }
    if (m.n && Vec.dot(ev(bu, bv).N, Vec.norm(m.n)) < 0) sN = -1;
    const Lv = table((a) => ev(bu, vMin + a * (vMax - vMin)).P), H = Lv[NS];
    const rows = new Map();
    const rowAt = (v) => { const key = Math.round(v * 1e6); let r = rows.get(key); if (!r) { r = table((a) => ev(uMin + a * (uMax - uMin), v).P); rows.set(key, r); } return r; };
    const Wc = rowAt(bv)[NS];
    if (!(Wc > 0.3 && H > 0.3)) throw new Error("Wrap: this face is too small");
    const uClosed = dist3(ev(uMin, bv).P, ev(uMax, bv).P) < 1e-3 * Math.max(1, Wc);
    const sx0 = fwd(rowAt(bv), (bu - uMin) / (uMax - uMin)), t0 = fwd(Lv, (bv - vMin) / (vMax - vMin));
    // layout (across, up) -> the surface: u from the row's arc length (rows shorter or longer than
    // the clicked one are squeezed in proportion), v from the arc length along
    const land = (sx, t) => {
      const v = vMin + inv(Lv, t) * (vMax - vMin), L = rowAt(v), k = L[NS] / Wc;
      let sl = sx * k;
      if (uClosed) sl = ((sl % L[NS]) + L[NS]) % L[NS];
      return { u: uMin + inv(L, sl) * (uMax - uMin), v, k, off: !uClosed && (sl < -1e-6 || sl > L[NS] + 1e-6) || t < -1e-6 || t > H + 1e-6 };
    };
    const frame = (u, v) => {
      const A = ev(u, v), N = A.N;
      const du = (uMax - uMin) * 1e-4, dv = (vMax - vMin) * 1e-4;
      let Tu = Vec.sub(ev(Math.min(uMax, u + du), v).P, ev(Math.max(uMin, u - du), v).P);
      Tu = Vec.norm(Vec.sub(Tu, N.map((x) => x * Vec.dot(Tu, N))));
      const Tv = Vec.norm(Vec.sub(ev(u, Math.min(vMax, v + dv)).P, ev(u, Math.max(vMin, v - dv)).P));
      return { P: A.P, N, Tu, Tv };
    };
    // the drawing's "across" runs the way that keeps it readable from outside (not mirrored)
    const F0 = frame(bu, bv);
    const sgn = Vec.dot(Vec.cross(F0.Tu, F0.Tv), F0.N) < 0 ? -1 : 1;
    // the drawing: sized, mirrored, turned, centred on the click (plus the shift)
    let art = regionsDrawing(m.regions || []);
    const aw = Math.max(1e-9, +m.aw || 1), k = Math.max(1e-6, +m.w || aw) / aw;
    art = art.translate(-(+m.cx0 || 0), -(+m.cy0 || 0));
    if (Math.abs(k - 1) > 1e-12) art = art.scale(k, [0, 0]);
    if (m.flip) art = flipX(art);
    if (+m.angle) art = art.rotate(+m.angle, [0, 0]);
    const ox = +m.ox || 0, oy = +m.oy || 0;
    const [[ax0, ay0], [ax1, ay1]] = art.boundingBox.bounds;
    // how curved the surface is across and along: tiles small enough that a flat tile stays
    // within a few hundredths of a millimetre of the surface
    const bend = (dir) => {
      const h = 2;
      const a = land(sx0 + ox + (dir ? 0 : -h) * sgn, t0 + oy + (dir ? -h : 0)), b = land(sx0 + ox + (dir ? 0 : h) * sgn, t0 + oy + (dir ? h : 0));
      const na = ev(a.u, a.v).N, nb = ev(b.u, b.v).N, ang = Math.acos(Math.max(-1, Math.min(1, Vec.dot(na, nb))));
      return ang > 1e-6 ? (2 * h) / ang : Infinity;
    };
    const tileFor = (r) => (isFinite(r) ? Math.max(0.6, Math.min(12, Math.sqrt(8 * r * 0.03))) : Infinity);
    const rU = bend(0), rV = bend(1);
    let gx = tileFor(rU), gy = tileFor(rV);
    const spanX = ax1 - ax0, spanY = ay1 - ay0;
    let nx = isFinite(gx) ? Math.max(1, Math.ceil(spanX / gx)) : 1, ny = isFinite(gy) ? Math.max(1, Math.ceil(spanY / gy)) : 1;
    while (nx * ny > 400) { if (nx >= ny) nx = Math.ceil(nx / 1.5); else ny = Math.ceil(ny / 1.5); }
    gx = spanX / nx; gy = spanY / ny;
    // neighbouring tiles sit on slightly different tangent planes: away from the surface their
    // walls part (a sliver gap on a raised drawing), so each tile reaches a little into the next
    const depth0 = clampPos(+m.depth || 1, 0.05) + 1.5;
    const mx = nx > 1 && isFinite(rU) ? Math.min(gx * 0.45, (depth0 * gx) / rU + 0.02) : 0, my = ny > 1 && isFinite(rV) ? Math.min(gy * 0.45, (depth0 * gy) / rV + 0.02) : 0;
    // a cylinder: an exact skin trims the tiles, so their faces are round, not faceted
    let cyl = null;
    try {
      const gt = face.geomType;
      // (spheres keep the tiles as they are: a spherical skin trim proved unreliable in the engine)
      if (gt === "CYLINDRE") {
        const ad = new OC.BRepAdaptor_Surface(face.wrapped, true);
        try {
          if (gt === "CYLINDRE") { const c = ad.Cylinder(), pos = c.Position(), lc = pos.Location(), dr = pos.Direction(); cyl = { o: [lc.X(), lc.Y(), lc.Z()], d: Vec.norm([dr.X(), dr.Y(), dr.Z()]), r: c.Radius() }; }
          else { const c = ad.Sphere(), lc = c.Location(); cyl = { sphere: true, o: [lc.X(), lc.Y(), lc.Z()], r: c.Radius() }; }
        } finally { ad.delete(); }
      }
    } catch (e) { cyl = null; }
    const depth = clampPos(+m.depth || 1, 0.05), cut = m.mode === "cut";
    const prisms = [];
    let off = 0, flatTiles = 0;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const x0 = ax0 + i * gx, y0 = ay0 + j * gy, cx = x0 + gx / 2, cy = y0 + gy / 2;
      let piece = null;
      try {
        const rect = R.drawRectangle(gx + 2 * mx, gy + 2 * my).translate(cx, cy);
        piece = nx * ny === 1 ? art.clone() : art.intersect(rect);
      } catch (e) { piece = null; }
      if (!piece) continue;
      let empty = true;
      try { const bb = piece.boundingBox; empty = !(bb && bb.width > 1e-6 && bb.height > 1e-6); } catch (e) { empty = true; }
      if (empty) continue;
      const L0 = land(sx0 + (ox + cx) * sgn, t0 + oy + cy);
      if (L0.off) { off++; continue; }
      const Fr = frame(L0.u, L0.v), N = Fr.N;
      const X = Fr.Tu.map((q) => q * sgn);
      // how far the surface curves away from this flat tile (at its corners and edges)
      let dmin = 0, dmax = 0;
      for (const [qx, qy] of [[x0, y0], [x0 + gx, y0], [x0, y0 + gy], [x0 + gx, y0 + gy], [cx, y0], [cx, y0 + gy], [x0, cy], [x0 + gx, cy]]) {
        const Lq = land(sx0 + (ox + qx) * sgn, t0 + oy + qy), S = ev(Lq.u, Lq.v).P, d = Vec.dot(Vec.sub(S, Fr.P), N);
        dmin = Math.min(dmin, d); dmax = Math.max(dmax, d);
      }
      let z0, len;
      if (cyl) { z0 = cut ? -depth - 1 + dmin : dmin - 0.5; len = (cut ? depth + 1 : depth + 1) + (dmax - dmin) + 1; }
      else if (cut) { z0 = -depth; len = depth + dmax + 0.35; }
      else { z0 = dmin - 0.05; len = depth - z0; }
      const sk = piece.translate(-cx, -cy).sketchOnPlane(new R.Plane(Fr.P.map((q, ii) => q + N[ii] * z0), X, N));
      prisms.push(sk.extrude(len));
      flatTiles++;
    }
    if (!prisms.length) throw new Error(off ? "Wrap: the drawing is off the face. Move it back (Shift) or make it smaller." : "Wrap: the drawing has no closed shapes to raise or cut");
    if (off) notes.push(`Wrap: ${off} piece${off > 1 ? "s" : ""} of the drawing ran off the face and ${off > 1 ? "were" : "was"} left out`);
    // the pieces go together as one compound (the boolean handles them all at once; a chain of
    // fuses of tiles that only touch can drop one)
    // on a cylinder the tiles are joined into one piece and trimmed to an exact skin; elsewhere
    // they go to the body as they are (one boolean with all of them)
    let tool = null;
    if (cyl) {
      const sumV = prisms.reduce((a, q) => a + Math.max(0, safeVolume(q)), 0);
      tool = prisms.length === 1 ? prisms[0] : fuseAllTools(prisms[0], prisms.slice(1));
      // a joined piece that isn't sane (bigger than its parts, or inside out) isn't used
      const tv = tool ? safeVolume(tool) : 0;
      if (tool && !(tv > 1e-9 && tv <= sumV * 1.001 + 1e-6)) { if (prisms.length > 1) tool.delete(); tool = null; }
      if (!tool) cyl = null;
      else if (prisms.length > 1) { prisms.forEach((q) => q.delete()); prisms.length = 0; }
      else prisms.length = 0;
    }
    if (!cyl) return { tools: prisms.slice(), notes };
    if (cyl) {
      // outside a peg or inside a hole (or a ball / a bowl): which way is "out"
      const P0 = F0.P, rel = Vec.sub(P0, cyl.o);
      const rad = cyl.sphere ? rel : Vec.sub(rel, cyl.d.map((q) => q * Vec.dot(rel, cyl.d)));
      const ext = Vec.dot(rad, F0.N) > 0;
      const r = cyl.r;
      let r0, r1;
      if (!cut) { r0 = ext ? r - 0.05 : r - depth; r1 = ext ? r + depth : r + 0.05; }
      else { r0 = ext ? r - depth : r - 0.5; r1 = ext ? r + 0.5 : r + depth; }
      let skin;
      if (cyl.sphere) {
        const outer = R.makeSphere(r1).translate(...cyl.o);
        if (r0 > 1e-3) { const inner = R.makeSphere(r0).translate(...cyl.o); skin = outer.cut(inner); outer.delete(); inner.delete(); } else skin = outer;
      } else {
        const [lo, hi] = tool.boundingBox.bounds;
        let tmin = Infinity, tmax = -Infinity;
        for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) { const t = Vec.dot(Vec.sub([x, y, z], cyl.o), cyl.d); tmin = Math.min(tmin, t); tmax = Math.max(tmax, t); }
        const b0 = cyl.o.map((q, ii) => q + cyl.d[ii] * (tmin - 1)), Hc = tmax - tmin + 2;
        const outer = R.makeCylinder(r1, Hc, b0, cyl.d);
        skin = outer;
        if (r0 > 1e-3) { const inner = R.makeCylinder(r0, Hc, b0, cyl.d); skin = outer.cut(inner); outer.delete(); inner.delete(); }
      }
      const tv = safeVolume(tool), t = commonAll(tool, skin);
      skin.delete();
      const v2 = t ? safeVolume(t) : 0;
      if (t && v2 > 1e-9 && v2 <= tv * 1.001 + 1e-6) { tool.delete(); tool = t; } else if (t) t.delete();
    }
    void flatTiles;
    return { tools: [tool], notes };
  } finally { bp.delete(); gpt.delete(); gvec.delete(); face.delete(); }
}
function facePatTool(shape, m) {
  if (m.curved) return facePatCurved(shape, m);
  const face = facePatFace(shape, m);
  if (!face) throw new Error("Pattern: the flat face it was on is gone. Edit the pattern and click a face again.");
  try {
    const n = Vec.norm(m.n);
    let X = Vec.norm(Vec.sub(m.x || perpTo(n, null), n.map((v) => v * Vec.dot(m.x || [1, 0, 0], n))));
    if (Math.hypot(...X) < 1e-6) X = perpTo(n, null);
    const ang = ((+m.angle || 0) * Math.PI) / 180;
    if (ang) { const Y0 = Vec.cross(n, X); X = Vec.norm([0, 1, 2].map((i) => X[i] * Math.cos(ang) + Y0[i] * Math.sin(ang))); }
    const Y = Vec.cross(n, X);
    // on the face's own plane (wherever the face is now); the pattern centers on the face
    const O0 = face.center.toTuple();
    let segs = faceSegments2D(face, O0, X, Y);
    if (!segs.length) throw new Error("Pattern: couldn't read this face's outline");
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const s of segs) { bx0 = Math.min(bx0, s[0], s[2]); bx1 = Math.max(bx1, s[0], s[2]); by0 = Math.min(by0, s[1], s[3]); by1 = Math.max(by1, s[1], s[3]); }
    // center the pattern on the face (plus the offsets), so it stays in the middle when the face grows
    const cx = (bx0 + bx1) / 2 + (+m.ox || 0), cy = (by0 + by1) / 2 + (+m.oy || 0);
    const O = [0, 1, 2].map((i) => O0[i] + X[i] * cx + Y[i] * cy);
    segs = segs.map((s) => [s[0] - cx, s[1] - cy, s[2] - cx, s[3] - cy]);
    const box = [bx0 - cx, by0 - cy, bx1 - cx, by1 - cy];
    const clip = m.edge === "clip" || m.kind === "slots" || m.kind === "waves";
    // a lattice trims its cells at a frame: the face's outline moved in by the border
    const frame = clip && m.through ? Math.max(0, +m.border || 0) : 0;
    const border = clip ? 0 : Math.max(0, +m.border || 0);
    const bpts = []; for (const s of segs) bpts.push([s[0], s[1]]);
    let cells = facePatCells(m, box, (c) => { // jumpstart-3d: merge allow upstream frame filtering after our bounded generation
      if (clip) return c.strip || insideSegs(c.c[0], c.c[1], segs) || c.pts.some(([x, y]) => insideSegs(x, y, segs)) || bpts.some(([x, y]) => inPoly(x, y, c.pts));
      for (const [x, y] of c.pts) { if (!insideSegs(x, y, segs)) return false; if (border > 0) for (const s of segs) if (segDist(x, y, s) < border) return false; }
      for (const [x, y] of bpts) if (inPoly(x, y, c.pts)) return false; // a hole or corner inside the shape
      return true;
    });
    if (frame > 0) cells = cells.filter((c) => c.strip || c.pts.some(([x, y]) => insideSegs(x, y, segs) && !segs.some((s) => segDist(x, y, s) < frame)) || (insideSegs(c.c[0], c.c[1], segs) && !segs.some((s) => segDist(c.c[0], c.c[1], s) < frame)));
    if (!cells.length) throw new Error("Pattern: no shapes fit on this face. Make the pattern smaller or the border thinner.");
    if (cells.length > 2500) throw new Error(`Pattern: that would be ${cells.length} shapes. Make the pattern size bigger (or pick a smaller face).`);
    let depth = clampPos(+m.depth || 1, 0.05);
    const cut = m.mode === "cut" || !!m.through;
    if (m.through) {
      // right through the body: as deep as the body is along the face's normal
      const [lo, hi] = shape.boundingBox.bounds;
      let ext = 0;
      for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) ext = Math.max(ext, Vec.dot(Vec.sub([x, y, z], O0), n.map((v) => -v)));
      depth = ext + 1;
    }
    const e = 0.02;
    // raised: from just under the face up by the depth; cut: from the depth below up past the face
    const z0 = cut ? -depth : -e, len = cut ? depth + 0.4 : depth + e;
    const P3 = (x, y) => [0, 1, 2].map((i) => O[i] + X[i] * x + Y[i] * y + n[i] * z0);
    const vec = new R.Vector(n.map((v) => v * len));
    const prisms = [];
    try {
      for (const c of cells) {
        let f;
        if (c.r) { const w = R.assembleWire([R.makeCircle(c.r, P3(c.c[0], c.c[1]), n)]); f = R.makeFace(w); w.delete(); }
        else f = R.makePolygon(c.pts.map(([x, y]) => P3(x, y)));
        prisms.push(R.basicFaceExtrusion(f, vec));
        f.delete();
      }
    } catch (err) { prisms.forEach((p) => p.delete()); throw new Error("Pattern: couldn't make the shapes (" + (err.message || err) + ")"); }
    const comp = R.makeCompound(prisms);
    // the slab over the whole face: to trim shapes at the edge, or to raise / cut the lines between
    const slab = () => { const base = face.clone().translate(n.map((v) => v * z0)); const s = R.basicFaceExtrusion(base, vec); base.delete(); return s; };
    if (m.lines) {
      const sl = slab();
      const t = cutAll(sl, [comp]);
      sl.delete(); comp.delete();
      if (!t) throw new Error("Pattern: couldn't make the lines between the shapes");
      return t;
    }
    if (!clip) return comp;
    let sl = null;
    if (frame > 0) {
      const inner = insetFace(face, frame);
      if (!inner) { comp.delete(); throw new Error("Lattice: the frame is too wide for this face. Make the frame thinner."); }
      const base = inner.translate(n.map((v) => v * z0));
      sl = R.basicFaceExtrusion(base, vec); base.delete();
    } else sl = slab();
    const t = commonAll(comp, sl);
    sl.delete(); comp.delete();
    if (!t) throw new Error("Pattern: couldn't trim the shapes at the face's edge");
    return t;
  } finally { face.delete(); }
}
// a flat face with its outline (and holes) moved in by d: the inside of a lattice's frame
function insetFace(face, d) {
  let a0 = 0;
  try { a0 = R.measureArea(face); } catch (e) { return null; }
  for (const sgn of [-1, 1]) {
    let mk = null;
    const made = [];
    try {
      mk = new OC.BRepOffsetAPI_MakeOffset(face.wrapped, OC.GeomAbs_JoinType.GeomAbs_Arc, false);
      mk.Perform(sgn * d, 0);
      if (!mk.IsDone()) continue;
      const sh = R.cast(mk.Shape());
      const wires = sh instanceof R.Wire ? [sh] : [...(sh.wires || [])];
      // the outer wire is the one whose face is biggest; the others are the holes
      for (const w of wires) { try { const f = R.makeFace(w); made.push({ w, a: R.measureArea(f) }); f.delete(); } catch (e) {} }
      if (!made.length) continue;
      made.sort((p, q) => q.a - p.a);
      if (!(made[0].a < a0 - 1e-6)) continue;
      return R.makeFace(made[0].w, made.slice(1).map((x) => x.w));
    } catch (e) { continue; } finally { if (mk) mk.delete(); }
  }
  return null;
}
function commonAll(a, b) {
  const op = new OC.BRepAlgoAPI_Common();
  const L1 = new OC.NCollection_List_TopoDS_Shape(); L1.Append(a.wrapped);
  const L2 = new OC.NCollection_List_TopoDS_Shape(); L2.Append(b.wrapped);
  try {
    op.SetArguments(L1); op.SetTools(L2); op.Build();
    if (op.HasErrors()) return null;
    const sh = op.Shape(); if (sh.IsNull()) return null;
    return R.cast(sh);
  } catch (e) { return null; } finally { op.delete(); L1.delete(); L2.delete(); }
}
function fuseAllTools(shape, tools) {
  const op = new OC.BRepAlgoAPI_Fuse();
  const L1 = new OC.NCollection_List_TopoDS_Shape(); L1.Append(shape.wrapped);
  const L2 = new OC.NCollection_List_TopoDS_Shape(); for (const t of tools) L2.Append(t.wrapped);
  try {
    op.SetArguments(L1); op.SetTools(L2); op.Build();
    if (op.HasErrors()) return null;
    const sh = op.Shape(); if (sh.IsNull()) return null;
    return R.cast(sh);
  } catch (e) { return null; } finally { op.delete(); L1.delete(); L2.delete(); }
}

function centered(d) { const b = d.boundingBox.center; return d.translate(-b[0], -b[1]); }

// a helix on a cone (taper angle in degrees; 0 = plain cylinder), one edge per turn
function helixWireTaper(pitch, height, radius, center, dir, left, angleDeg) {
  if (!angleDeg || Math.abs(angleDeg) < 1e-6) return helixWire(pitch, height, radius, center, dir, left);
  const a = (angleDeg * Math.PI) / 180;
  const surf = new OC.Geom_ConicalSurface(R.makeAx3(center, dir), a, radius);
  const k = 1 / Math.cos(a);
  const mw = new OC.BRepBuilderAPI_MakeWire();
  const n = Math.max(1, Math.ceil(height / pitch - 1e-9));
  const sgn = left ? -1 : 1;
  for (let i = 0; i < n; i++) {
    const h0 = i * pitch, h1 = Math.min(height, (i + 1) * pitch);
    const A = new OC.gp_Pnt2d((sgn * 2 * Math.PI * h0) / pitch, h0 * k), B = new OC.gp_Pnt2d((sgn * 2 * Math.PI * h1) / pitch, h1 * k);
    const seg = new OC.GC_MakeSegment2d(A, B);
    const me = new OC.BRepBuilderAPI_MakeEdge(seg.Value(), surf);
    const e = me.Edge();
    OC.BRepLib.BuildCurves3d(e, 1e-6, OC.GeomAbs_Shape.GeomAbs_C1, 14, 40);
    mw.Add(e);
    me.delete(); seg.delete(); A.delete(); B.delete();
  }
  const w = new R.Wire(mw.Wire());
  mw.delete();
  return w;
}
// cross-section drawings for pipes and coils, centred on the origin; x points "outward"
// A pipe's (or coil's) cross-section, centred on the path. size is the width (a circle's
// diameter; a regular shape's distance across its flats; a star's tips). Pipe shapes (v3.0.7):
// rectangle and oval (size2 is the height), rounded square (corner radius cr), half round,
// pentagon, hexagon, octagon, star (points, inner ratio), cross. rot turns the section about the
// path, in degrees.
const SECTION_SIDES = new Map([["pentagon", 5], ["hexagon", 6], ["octagon", 8]]);
function sectionDrawing(kind, size, o = {}) {
  const s = size, h2 = o.size2 > 0 ? o.size2 : size;
  let dr;
  if (kind === "square") dr = polyDrawing([[-s / 2, -s / 2], [s / 2, -s / 2], [s / 2, s / 2], [-s / 2, s / 2]]);
  else if (kind === "triangle" || kind === "triangle-in") {
    const h = (s * Math.sqrt(3)) / 2, f = kind === "triangle-in" ? -1 : 1;
    dr = polyDrawing([[f * (2 * h) / 3, 0], [-f * h / 3, s / 2], [-f * h / 3, -s / 2]].map(([x, y]) => [x, f * y]));
  } else if (kind === "rect") dr = polyDrawing([[-s / 2, -h2 / 2], [s / 2, -h2 / 2], [s / 2, h2 / 2], [-s / 2, h2 / 2]]);
  else if (kind === "rounded") {
    const r = Math.max(0, Math.min(s / 2 - 1e-3, o.cr != null ? o.cr : s * 0.2)), a = s / 2;
    dr = r < 1e-3 ? polyDrawing([[-a, -a], [a, -a], [a, a], [-a, a]]) : R.draw([-a + r, -a]).lineTo([a - r, -a]).threePointsArcTo([a, -a + r], [a - r + r * Math.SQRT1_2, -a + r - r * Math.SQRT1_2])
      .lineTo([a, a - r]).threePointsArcTo([a - r, a], [a - r + r * Math.SQRT1_2, a - r + r * Math.SQRT1_2])
      .lineTo([-a + r, a]).threePointsArcTo([-a, a - r], [-a + r - r * Math.SQRT1_2, a - r + r * Math.SQRT1_2])
      .lineTo([-a, -a + r]).threePointsArcTo([-a + r, -a], [-a + r - r * Math.SQRT1_2, -a + r - r * Math.SQRT1_2]).close();
  } else if (kind === "oval") dr = ellipseDrawing(s / 2, h2 / 2);
  else if (kind === "half") {
    // half round: flat side down, its middle (the bounding box's) on the path
    const r = s / 2;
    dr = R.draw([-r, -r / 2]).lineTo([r, -r / 2]).threePointsArcTo([-r, -r / 2], [0, r / 2]).close();
  } else if (SECTION_SIDES.has(kind)) {
    const n = SECTION_SIDES.get(kind), R0 = (s / 2) / Math.cos(Math.PI / n);
    // flats top and bottom where the shape allows (a hexagon lies flat like a nut)
    const off = n % 2 ? Math.PI / 2 : Math.PI / n;
    const pts = []; for (let i = 0; i < n; i++) { const a = off + (i / n) * Math.PI * 2; pts.push([R0 * Math.cos(a), R0 * Math.sin(a)]); }
    if (n % 2) { const lo = Math.min(...pts.map((q) => q[1])), hi = Math.max(...pts.map((q) => q[1])); pts.forEach((q) => (q[1] -= (lo + hi) / 2)); }
    dr = polyDrawing(pts);
  } else if (kind === "star") {
    const n = Math.max(3, Math.min(24, Math.round(o.points || 5))), ro = s / 2, ri = ro * Math.max(0.15, Math.min(0.95, o.inner || 0.5));
    const pts = []; for (let i = 0; i < n * 2; i++) { const a = Math.PI / 2 + (i / (n * 2)) * Math.PI * 2, r = i % 2 ? ri : ro; pts.push([r * Math.cos(a), r * Math.sin(a)]); }
    dr = polyDrawing(pts);
  } else if (kind === "cross") {
    const a = s / 2, t = Math.max(s * 0.1, Math.min(s * 0.9, o.arm || s * 0.36)) / 2;
    dr = polyDrawing([[-t, -a], [t, -a], [t, -t], [a, -t], [a, t], [t, t], [t, a], [-t, a], [-t, t], [-a, t], [-a, -t], [-t, -t]]);
  } else dr = R.drawCircle(s / 2);
  if (o.rot) dr = dr.rotate(o.rot, [0, 0]);
  return dr;
}
// the same section shrunk by a wall all round (a hollow pipe's inside)
function sectionInset(kind, size, o, wall) {
  if (!kind || kind === "circle") return R.drawCircle(size / 2 - wall);
  try { const d = sectionDrawing(kind, size, o).offset(-wall, { lineJoinType: "intersection" }); return d; }
  catch (e) {
    // too thin to offset cleanly: scaled down instead
    const h2 = o.size2 > 0 ? o.size2 : size, k = Math.min((size - 2 * wall) / size, (h2 - 2 * wall) / h2);
    if (!(k > 0.01)) throw new Error("The wall is too thick for this pipe size");
    return sectionDrawing(kind, size, o).scale(k, [0, 0]);
  }
}
const Vec = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); },
};
// a direction square to t, preferring one in the path's own plane
function perpTo(t, hint) {
  let x = hint ? Vec.sub(hint, t.map((v) => v * Vec.dot(hint, t))) : null;
  if (!x || Math.hypot(...x) < 1e-6) { const up = Math.abs(t[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]; x = Vec.cross(up, t); }
  return Vec.norm(x);
}
// Pipe: a round, square or triangular section (optionally hollow) along a path
// one smooth cubic B-spline through many points (3D Sketch lines): far quicker and steadier for
// a tube to follow than a chain of short Bezier pieces
function bsplineThrough(pts) {
  const tol = Math.max(0.01, (node_tol_hint || 0.05));
  return R.makeBSplineApproximation(pts, { tolerance: tol, degMin: 3, degMax: 3 });
}
let node_tol_hint = 0.05;
// a 3D Sketch line (one smooth curve through many points): when the engine can't sweep it as it
// is (a bend tighter than the tube, a wobble), try again on a smoothed copy, and if that fails
// too, build the tube from triangles, which always works
function buildPipe(node) {
  // Distance (a fraction of the path) and which end it starts from, like Fusion 360's pipe
  if (node.flip || (node.dist != null && node.dist < 1)) {
    let sg = node.pathSegs || [];
    if (node.flip) sg = swReverse(sg);
    if (node.dist != null && node.dist < 1 && sg.length) sg = swTrim(sg, Math.max(1e-3, node.dist));
    node = { ...node, pathSegs: sg, flip: false, dist: 1 };
  }
  const segs = node.pathSegs || [];
  if (segs.length === 1 && segs[0].t === "bsp" && !node.hollow && !node._try && (!node.section || node.section === "circle")) {
    const size = clampPos(node.size ?? 5), P0 = segs[0].pts;
    // a bend much tighter than the tube can't sweep (and finding that out is slow): smooth first
    // the engine's sweep can come out wrong without failing on a long hand-drawn line (flattened
    // into a twisting band, or with fins and lumps where the line wiggles), so each try is checked
    // against the line itself, and a tube built straight from the line is used when it's off
    const good = (shape, P) => { if (tubeFits(shape, P, size / 2)) return shape; shape.delete(); return null; };
    if (minBend(P0) > size * 0.55) { try { const s1 = good(buildPipeShell(node), P0); if (s1) return s1; } catch (e1) {} }
    const P = relaxPath(P0, size);
    try { const s2 = good(buildPipeShell({ ...node, _tol: Math.max(0.05, size * 0.1), pathSegs: [{ t: "bsp", a: P[0], b: P[P.length - 1], pts: P }] }), P); if (s2) return s2; } catch (e2) {}
    return solidFromMesh(...tubeMesh(P, size / 2));
  }
  return buildPipeShell(node);
}
// is this solid really a round tube of radius r along the points P? Every point of its surface
// must lie about r from the line, and its volume must be about that of the tube.
function tubeFits(shape, P, r) {
  let L = 0;
  for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]);
  const vol = safeVolume(shape), want = Math.PI * r * r * L;
  if (!(vol > want * 0.85 && vol < want * 1.15)) return false;
  let V;
  try { V = shape.mesh({ tolerance: Math.max(0.02, r * 0.08), angularTolerance: 0.35 }).vertices; } catch (e) { return false; }
  // the line's segments in a grid of cells, so each surface point checks only the nearby ones
  const cell = Math.max(r * 4, L / 60), key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  const grid = new Map();
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], lo = [0, 1, 2].map((k) => Math.floor((Math.min(a[k], b[k]) - 2 * r) / cell)), hi = [0, 1, 2].map((k) => Math.floor((Math.max(a[k], b[k]) + 2 * r) / cell));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const kk = `${x},${y},${z}`; if (!grid.has(kk)) grid.set(kk, []); grid.get(kk).push(i); }
  }
  const lim = r * 1.2 + 0.05;
  for (let v = 0; v < V.length; v += 3) {
    const x = V[v], y = V[v + 1], z = V[v + 2], segs = grid.get(key(x, y, z));
    if (!segs) return false;
    let best = Infinity;
    for (const i of segs) {
      const a = P[i - 1], b = P[i], ab0 = b[0] - a[0], ab1 = b[1] - a[1], ab2 = b[2] - a[2], L2 = ab0 * ab0 + ab1 * ab1 + ab2 * ab2 || 1;
      let t = ((x - a[0]) * ab0 + (y - a[1]) * ab1 + (z - a[2]) * ab2) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(a[0] + ab0 * t - x, a[1] + ab1 * t - y, a[2] + ab2 * t - z);
      if (d < best) { best = d; if (best <= lim) break; }
    }
    if (best > lim) return false;
  }
  return true;
}
function minBend(pts) {
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  let m = Infinity;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1], ab = d(a, b), bc = d(b, c), ca = d(c, a), s2 = (ab + bc + ca) / 2;
    const A = Math.sqrt(Math.max(0, s2 * (s2 - ab) * (s2 - bc) * (s2 - ca)));
    if (A > 1e-12) m = Math.min(m, (ab * bc * ca) / (4 * A));
  }
  return m;
}
function relaxPath(pts, size) {
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  let L = 0; for (let i = 1; i < pts.length; i++) L += d(pts[i - 1], pts[i]);
  const closed = pts.length > 3 && d(pts[0], pts[pts.length - 1]) < 1e-3;
  // even spacing
  const step = Math.max(size * 0.8, L / 150), out = [pts[0].slice()];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    let a = pts[i - 1], seg = d(a, pts[i]);
    while (acc + seg >= step) { const t = (step - acc) / seg; const q = a.map((v, k) => v + (pts[i][k] - v) * t); out.push(q); a = q; seg = d(a, pts[i]); acc = 0; }
    acc += seg;
  }
  if (closed) out[out.length - 1] = out[0].slice(); else if (d(out[out.length - 1], pts[pts.length - 1]) > step * 0.3) out.push(pts[pts.length - 1].slice()); else out[out.length - 1] = pts[pts.length - 1].slice();
  // smooth until no bend is tighter than the tube (or it stops helping)
  const rad = (a, b, c) => { const ab = d(a, b), bc = d(b, c), ca = d(c, a); const s2 = (ab + bc + ca) / 2, A = Math.sqrt(Math.max(0, s2 * (s2 - ab) * (s2 - bc) * (s2 - ca))); return A < 1e-12 ? Infinity : (ab * bc * ca) / (4 * A); };
  let p = out;
  const n = p.length, m = closed ? n - 1 : n; // m distinct points (a closed path repeats its first)
  // only around the tight bends, so the rest of the line stays exactly where it was drawn
  const lo = closed ? 0 : 1, hi = closed ? m : m - 1, reach = 3;
  for (let it = 0; it < 80 && m > 2; it++) {
    const near = new Uint8Array(m);
    let tight = false;
    for (let i = lo; i < hi; i++) {
      if (rad(p[(i - 1 + m) % m], p[i], p[(i + 1) % m]) < size * 0.75) {
        tight = true;
        for (let j = -reach; j <= reach; j++) { const k = closed ? (i + j + m) % m : i + j; if (k >= lo && k < hi) near[k] = 1; }
      }
    }
    if (!tight) break;
    const q = p.map((v) => v.slice());
    for (let i = lo; i < hi; i++) {
      if (!near[i]) continue;
      const ia = p[(i - 1 + m) % m], b = p[i], ic = p[(i + 1) % m];
      for (let k = 0; k < 3; k++) q[i][k] = b[k] * 0.5 + (ia[k] + ic[k]) * 0.25;
    }
    if (closed) q[n - 1] = q[0].slice();
    p = q;
  }
  return p;
}
// a round tube along points as triangles: rings turned with the path (no twisting), flat ends,
// or joined up when the path closes
function tubeMesh(P, r, sides = 20) {
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const closed = P.length > 3 && d(P[0], P[P.length - 1]) < 1e-3;
  const pts = closed ? P.slice(0, -1) : P, n = pts.length;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], nrm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const T = pts.map((_, i) => nrm(closed ? sub(pts[(i + 1) % n], pts[(i - 1 + n) % n]) : sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])));
  let ref = Math.abs(T[0][2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  let N = nrm(crs(crs(T[0], ref), T[0]));
  const Ns = [N];
  for (let i = 1; i < n; i++) { const t = T[i]; N = nrm(sub(N, t.map((v) => v * dot(N, t)))); Ns.push(N); }
  // a closed loop: spread the leftover twist along it so the last ring meets the first
  let twist = 0;
  if (closed) {
    const t0 = T[0], Nl = nrm(sub(Ns[n - 1], t0.map((v) => v * dot(Ns[n - 1], t0)))), B0 = crs(t0, Ns[0]);
    twist = Math.atan2(dot(Nl, B0), dot(Nl, Ns[0]));
  }
  const V = [], I = [];
  for (let i = 0; i < n; i++) {
    const t = T[i], b = crs(t, Ns[i]), off = closed ? (-twist * i) / n : 0;
    for (let j = 0; j < sides; j++) {
      const a = off + (2 * Math.PI * j) / sides, c = Math.cos(a), s = Math.sin(a);
      for (let k = 0; k < 3; k++) V.push(pts[i][k] + r * (Ns[i][k] * c + b[k] * s));
    }
  }
  const rings = closed ? n : n - 1;
  for (let i = 0; i < rings; i++) {
    const A0 = i * sides, B0 = ((i + 1) % n) * sides;
    for (let j = 0; j < sides; j++) { const j1 = (j + 1) % sides; I.push(A0 + j, B0 + j, A0 + j1, A0 + j1, B0 + j, B0 + j1); }
  }
  if (!closed) {
    const c0 = V.length / 3; V.push(...pts[0]); const c1 = c0 + 1; V.push(...pts[n - 1]);
    const L = (n - 1) * sides;
    for (let j = 0; j < sides; j++) { const j1 = (j + 1) % sides; I.push(c0, j1, j); I.push(c1, L + j, L + j1); }
  }
  return [new Float32Array(V), new Uint32Array(I)];
}
function buildPipeShell(node) {
  const segs = node.pathSegs || [];
  if (!segs.length) throw new Error("Pick a path: sketch curves or body edges");
  const size = clampPos(node.size ?? 5);
  const s0 = segs[0];
  let sp, t, hint = null;
  if (s0.t === "line") { sp = s0.a; t = Vec.norm(Vec.sub(s0.b, s0.a)); }
  else if (s0.t === "arc") {
    const n = Vec.norm(Vec.cross(Vec.sub(s0.m, s0.a), Vec.sub(s0.b, s0.a)));
    const c = circumcenter(s0.a, s0.m, s0.b);
    sp = s0.a; t = Vec.norm(Vec.cross(n, Vec.sub(s0.a, c)));
    if (Vec.dot(t, Vec.sub(s0.m, s0.a)) < 0) t = t.map((v) => -v);
    hint = Vec.sub(s0.a, c);
  } else if (s0.t === "bez") { const b = s0.spans[0]; sp = b[0]; t = Vec.norm(Vec.sub(b[1], b[0])); }
  else if (s0.t === "bsp") {
    node_tol_hint = node._tol || Math.max(0.02, (node.size || 3) * 0.02);
    // start on the fitted curve itself, along its own direction
    const e = bsplineThrough(s0.pts); sp = e.startPoint.toTuple(); const tv = e.tangentAt(0); t = Vec.norm(tv.toTuple()); tv.delete(); e.delete();
  }
  else {
    // a full circle: start where its edge starts
    const e = R.makeCircle(s0.r, s0.c, s0.n);
    sp = e.startPoint.toTuple(); const tv = e.tangentAt(0); t = Vec.norm(tv.toTuple()); tv.delete(); e.delete();
    hint = Vec.sub(sp, s0.c);
  }
  if (!hint && segs.length > 1) {
    // bend direction of the path keeps a square section square to the bend
    const s1 = segs[1]; const q = s1.t === "circle" ? s1.c : s1.b || s1.a; const w = Vec.sub(q, sp);
    const nn = Vec.cross(t, w); if (Math.hypot(...nn) > 1e-6) hint = Vec.cross(nn, t);
  }
  const x = perpTo(t, hint);
  const plane = new R.Plane(sp, x, t);
  const spine = sweepPath(segs);
  // a full circle: the section turned round the circle's axis (an exact ring; a sweep round a
  // closed circle leaves seams the cuts for a hollow or a channel can't handle)
  const ring = segs.length === 1 && segs[0].t === "circle" ? segs[0] : null;
  const secO = { size2: node.size2, cr: node.cr, points: node.points, inner: node.inner, arm: node.arm, rot: node.rot };
  const solidOf = (wall) => {
    const sk = (wall ? sectionInset(node.section || "circle", size, secO, wall) : sectionDrawing(node.section || "circle", size, secO)).sketchOnPlane(plane);
    try {
      if (ring) { const f = R.makeFace(sk.wire); try { return R.revolution(f, ring.c, ring.n, 360); } finally { f.delete(); } }
      return pipe(sk.wire, spine, "perp");
    } finally { sk.delete(); }
  };
  try {
    let out = solidOf(0);
    if (node.hollow) {
      const wall = clampPos(node.wall ?? 1), narrow = node.section === "rect" || node.section === "oval" ? Math.min(size, node.size2 > 0 ? node.size2 : size) : node.section === "half" ? size / 2 : node.section === "cross" ? Math.max(size * 0.1, Math.min(size * 0.9, node.arm || size * 0.36)) : node.section === "star" ? size * Math.max(0.15, Math.min(0.95, node.inner || 0.5)) : size;
      if (narrow - 2 * wall <= 0.01) throw new Error("The wall is too thick for this pipe size");
      // a channel: the solid pipe is halved first, then hollowed (halving the hollow tube itself
      // trips the engine up on closed loops)
      const sides = SECTION_SIDES.get(node.section);
      const reach = node.section === "rect" || node.section === "oval" ? Math.max(size, node.size2 > 0 ? node.size2 : size) : sides ? size / Math.cos(Math.PI / sides) : size;
      if (node.channel) { const ch = channelCut(out, spine, reach, node.open || "top"); out.delete(); out = ch; }
      const h = solidOf(wall); const c = out.cut(h); out.delete(); h.delete(); out = c;
      if (node.channel && !(safeVolume(out) > 1e-9)) throw new Error("The channel came out empty: try the other open side.");
    }
    return out;
  } finally { spine.delete(); }
}
// A channel: the hollow pipe cut lengthwise along its centre line and one half taken away, like
// a marble run. The half to remove is swept along the path with a guide lifted to its "open"
// side: up (top), down (bottom), or away from / toward the centre of each bend (the path's own
// plane). The cutter runs a little past both ends.
function channelCut(out, spine, size, open) {
  // points along the path, in order
  const edges = spine.edges;
  const runs = edges.map((e) => { const r = []; for (let i = 0; i <= 24; i++) r.push(e.pointAt(i / 24).toTuple()); return r; });
  edges.forEach((e) => e.delete());
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  let pts = runs[0] || [];
  if (runs.length > 1 && Math.min(d2(pts[0], runs[1][0]), d2(pts[0], runs[1][24])) < Math.min(d2(pts[24], runs[1][0]), d2(pts[24], runs[1][24]))) pts = pts.slice().reverse();
  const joins = new Set(); // where one path piece meets the next
  for (let j = 1; j < runs.length; j++) {
    let r = runs[j];
    if (d2(r[24], pts[pts.length - 1]) < d2(r[0], pts[pts.length - 1])) r = r.slice().reverse();
    joins.add(pts.length - 1);
    pts = pts.concat(r.slice(1));
  }
  // drop repeats (keeping the joins' places)
  const keep = pts.map((p, i) => i === 0 || d2(p, pts[i - 1]) > 1e-8);
  const remap = []; let kk = 0; pts.forEach((p, i) => { remap[i] = keep[i] ? kk++ : kk - 1; });
  const joinAt = new Set([...joins].map((i) => remap[i]));
  pts = pts.filter((p, i) => keep[i]);
  if (pts.length < 2) return out.clone();
  const closed = d2(pts[0], pts[pts.length - 1]) < 1e-6;
  const tan = (i) => Vec.norm(Vec.sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
  // the open side at each point: square to the path
  let plane = null;
  if (open === "out" || open === "in") {
    // the bends' plane: the best-fit normal of the path
    let nrm = [0, 0, 0];
    for (let i = 1; i < pts.length - 1; i++) { const c = Vec.cross(Vec.sub(pts[i], pts[i - 1]), Vec.sub(pts[i + 1], pts[i])); if (Vec.dot(c, nrm) < 0) nrm = Vec.sub(nrm, c); else nrm = [nrm[0] + c[0], nrm[1] + c[1], nrm[2] + c[2]]; }
    plane = Math.hypot(...nrm) > 1e-9 ? Vec.norm(nrm) : [0, 0, 1];
  }
  let prevUp = null;
  const ups = pts.map((p, i) => {
    const t = tan(i);
    let want;
    if (plane) {
      // in the path's plane, square to the path: toward the bend's outside (or inside)
      want = Vec.cross(t, plane);
      if (open === "in") want = want.map((x) => -x);
    } else want = open === "bottom" ? [0, 0, -1] : [0, 0, 1];
    let u = Vec.sub(want, t.map((x) => x * Vec.dot(want, t)));
    if (Math.hypot(...u) < 1e-6) u = prevUp || Vec.cross(t, Math.abs(t[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
    u = Vec.norm(u);
    prevUp = u;
    return u;
  });
  const ext = size * 0.6;
  const H = size * 1.2, W = size * 1.3;
  // a level path with the top or bottom open: the cut is simply everything above (or below) it
  const zs = pts.map((p) => p[2]);
  if ((open === "top" || open === "bottom") && Math.max(...zs) - Math.min(...zs) < 1e-6) {
    // (exactly through the middle: the engine cuts a ring cleanly there, and badly just off it)
    const bb = bboxOf(out), z = zs[0], pad = size;
    const box = R.makeBox([bb.min[0] - pad, bb.min[1] - pad, open === "top" ? z : bb.min[2] - pad], [bb.max[0] + pad, bb.max[1] + pad, open === "top" ? bb.max[2] + pad : z]);
    const c = out.clone().cut(box);
    if (!(safeVolume(c) > 1e-9)) { c.delete(); throw new Error("The channel cut took the whole pipe away: try the other open side."); }
    return c;
  }
  // the cutter: a rectangle from the centre line out to the open side, swept along the path,
  // one piece between sharp corners (each run a little past its ends); a smooth closed loop goes
  // in two halves that meet end to end (a sweep round a full loop can come out broken)
  const sweepPiece = (A, B) => {
    const t0 = Vec.norm(Vec.sub(A[1], A[0]));
    const u0 = Vec.norm(Vec.sub(B[0], t0.map((x) => x * Vec.dot(B[0], t0))));
    const x0 = Vec.norm(Vec.cross(t0, u0));
    const c = A[0];
    const corner = (a, b) => [0, 1, 2].map((k) => c[k] + x0[k] * a + u0[k] * b);
    const prof = R.assembleWire([[-W / 2, 0], [W / 2, 0], [W / 2, H], [-W / 2, H]].map((q, i, arr) => { const r = arr[(i + 1) % 4]; return R.makeLine(corner(q[0], q[1]), corner(r[0], r[1])); }));
    const spineW = routeSpine(A);
    const aux = routeSpine(A.map((p, i) => [0, 1, 2].map((k) => p[k] + B[i][k] * H)));
    const ps = new OC.BRepOffsetAPI_MakePipeShell(spineW.wrapped);
    try {
      ps.SetMode(aux.wrapped, false, OC.BRepFill_TypeOfContact.BRepFill_NoContact);
      ps.Add(prof.wrapped, false, false);
      const pr = new OC.Message_ProgressRange(); ps.Build(pr); pr.delete();
      if (!ps.IsDone()) throw new Error("channel");
      ps.MakeSolid();
      let o = R.cast(ps.Shape());
      if (safeVolume(o) < 0) { const r2 = R.cast(o.wrapped.Reversed()); o.delete(); o = r2; }
      return o;
    } finally { ps.delete(); prof.delete(); spineW.delete(); aux.delete(); }
  };
  const tools = [];
  try {
    // split at sharp corners
    const cuts = [0];
    for (let i = 1; i < pts.length - 1; i++) {
      // a kink where two pieces of the path meet (even a slight one), or a sharp turn
      const u = Vec.norm(Vec.sub(pts[i], pts[i - 1])), v = Vec.norm(Vec.sub(pts[i + 1], pts[i]));
      if (Vec.dot(u, v) < Math.cos(((joinAt.has(i) ? 2 : 25) * Math.PI) / 180)) cuts.push(i);
    }
    cuts.push(pts.length - 1);
    const smoothLoop = closed && cuts.length === 2;
    if (smoothLoop) cuts.splice(1, 0, Math.floor(pts.length / 2));
    for (let k = 0; k + 1 < cuts.length; k++) {
      let A = pts.slice(cuts[k], cuts[k + 1] + 1), B = ups.slice(cuts[k], cuts[k + 1] + 1);
      if (A.length < 2) continue;
      // past the ends (and the corners, which must be cut too); not where a smooth loop's
      // halves meet end to end
      if (!smoothLoop) {
        const t0 = Vec.norm(Vec.sub(A[1], A[0])), t1 = Vec.norm(Vec.sub(A[A.length - 1], A[A.length - 2]));
        A = [Vec.sub(A[0], t0.map((x) => x * ext)), ...A, [0, 1, 2].map((j) => A[A.length - 1][j] + t1[j] * ext)];
        B = [B[0], ...B, B[B.length - 1]];
      }
      try { tools.push(sweepPiece(A, B)); }
      catch (err) {
        // the sweep wouldn't build (some bends in space): a ruled loft through the cutter's
        // rectangle at every step along the path instead
        const rect = (p, up, t) => {
          const u = Vec.norm(Vec.sub(up, t.map((x) => x * Vec.dot(up, t)))), x = Vec.norm(Vec.cross(t, u));
          const corner = (a2, b2) => [0, 1, 2].map((k2) => p[k2] + x[k2] * a2 + u[k2] * b2);
          return R.assembleWire([[-W / 2, 0], [W / 2, 0], [W / 2, H], [-W / 2, H]].map((q, j, arr) => { const r = arr[(j + 1) % 4]; return R.makeLine(corner(q[0], q[1]), corner(r[0], r[1])); }));
        };
        const lb = new OC.BRepOffsetAPI_ThruSections(true, true, 1e-6);
        const wires = [];
        try {
          for (let i = 0; i < A.length; i++) {
            const t = Vec.norm(Vec.sub(A[Math.min(A.length - 1, i + 1)], A[Math.max(0, i - 1)]));
            const w = rect(A[i], B[i], t); wires.push(w); lb.AddWire(w.wrapped);
          }
          lb.CheckCompatibility(false);
          const pr = new OC.Message_ProgressRange(); lb.Build(pr); pr.delete();
          if (!lb.IsDone()) throw new Error("loft");
          let o = R.cast(lb.Shape());
          if (safeVolume(o) < 0) { const r2 = R.cast(o.wrapped.Reversed()); o.delete(); o = r2; }
          tools.push(o);
        } finally { lb.delete(); wires.forEach((w) => w.delete()); }
      }
    }
  } catch (e) {
    tools.forEach((t) => t.delete());
    throw new Error("The channel couldn't be cut along this path: try a smoother path or a smaller pipe.");
  }
  let cur = out.clone();
  for (const t of tools) { const c = cur.cut(t); cur.delete(); t.delete(); cur = c; }
  if (!(safeVolume(cur) > 1e-9)) throw new Error("The channel cut took the whole pipe away: try the other open side.");
  // about half the pipe should be left; far from that, the cut went wrong (a path with sharp
  // kinks in space, say)
  const k = safeVolume(cur) / Math.max(1e-9, safeVolume(out));
  if (!(k > 0.25 && k < 0.8)) { cur.delete(); throw new Error("The channel couldn't be cut cleanly along this path: smooth out its sharp corners (or join its pieces so they run on smoothly)."); }
  return cur;
}
function circumcenter(a, m, b) {
  const ab = Vec.sub(b, a), am = Vec.sub(m, a), n = Vec.cross(ab, am), n2 = Vec.dot(n, n);
  const t1 = Vec.cross(n, ab).map((v) => v * Vec.dot(am, am)), t2 = Vec.cross(am, n).map((v) => v * Vec.dot(ab, ab));
  return [0, 1, 2].map((i) => a[i] + (t1[i] + t2[i]) / (2 * n2));
}
// Coil: a helical body standing on Z = 0 around the Z axis
function buildCoil(node) {
  const d = clampPos(node.d ?? 20), size = clampPos(node.size ?? 2);
  const turns = Math.max(0.25, node.turns ?? 5);
  // in height mode the whole coil, section included, is exactly h tall
  const pitch = node.mode === "pitch" ? clampPos(node.pitch ?? 4) : Math.max(0.01, clampPos(node.h ?? 20) - size) / turns;
  const height = pitch * turns;
  const sec = node.section || "circle";
  if (pitch < size * 1.01) throw new Error("The coils overlap: increase the pitch or height, or use a smaller section");
  const r = d / 2 + (node.pos === "inside" ? -size / 2 : node.pos === "outside" ? size / 2 : 0);
  const ang = node.angle || 0;
  const rEnd = r + height * Math.tan((ang * Math.PI) / 180);
  if (r - size / 2 <= 0.01 || rEnd - size / 2 <= 0.01) throw new Error("The coil gets too narrow: use a bigger diameter, a smaller section or less taper");
  const helix = helixWireTaper(pitch, height, r, [0, 0, size / 2], [0, 0, 1], !!node.left, ang);
  const e0 = helix.edges[0];
  const sp = e0.startPoint.toTuple(), tv = e0.tangentAt(0), t = Vec.norm(tv.toTuple());
  tv.delete(); e0.delete();
  const rad = Vec.norm([sp[0], sp[1], 0]);
  const x = perpTo(t, rad);
  const sk = sectionDrawing(sec, size).sketchOnPlane(new R.Plane(sp, x, t));
  const prof = sk.wire.clone();
  sk.delete();
  try { return R.genericSweep(prof, helix, { frenet: true }, false); }
  catch (e) { throw new Error("The coil couldn't be built with these sizes"); }
  finally { prof.delete(); helix.delete(); }
}
// The helical groove of a modeled ISO-style 60° thread: a 60° V profile swept along
// a helix on the cylinder, starting past the free end of the face.
function threadGroove(shape, mod) {
  const ci = cylinderInfo(shape, mod.face || {}, isNew(mod) || !!(mod.face && mod.face.r > 0)); // jumpstart-3d: isNew
  const p = mod.pitch;
  if (!(p > 0.05)) throw new Error("Thread pitch must be at least 0.05 mm");
  const { o, d, x, r, t0, t1, external } = ci;
  const full = t1 - t0;
  if (p > r * 1.2) throw new Error(`Thread pitch is too large for this ${external ? "cylinder" : "hole"}`);
  const at = (t, rad) => [0, 1, 2].map((i) => o[i] + d[i] * t + x[i] * rad);
  // an end is free when there is no material just past it at thread depth
  const probeR = external ? r - 0.25 * p : r + 0.25 * p;
  const eps = Math.max(0.05, 0.05 * p);
  const free0 = !insideAt(shape, at(t0 - eps, probeR));
  const free1 = !insideAt(shape, at(t1 + eps, probeR));
  let fromStart = !(free1 && !free0); // start at the free end
  if (mod.flip) fromStart = !fromStart;
  const startFree = fromStart ? free0 : free1, farFree = fromStart ? free1 : free0;
  const L = mod.length > 0 ? Math.min(mod.length, full) : full;
  const tS = fromStart ? t0 : t1;
  const u = fromStart ? d : d.map((v) => -v);
  const a = startFree ? -p : 0.45 * p;
  const b = L >= full - 1e-6 && farFree ? L + p : L - 0.45 * p;
  if (b - a < 0.6 * p) throw new Error("Thread is too short for this pitch");
  if ((b - a) / p > 400) throw new Error("That thread has too many turns to model. Use a larger pitch or a shorter length.");
  const S = [0, 1, 2].map((i) => o[i] + d[i] * tS + u[i] * a);
  // jumpstart-3d: ISO thread profile (ISO 68-1 basic profile, tolerance position h / H, so offset None fits exactly; H = 0.866P).
  // Bolt: groove from the major radius, 7P/16 half-wide there (crest flat P/8), root flat P/12 half-wide at 17H/24 depth (d3).
  // Nut: groove from the minor radius D1/2, 3P/8 half-wide there (crest flat P/4), root flat P/16 half-wide at 5H/8 depth (major).
  // The print offset is the radial clearance s of this part: both flanks and the root move s into the material (the groove is s
  // deeper and its flanks sit s * tan30 wider at the same radius), capped at 0.07P on a bolt (its crest flat P/8 is gone at 0.108P) and 0.15P on a nut (crest flat P/4 less 2 s tan30). The crest keeps its ISO size (no ring cut).
  const c = Math.min(Math.abs(mod.clear || 0), (external ? 0.07 : 0.15) * p); // 0.07 P: the bolt keeps a crest flat of 0.044 P (no sliver edges); 0.15 P: the nut keeps one of 0.077 P
  const H = 0.8660254 * p, sgn = external ? 1 : -1, over = 0.12 * p;
  const tan30 = Math.tan(Math.PI / 6);
  const hR = (external ? 17 * H / 24 : 5 * H / 8) + c; // groove depth
  const w0 = (external ? 7 * p / 16 : 3 * p / 8) + c * tan30; // groove half-width at r
  const wRoot = w0 - hR * tan30, outR = r + sgn * over, w = w0 + over * tan30, rRoot = r - sgn * hR;
  let pts = [[rRoot, wRoot], [outR, w], [outR, -w], [rRoot, -wRoot]];
  // a big offset on a fine pitch would make neighbouring turns of the groove overlap: keep the groove a little narrower than the pitch
  const wMax = 0.49 * p;
  if (w > wMax) {
    let rk = r - sgn * (w0 - wMax) / tan30;
    if (!external && Math.abs(rk - r) < 0.01 * p) rk = r; // a nut's groove corner a hair off the bore would leave a sliver edge
    pts = [[rRoot, wRoot], [rk, wMax], [outR, wMax], [outR, -wMax], [rk, -wMax], [rRoot, -wRoot]];
  }
  // end jumpstart-3d
  // jumpstart-3d: the cut plane at each end (along the helix) must not land on a break between two helix edges, or the boolean
  // leaves sliver triangles there: put the breaks in the middle of the wider gap between the two planes' phases
  const ph = (h) => ((h / p) % 1 + 1) % 1, p0 = ph(-a), p1 = ph(L - a), gap = (p1 - p0 + 1) % 1;
  const brk = gap >= 0.5 ? p0 + gap / 2 : p1 + (1 - gap) / 2;
  const helix = helixWire(p, b - a, r, S, u, !!mod.left, (1 - (brk % 1)) % 1);
  const sp = helix.startPoint.toTuple();
  let rad = [sp[0] - S[0], sp[1] - S[1], sp[2] - S[2]];
  const along = rad[0] * u[0] + rad[1] * u[1] + rad[2] * u[2];
  rad = rad.map((v, i) => v - along * u[i]);
  const rl = Math.hypot(...rad) || 1; rad = rad.map((v) => v / rl);
  const nrm = [rad[1] * u[2] - rad[2] * u[1], rad[2] * u[0] - rad[0] * u[2], rad[0] * u[1] - rad[1] * u[0]];
  const sk = polyDrawing(pts).sketchOnPlane(new R.Plane(S, rad, nrm));
  const wire = sk.wire.clone();
  sk.delete();
  let groove;
  try { groove = R.genericSweep(wire, helix, { frenet: true }, false); }
  catch (e) { throw new Error("Thread couldn't be swept on this face"); }
  finally { wire.delete(); helix.delete(); }
  // the run-out past the ends, trimmed to the cylinder's length (used if a cut with
  // the groove poking out of the body fails)
  const clipped = () => {
    const base = [0, 1, 2].map((i) => o[i] + d[i] * t0);
    const clip = R.makeCylinder(r + 3 * p, full, base, d);
    const c = groove.intersect(clip);
    clip.delete();
    return c;
  };
  return { groove, clipped };
}
// ---- paper honeycomb (v3.0.8.79): the shape made of thin walls round hexagon cells. The cells
// (small convex solids, see honeycomb.js) are cut out, block by block; a spine up the middle and a
// solid base are left solid (the cells stop short of them).
function paperHoneycomb(shape, mod) {
  const B = bboxOf(shape);
  const { cells, center } = honeyCells(mod, B);
  const DBG = typeof process !== "undefined" && process.env && process.env.HONEY_T;
  const pad = 1e-6;
  const over = (lo, hi, b) => !(hi[0] < b.min[0] - pad || lo[0] > b.max[0] + pad || hi[1] < b.min[1] - pad || lo[1] > b.max[1] + pad || hi[2] < b.min[2] - pad || lo[2] > b.max[2] + pad);
  // the cells that reach the shape's box, with their boxes
  const list = [];
  for (const c of cells) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const v of c.V) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], v[i]); hi[i] = Math.max(hi[i], v[i]); }
    if (over(lo, hi, B)) list.push({ c, lo, hi });
  }
  if (!list.length) return shape;
  if (DBG) console.log("honeycomb cells", list.length);
  // kept solid: a spine (a rod up through the middle) and a base: the cells stop short of them
  const keep = [];
  const H = B.max[2] - B.min[2];
  if (+mod.spine > 0) keep.push(R.makeCylinder(+mod.spine / 2, H + 2, [center[0], center[1], B.min[2] - 1], [0, 0, 1]));
  if (+mod.base > 0) keep.push(R.makeBox([B.min[0] - 2, B.min[1] - 2, B.min[2] - 2], [B.max[0] + 2, B.max[1] + 2, B.min[2] + Math.min(+mod.base, H)]));
  const keepB = keep.map((k) => bboxOf(k));
  // one cell as a solid (less any kept part), or null
  const cellSolid = ({ c, lo, hi }) => {
    const faces = [];
    let t = null;
    try {
      if (!t) { for (const f of c.F) faces.push(R.makePolygon(f.map((i) => c.V[i]))); t = R.makeSolid(faces); }
      for (let i = 0; i < keep.length; i++) if (over(lo, hi, keepB[i])) { const u = t.cut(keep[i]); t.delete(); t = u; }
      if (!(safeVolume(t) > 1e-6)) { t.delete(); t = null; }
    } catch (e) { if (t) try { t.delete(); } catch (er) {} t = null; }
    finally { for (const f of faces) try { f.delete(); } catch (e) {} }
    return t;
  };
  // In blocks: the shape is cut into blocks, each block has only its own cells cut out (small,
  // quick booleans, made and let go one block at a time; one boolean with hundreds of cells is slow
  // and can run out of memory), and the blocks are glued back together (they only touch on flat
  // sides). The ball style's cells all fan out from its middle, so its blocks are wedges from the
  // middle (each holds the cells pointing its way); the straight style's are boxes.
  const per = +(DBG && process.env.HONEY_B) || 30;
  const ext = [0, 1, 2].map((i) => B.max[i] - B.min[i]);
  const boxPlanes = [{ n: [1, 0, 0], d: B.min[0] - 1 }, { n: [-1, 0, 0], d: -(B.max[0] + 1) }, { n: [0, 1, 0], d: B.min[1] - 1 }, { n: [0, -1, 0], d: -(B.max[1] + 1) }, { n: [0, 0, 1], d: B.min[2] - 1 }, { n: [0, 0, -1], d: -(B.max[2] + 1) }];
  const blocks = [];
  if (mod.style !== "straight") {
    // round the up line through the middle: nA wedges, above and below the middle
    // (folded paper's openings are tall and narrow: wedges only, a few sheets each)
    const paper = mod.style === "paper";
    const halves = !paper && center[2] > B.min[2] + 0.5 && center[2] < B.max[2] - 0.5 ? 2 : 1;
    const nA = paper ? Math.max(4, Math.min(24, Math.round((+mod.sheets || 32) / 4))) : Math.max(4, Math.min(16, Math.ceil(list.length / (per * halves))));
    const c = center;
    for (let i = 0; i < nA; i++) for (let h = 0; h < halves; h++) {
      const a0 = (2 * Math.PI * i) / nA, a1 = (2 * Math.PI * (i + 1)) / nA;
      // inside: to the left of the a0 line, to the right of the a1 line
      const n0 = [-Math.sin(a0), Math.cos(a0), 0], n1 = [Math.sin(a1), -Math.cos(a1), 0];
      const P = [...boxPlanes, { n: n0, d: n0[0] * c[0] + n0[1] * c[1] }, { n: n1, d: n1[0] * c[0] + n1[1] * c[1] }];
      if (halves === 2) P.push(h === 0 ? { n: [0, 0, 1], d: c[2] } : { n: [0, 0, -1], d: -c[2] });
      blocks.push(P);
    }
  } else {
    const div = [1, 1, 1];
    while (list.length / (div[0] * div[1] * div[2]) > per && div[0] * div[1] * div[2] < 48) {
      let i = 0; for (let j = 1; j < 3; j++) if (ext[j] / div[j] > ext[i] / div[i]) i = j;
      div[i]++;
    }
    const at = (i, k) => (k === 0 ? B.min[i] - 1 : k === div[i] ? B.max[i] + 1 : B.min[i] + (ext[i] * k) / div[i]);
    for (let ix = 0; ix < div[0]; ix++) for (let iy = 0; iy < div[1]; iy++) for (let iz = 0; iz < div[2]; iz++)
      blocks.push([{ n: [1, 0, 0], d: at(0, ix) }, { n: [-1, 0, 0], d: -at(0, ix + 1) }, { n: [0, 1, 0], d: at(1, iy) }, { n: [0, -1, 0], d: -at(1, iy + 1) }, { n: [0, 0, 1], d: at(2, iz) }, { n: [0, 0, -1], d: -at(2, iz + 1) }]);
  }
  // a cell is left out of a block only when all its corners are outside one of the block's sides
  const meets = (cell, P) => !P.some((p) => cell.c.V.every((v) => p.n[0] * v[0] + p.n[1] * v[1] + p.n[2] * v[2] < p.d - 1e-6));
  const pieces = [];
  let out = null;
  try {
    for (const P of blocks) {
      const poly = convexFromPlanes(P);
      if (!poly) continue;
      const faces = [];
      let region = null;
      try { for (const f of poly.F) faces.push(R.makePolygon(f.map((i) => poly.V[i]))); region = R.makeSolid(faces); } finally { faces.forEach((f) => { try { f.delete(); } catch (e) {} }); }
      const sc = shape.clone();
      let piece = commonAll(sc, region);
      sc.delete(); region.delete();
      if (!piece) continue;
      if (!(safeVolume(piece) > 1e-9)) { piece.delete(); continue; }
      const tools = [];
      for (const x of list) if (meets(x, P)) { const t = cellSolid(x); if (t) tools.push(t); }
      if (tools.length) {
        const t0 = Date.now();
        const nx = cutAll(piece, tools);
        tools.forEach((t) => t.delete());
        piece.delete();
        if (!nx) throw new Error("Paper honeycomb: the cells couldn't be cut from this shape. Try bigger cells or thicker walls.");
        piece = nx;
        if (DBG) console.log("honeycomb block", tools.length, Date.now() - t0, "ms");
      }
      if (safeVolume(piece) > 1e-9) pieces.push(piece); else piece.delete();
    }
    if (!pieces.length) throw new Error("Paper honeycomb: nothing was left of the shape. Try thicker walls or bigger cells.");
    if (pieces.length === 1) out = pieces.pop();
    else {
      const t0 = Date.now();
      const op = new OC.BRepAlgoAPI_Fuse();
      const L1 = new OC.NCollection_List_TopoDS_Shape(); L1.Append(pieces[0].wrapped);
      const L2 = new OC.NCollection_List_TopoDS_Shape(); for (const x of pieces.slice(1)) L2.Append(x.wrapped);
      try {
        op.SetArguments(L1); op.SetTools(L2);
        try { op.SetGlue(OC.BOPAlgo_GlueEnum.BOPAlgo_GlueShift); } catch (e) {}
        op.Build();
        if (!op.HasErrors()) out = R.cast(op.Shape());
      } finally { op.delete(); L1.delete(); L2.delete(); }
      // (if glueing fails, an ordinary join)
      if (!out) { out = pieces[0].clone(); for (const x of pieces.slice(1)) { const u = out.fuse(x); out.delete(); out = u; } }
      if (DBG) console.log("honeycomb glue", pieces.length, Date.now() - t0, "ms");
    }
  } finally { pieces.forEach((x) => { try { x.delete(); } catch (e) {} }); keep.forEach((k) => { try { k.delete(); } catch (e) {} }); }
  if (!(safeVolume(out) > 1e-6)) { out.delete(); throw new Error("Paper honeycomb: nothing was left of the shape. Try thicker walls or bigger cells."); }
  // jumpstart-3d: bits of wall cut loose at the shape's corners (under 1 mm³ and a thousandth of the body) go, but not what is left of a solid that was that small before
  {
    const parts = solidsOf(out), vols = parts.map((x) => Math.abs(safeVolume(x)) || 0), least = Math.min(1, Math.max(...vols) * 1e-3);
    const had = solidsOf(shape), tiny = had.length > 1 ? had.filter((x) => Math.abs(safeVolume(x)) < least).map(bboxOf) : [];
    had.forEach((x) => x.delete());
    const was = (x) => { const b = bboxOf(x); return tiny.some((k) => [0, 1, 2].every((i) => b.min[i] >= k.min[i] - 1e-3 && b.max[i] <= k.max[i] + 1e-3)); };
    const good = parts.filter((x, i) => vols[i] >= least || (tiny.length && was(x)));
    if (good.length < parts.length) { const c = good.length === 1 ? good[0].clone() : compoundOf(good); out.delete(); out = c; }
    parts.forEach((x) => x.delete());
  }
  { const t0 = Date.now(); const u = unified(out); if (u) { out.delete(); out = u; } if (DBG) console.log("honeycomb unify", Date.now() - t0, "ms", "heap MB", OC.HEAP8 ? Math.round(OC.HEAP8.buffer.byteLength / 1048576) : "?"); }
  return out;
}
// cut many tools in one boolean (no result simplification: it is slow on threads)
function cutAll(shape, tools) {
  const b = new OC.BRepAlgoAPI_Cut();
  const L1 = new OC.NCollection_List_TopoDS_Shape(); L1.Append(shape.wrapped);
  const L2 = new OC.NCollection_List_TopoDS_Shape(); for (const t of tools) L2.Append(t.wrapped);
  try {
    b.SetArguments(L1); b.SetTools(L2);
    b.Build();
    if (b.HasErrors()) return null;
    const sh = b.Shape();
    if (sh.IsNull()) return null;
    return R.cast(sh);
  } catch (e) { return null; } finally { b.delete(); L1.delete(); L2.delete(); }
}

// ---------------------------------------------------------------- scaling
// Scale x' = k*x + o (per axis) in the body's own frame. Uniform scaling is exact
// for any body; uneven stretching is rebuilt from the source where possible
// (see scaleNode), otherwise the body is rebuilt from a fine mesh.
function isUniform(k) { return Math.abs(k[0] - k[1]) < 1e-9 && Math.abs(k[0] - k[2]) < 1e-9; }
function scaleShape(shape, k, o) {
  if (isUniform(k)) {
    const trsf = new OC.gp_Trsf();
    trsf.SetValues(k[0], 0, 0, o[0], 0, k[0], 0, o[1], 0, 0, k[0], o[2]);
    const op = new OC.BRepBuilderAPI_Transform(shape.wrapped, trsf, true, false);
    const out = R.cast(op.Shape());
    op.delete(); trsf.delete(); shape.delete();
    return out;
  }
  return facetedScale(shape, k, o);
}
// jumpstart-3d: the stretched body is rebuilt from its mesh on shared corners and edges (as solidFromMesh does for imports),
// one solid per separate piece. Upstream sewed loose triangles, which was too slow above 4000 triangles (then refused:
// a torus, most groups) and could not take two pieces (text of several letters gave a raw ShapeFix_Solid error).
// A finer body is meshed coarser until it fits, so the stretch always works.
const STRETCH_TRIANGLES = 4000;
function facetedScale(shape, k, o) {
  const bb = bboxOf(shape);
  const diag = Math.hypot(...bb.size) || 1;
  // jumpstart-3d: stretch preview cap + his round-face repair
  let lin = Math.max(0.01, diag * 0.0008), ang = 0.12, m;
  for (let i = 0; ; i++) {
    m = shape.mesh({ tolerance: lin, angularTolerance: ang });
    if (m.triangles.length / 3 <= STRETCH_TRIANGLES || i === 6) break;
    lin *= 1.6; ang = Math.min(0.6, ang * 1.6);
  }
  try { repairFaceMeshes(shape, m, lin, ang); } catch (err) {}
  shape.delete();
  if (m.triangles.length / 3 > STRETCH_TRIANGLES * 2) throw new Error("This body can't be stretched unevenly. Scale it evenly instead (hold Shift while dragging a corner handle).");
  // the mesher gives every face its own copy of the corners on its edges: weld them, then split into pieces
  const ids = new Map(), V = [], I = [];
  const id = (i) => {
    const p = [0, 1, 2].map((c) => m.vertices[3 * i + c] * k[c] + o[c]), key = p.join(",");
    let x = ids.get(key);
    if (x === undefined) { x = V.length / 3; ids.set(key, x); V.push(...p); }
    return x;
  };
  for (let t = 0; t < m.triangles.length; t += 3) {
    const a = id(m.triangles[t]), b = id(m.triangles[t + 1]), c = id(m.triangles[t + 2]);
    if (a !== b && b !== c && a !== c) I.push(a, b, c);
  }
  const up = V.map((_, i) => i).slice(0, V.length / 3), find = (x) => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; };
  for (let t = 0; t < I.length; t += 3) { up[find(I[t])] = find(I[t + 1]); up[find(I[t + 1])] = find(I[t + 2]); }
  const pieces = new Map();
  for (let t = 0; t < I.length; t += 3) { const r = find(I[t]); if (!pieces.has(r)) pieces.set(r, []); pieces.get(r).push(I[t], I[t + 1], I[t + 2]); }
  // a CLOSED piece whose triangles face inward (negative volume, the sign flipped back by a mirroring stretch) is a cavity inside another
  // piece: solidFromMesh would turn it into a solid, so it is built as one and cut out of the smallest closed piece whose box holds it and
  // whose volume drops by the cavity's (the box alone also fits a ring round the end of a hollow bar). An open piece (a surface) has no inside
  // and a volume that depends on where the origin is, so it is never a cavity.
  const mirrored = k[0] * k[1] * k[2] < 0;
  const solids = [], cavities = [], closed = [];
  const isClosed = (tri) => {
    const use = new Map();
    for (let t = 0; t < tri.length; t += 3) for (let c = 0; c < 3; c++) {
      const i = tri[t + c], j = tri[t + (c + 1) % 3], key = Math.min(i, j) * (V.length / 3) + Math.max(i, j);
      use.set(key, (use.get(key) || 0) + 1);
    }
    for (const n of use.values()) if (n !== 2) return false;
    return true;
  };
  try {
    for (const tri of pieces.values()) {
      let vol = 0;
      for (let t = 0; t < tri.length; t += 3) {
        const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3;
        vol += V[a] * (V[b + 1] * V[c + 2] - V[b + 2] * V[c + 1]) + V[a + 1] * (V[b + 2] * V[c] - V[b] * V[c + 2]) + V[a + 2] * (V[b] * V[c + 1] - V[b + 1] * V[c]);
      }
      const shut = isClosed(tri);
      if (shut && (mirrored ? -vol : vol) < 0) cavities.push(solidFromMesh(V, tri));
      else { solids.push(solidFromMesh(V, tri)); closed.push(shut); }
    }
    const boxes = solids.map(bboxOf), boxVol = (b) => b.size[0] * b.size[1] * b.size[2];
    while (cavities.length) {
      const cav = cavities.pop(), cb = bboxOf(cav), cavVol = Math.abs(safeVolume(cav));
      const fits = solids.map((_, i) => i).filter((i) => closed[i] && [0, 1, 2].every((c) => boxes[i].min[c] <= cb.min[c] + 1e-6 && boxes[i].max[c] >= cb.max[c] - 1e-6))
        .sort((x, y) => boxVol(boxes[x]) - boxVol(boxes[y]));
      let ok = false;
      try {
        for (const i of fits) {
          const before = safeVolume(solids[i]), cut = solids[i].cut(cav), drop = before - safeVolume(cut);
          if (Math.abs(drop - cavVol) <= 0.1 * cavVol) { solids[i].delete(); solids[i] = cut; ok = true; break; }
          cut.delete();
        }
      } finally { cav.delete(); }
      if (!ok) throw new Error("This body can't be stretched unevenly. Scale it evenly instead (hold Shift while dragging a corner handle).");
    }
  } catch (err) {
    solids.forEach((x) => x.delete()); cavities.forEach((x) => x.delete());
    throw err;
  }
  return solids.length === 1 ? solids[0] : R.makeCompound(solids);
}
// Rebuild a node so its geometry is stretched exactly, or return null when that
// isn't possible (then the mesh fallback is used).
const axisPerm = (v) => { // index and sign of a unit axis vector, or null
  const i = [0, 1, 2].find((j) => Math.abs(Math.abs(v[j]) - 1) < 1e-9);
  return i === undefined ? null : { i, s: Math.sign(v[i]) };
};
// Features are replayed on the stretched body with their reference points moved;
// holes, fillets, shells and threads keep their sizes (like editing the sketch).
function scaleMod(m, k, o) {
  const P = (p) => p && p.map((v, i) => v * k[i] + o[i]);
  const N = (n) => { if (!n) return n; const v = n.map((x, i) => x / k[i]); const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
  const uni = isUniform(k);
  switch (m.t) {
    // jumpstart-3d: fill openings
    case "fillopen":
      return uni ? {
        ...m,
        plane: { o: P(m.plane.o), n: N(m.plane.n) },
        keep: (m.keep || []).map(entry => ({ c: P(entry.c), a: entry.a * k[0] * k[0] })),
      } : null;
    // jumpstart-3d: a separated piece stretches exactly (without this a stretched one was rebuilt from triangles)
    case "piece": {
      const q = Math.abs(k[0] * k[1] * k[2]);
      return { ...m, c: P(m.c), v: m.v * q, ...(Array.isArray(m.all) ? { all: m.all.map((x) => ({ c: P(x.c), v: x.v * q })) } : {}) };
    }
    case "fillet": case "chamfer": {
      const E = (list) => (list || []).map((e) => ({ ...e, a: P(e.a), b: P(e.b), m: P(e.m), t: e.t === "LINE" || uni ? e.t : undefined }));
      return { ...m, edges: E(m.edges), sets: m.sets && m.sets.map((x) => ({ ...x, edges: E(x.edges) })) };
    }
    case "hole":
      return { ...m, p: P(m.p), n: N(m.n), at: m.at && m.at.map((s) => ({ p: P(s.p), n: N(s.n) })) };
    case "offset": case "shell": case "smartremove":
      return { ...m, faces: (m.faces || []).map((f) => ({ ...f, c: P(f.c), n: N(f.n) })) };
    case "thread":
      return { ...m, face: { ...m.face, c: P(m.face.c) } };
    case "facepat": case "wrap":
      return { ...m, p: P(m.p), n: N(m.n) };
    case "route":
      return { ...m, strokes: (m.strokes || []).map((s) => ({ ...s, p: s.p.map(P), n: s.n.map(N) })) };
    case "bool": {
      const g = scaleNode({ t: "group", children: [{ node: m.tool, m: m.m || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }] }, k, o);
      if (!g) return null;
      return { ...m, tool: g.children[0].node, m: g.children[0].m };
    }
    default: return null;
  }
}
function scaleNode(node, k, o) {
  if (node.mods && node.mods.length) {
    const last = node.mods[node.mods.length - 1];
    if (last.t === "scale") {
      // a trailing scale folds in
      const kk = [0, 1, 2].map((i) => last.k[i] * k[i]), oo = [0, 1, 2].map((i) => last.o[i] * k[i] + o[i]);
      return scaleNode({ ...node, mods: node.mods.slice(0, -1) }, kk, oo);
    }
    const base = scaleNode({ ...node, mods: [] }, k, o);
    if (!base) return null;
    const mods = [...(base.mods || [])];
    for (const m of node.mods) {
      const mm = scaleMod(m, k, o);
      if (!mm) return null;
      mods.push(mm);
    }
    return { ...base, mods };
  }
  const T = (n) => ({ t: "group", children: [{ node: n, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, o[0], o[1], o[2], 1] }] });
  if (node.t === "prim") {
    const p = node.p || {};
    if (node.kind === "torus" && Math.abs(k[0] - k[1]) > 1e-9) return null;
    if (node.kind === "text" && Math.abs(k[0] - k[1]) > 1e-9) return null;
    if (node.kind === "spring" && Math.abs(k[0] - k[1]) > 1e-9) return null;
    if (node.kind === "text") return T({ ...node, p: { ...p, size: p.size * k[0], h: (p.h || 5) * k[2] } });
    const np = { ...p, w: p.w * k[0], d: p.d * k[1], h: p.h * k[2] };
    if (node.kind === "torus") np.tube = (p.tube ?? 5) * Math.min(k[0], k[2]);
    if (node.kind === "tube") np.wall = (p.wall ?? 2) * Math.min(k[0], k[1]);
    if (node.kind === "spring") np.wire = (p.wire ?? 2) * k[0];
    return T({ ...node, p: np });
  }
  if (node.t === "extrude" || node.t === "revolve") {
    const pl = node.plane;
    const y = [pl.n[1] * pl.x[2] - pl.n[2] * pl.x[1], pl.n[2] * pl.x[0] - pl.n[0] * pl.x[2], pl.n[0] * pl.x[1] - pl.n[1] * pl.x[0]];
    const ax = axisPerm(pl.x), ay = axisPerm(y), an = axisPerm(pl.n);
    if (!ax || !ay || !an) return null;
    const kx = k[ax.i], ky = k[ay.i], kn = k[an.i];
    const plane = { ...pl, o: [0, 1, 2].map((i) => pl.o[i] * k[i] + o[i]) };
    const out = { ...node, plane, stretch: [kx * ((node.stretch && node.stretch[0]) || 1), ky * ((node.stretch && node.stretch[1]) || 1)] };
    if (node.t === "extrude") {
      out.dist = (node.dist || 0) * kn;
      if (node.dist2 != null) out.dist2 = node.dist2 * kn;
      return out;
    }
    // revolve: only when the stretch keeps circles round around the axis
    let dir;
    if (node.axisWorld) dir = node.axisWorld.d;
    else if (node.axis) {
      const ax2 = [node.axis.b[0] - node.axis.a[0], node.axis.b[1] - node.axis.a[1]];
      dir = [0, 1, 2].map((i) => pl.x[i] * ax2[0] + y[i] * ax2[1]);
    } else return null;
    const ad = axisPerm(dir.map((v) => v / (Math.hypot(...dir) || 1)));
    if (!ad) return null;
    const others = [0, 1, 2].filter((i) => i !== ad.i);
    if (Math.abs(k[others[0]] - k[others[1]]) > 1e-9) return null;
    if (node.axisWorld) out.axisWorld = { o: [0, 1, 2].map((i) => node.axisWorld.o[i] * k[i] + o[i]), d: dir };
    return out;
  }
  if (node.t === "group") {
    const children = [];
    for (const c of node.children) {
      const m = c.m || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      // child frame axes must line up with the parent axes
      const cols = [0, 1, 2].map((j) => axisPerm([m[4 * j], m[4 * j + 1], m[4 * j + 2]]));
      if (cols.some((x) => !x)) return null;
      const kc = cols.map((x) => k[x.i]);
      const inner = scaleNode(c.node, kc, [0, 0, 0]);
      if (!inner) return null;
      const m2 = m.slice();
      for (let i = 0; i < 3; i++) m2[12 + i] = m[12 + i] * k[i] + o[i];
      children.push({ ...c, node: inner, m: m2 });
    }
    return { ...node, children };
  }
  return null;
}

function safeVolume(shape) {
  try { return R.measureVolume(shape); } catch (e) { return NaN; }
}
// Fallback shell: subtract an inward offset of the body, then open the chosen
// faces by pushing the matching inner faces back out through the wall.
// the centre of the round wall a hole at p (going along -n, radius r) left behind
function holeWallCenter(shape, p, n, r) {
  const faces = shape.faces;
  try {
    const nn = Vec.norm(n);
    let best = null, bd = Infinity;
    for (const f of faces) {
      if (f.geomType !== "CYLINDRE") continue;
      const sig = surfaceSig(f);
      if (Math.abs(sig.r - r) > 1e-3 * Math.max(1, r)) continue;
      if (Math.abs(Vec.dot(Vec.norm(sig.d), nn)) < 0.999) continue;
      const v = Vec.sub(p, sig.o), along = Vec.dot(v, Vec.norm(sig.d));
      const off = Math.hypot(...Vec.sub(v, Vec.norm(sig.d).map((q) => q * along)));
      if (off > 1e-3 * Math.max(1, r)) continue;
      const c = f.center.toTuple(), dd = dist(c, p);
      if (dd < bd) { bd = dd; best = c; }
    }
    return best;
  } finally { faces.forEach((f) => f.delete()); }
}
function holeTool(shape, mod) {
  const n = mod.n, p = mod.p;
  const len = Math.hypot(...n) || 1;
  const nn = n.map((v) => v / len);
  const down = nn.map((v) => -v);
  const lift = 0.05;
  const start = p.map((v, i) => v + nn[i] * lift);
  const bb = bboxOf(shape);
  const through = mod.through || !(mod.depth > 0);
  const depth = through ? Math.hypot(...bb.size) * 2 + 1 : mod.depth;
  const r = clampPos(mod.dia / 2);
  let tool = R.makeCylinder(r, depth + lift, start, down);
  // a drilled blind hole ends in a 118° point
  if (!through && mod.tip) {
    const hTip = r / Math.tan((59 * Math.PI) / 180);
    const at = start.map((v, i) => v + down[i] * (depth + lift));
    const cone = R.drawCircle(r).sketchOnPlane(new R.Plane(at, null, down)).loftWith([], { endPoint: at.map((v, i) => v + down[i] * hTip), ruled: true });
    const u = tool.fuse(cone); tool.delete(); cone.delete(); tool = u;
  }
  if (mod.kind === "cbore" && mod.cbDia > mod.dia) {
    const cb = R.makeCylinder(mod.cbDia / 2, clampPos(mod.cbDepth) + lift, start, down);
    const u = tool.fuse(cb); tool.delete(); cb.delete(); tool = u;
  } else if (mod.kind === "csink" && mod.csDia > mod.dia) {
    const ang = ((mod.csAngle || 90) * Math.PI) / 180;
    const hDepth = (mod.csDia / 2 - r) / Math.tan(ang / 2);
    const pl = new R.Plane(start, null, down);
    const top = R.drawCircle(mod.csDia / 2 + lift * Math.tan(ang / 2)).sketchOnPlane(pl);
    const bot = R.drawCircle(r).sketchOnPlane(new R.Plane(start.map((v, i) => v + down[i] * (hDepth + lift)), null, down));
    const cone = top.loftWith(bot, { ruled: true });
    const u = tool.fuse(cone); tool.delete(); cone.delete(); tool = u;
  }
  return tool;
}

// ---------------------------------------------------------------- evaluation
function stableKey(node) {
  return JSON.stringify(node, (k, v) => (k === "name" || k === "color" || k === "id" || k === "hidden" ? undefined : v));
}

// ---------------------------------------------------------------- imported models
// Files a design brings in (STL meshes, STEP models) are sent to the worker once as
// "assets"; nodes refer to them by id, so the big data never travels with every rebuild.
const assets = new Map(); // id -> { kind, bytes: Uint8Array }
export function setAsset(id, kind, bytes) {
  if (kind === "font") {
    // a Text-tool font from the main page
    const name = id.replace(/^font:/, "");
    if (BASE_FONTS.has(name)) return; // jumpstart-3d: a font from a design never replaces a built-in one
    registerFont(name, bytes);
    SENT_FONTS.set(name, bytes);
    // jumpstart-3d: only while these are still the font's bytes (it may be dropped, or sent again, before it is read); and text already made in Rounded sans
    // because the font was not here is made again
    fontWait = fontWait.then(() => R.loadFont(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), name, true)).then(() => {
      if (SENT_FONTS.get(name) !== bytes) return;
      KNOWN_FONTS.add(name);
      if (STOOD_IN.delete(name)) clearCache();
    }).catch((e) => console.warn("font", name, e));
    return;
  }
  assets.set(id, { kind, bytes });
  retryMissingMeshOperands();
}
// jumpstart-3d: release cached geometry for dropped assets; a dropped font is forgotten too, so a design that names it without bringing it gets Rounded sans here as in a fresh engine
export function dropAsset(id) {
  const font = /^font:/.test(id) && id.slice(5);
  if (font && !BASE_FONTS.has(font)) { SENT_FONTS.delete(font); KNOWN_FONTS.delete(font); dropFont(font); }
  assets.delete(id); clearCache();
}
const BASE_FONTS = new Set(["sans", "serif", "mono"]); // jumpstart-3d
const KNOWN_FONTS = new Set(BASE_FONTS);
// jumpstart-3d: the font to draw a text in: its own when it is here, else Rounded sans (and that it stood in is remembered)
const STOOD_IN = new Set(), SENT_FONTS = new Map(); // SENT_FONTS: name -> the bytes sent last
function fontFor(name) { if (KNOWN_FONTS.has(name)) return name; if (name) STOOD_IN.add(name); return "sans"; }
let fontWait = Promise.resolve();
export const fontsReady = () => fontWait;
export function hasAsset(id) { return assets.has(id); }
function assetBytes(node) {
  const a = assets.get(node.asset);
  if (!a) throw new Error(MISSING_IMPORTED_ASSET);
  return a.bytes;
}
// STL (indexed: [nv, nt] header, float32 positions, uint32 triangle indices) -> a solid
// made of the triangles (coplanar ones merged), or a surface if the mesh isn't closed
function buildMeshAsset(node) {
  const u8 = assetBytes(node);
  const buf = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
  const head = new Uint32Array(buf, 0, 2), nv = head[0], nt = head[1];
  const V = new Float32Array(buf, 8, nv * 3), I = new Uint32Array(buf, 8 + nv * 12, nt * 3);
  return solidFromMesh(V, I, node.k || 1);
}
// a solid from triangles (shared corners, consistent winding)
function solidFromMesh(V, I, k = 1, merge = true, shellOnly = false) {
  const nv = V.length / 3, nt = I.length / 3;
  const T = { t0: Date.now() };
  // Build the faces on shared vertices and edges, so the triangles are already joined
  // (much faster than making loose triangles and sewing them together afterwards).
  const B = new OC.TopoDS_Builder();
  const verts = new Array(nv);
  const vert = (i) => {
    if (!verts[i]) {
      const p = new OC.gp_Pnt(V[i * 3] * k, V[i * 3 + 1] * k, V[i * 3 + 2] * k);
      const mv = new OC.BRepBuilderAPI_MakeVertex(p);
      verts[i] = mv.Vertex(); mv.delete(); p.delete();
    }
    return verts[i];
  };
  const edges = new Map();
  const edge = (i, j) => { // oriented i -> j
    const lo = Math.min(i, j), hi = Math.max(i, j), key = lo * nv + hi;
    let e = edges.get(key);
    if (!e) { const me = new OC.BRepBuilderAPI_MakeEdge(vert(lo), vert(hi)); e = me.Edge(); me.delete(); edges.set(key, e); }
    return i === lo ? e : e.Reversed();
  };
  const shell = new OC.TopoDS_Shell();
  B.MakeShell(shell);
  let nf = 0;
  for (let t = 0; t < nt; t++) {
    const ia = I[t * 3], ib = I[t * 3 + 1], ic = I[t * 3 + 2];
    const ax = V[ia * 3], ay = V[ia * 3 + 1], az = V[ia * 3 + 2];
    const ux = V[ib * 3] - ax, uy = V[ib * 3 + 1] - ay, uz = V[ib * 3 + 2] - az;
    const wx = V[ic * 3] - ax, wy = V[ic * 3 + 1] - ay, wz = V[ic * 3 + 2] - az;
    if (Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) < 1e-12) continue;
    try {
      const w = new OC.TopoDS_Wire();
      B.MakeWire(w);
      B.Add(w, edge(ia, ib)); B.Add(w, edge(ib, ic)); B.Add(w, edge(ic, ia));
      const mf = new OC.BRepBuilderAPI_MakeFace(w, true);
      if (mf.IsDone()) {
        // the face must point the way the triangle winds (outwards)
        let f = mf.Face();
        const fw = R.cast(f), n = fw.normalAt();
        const [nx, ny, nz] = n.toTuple(); n.delete();
        if (nx * (uy * wz - uz * wy) + ny * (uz * wx - ux * wz) + nz * (ux * wy - uy * wx) < 0) f = f.Reversed();
        B.Add(shell, f); nf++;
      }
      mf.delete(); w.delete();
    } catch (e) {}
  }
  if (!nf) throw new Error("This mesh has no usable triangles");
  if (shellOnly) return shell;
  T.faces = Date.now();
  let shape = null;
  try {
    const fix = new OC.ShapeFix_Solid();
    shape = R.cast(fix.SolidFromShell(shell));
    fix.delete();
  } catch (e) { shape = null; }
  if (!shape || !(Math.abs(safeVolume(shape)) > 1e-9)) {
    // not watertight: keep it as a surface (it shows and exports, but can't be cut)
    if (shape) shape.delete();
    shape = R.cast(shell);
  }
  T.solid = Date.now();
  if (safeVolume(shape) < 0) { const r = R.cast(shape.wrapped.Reversed()); shape.delete(); shape = r; }
  // merge the flat triangles of each face so the body has proper faces and edges
  // (skipped for dense, curved meshes where it is slow and merges little)
  // (with a small tolerance: STL corners are rounded to 7 digits, so the triangles of a flat
  // face are flat only to about a millionth of the model's size)
  if (merge && nf <= 20000) {
    const bb = bboxOf(shape), diag = Math.hypot(...bb.size) || 1;
    const u = unifiedTol(shape, Math.max(1e-6, diag * 2e-6), 2e-4);
    if (u) { shape.delete(); shape = u; }
    // jumpstart-3d: mesh import fix. The merge above leaves the corners of a merged face at 1e-7 while the face is flat only to
    // ~1e-5 mm, so on a lid with flat areas 18 % of the faces were invalid and a join with faces exactly flush came out open
    // (137 open edges). ShapeFix_Solid raises the tolerances to fit, so the solid is valid for booleans.
    // The repaired solid replaces the merged one only when its volume is the same.
    if (shape.wrapped.ShapeType() === OC.TopAbs_ShapeEnum.TopAbs_SOLID) {
      const before = safeVolume(shape), fixed = fixSolid(shape.clone()), after = safeVolume(fixed);
      if (Math.abs(after - before) <= Math.abs(before) * 1e-6) { shape.delete(); shape = fixed; } else fixed.delete();
    }
  }
  T.unify = Date.now();
  if (typeof process !== "undefined" && process.env && process.env.MESH_T) console.log("mesh build ms: faces", T.faces - T.t0, "solid", T.solid - T.faces, "unify", T.unify - T.solid);
  return shape;
}
// jumpstart-3d: all the solids of a STEP file fused in ONE boolean (the first as the argument, the others as tools), then merged once with the
// round-face-safe simplifiedResult. Fusing them one after another took 45 s for 200 parts (every step runs against everything fused so far);
// this takes under a second and gives the same shape. A fuse the engine reports errors for falls back to the JumpStart original's one-after-another loop.
function fuseSolids(solids) {
  const args = new OC.NCollection_List_TopoDS_Shape(), tools = new OC.NCollection_List_TopoDS_Shape();
  const builder = new OC.BRepAlgoAPI_Fuse();
  try {
    args.Append(solids[0].wrapped);
    for (const x of solids.slice(1)) tools.Append(x.wrapped);
    builder.SetArguments(args);
    builder.SetTools(tools);
    builder.Build();
    if (!builder.HasErrors()) {
      const fused = R.cast(simplifiedResult(builder));
      solids.forEach((x) => x.delete());
      return fused;
    }
  } catch (e) { // jumpstart-3d: a crashed or out-of-memory engine cannot be trusted for the loop either (as operations.ts rebuild() does)
    if (e instanceof WebAssembly.RuntimeError || e instanceof RangeError) throw e;
    /* the loop below builds it, or reports the same trouble */ }
  finally { builder.delete(); args.delete(); tools.delete(); }
  let acc = solids[0]; for (const x of solids.slice(1)) { const f = acc.fuse(x); acc.delete(); x.delete(); acc = f; }
  return acc;
}
// jumpstart-3d: STEP parts (#173). How many solids each STEP file holds (asset id -> count, before any fuse): buildBodies puts it on the mesh of a plain
// import, so the Import code knows to split a file with several parts into one body per part. Both this and stepPartOrder live as long as the worker (clearCache() does not clear them).
const stepSolids = new Map();
const stepPartOrder = new Map(); // asset id + ":" + k -> the permutation (sorted index -> explorer index) of that file's solids
function buildStepAsset(node, probeKey) {
  const bytes = assetBytes(node);
  // jumpstart-3d: the reader owns validation and healing; extraction order stays here.
  let shape = readStepShape(OC, R, bytes);
  // one solid when the file has several
  const solids = [];
  const ex = new OC.TopExp_Explorer(shape.wrapped, OC.TopAbs_ShapeEnum.TopAbs_SOLID, OC.TopAbs_ShapeEnum.TopAbs_SHAPE);
  // jumpstart-3d: release exploration temporaries even when extraction fails.
  try {
    for (; ex.More(); ex.Next()) { const current = ex.Current(); try { solids.push(R.cast(OC.TopoDS.Solid(current))); } finally { current.delete(); } }
  } finally { ex.delete(); }
  stepSolids.set(probeKey ?? node.asset, solids.length); // jumpstart-3d: STEP parts (#173)
  if (solids.length === 1) { shape.delete(); shape = solids[0]; }
  else if (solids.length > 1 && (node.parts || node.firstPart)) {
    shape.delete();
    shape = R.makeCompound(solids); // STEP parts (#173): the solids stay apart in a compound
    solids.forEach(solid => solid.delete());
  }
  else if (solids.length > 1) { shape.delete(); shape = fuseSolids(solids); } // jumpstart-3d: was the one-after-another fuse loop, now the fallback in fuseSolids
  if ((node.k || 1) !== 1) shape = scaleShape(shape, [node.k, node.k, node.k], [0, 0, 0]);
  // Insert orders the scaled, centered assembly. Replace then places the chosen solid at its own anchor.
  if (node.firstPart && solids.length > 1) shape = importPart(placeImported(shape, {}), { piece: 0, count: solids.length }, node, probeKey);
  return shape;
}
// imported models sit centered on the origin, resting on the workplane
function placeImported(shape, node) {
  if (node.keepPos) return shape;
  const [dx, dy, dz] = bottomCentreOffset(bboxOf(shape), node.bottom); // jumpstart-3d: Replace keeps the old bottom-centre in local coordinates
  if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 1e-9) return shape;
  const out = shape.translate(dx, dy, dz);
  return out;
}
function evalBase(node, probeKey) {
  switch (node.t) {
    case "prim": return buildPrim(node.kind, node.p || {});
    case "mesh": return placeImported(buildMeshAsset(node), node);
    case "step": return placeImported(buildStepAsset(node, probeKey), node);
    case "extrude": return buildExtrude(node);
    case "revolve": return buildRevolve(node);
    case "sweep": return buildSweep(node);
    case "pipe": return buildPipe(node);
    case "puzzle": return puzzlePiece(node);
    case "storage": return storagePiece(node);
    case "embossed": return buildEmbossed(node);
    case "coil": return buildCoil(node);
    case "group": return buildGroup(node);
    case "loft": return buildLoft(node);
    case "mirror": return buildMirror(node);
    case "placed": return transformShape(evalNode(node.src), node.srcM); // another body, where it sits
    default: throw new Error("Unknown node type " + node.t);
  }
}

let EVAL_DEPTH = 0, NO_SKIP = false;
export function setStrictSteps(on) { NO_SKIP = !!on; }
function stepName(m) {
  const T = { fillet: "A fillet", chamfer: "A chamfer", hole: "A hole", shell: "A shell", offset: "An offset face", smartremove: "A Smart Remove", thread: "A thread", emboss: "Emboss text", facepat: "A pattern on a face", wrap: "A wrapped drawing", bend: "A bend", route: "A route", sketchsplit: "A split", piece: "A separated piece", halfspace: "A split", splitface: "A face split", scale: "A scale" };
  if (m.t === "bool") return "A" + ({ cut: " cut", intersect: "n intersect", join: " join" }[m.op] || " join") + " (" + ((m.tool && m.tool.t) || "shape") + ")";
  return T[m.t] || "A step";
}
// a step that couldn't be made: the timeline marks it, and the body's message says why. (jumpstart-3d: its own function, shared with runMods)
function noteSkipped(m, e) {
  note("ℹskip:" + (m.id || ""));
  let why = friendly(e);
  if (/undefined|null|reading|is not a function|TypeError|RangeError/.test(why)) why = m.t === "fillet" || m.t === "chamfer" ? "the edges it was on have moved or are gone" : m.t === "hole" || m.t === "shell" || m.t === "offset" || m.t === "smartremove" || m.t === "facepat" || m.t === "wrap" || m.t === "thread" ? "the face it was on has moved or is gone" : "";
  note(`${stepName(m)} couldn't be made after an earlier change, so it is skipped for now${why ? " (" + why.replace(/\.$/, "") + ")" : ""}. It is marked with ! in the timeline: double-click it to fix it, or delete it.`);
}
export function evalNode(node, probeKey) {
  EVAL_DEPTH++;
  try { return evalNodeIn(node, probeKey); } finally { EVAL_DEPTH--; }
}
function evalNodeIn(node, probeKey) {
  // jumpstart-3d: converting a full-detail mesh requires an explicit CAD copy.
  if (fullMeshAssets(node).size) throw new Error("Full-detail mesh requires a CAD copy for this tool.");
  { const viaManifold = meshBrep(node); if (viaManifold) return viaManifold; } // jumpstart-3d: a join or cut with an imported mesh was done by Manifold; this is its B-rep (STEP export, a fillet or shell on top, Code CAD)
  const key = probeKey ?? (stableKey(node) + qualityKey(node)); // jumpstart-3d: a node with a Manifold result in it depends on the mesh detail

  const hit = cacheGet(key);
  if (hit) { const n = cacheNotes.get(key); if (n) n.forEach(note); return hit; }
  const outer = NOTES;
  NOTES = [];
  let shape;
  try {
  const mods = node.mods || [];
  const last = mods[mods.length - 1];
  const exact = last && last.t === "scale" && !isUniform(last.k) ? scaleNode({ ...node, mods: mods.slice(0, -1) }, last.k, last.o) : null;
  if (exact) {
    try { shape = evalNode(exact); }
    catch (e) { shape = scaleShape(evalNode({ ...node, mods: mods.slice(0, -1) }), last.k, last.o); }
  } else if (mods.length) {
    // a run of plain cuts at the end (a pattern of cuts, say) with nothing of it built yet:
    // one boolean with every tool (OpenCascade works out the intersections together), much
    // quicker than one cut after another on a complicated body
    let k = mods.length;
    while (k > 0 && mods[k - 1].t === "bool" && mods[k - 1].op === "cut" && mods[k - 1].tool) k--;
    const run = mods.length - k;
    const prefixNode = { ...node, mods: mods.slice(0, -1) };
    if (run >= 2 && !cache.has(stableKey(prefixNode) + qualityKey(prefixNode))) { // jumpstart-3d: our cache keys carry the mesh detail too
      const before = evalNode({ ...node, mods: mods.slice(0, k) });
      const featRun = featClock && mods.slice(k).every((m) => featClock.mods.has(m)), featStart = featRun && performance.now(); // jumpstart-3d: perf panel
      let out = cutMany(before, mods.slice(k));
      // jumpstart-3d: a step that drops its crumbs (isNew) drops them right after its own cut, so a run that leaves a piece small enough to be one (dropCrumbs:
      // under a hundredth of the body) is made cut by cut: the same solid as when the first cuts were built before
      if (out && mods.slice(k).some(isNew)) {
        const small = CRUMB_SHARE * safeVolume(before), l = solidsOf(out), risky = l.some((x) => Math.abs(safeVolume(x)) < small);
        l.forEach((x) => x.delete());
        if (risky) { out.delete(); out = null; }
      }
      if (out) { before.delete(); shape = solidsOnly(out); }
      else shape = runMods(before, mods.slice(k), node);
      if (featRun) { const ms = (performance.now() - featStart) / run; for (const m of mods.slice(k)) featClock.out.push({ id: m.id, t: m.t, ms, shared: true }); } // jumpstart-3d: perf panel
    } else {
      // evaluate prefix (node without last mod) so editing the last feature is cheap
      const prefix = { ...node, mods: mods.slice(0, -1) };
      shape = evalNode(prefix);
      const m = mods[mods.length - 1];
      const featStart = featClock && featClock.mods.has(last) && performance.now(); // jumpstart-3d: perf panel
      let applied = true; // jumpstart-3d: merge only record a fill report when the step succeeds
      if (EVAL_DEPTH > 1 && !NO_SKIP) {
        // a step in the middle of the timeline that can't be made (an edit earlier on moved the
        // edge a fillet was on, say) doesn't take the whole body with it: it is skipped, the steps
        // after it still run, and the timeline marks it so it can be fixed (like Fusion 360)
        const keep = shape.clone();
        try { shape = solidsOnly(applyMod(shape, m, node)); keep.delete(); }
        catch (e) {
          shape = keep;
          applied = false; // jumpstart-3d: merge skipped steps have no fill report
          noteSkipped(m, e);
        }
      } else shape = solidsOnly(applyMod(shape, m, node));
      if (featStart) featClock.out.push({ id: last.id, t: last.t, ms: performance.now() - featStart }); // jumpstart-3d: perf panel
      // jumpstart-3d: fill openings
      if (applied && last.t === "fillopen") rememberFillReport(key, lastFillReport); // key = fillKey(node)
    }
  } else {
    const featBase = featClock && Object.keys(node).length === Object.keys(featClock.base).length && Object.keys(node).every((k) => k === "mods" || node[k] === featClock.base[k]), featStart = featBase && performance.now(); // jumpstart-3d: perf panel
    shape = solidsOnly(evalBase(node, probeKey));
    if (featBase) featClock.out.push({ t: "base", ms: performance.now() - featStart }); // jumpstart-3d: perf panel
  }
  } finally {
    const mine = NOTES;
    NOTES = outer;
    if (mine.length) { mine.forEach(note); if (shape) cacheNotes.set(key, mine); }
  }
  cachePut(key, shape);
  return shape;
}

// the cuts one after another (when they can't all be done in one go)
// jumpstart-3d: node: the body the run ends, and a cut that can't be made is skipped and marked like any other step, unless it is the last one
function runMods(shape, list, node) {
  list.forEach((m, i) => {
    if (NO_SKIP || (i === list.length - 1 && EVAL_DEPTH <= 1)) { shape = solidsOnly(applyMod(shape, m, node)); return; }
    const keep = shape.clone();
    try { shape = solidsOnly(applyMod(shape, m, node)); keep.delete(); }
    catch (e) { shape = keep; noteSkipped(m, e); }
  });
  return shape;
}
// cut several tools out of a shape in one boolean; null when that doesn't work
function cutMany(shape, list) {
  const tools = [];
  try {
    for (const m of list) tools.push(transformShape(evalNode(m.tool), m.m));
    const v0 = safeVolume(shape);
    const args = new OC.NCollection_List_TopoDS_Shape(), tl = new OC.NCollection_List_TopoDS_Shape();
    args.Append(shape.wrapped);
    for (const t of tools) tl.Append(t.wrapped);
    const op = new OC.BRepAlgoAPI_Cut();
    let out = null;
    try {
      op.SetArguments(args); op.SetTools(tl); op.SetRunParallel(false);
      try { op.SetUseOBB(true); } catch (e) {}
      const pr = new OC.Message_ProgressRange();
      op.Build(pr); pr.delete();
      if (op.IsDone() && !op.HasErrors()) {
        out = R.cast(op.Shape());
        const v = safeVolume(out);
        if (!(v > 1e-9) || !(v <= v0 + 1e-6)) { out.delete(); out = null; }
      }
    } finally { op.delete(); args.delete(); tl.delete(); }
    return out;
  } catch (e) {
    return null;
  } finally {
    for (const t of tools) try { t.delete(); } catch (e) {}
  }
}

function buildGroup(node) {
  const kids = node.children || [];
  if (!kids.length) throw new Error("Empty group");
  const solids = [], holes = [];
  for (const k of kids) {
    const s = transformShape(evalNode(k.node), k.m);
    (k.hole ? holes : solids).push(s);
  }
  let base;
  // many small touching pieces (stained-glass leading): kept as one compound, not fused (fast)
  if (node.op === "compound" && !holes.length) { const c = compoundOf(solids); for (const x of solids) x.delete(); return c; }
  if (node.op === "intersect") {
    if (solids.length < 2) throw new Error("Intersect needs at least two solid bodies");
    base = solids[0];
    for (let i = 1; i < solids.length; i++) { const n = base.intersect(solids[i]); base.delete(); solids[i].delete(); base = n; }
  } else if (solids.length) {
    base = fuseMany(solids);
  } else {
    // a group made only of holes stays a hole
    base = holes.shift();
    for (const h of holes.splice(0)) { const n = base.fuse(h); base.delete(); h.delete(); base = n; }
  }
  for (const h of holes) { const n = base.cut(h); base.delete(); h.delete(); base = n; }
  // made to print in one piece (Trophy Maker): pieces that don't touch the rest (or only touch at
  // a point or along a line, which prints as two pieces) get a small round bridge to it
  if (node.connect) base = connectPieces(base);
  return base;
}
// raised words on another body's surface, as a body of their own (Trophy Maker's words: their
// own colour, following the base's front whether it's flat, round or sloped)
function buildEmbossed(node) {
  const base = evalNode(node.src);
  try {
    const tools = (node.items || []).flatMap((m) => embossTool({ kind: "other", mode: "emboss", ...m, g: 90 }, base)); // jumpstart-3d: flatMap, letters on a cylinder come as separate tools
    if (!tools.length) throw new Error("No words");
    if (tools.length === 1) return tools[0];
    const f = fuseAllTools(tools[0], tools.slice(1));
    tools.forEach((x) => x.delete());
    if (!f) throw new Error("The words couldn't be joined");
    return f;
  } finally { base.delete(); }
}
function connectPieces(shape) {
  let list = solidsOf(shape);
  if (list.length <= 1) { list.forEach((x) => x.delete()); return shape; }
  // jumpstart-3d: each round measures every loose piece, so a group of thousands would run for hours (a trophy part has a dozen)
  if (list.length > 64) { list.forEach((x) => x.delete()); note("This group has too many separate pieces to join into one."); return shape; }
  const bb = bboxOf(shape), size = Math.max(bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]);
  const rb = Math.max(1, Math.min(2.5, size * 0.03));
  list = list.map((x) => ({ x, v: safeVolume(x) })).sort((a, b) => b.v - a.v);
  let main = list.shift().x;
  // tiny crumbs (less than a hundredth of a cubic mm) are dropped
  let rest = list.filter((q) => { if (q.v < 0.01) { q.x.delete(); return false; } return true; }).map((q) => q.x);
  let guard = 0;
  const apart = []; // jumpstart-3d: pieces that couldn't be joined
  while (rest.length && guard++ < 200) {
    // the nearest piece to what's joined so far, and where
    let best = null;
    for (let i = 0; i < rest.length; i++) {
      const ds = new OC.BRepExtrema_DistShapeShape(); ds.LoadS1(rest[i].wrapped); ds.LoadS2(main.wrapped);
      const pr = new OC.Message_ProgressRange();
      try {
        if (ds.Perform(pr) && ds.IsDone() && ds.NbSolution() > 0) {
          const d = ds.Value();
          if (!best || d < best.d) { const A = ds.PointOnShape1(1), B = ds.PointOnShape2(1); best = { i, d, a: [A.X(), A.Y(), A.Z()], b: [B.X(), B.Y(), B.Z()] }; A.delete && A.delete(); B.delete && B.delete(); }
        }
      } catch (e) {} finally { pr.delete(); ds.delete(); }
    }
    if (!best) break;
    const piece = rest.splice(best.i, 1)[0];
    let tool;
    const dir = Vec.sub(best.b, best.a), L = Math.hypot(...dir);
    if (L < 0.05) tool = R.makeSphere(rb).translate(...best.a); // touching at a point: a small blob
    else {
      const u = dir.map((q) => q / L);
      tool = R.makeCylinder(rb, L + 2 * rb, Vec.sub(best.a, u.map((q) => q * rb)), u);
    }
    let f = fuseAllTools(main, [piece, tool]);
    // jumpstart-3d: the pieces don't overlap, so a join that holds less than both is a wrong one (the atom topper's crossing rings came out as an
    // 88 mm3 crumb of 2800, the planet lost its ring): then the bridge is joined to one piece first, and the two after that
    const lo = (safeVolume(main) + safeVolume(piece)) * 0.999, hi = (lo / 0.999 + safeVolume(tool)) * 1.001;
    const right = (x) => { if (!x) return null; const v = safeVolume(x); if (v >= lo && v <= hi) return x; x.delete(); return null; };
    f = right(f);
    for (const [a, b] of f ? [] : [[piece, main], [main, piece]]) {
      let half = null;
      try { half = a.fuse(tool); f = right(half.fuse(b)); } catch (e) { f = null; }
      if (half) half.delete();
      if (f) break;
    }
    tool.delete();
    if (!f) { apart.push(piece); continue; } // jumpstart-3d: the piece is kept, unbridged
    piece.delete();
    main.delete();
    main = cleanSolid(f);
    // the joint may have joined other pieces too
    const now = solidsOf(main);
    if (now.length > 1) { now.sort((a, b) => safeVolume(b) - safeVolume(a)); const keep = now.shift(); rest.push(...now); main.delete(); main = keep; } else now.forEach((x) => x.delete());
  }
  // jumpstart-3d: pieces that couldn't be bridged stay in the body (the JumpStart original dropped them without a word)
  rest.push(...apart);
  if (rest.length) { const all = compoundOf([main, ...rest]); main.delete(); main = all; }
  rest.forEach((x) => x.delete());
  shape.delete();
  return main;
}

// the solids of a shape (a compound's pieces, or the shape itself)
function solidsOf(shape) {
  const T = OC.TopAbs_ShapeEnum, out = [];
  const ex = new OC.TopExp_Explorer(shape.wrapped, T.TopAbs_SOLID, T.TopAbs_SHAPE);
  for (; ex.More(); ex.Next()) out.push(R.cast(OC.TopoDS.Solid(ex.Current())));
  ex.delete();
  return out.length ? out : [shape.clone()];
}
// Booleans sometimes leave flat, zero-thickness "solids" behind (a sweep that slices a body
// without removing anything, faces that line up exactly). They show as stray see-through sheets
// and make an exported STL / 3MF non-manifold with open edges, so they are dropped. Returns null
// when there is nothing to drop.
function dropSheets(shape) {
  try {
    const T = OC.TopAbs_ShapeEnum;
    const ex = new OC.TopExp_Explorer(shape.wrapped, T.TopAbs_SOLID, T.TopAbs_SHAPE);
    const parts = [];
    for (; ex.More(); ex.Next()) parts.push(R.cast(OC.TopoDS.Solid(ex.Current())));
    ex.delete();
    if (parts.length < 2) { parts.forEach((x) => x.delete()); return null; }
    const vols = parts.map((x) => Math.abs(safeVolume(x)) || 0), vmax = Math.max(...vols);
    const keep = parts.filter((x, i) => vols[i] > Math.max(1e-4, vmax * 1e-7));
    if (!keep.length || keep.length === parts.length) { parts.forEach((x) => x.delete()); return null; }
    const out = keep.length === 1 ? keep[0].clone() : compoundOf(keep);
    parts.forEach((x) => x.delete());
    return out;
  } catch (e) { return null; }
}
// the surface area of a shape
function areaOf(x) { const pr = new OC.GProp_GProps(); try { OC.BRepGProp.SurfaceProperties(x.wrapped, pr, false, false); return pr.Mass(); } finally { pr.delete(); } }
// Crumbs: the tiny slivers a cut can leave behind where its walls nearly line up with a face or
// an earlier cut (a curve traced twice, a little apart). They are far smaller than the body and
// too thin to print, and are dropped. Returns null if none.
// jumpstart-3d: only pieces under 0.1 mm thick on average (less on a tiny body) go. The JumpStart original's limits (0.25 mm, or
// under a millionth of the body's volume) also took a 0.2 mm one-layer label, a 0.4 mm pin and a 3 mm cube cut from a big plate.
const CRUMB_THICKNESS = 0.1; // mm
const CRUMB_SHARE = 0.01; // jumpstart-3d: of the biggest piece: a piece this big is never a crumb
// before: the shape that was cut; a solid that was already in it, and that the cut left alone, is never a crumb
function dropCrumbs(shape, before) {
  try {
    const parts = solidsOf(shape);
    if (parts.length < 2) { parts.forEach((x) => x.delete()); return null; }
    const vols = parts.map((x) => Math.abs(safeVolume(x)) || 0), vmax = Math.max(...vols);
    const limit = Math.min(CRUMB_THICKNESS, Math.cbrt(vmax) * 0.02); // jumpstart-3d
    const crumb = parts.map((x, i) => {
      const v = vols[i];
      if (v >= vmax * CRUMB_SHARE) return false;
      let a = 0;
      try { a = areaOf(x); } catch (e) { return false; }
      // average thickness of a thin plate: 2 V / A
      return a > 0 && (2 * v) / a < limit; // jumpstart-3d: limit
    });
    if (before && crumb.some(Boolean)) { // jumpstart-3d
      const had = solidsOf(before), sig = (x) => [Math.abs(safeVolume(x)) || 0, ...centerOfMass(x)], old = had.length > 1 ? had.map(sig) : [];
      had.forEach((x) => x.delete());
      parts.forEach((x, i) => { if (crumb[i] && old.length) { const s = sig(x); if (old.some((o) => Math.abs(o[0] - s[0]) <= 1e-6 + 1e-6 * o[0] && [1, 2, 3].every((k) => Math.abs(o[k] - s[k]) < 1e-4))) crumb[i] = false; } });
    }
    if (!crumb.some(Boolean)) { parts.forEach((x) => x.delete()); return null; }
    const keep = parts.filter((_, i) => !crumb[i]);
    const out = keep.length === 1 ? keep[0].clone() : compoundOf(keep);
    parts.forEach((x) => x.delete());
    return out;
  } catch (e) { return null; }
}
function compoundOf(shapes) {
  const b = new OC.TopoDS_Builder(), c = new OC.TopoDS_Compound();
  b.MakeCompound(c);
  for (const x of shapes) for (const so of solidsOf(x)) b.Add(c, so.wrapped);
  b.delete();
  return R.cast(c);
}
// Fuse solids into one. One fuse with all of them is much faster and more reliable than adding
// them one at a time (64 overlapping swept ribs: 40 s and right, instead of minutes and empty).
// A result that lost material is refused: then one at a time, each step checked, and a piece
// that won't fuse is kept as its own solid rather than lost.
function fuseMany(solids) {
  if (solids.length === 1) return solids[0];
  const vols = solids.map((x) => Math.abs(safeVolume(x)) || 0);
  const vmax = Math.max(...vols), vsum = vols.reduce((a, b) => a + b, 0);
  const trust = vols.every((v) => v > 1e-9); // (a volume that can't be measured can't be checked)
  const ok = (r, lo, hi) => { if (!r) return false; if (!trust) return true; const v = Math.abs(safeVolume(r)); return v >= lo * 0.999 - 1e-6 && v <= hi * 1.001 + 1e-6; };
  if (solids.length > 2) {
    const r = fuseAllTools(solids[0], solids.slice(1));
    if (ok(r, vmax, vsum)) { for (const x of solids) x.delete(); return r; }
    if (r) r.delete();
  }
  let base = solids[0], vb = vols[0];
  const loose = [];
  for (let i = 1; i < solids.length; i++) {
    let n = null;
    try { n = base.fuse(solids[i]); } catch (e) { n = null; }
    if (ok(n, Math.max(vb, vols[i]), vb + vols[i])) { base.delete(); solids[i].delete(); base = n; vb = Math.abs(safeVolume(n)); }
    else { if (n) n.delete(); loose.push(solids[i]); }
  }
  if (!loose.length) return base;
  const c = compoundOf([base, ...loose]);
  base.delete(); for (const x of loose) x.delete();
  return c;
}

// ---------------------------------------------------------------- meshing
// jumpstart-3d: the mesher fans a pointed cone's tip with slivers: three corners on one line (a ruling of the cone).
// Exports drop such zero-area facets, which left a slit at the tip (12 open edges in a 20 mm cone's STL). Each sliver
// (a, b, m), m inside a-b, is swapped with the triangle (b, a, x) across a-b for (a, x, m) and (x, b, m): same surface,
// no sliver, every edge still shared. Only within one face, so the face groups keep their ranges.
// Export meshes run this too (millions of triangles), so a quick scan finds the slivers first and only faces that have
// some are indexed; only those triangles and the ones a swap changed are looked at again (same swaps, same order).
function flipSlivers(m) {
  const V = m.vertices, T = m.triangles, NV = V.length / 3;
  let pa = 0, pb = 0; // where off() puts its answer: distance of p from line a-b, and where along a-b it falls (0..1)
  const off = (a, b, p) => {
    const ax = V[3 * a], ay = V[3 * a + 1], az = V[3 * a + 2];
    const bx = V[3 * b] - ax, by = V[3 * b + 1] - ay, bz = V[3 * b + 2] - az, px = V[3 * p] - ax, py = V[3 * p + 1] - ay, pz = V[3 * p + 2] - az;
    const L2 = bx * bx + by * by + bz * bz;
    if (!L2) { pa = 0; pb = -1; return; }
    const cx = by * pz - bz * py, cy = bz * px - bx * pz, cz = bx * py - by * px;
    pa = Math.sqrt(cx * cx + cy * cy + cz * cz) / Math.sqrt(L2); pb = (bx * px + by * py + bz * pz) / L2;
  };
  const sliverAt = (t, j) => { off(T[t + j], T[t + (j + 1) % 3], T[t + (j + 2) % 3]); return !(pa > 1e-5) && pb > 0 && pb < 1; };
  const isSliver = (t) => sliverAt(t, 0) || sliverAt(t, 1) || sliverAt(t, 2);
  for (const g of m.faceGroups) {
    const end = g.start + g.count, todo = [];
    for (let t = g.start; t < end; t += 3) if (isSliver(t)) todo.push(t);
    if (!todo.length) continue;
    const edge = new Map(), key = (u, v) => u * NV + v;
    const index = (t, add) => { for (let j = 0; j < 3; j++) { const k = key(T[t + j], T[t + (j + 1) % 3]); if (add) edge.set(k, t); else edge.delete(k); } };
    for (let t = g.start; t < end; t += 3) index(t, true);
    let at = 0; // a changed triangle may be a sliver now: it joins the list, in order (looked at later in this pass if after this one)
    const recheck = (t) => { let i = 0; while (i < todo.length && todo[i] < t) i++; if (todo[i] !== t) { todo.splice(i, 0, t); if (i <= at) at++; } };
    for (let again = true, pass = 0; again && pass < 100; pass++) {
      again = false;
      for (at = 0; at < todo.length; at++) for (let j = 0, t = todo[at]; j < 3; j++) {
        const a = T[t + j], b = T[t + (j + 1) % 3], mid = T[t + (j + 2) % 3];
        if (!sliverAt(t, j)) continue;
        const n = edge.get(key(b, a));
        if (n === undefined || n === t) continue;
        const x = [T[n], T[n + 1], T[n + 2]].find((v) => v !== a && v !== b);
        if (x === undefined || x === mid) continue;
        off(a, b, x); if (pa <= 1e-5) continue;
        index(t, false); index(n, false);
        T[t] = a; T[t + 1] = x; T[t + 2] = mid; T[n] = x; T[n + 1] = b; T[n + 2] = mid;
        index(t, true); index(n, true);
        recheck(n);
        again = true; break;
      }
    }
  }
}
// The mesher sometimes triangulates a round face wrongly (seen on a cylinder band left by an
// offset or a boolean): long triangles cut straight across the part and show up as stray flat
// "planes" that can't be selected away. Each round face's triangles are checked against the true
// surface; a face that fails is repaired (ShapeFix_Face), meshed again on its own and swapped in.
function surfaceDeviation(f) {
  const ad = new OC.BRepAdaptor_Surface(f.wrapped, true);
  // jumpstart-3d: free the engine objects this makes (the surface kinds, their placement, point and direction); upstream left them for the garbage collector
  const own = [ad], keep = (x) => { own.push(x); return x; };
  try {
    const t = f.geomType;
    const V = (p) => { keep(p); return [p.X(), p.Y(), p.Z()]; };
    if (t === "CYLINDRE") {
      const cy = keep(ad.Cylinder()), pos = keep(cy.Position()), o = V(pos.Location()), a = V(pos.Direction()), r = cy.Radius();
      return { r, dev: (p) => { const v = [p[0] - o[0], p[1] - o[1], p[2] - o[2]], d = v[0] * a[0] + v[1] * a[1] + v[2] * a[2]; return Math.abs(Math.hypot(v[0] - d * a[0], v[1] - d * a[1], v[2] - d * a[2]) - r); } };
    }
    if (t === "SPHERE") {
      const sp = keep(ad.Sphere()), pos = keep(sp.Position()), o = V(pos.Location()), r = sp.Radius();
      return { r, dev: (p) => Math.abs(Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]) - r) };
    }
    if (t === "TORUS") {
      const to = keep(ad.Torus()), pos = keep(to.Position()), o = V(pos.Location()), a = V(pos.Direction()), R1 = to.MajorRadius(), r = to.MinorRadius();
      return { r, dev: (p) => { const v = [p[0] - o[0], p[1] - o[1], p[2] - o[2]], d = v[0] * a[0] + v[1] * a[1] + v[2] * a[2]; const q = Math.hypot(v[0] - d * a[0], v[1] - d * a[1], v[2] - d * a[2]); return Math.abs(Math.hypot(q - R1, d) - r); } };
    }
    return null;
  } finally { for (const x of own) { try { x.delete(); } catch (err) {} } }
}
function badFaceTris(T, P, start, count, sd, tol) {
  const lim = Math.max(0.5, 3 * tol, sd.r * 0.05);
  let bad = 0;
  for (let i = start; i < start + count; i += 3) {
    const a = T[i] * 3, b = T[i + 1] * 3, c = T[i + 2] * 3;
    if (sd.dev([(P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3]) > lim) bad++;
  }
  return bad;
}
function repairFaceMeshes(shape, m, tol, ang) {
  const faces = shape.faces;
  try {
    if (faces.length !== m.faceGroups.length || faces.length > 3000) return 0;
    const fixes = new Map();
    faces.forEach((f, fi) => {
      const t = f.geomType;
      if (t !== "CYLINDRE" && t !== "SPHERE" && t !== "TORUS") return;
      const g = m.faceGroups[fi];
      let sd = null;
      try { sd = surfaceDeviation(f); } catch (err) { return; }
      if (!sd || !badFaceTris(m.triangles, m.vertices, g.start, g.count, sd, tol)) return;
      if (typeof process !== "undefined" && process.env && process.env.MESH_T) console.log("bad face mesh", fi, t, sd.r);
      // repair this face and mesh it by itself
      let nf = null;
      try {
        const fx = new OC.ShapeFix_Face();
        try { // jumpstart-3d: fx is freed even when Perform throws
          fx.Init_1 ? fx.Init_1(f.wrapped) : fx.Init(f.wrapped);
          fx.Perform();
          nf = R.cast(fx.Face());
        } finally { fx.delete(); }
        const fm = nf.mesh({ tolerance: tol, angularTolerance: ang });
        if (fm.triangles.length && !badFaceTris(fm.triangles, fm.vertices, 0, fm.triangles.length, sd, tol)) fixes.set(fi, fm);
      } catch (err) {} finally { if (nf) nf.delete(); }
    });
    if (!fixes.size) return 0;
    const V = Array.from(m.vertices), N = Array.from(m.normals), Tn = [], groups = [];
    m.faceGroups.forEach((g, fi) => {
      const start = Tn.length, fm = fixes.get(fi);
      if (!fm) { for (let i = g.start; i < g.start + g.count; i++) Tn.push(m.triangles[i]); }
      else {
        // keep the face's outward side: compare with the surface normals the mesher gave
        let ox = 0, oy = 0, oz = 0;
        for (let i = g.start; i < g.start + g.count; i++) { const k = m.triangles[i] * 3; ox += m.normals[k]; oy += m.normals[k + 1]; oz += m.normals[k + 2]; }
        let nx = 0, ny = 0, nz = 0;
        for (let k = 0; k < fm.normals.length; k += 3) { nx += fm.normals[k]; ny += fm.normals[k + 1]; nz += fm.normals[k + 2]; }
        const flipN = ox * nx + oy * ny + oz * nz < 0 && Math.hypot(ox, oy, oz) > 1e-6;
        // triangle winding must agree with the normals
        const FT = fm.triangles, FP = fm.vertices, FN = fm.normals;
        let wind = 0;
        for (let i = 0; i < FT.length; i += 3) {
          const a = FT[i] * 3, b = FT[i + 1] * 3, c = FT[i + 2] * 3;
          const ux = FP[b] - FP[a], uy = FP[b + 1] - FP[a + 1], uz = FP[b + 2] - FP[a + 2], vx = FP[c] - FP[a], vy = FP[c + 1] - FP[a + 1], vz = FP[c + 2] - FP[a + 2];
          wind += (uy * vz - uz * vy) * FN[a] + (uz * vx - ux * vz) * FN[a + 1] + (ux * vy - uy * vx) * FN[a + 2];
        }
        const flipT = (wind < 0) !== flipN;
        const base = V.length / 3;
        for (let k = 0; k < FP.length; k++) { V.push(FP[k]); N.push(flipN ? -FN[k] : FN[k]); }
        for (let i = 0; i < FT.length; i += 3) {
          if (flipT) Tn.push(base + FT[i], base + FT[i + 2], base + FT[i + 1]);
          else Tn.push(base + FT[i], base + FT[i + 1], base + FT[i + 2]);
        }
      }
      groups.push({ ...g, start, count: Tn.length - start });
    });
    m.vertices = V; m.normals = N; m.triangles = Tn; m.faceGroups = groups;
    return fixes.size;
  } finally { faces.forEach((f) => f.delete()); }
}

// jumpstart-3d: options.soft (the JumpStart original 3.0.8.80): a body made of many small flat pieces meant to read as smooth (folded
// paper's bowed sheets): joins bent less than this many degrees are drawn without a line and shaded smooth
export function meshShape(shape, quality = 1, options = {}) {
  const soft = options.soft || 0; // jumpstart-3d
  const TT = [Date.now()], tick = () => TT.push(Date.now());
  const bb = bboxOf(shape);
  const diag = Math.hypot(...bb.size) || 1;
  const tol = Math.max(0.005, diag * 0.0006 / quality);
  // jumpstart-3d: only untouched dense STEP imports at Normal use the wider angle.
  let faces;
  const eligible = denseStep(options.node, Infinity, quality);
  let m, e, faceInfo;
  try {
    if (eligible) faces = shape.faces;
    const angle = eligible && faces.length > 400 ? 0.35 : 0.2 / quality;
    m = shape.mesh({ tolerance: tol, angularTolerance: angle });
    try { repairFaceMeshes(shape, m, tol, angle); } catch (err) {}
    flipSlivers(m); // jumpstart-3d: a pointed cone's mesh has flat slivers at its tip; the STL writer drops them and opened the mesh
    tick();
    e = shape.meshEdges({ tolerance: tol, angularTolerance: angle });
    tick();
    faces ||= shape.faces;
    // Dense bodies (imported meshes): flat faces get their center and normal from the
    // display triangles, which is exact for flat faces and far quicker than integrating.
    const fastFlat = faces.length > 400 && m.faceGroups.length === faces.length;
    const flatFromMesh = (g) => {
      let ax = 0, ay = 0, az = 0, cx = 0, cy = 0, cz = 0, A = 0;
      const T = m.triangles, P = m.vertices;
      for (let i = g.start; i < g.start + g.count; i += 3) {
        const a = T[i] * 3, b = T[i + 1] * 3, c = T[i + 2] * 3;
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
        const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const ar = Math.hypot(nx, ny, nz) / 2;
        ax += nx; ay += ny; az += nz; A += ar;
        cx += ar * (P[a] + P[b] + P[c]) / 3; cy += ar * (P[a + 1] + P[b + 1] + P[c + 1]) / 3; cz += ar * (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
      }
      const L = Math.hypot(ax, ay, az);
      if (!(A > 0) || !(L > 0)) return null;
      return { n: [ax / L, ay / L, az / L], c: [cx / A, cy / A, cz / A] };
    };
    faceInfo = faces.map((f, fi) => {
      const t = f.geomType;
      const info = { t };
      try {
        const quick = fastFlat && t === "PLANE" ? flatFromMesh(m.faceGroups[fi]) : null;
        if (quick) { info.n = quick.n; info.c = quick.c; }
        else if (t === "PLANE") {
          info.n = unitT(f.normalAt().toTuple());
          info.c = f.center.toTuple();
        } else {
          info.c = f.center.toTuple();
          if (t === "SPHERE") {
            const ad = new OC.BRepAdaptor_Surface(f.wrapped, true);
            // jumpstart-3d: free the surface, placement and point objects too (upstream left them for the garbage collector)
            const own = [];
            try { const sp = ad.Sphere(); own.push(sp); const ps = sp.Position(); own.push(ps); const L = ps.Location(); own.push(L); info.r = sp.Radius(); info.o = [L.X(), L.Y(), L.Z()]; } finally { for (const x of own) { try { x.delete(); } catch (err) {} } ad.delete(); }
          }
          if (t === "CYLINDRE") {
            // axis, radius and which side the material is on (for threads)
            const ad = new OC.BRepAdaptor_Surface(f.wrapped, true);
            const own = []; // jumpstart-3d: free the surface, placement, point and direction objects too
            try {
              const cy = ad.Cylinder(), pos = cy.Position();
              own.push(cy, pos);
              const P = (p) => { own.push(p); return [p.X(), p.Y(), p.Z()]; };
              const reversed = f.wrapped.Orientation() === OC.TopAbs_Orientation.TopAbs_REVERSED;
              info.r = cy.Radius(); info.ax = P(pos.Direction()); info.o = P(pos.Location());
              info.ext = (pos.Direct() ? 1 : -1) * (reversed ? -1 : 1) > 0;
            } finally { for (const x of own) { try { x.delete(); } catch (err) {} } ad.delete(); }
          }
        }
      } catch (err) {}
      return info;
    });
  } finally {
    faces?.forEach(f => f.delete());
  }
  tick();
  const edges = shape.edges;
  const edgeIndex = new Map(edges.map((ed, i) => [ed.hashCode, i]));
  const edgeInfo = edges.map((ed) => {
    const s = edgeSig(ed, bb);
    ed.delete();
    return s;
  });
  // which edges bound each face (so a face can be picked for a fillet)
  const faceEdges = [];
  for (const f of shape.faces) { const list = []; for (const ed of f.edges) { const i = edgeIndex.get(ed.hashCode); if (i !== undefined && !list.includes(i)) list.push(i); ed.delete(); } faceEdges.push(list); f.delete(); }
  // Dense bodies: hide the edges between nearly flush neighbours (the triangles of a
  // curved mesh surface), keeping the sharp ones, so it doesn't look like a wireframe.
  const groups = e.edgeGroups.map((g) => [g.start, g.count]);
  // seams: the edge where a round face (cylinder, cone, sphere, torus…) closes on itself. It is
  // not a real edge of the shape, so it isn't drawn (it showed as a stray line down a cylinder).
  for (const f of shape.faces) {
    const seen = new Map();
    for (const ed of f.edges) {
      const i = edgeIndex.get(ed.hashCode);
      let closed = false;
      try { closed = !!OC.BRep_Tool.IsClosed(ed.wrapped, f.wrapped); } catch (err) {}
      if (i !== undefined && closed) seen.set(i, 2);
      ed.delete();
    }
    f.delete();
    for (const [i, n] of seen) if (n > 1 && groups[i]) groups[i][1] = 0;
  }
  // smooth joins: where two faces meet without a crease (a round side made of several pieces, a
  // flat face split in two), there is no edge to see, so none is drawn
  if (faceEdges.length === faceInfo.length) {
    // (a body with very many edges, like a finely traced outline made of short straight pieces,
    // hides joins up to a gentler bend: its pieces meet at small angles that aren't real edges)
    // jumpstart-3d: a body made of flat pieces (an imported mesh, a bend) keeps the old limit of 400 edges, or its facets show as a wireframe
    const flatPieces = options.node && (options.node.t === "mesh" || (options.node.mods || []).some((x) => x.t === "bend"));
    const many = edgeInfo.length > (flatPieces ? 400 : 1500);
    let cosFlat = many ? Math.cos((25 * Math.PI) / 180) : 0.99985, cosMesh = many ? Math.cos((10 * Math.PI) / 180) : 0.9994;
    if (soft > 0) { cosFlat = Math.min(cosFlat, Math.cos((soft * Math.PI) / 180)); cosMesh = Math.min(cosMesh, Math.cos((soft * Math.PI) / 180)); }
    const owners = [];
    faceEdges.forEach((list, fi) => list.forEach((ei) => { (owners[ei] = owners[ei] || []).push(fi); }));
    const fl = shape.faces, el = shape.edges;
    try {
      for (let ei = 0; ei < el.length && ei < groups.length; ei++) {
        const o = owners[ei];
        if (!o || o.length !== 2 || !groups[ei][1]) continue;
        const A = faceInfo[o[0]], B = faceInfo[o[1]];
        let smooth = false;
        if (A.n && B.n) smooth = A.n[0] * B.n[0] + A.n[1] * B.n[1] + A.n[2] * B.n[2] > cosFlat;
        else {
          try {
            const n1 = A.n || Vec.norm(normalOnEdge(fl[o[0]], el[ei])), n2 = B.n || Vec.norm(normalOnEdge(fl[o[1]], el[ei])); // jumpstart-3d: was normalAt(el[ei].pointAt(0.5)); a flat face's normal is known (reading it is slow on a face with thousands of edges)
            smooth = n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] > cosMesh; // jumpstart-3d: normalOnEdge is exact and frees what it makes, so the JumpStart original 3.0.8.71's nearest mesh point (meshNormalNear) is not needed
          } catch (err) {}
        }
        if (smooth) groups[ei][1] = 0;
      }
    } finally { fl.forEach((f) => f.delete()); el.forEach((x) => x.delete()); }
  }
  tick();
  // smooth shading across soft joins: the normals of points in the same place, on faces bent
  // less than "soft" apart, are averaged
  if (soft > 0) {
    const P = m.vertices, N = m.normals, nv = P.length / 3, cs = Math.cos((soft * Math.PI) / 180);
    const q = 1e4, key = (i) => Math.round(P[3 * i] * q) + "," + Math.round(P[3 * i + 1] * q) + "," + Math.round(P[3 * i + 2] * q);
    const at = new Map();
    for (let i = 0; i < nv; i++) { const k = key(i); const l = at.get(k); if (l) l.push(i); else at.set(k, [i]); }
    const out = N.slice();
    for (const l of at.values()) {
      if (l.length < 2) continue;
      for (const i of l) {
        let x = 0, y = 0, z = 0;
        for (const j of l) { const d = N[3 * i] * N[3 * j] + N[3 * i + 1] * N[3 * j + 1] + N[3 * i + 2] * N[3 * j + 2]; if (d >= cs) { x += N[3 * j]; y += N[3 * j + 1]; z += N[3 * j + 2]; } }
        const L = Math.hypot(x, y, z) || 1;
        out[3 * i] = x / L; out[3 * i + 1] = y / L; out[3 * i + 2] = z / L;
      }
    }
    m.normals = out;
  }
  let volume = null;
  try { volume = R.measureVolume(shape); } catch (err) {}
  // jumpstart-3d: the quick integral can be far off on a free-form face with many spans (a slice shell read 7716 mm3 for 8724).
  // When it disagrees with the triangles by over 1%, the adaptive integral measures it again.
  {
    let mv = 0;
    const P = m.vertices, T = m.triangles;
    for (let i = 0; i < T.length; i += 3) { const a = T[i] * 3, b = T[i + 1] * 3, c = T[i + 2] * 3; mv += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]); }
    mv /= 6;
    if (volume != null && Math.abs(volume - mv) > 0.01 * Math.abs(mv)) {
      let props;
      try { props = new OC.GProp_GProps(); OC.BRepGProp.VolumeProperties(shape.wrapped, props, 1e-6, false, false); volume = props.Mass(); }
      catch (err) {} finally { if (props) props.delete(); }
    }
  }
  tick();
  if (typeof process !== "undefined" && process.env && process.env.MESH_T) console.log("meshShape ms:", TT.slice(1).map((t, i) => t - TT[i]).join(" "));
  return {
    vertices: new Float32Array(m.vertices),
    normals: new Float32Array(m.normals),
    triangles: new Uint32Array(m.triangles),
    faceGroups: m.faceGroups.map((g) => [g.start, g.count]),
    faceInfo,
    lines: new Float32Array(e.lines),
    edgeGroups: groups,
    edgeInfo,
    faceEdges,
    bbox: { min: bb.min, max: bb.max },
    volume,
  };
}

// jumpstart-3d: local coordinates keep the chosen piece stable when its body moves.
function solidPieces(shape) {
  const pieces = [];
  const ex = new OC.TopExp_Explorer(shape.wrapped, OC.TopAbs_ShapeEnum.TopAbs_SOLID, OC.TopAbs_ShapeEnum.TopAbs_SHAPE);
  try { for (; ex.More(); ex.Next()) pieces.push(R.cast(OC.TopoDS.Solid(ex.Current()))); }
  finally { ex.delete(); }
  const keys = new Map(pieces.map(p => [p, pieceKey(p)]));
  return pieces.sort((a, b) => compareKeys(keys.get(a), keys.get(b)));
}
function pieceKey(p) { // jumpstart-3d: STEP parts (#173). was inline in solidPieces
  const bb = bboxOf(p);
  // Quantize centres to 0.01 mm; bounds resolve centre ties.
  return [...[2, 1, 0].map(i => Math.round((bb.min[i] + bb.max[i]) / 2 / 0.01)), ...bb.min, ...bb.max];
}
function compareKeys(ka, kb) {
  for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
  return 0;
}
// jumpstart-3d: STEP parts (#173). The part a body of an imported STEP file keeps, in the same order as solidPieces. Sorting the pieces is slow (about 4 s for
// 200 filleted cylinders), and every part of the file asks for its own piece, so the order is worked out once per file and remembered (stepPartOrder);
// later calls only walk the compound.
function importPart(shape, mod, node, probeKey) {
  const pieces = [];
  let keep = null;
  try {
    const ex = new OC.TopExp_Explorer(shape.wrapped, OC.TopAbs_ShapeEnum.TopAbs_SOLID, OC.TopAbs_ShapeEnum.TopAbs_SHAPE);
    try {
      for (; ex.More(); ex.Next()) {
        // R.cast downcasts into a copy of its own, so the two raw handles are ours to free
        let current = null, solid = null;
        try { current = ex.Current(); solid = OC.TopoDS.Solid(current); pieces.push(R.cast(solid)); } finally { if (solid) solid.delete(); if (current) current.delete(); }
      }
    } finally { ex.delete(); }
    const key = (probeKey ?? node.asset) + ":" + (node.k || 1);
    let perm = stepPartOrder.get(key);
    if (!perm || perm.length !== pieces.length) {
      const keys = pieces.map(pieceKey);
      perm = pieces.map((_, i) => i).sort((a, b) => compareKeys(keys[a], keys[b]));
      stepPartOrder.set(key, perm);
    }
    if (perm.length !== mod.count || !Number.isInteger(mod.piece) || mod.piece < 0 || mod.piece >= perm.length) {
      throw new Error(`Part ${mod.piece + 1} of this imported STEP file is missing: the file now reads as ${perm.length} parts, not ${mod.count}. Import the file again.`);
    }
    keep = pieces[perm[mod.piece]];
    return keep;
  } finally {
    shape.delete();
    pieces.forEach(p => { if (p !== keep) p.delete(); });
  }
}

// A multicolor group (Beginner's ready-made objects, or Multicolor ticked): which part each face
// came from, so every face can show its part's own color. A point on each face (the middle of
// its biggest triangle) is matched to the part whose box holds it, and where boxes overlap, to
// the part whose surface is nearest. Faces of holes go to the solid they were cut into.
const FACE_KIDS_MAX = 32767; // jumpstart-3d: the largest child index an Int16Array holds; more children would wrap to wrong colours
function faceKidsOf(node, mesh) {
  const kids = node.children || [], parts = [];
  if (kids.length > FACE_KIDS_MAX) return undefined; // jumpstart-3d: too many parts for per-part colours: the group shows in its own colour
  // jumpstart-3d: Beginner resizes a group with trailing scale steps (each p' = k p + o, per axis), but the parts are matched as they
  // jumpstart-3d: are, unscaled: each face's point is mapped back through those steps (q = (q' - o) / k, last step first)
  const back = [], K = [1, 1, 1], mods = node.mods || []; // jumpstart-3d
  for (let i = mods.length - 1; i >= 0 && mods[i] && mods[i].t === "scale"; i--) { // jumpstart-3d
    const { k, o } = mods[i], ok = (a, z) => Array.isArray(a) && a.length === 3 && a.every((v) => Number.isFinite(v) && (!z || Math.abs(v) > 1e-12)); // jumpstart-3d
    if (!ok(k, true) || (o != null && !ok(o, false))) return undefined; // jumpstart-3d: a damaged step: no per-part colours
    back.push({ k, o: o || [0, 0, 0] }); for (let c = 0; c < 3; c++) K[c] *= k[c]; // jumpstart-3d
  }
  const unscale = (q) => { for (const s of back) for (let c = 0; c < 3; c++) q[c] = (q[c] - s.o[c]) / s.k[c]; return q; }; // jumpstart-3d
  try { // jumpstart-3d: the parts loop is inside the try, so the shapes already made are freed when a later child throws
    kids.forEach((k, i) => {
      if (k.hole) return;
      const part = { i, sh: transformShape(evalNode(k.node), k.m), bb: null }; // jumpstart-3d: kept in parts before bboxOf, so it is freed if that throws
      parts.push(part); // jumpstart-3d
      part.bb = bboxOf(part.sh); // jumpstart-3d
    });
    const P = mesh.vertices, T = mesh.triangles, bb = mesh.bbox; // jumpstart-3d: moved inside the try
    const tol = Math.max(0.01, Math.hypot(...[0, 1, 2].map((c) => (bb.max[c] - bb.min[c]) / Math.abs(K[c]))) * 1e-3); // jumpstart-3d: moved inside the try; the size unscaled, as the parts are
    const out = new Int16Array(mesh.faceGroups.length).fill(-1); // jumpstart-3d: moved inside the try
    mesh.faceGroups.forEach(([s0, c], f) => {
      let best = -1, ba = -1;
      for (let t = s0; t < s0 + c; t += 3) {
        const a = T[t] * 3, b = T[t + 1] * 3, d = T[t + 2] * 3;
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
        const ar = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
        if (ar > ba) { ba = ar; best = t; }
      }
      if (best < 0) return;
      const q = unscale([0, 1, 2].map((k) => (P[T[best] * 3 + k] + P[T[best + 1] * 3 + k] + P[T[best + 2] * 3 + k]) / 3)); // jumpstart-3d: unscale
      const cand = parts.filter((x) => [0, 1, 2].every((k) => q[k] >= x.bb.min[k] - tol && q[k] <= x.bb.max[k] + tol));
      if (cand.length === 1) { out[f] = cand[0].i; return; }
      if (!cand.length) return;
      const pnt = new OC.gp_Pnt(q[0], q[1], q[2]), mv = new OC.BRepBuilderAPI_MakeVertex(pnt), v = mv.Vertex();
      let bd = Infinity;
      for (const x of cand) {
        try {
          const ds = new OC.BRepExtrema_DistShapeShape(); ds.LoadS1(v); ds.LoadS2(x.sh.wrapped);
          const pr = new OC.Message_ProgressRange();
          if (ds.Perform(pr) && ds.IsDone() && ds.Value() < bd) { bd = ds.Value(); out[f] = x.i; }
          pr.delete(); ds.delete();
        } catch (e) {}
      }
      v.delete(); mv.delete(); pnt.delete(); // jumpstart-3d: the vertex handle is a copy of our own to free (as wallClear frees its shells)
    });
    return out; // jumpstart-3d: returned from inside the try
  } finally { for (const x of parts) { try { x.sh.delete(); } catch (e) {} } }
}

// jumpstart-3d: a group whose build cannot show each part's own colour says so (mesh.noMulticolor), so Beginner can hide or explain
// jumpstart-3d: its Multicolor box instead of a ticked box over a one-colour body: Manifold's route (a group with an imported mesh part)
// jumpstart-3d: and an indexed mesh have no per-part faces (scene.js draws an indexed body with one material), whether Multicolor is on
// jumpstart-3d: or not; on the OpenCascade route only a multicolour group whose parts could not be matched (faceKidsOf gave nothing)
function markNoMulticolor(node, mesh) { // jumpstart-3d: the whole function is ours
  if (node.t !== "group" || !mesh) return;
  if (mesh.indexed || mesh.meshEngine === "manifold" || (node.multi && !mesh.faceKids)) mesh.noMulticolor = true;
}

// jumpstart-3d: a Split face step on this body or on one it is made of
const hasSplitFace = (n) => !!n && typeof n === "object" && ((n.mods || []).some((m) => m && (m.t === "splitface" || hasSplitFace(m.tool))) || (n.children || []).some((c) => c && hasSplitFace(c.node)) || hasSplitFace(n.src));
export function buildBodies(bodies, quality = 1, options = {}) {
  setMeshQuality(quality); // jumpstart-3d: Manifold results are made at this mesh detail, including the B-reps built from them
  const out = [];
  for (const b of bodies) {
    NOTES = [];
    // Replacement probes build bare imports. Keep their temporary shapes and STEP metadata under the probe key.
    const probeKey = typeof b.rev === "string" && b.rev.startsWith("inspect:replace:") ? b.rev : undefined;
    // jumpstart-3d: synchronous context is always removed, even on engine failure.
    const endProgress = beginStepBuild(b, options.onProgress);
    let shape;
    try {
      const t0 = Date.now();
      // jumpstart-3d: full-detail meshes and Manifold results supply display triangles directly. Legacy builds can fall back to OCCT.
      const viaManifold = directMeshBody(b.node) || meshBody(b.node, quality);
      if (viaManifold) { attachFillReports(b.node, viaManifold); markNoMulticolor(b.node, viaManifold); out.push({ id: b.id, rev: b.rev, ok: true, mesh: viaManifold, ms: Date.now() - t0, notes: NOTES.length ? NOTES : undefined }); continue; } // jumpstart-3d: fill openings keep their reports on this route too; markNoMulticolor
      featClock = options.perf ? { base: b.node, mods: new Set(b.node.mods || []), out: [] } : null; // jumpstart-3d: perf panel
      shape = evalNode(b.node, probeKey);
      { const c = dropSheets(shape); if (c) { shape.delete(); shape = c; } }
      // jumpstart-3d: a boolean can leave nothing (two boxes that do not meet, a hole that cuts all of a shape); meshing it would throw a bare engine exception
      if (isEmptyShape(shape)) throw new Error(NOTHING_LEFT);
      // jumpstart-3d: cached STEP evaluations still have a real meshing boundary.
      stepStage("meshing");
      const meshStart = featClock && performance.now(); // jumpstart-3d: perf panel
      // (folded paper: its bowed sheets are many small flat pieces, shown smooth)
      const soft = (b.node.mods || []).some((m) => m.t === "honeycomb" && m.style === "paper") ? 14 : 0;
      const mesh = meshShape(shape, quality, { node: b.node, soft });
      if (featClock) featClock.out.push({ t: "mesh", ms: performance.now() - meshStart }); // jumpstart-3d: perf panel
      { const engine = engineOf(b.node); if (engine) mesh.meshEngine = engine; } // jumpstart-3d: which engine built it (tests read this)
      const stepKey = probeKey ?? b.node.asset;
      if (b.node.t === "step" && !b.node.parts && stepSolids.has(stepKey)) mesh.stepParts = stepSolids.get(stepKey); // jumpstart-3d: STEP parts (#173). how many parts the file holds
      // jumpstart-3d: fill openings
      attachFillReports(b.node, mesh);
      // jumpstart-3d: only new Combine/Group actions use the count to create bodies.
      const ex = new OC.TopExp_Explorer(shape.wrapped, OC.TopAbs_ShapeEnum.TopAbs_SOLID, OC.TopAbs_ShapeEnum.TopAbs_SHAPE);
      mesh.solidCount = 0;
      try { for (; ex.More(); ex.Next()) mesh.solidCount++; }
      finally { ex.delete(); }
      // jumpstart-3d: volume of each solid, in keeppiece order, so Combine/Group can drop near-empty pieces (combinesplit.js)
      if (mesh.solidCount > 1 && mesh.solidCount <= 256) { // not for huge multi-solid bodies: every build would pay for it
        const pieces = solidPieces(shape);
        mesh.solidVolumes = pieces.map(p => Math.abs(safeVolume(p)));
        mesh.solidAreas = pieces.map(p => { try { return R.measureArea(p); } catch (e) { return 0; } });
        // (the JumpStart original 3.0.8.83) a body that is in more than one piece (a cut went right through it): each piece's size and
        // middle, so the app can make the pieces separate bodies. jumpstart-3d: from the measures above, not a second pass over the solids
        try { mesh.pieces = pieces.map((p, i) => ({ v: +mesh.solidVolumes[i].toFixed(4), a: +mesh.solidAreas[i].toFixed(4), c: centerOfMass(p).map((q) => +q.toFixed(4)) })); } catch (e) {}
        pieces.forEach(p => p.delete());
      }
      const faces = new OC.TopExp_Explorer(shape.wrapped, OC.TopAbs_ShapeEnum.TopAbs_FACE, OC.TopAbs_ShapeEnum.TopAbs_SOLID);
      try { mesh.hasNonSolidFaces = faces.More(); }
      finally { faces.delete(); }
      if (hasSplitFace(b.node)) mesh.splitFaces = true; // jumpstart-3d: texture.js
      if (b.node.t === "group" && b.node.multi) { try { const kids = faceKidsOf(b.node, mesh); if (kids) mesh.faceKids = kids; } catch (e) {} } // jumpstart-3d: the JumpStart original 3.0.8.5 multicolor groups, on the OpenCascade route (our shape is freed in finally)
      markNoMulticolor(b.node, mesh); // jumpstart-3d
      // the triangles are copied out: take them off the shape. They're kept alive by edges the
      // shape shares with sketches and cached shapes, and on detailed bodies (text: thousands of
      // curve triangles) they filled the engine's memory after a few hundred rebuilds, until it
      // broke ("some fonts don't work", letters that won't extrude)
      try { OC.BRepTools.Clean(shape.wrapped, true); } catch (e) {}
      out.push({ id: b.id, rev: b.rev, ok: true, mesh, ms: Date.now() - t0, notes: NOTES.length ? NOTES : undefined, feats: featClock ? featClock.out : [] }); // jumpstart-3d: perf panel
      // jumpstart-3d: result construction is complete.
      stepStage("sending");
    } catch (e) {
      // jumpstart-3d: broken: the engine itself trapped (friendly() hides that), so the page starts a fresh one
      const said = friendly(e), gone = said !== OUT_OF_MEMORY && (e instanceof WebAssembly.RuntimeError || /memory access out of bounds|null function|function signature mismatch|table index is out of bounds/i.test(errorText(e)));
      // the browser refused more memory although the engine is far from its own 4 GB limit: kernelClient.js runs fewer engines and tries again
      const short = said !== OUT_OF_MEMORY && /Standard_OutOfMemory|bad_alloc|malloc failed|cannot enlarge memory/i.test(errorText(e));
      out.push({ id: b.id, rev: b.rev, ok: false, error: said, ...(gone || short ? { broken: true } : {}), ...(short && { noMemory: true }) });
    } finally {
      try { shape?.delete(); } catch (e) {}
      if (probeKey) {
        cacheDrop(probeKey);
        stepSolids.delete(probeKey);
        stepPartOrder.delete(probeKey + ":" + (b.node.k || 1));
      }
      endProgress(); featClock = null; NOTES = null;
    }
  }
  return out;
}

// jumpstart-3d: the engine throws C++ exceptions as WebAssembly.Exception objects, which have no .message and print as "[object WebAssembly.Exception]"
const NOTHING_LEFT = "Nothing is left: these shapes don't overlap, or the holes cut all of it away.";
export function errorText(e) {
  if (typeof WebAssembly.Exception === "function" && e instanceof WebAssembly.Exception) {
    try { return OC.getExceptionMessage(e).filter(Boolean).join(": "); } catch (x) { return "Standard_Failure"; }
  }
  return (e && e.message) || String(e);
}
// empty means no geometry at all: a body of curves only (a wire from a STEP file) is not empty, it shows as lines
function isEmptyShape(shape) {
  const ex = new OC.TopExp_Explorer(shape.wrapped, OC.TopAbs_ShapeEnum.TopAbs_VERTEX, OC.TopAbs_ShapeEnum.TopAbs_SHAPE);
  try { return !ex.More(); } finally { ex.delete(); }
}

// jumpstart-3d: STEP parts (#173). A file too big for the engine's memory (4 GB at most) ends in a wasm trap, a RangeError or an out-of-memory text.
const OUT_OF_MEMORY = "This model needs more memory than the browser gives the geometry engine (at most 4 GB). Try a smaller file, or one with fewer or simpler parts.";
function nearMemoryCeiling() { try { return OC.HEAPU8.length > 3.5 * 2 ** 30; } catch (x) { return false; } }
// STL / 3MF export: the display mesh is kept light so the view stays quick (curves in steps of
// about 11°, chords up to 0.06% of the part's size). Files for printing are meshed again here,
// much finer, from the exact shape: chord error (how far a flat triangle may sit from the true
// surface) and the angle between neighbouring triangles on a curve.
export const EXPORT_LEVELS = {
  standard: { rel: 2e-4, min: 0.01, max: 0.05, ang: 0.1 },   // ≤ 0.05 mm, ≤ 5.7°
  fine: { rel: 1e-4, min: 0.005, max: 0.02, ang: 0.06 },     // ≤ 0.02 mm, ≤ 3.4°
  extra: { rel: 5e-5, min: 0.002, max: 0.008, ang: 0.035 },  // ≤ 0.008 mm, ≤ 2°
};
export function exportTolerance(diag, level = "fine") {
  const L = Object.hasOwn(EXPORT_LEVELS, level) ? EXPORT_LEVELS[level] : EXPORT_LEVELS.fine; // jumpstart-3d: "constructor" or "toString" must not read the prototype
  return { tol: Math.min(L.max, Math.max(L.min, diag * L.rel)), ang: L.ang };
}
export function meshForExport(shape, level = "fine") {
  const bb = bboxOf(shape);
  const diag = Math.hypot(...bb.size) || 1;
  const { tol, ang } = exportTolerance(diag, level);
  const m = shape.mesh({ tolerance: tol, angularTolerance: ang });
  try { repairFaceMeshes(shape, m, tol, ang); } catch (err) {}
  flipSlivers(m); // jumpstart-3d: as meshShape does: the STL writer drops a cone tip's zero-area slivers, which opened the Fine file (12 open edges)
  const out = {
    vertices: new Float32Array(m.vertices),
    normals: new Float32Array(m.normals),
    triangles: new Uint32Array(m.triangles),
    faceGroups: m.faceGroups.map((g) => [g.start, g.count]),
    tol, ang,
  };
  try { sealMesh(out); } catch (e) {}
  return out;
}
// A print mesh must be watertight: faces meshed one by one can disagree along an edge they share
// (one face puts a point midway along it, its neighbour doesn't: a "T-junction"), which slicers
// report as open edges. Points that sit at the same place are made one, squashed triangles are
// dropped, and a triangle with another face's point lying on its open edge is split there.
function sealMesh(o) {
  const V = o.vertices, N = o.normals, T0 = o.triangles;
  const nv = V.length / 3;
  // one index per position (1e-5 mm)
  const map = new Map(), id = new Int32Array(nv), keep = [];
  for (let i = 0; i < nv; i++) {
    const k = Math.round(V[i * 3] * 1e5) + "," + Math.round(V[i * 3 + 1] * 1e5) + "," + Math.round(V[i * 3 + 2] * 1e5);
    let j = map.get(k);
    if (j === undefined) { j = keep.length; map.set(k, j); keep.push(i); }
    id[i] = j;
  }
  const P = (j) => [V[keep[j] * 3], V[keep[j] * 3 + 1], V[keep[j] * 3 + 2]];
  // triangles per face group, re-indexed, squashed ones dropped
  let groups = o.faceGroups.map(([s0, c]) => { const L = []; for (let k = s0; k < s0 + c; k += 3) { const a = id[T0[k]], b = id[T0[k + 1]], d = id[T0[k + 2]]; if (a !== b && b !== d && a !== d) L.push([a, b, d]); } return L; });
  const ekey = (a, b) => (a < b ? a + "," + b : b + "," + a);
  for (let pass = 0; pass < 4; pass++) {
    const cnt = new Map();
    for (const L of groups) for (const t of L) for (let e = 0; e < 3; e++) { const k = ekey(t[e], t[(e + 1) % 3]); cnt.set(k, (cnt.get(k) || 0) + 1); }
    const open = [...cnt].filter(([, c]) => c === 1).map(([k]) => k.split(",").map(Number));
    if (!open.length) break;
    const bverts = [...new Set(open.flat())];
    // a grid of the open edges' points, to find the ones on each open edge quickly
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const v of bverts) { const p = P(v); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } }
    const cell = Math.max(1e-3, Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 64);
    const grid = new Map(), ck = (p) => [0, 1, 2].map((k) => Math.floor((p[k] - lo[k]) / cell));
    for (const v of bverts) { const c = ck(P(v)).join(","); if (!grid.has(c)) grid.set(c, []); grid.get(c).push(v); }
    const onEdge = (a, b) => {
      const A = P(a), B = P(b), d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], L2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
      if (L2 < 1e-12) return [];
      const ca = ck(A), cb = ck(B), out = [];
      const x0 = Math.min(ca[0], cb[0]) - 1, x1 = Math.max(ca[0], cb[0]) + 1, y0 = Math.min(ca[1], cb[1]) - 1, y1 = Math.max(ca[1], cb[1]) + 1, z0 = Math.min(ca[2], cb[2]) - 1, z1 = Math.max(ca[2], cb[2]) + 1;
      if ((x1 - x0) * (y1 - y0) * (z1 - z0) > 20000) return [];
      const tolE = Math.max(1e-4, Math.sqrt(L2) * 1e-5);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (const v of grid.get(x + "," + y + "," + z) || []) {
        if (v === a || v === b) continue;
        const p = P(v), t = ((p[0] - A[0]) * d[0] + (p[1] - A[1]) * d[1] + (p[2] - A[2]) * d[2]) / L2;
        if (t <= 1e-6 || t >= 1 - 1e-6) continue;
        const q = [A[0] + d[0] * t - p[0], A[1] + d[1] * t - p[1], A[2] + d[2] * t - p[2]];
        if (Math.hypot(...q) < tolE) out.push([t, v]);
      }
      return out.sort((u, w) => u[0] - w[0]).map((u) => u[1]);
    };
    const openSet = new Set(open.map(([a, b]) => ekey(a, b)));
    let changed = 0;
    groups = groups.map((L) => {
      const R2 = [];
      for (const t of L) {
        let done = false;
        for (let e = 0; e < 3 && !done; e++) {
          const a = t[e], b = t[(e + 1) % 3], c = t[(e + 2) % 3];
          if (!openSet.has(ekey(a, b))) continue;
          const mids = onEdge(a, b);
          if (!mids.length) continue;
          const chain = [a, ...mids, b];
          for (let i = 0; i < chain.length - 1; i++) R2.push([chain[i], chain[i + 1], c]);
          done = true; changed++;
        }
        if (!done) R2.push(t);
      }
      return R2;
    });
    if (!changed) break;
  }
  // cracks: two faces that cut a shared curved edge into different chords leave a hair-thin gap.
  // Each such gap (a loop of open edges with almost no area) is zipped shut with triangles.
  {
    const cnt = new Map();
    for (const L of groups) for (const t of L) for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3], k = ekey(a, b); const r = cnt.get(k); if (r) r.n++; else cnt.set(k, { n: 1, a, b }); }
    const next = new Map(); // the gap's own direction: reversed open edges
    for (const r of cnt.values()) if (r.n === 1) { if (next.has(r.b)) { next.clear(); break; } next.set(r.b, r.a); }
    const fill = [], used = new Set(), tolW = Math.max(0.02, 4 * (o.tol || 0.01));
    for (const start of next.keys()) {
      if (used.has(start)) continue;
      const loop = []; let v = start, guard = 0;
      while (!used.has(v) && next.has(v) && guard++ < 2000) { used.add(v); loop.push(v); v = next.get(v); }
      if (v !== start || loop.length < 3 || loop.length > 1500) continue;
      // thin? (area against perimeter)
      let per = 0, nx = 0, ny = 0, nz = 0;
      for (let i = 0; i < loop.length; i++) { const A = P(loop[i]), B = P(loop[(i + 1) % loop.length]); per += Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]); nx += (A[1] - B[1]) * (A[2] + B[2]); ny += (A[2] - B[2]) * (A[0] + B[0]); nz += (A[0] - B[0]) * (A[1] + B[1]); }
      if (Math.hypot(nx, ny, nz) / 2 > per * tolW) continue;
      // zip: always cut off the corner with the shortest closing side
      const Lp = loop.slice();
      const d = (i, j) => { const A = P(Lp[i]), B = P(Lp[j]); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
      while (Lp.length > 3) {
        let bi = 0, bd = Infinity;
        for (let i = 0; i < Lp.length; i++) { const dd = d(i, (i + 2) % Lp.length); if (dd < bd) { bd = dd; bi = i; } }
        const i1 = (bi + 1) % Lp.length;
        fill.push([Lp[bi], Lp[i1], Lp[(bi + 2) % Lp.length]]);
        Lp.splice(i1, 1);
      }
      fill.push([Lp[0], Lp[1], Lp[2]]);
    }
    if (fill.length) groups.push(fill);
  }
  // write back: the kept points (with their normals), the triangles, the face groups
  const nV = new Float32Array(keep.length * 3), nN = new Float32Array(keep.length * 3);
  keep.forEach((i, j) => { for (let k = 0; k < 3; k++) { nV[j * 3 + k] = V[i * 3 + k]; nN[j * 3 + k] = N[i * 3 + k]; } });
  const tris = [], fg = [];
  const nfg = o.faceGroups.length;
  groups.forEach((L, gi) => { if (gi < nfg) fg.push([tris.length, L.length * 3]); for (const t of L) tris.push(t[0], t[1], t[2]); });
  // (the zipped cracks join the last face's group: the face list stays the same for textures)
  if (groups.length > nfg && fg.length) fg[fg.length - 1][1] = tris.length - fg[fg.length - 1][0];
  o.vertices = nV; o.normals = nN; o.triangles = new Uint32Array(tris); o.faceGroups = fg;
}
function printableSolid(shape) {
  try {
    const parts = solidsOf(shape);
    if (parts.length < 2) { parts.forEach((x) => x.delete()); return null; }
    const v0 = safeVolume(shape);
    const f = fuseMany(parts.map((x) => x.clone()));
    parts.forEach((x) => x.delete());
    if (!f) return null;
    const u = unified(f) || f;
    if (u !== f) f.delete();
    const n = solidsOf(u); const nn = n.length; n.forEach((x) => x.delete());
    if (!(Math.abs(safeVolume(u) - v0) <= Math.max(1e-3, v0 * 1e-3)) || nn >= 2 && nn >= solidCount(shape)) { u.delete(); return null; }
    return u;
  } catch (e) { return null; }
}
function solidCount(sh) { const p = solidsOf(sh); const n = p.length; p.forEach((x) => x.delete()); return n; }
export function exportMeshes(bodies, level = "fine", quality = meshQuality()) {
  const out = [];
  for (const b of bodies) {
    try {
      // jumpstart-3d: export full-detail assets and Manifold results from their indexed triangles.
      const viaManifold = directMeshBody(b.node) || meshBody(b.node, quality);
      if (viaManifold) {
        const { vertices, normals, triangles, faceGroups, origin } = viaManifold;
        out.push({ id: b.id, ok: true, mesh: { vertices, normals, triangles, faceGroups: viaManifold.indexed ? [[0, triangles.length]] : faceGroups, ...(viaManifold.indexed ? { indexed: true } : {}), ...(origin ? { origin } : {}) } });
        continue;
      }
      let shape = evalNode(b.node);
      { const c = dropSheets(shape); if (c) { shape.delete(); shape = c; } }
      // pieces of one body that only touch (a cut that sliced without removing anything, parts
      // joined face to face) make a mesh slicers call non-manifold, with open edges and faces
      // inside: for printing they are fused into one closed solid first
      const fused = printableSolid(shape);
      if (fused) { shape.delete(); shape = fused; }
      const mesh = meshForExport(shape, level);
      if (hasSplitFace(b.node)) mesh.splitFaces = true; // jumpstart-3d: as in buildBodies: the file gets the texture the view shows
      shape.delete();
      out.push({ id: b.id, ok: true, mesh });
    } catch (e) {
      out.push({ id: b.id, ok: false, error: friendly(e) });
    }
  }
  return out;
}

// Clearance: which bodies touch, overlap or sit closer than `gap` (parts that should move
// against each other). bodies: [{ id, node, m }]. Returns [{ a, b, d }] (d: closest distance,
// 0 when touching or overlapping) and each body's volume, so the tool can choose which to cut.
export function contactPairs(bodies, gap = 0.3) {
  const items = [];
  for (const b of bodies) {
    try {
      const sh = transformShape(evalNode(b.node), b.m);
      const bb = bboxOf(sh);
      items.push({ id: b.id, sh, bb, vol: safeVolume(sh) });
    } catch (e) {}
  }
  const near = gap + 0.01;
  const boxesMeet = (A, B) => [0, 1, 2].every((k) => A.min[k] - near <= B.max[k] && B.min[k] - near <= A.max[k]);
  // a part buried completely inside another: their surfaces are apart but they share volume
  const overlap = (A, B) => { try { const c = A.sh.intersect(B.sh); const v = safeVolume(c); c.delete(); return v > 1e-6; } catch (e) { return false; } };
  const pairs = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const A = items[i], B = items[j];
    if (!boxesMeet(A.bb, B.bb)) continue;
    let d = Infinity;
    try {
      const ds = new OC.BRepExtrema_DistShapeShape();
      ds.LoadS1(A.sh.wrapped); ds.LoadS2(B.sh.wrapped);
      const pr = new OC.Message_ProgressRange();
      if (ds.Perform(pr) && ds.IsDone()) d = ds.Value();
      pr.delete(); ds.delete();
    } catch (e) {}
    if (d > near) {
      // no surfaces close: one part may still be completely inside the other
      if (overlap(A, B)) d = 0;
    }
    if (d <= near) pairs.push({ a: A.id, b: B.id, d: Math.max(0, d) });
  }
  const vols = {};
  for (const it of items) { vols[it.id] = it.vol; try { it.sh.delete(); } catch (e) {} }
  return { pairs, vols };
}

function friendly(e) {
  if (typeof e === "number") return "The geometry kernel couldn't build this shape";
  const msg = errorText(e);
  if ((e instanceof RangeError && /memory|alloc/i.test(msg)) || (/out of bounds|out of memory|Cannot enlarge memory|unreachable|allocation/i.test(msg) && nearMemoryCeiling())) return OUT_OF_MEMORY; // jumpstart-3d: STEP parts (#173)
  if (/BRep|Standard_|StdFail|NotDone|WebAssembly\.Exception|^\[object /i.test(msg)) return "The geometry kernel couldn't build this shape. Try a slightly different size or position (faces that line up exactly, or a part that only just touches, are the usual cause).";
  // jumpstart-3d: the engine bindings' own errors (a wrong argument type, a deleted object, a wasm trap) are not for users
  if (/called with an invalid signature|Expected null or instance of|Cannot pass deleted object|table index is out of bounds|memory access out of bounds|null function or function signature mismatch/i.test(msg)) return "The geometry kernel couldn't build this shape";
  return msg;
}

// jumpstart-3d: body drawing
export function drawingViews(bodies, views, onView, limit = FACE_LIMIT) {
  const shapes = [], skipped = [];
  try {
    for (const b of bodies) {
      try { const shape = transformShape(evalNode(b.node), b.m); if (isEmptyShape(shape)) shape.delete(); else shapes.push(shape); } catch (e) { skipped.push(b.id); }
    }
    if (!shapes.length) return { views: Object.fromEntries(views.map(v => [v, []])), skipped };
    const faces = shapes.reduce((n, s) => n + countFaces(OC, s), 0);
    if (faces > limit) throw new Error(`Too detailed for a drawing (${faces} faces). Draw fewer bodies or views.`);
    const compound = shapes.length === 1 ? shapes[0] : R.makeCompound(shapes);
    try { return { views: projectViews(OC, R, compound, views, onView), skipped, faces }; } finally { if (compound !== shapes[0]) compound.delete(); }
  } finally { shapes.forEach(s => s.delete()); }
}
export function exportStep(bodies, failed = []) { // jumpstart-3d: failed: the ids of the bodies that could not be built and are not in the file
  const shapes = [];
  for (const b of bodies) {
    try { const shape = transformShape(evalNode(b.node), b.m); if (isEmptyShape(shape)) shape.delete(); else shapes.push(shape); } catch (e) { failed.push(b.id); }
  }
  if (!shapes.length) throw new Error("Nothing to export");
  const comp = shapes.length === 1 ? shapes[0] : R.makeCompound(shapes);
  return exportShapeSTEPBytes(comp); // jumpstart-3d: bytes, not a Blob: Safari cannot read a Blob made in this worker when the single file started it
}
// jumpstart-3d: Manifold gets what it needs from here (a function call at load time, so meshbool.js does not import kernel.js)
initMeshBool({ evalNode, assetBytes, m4Mul, patternTransforms, solidFromMesh, makeCompound: (shapes) => R.makeCompound(shapes), isNearEmpty, stableKey, cacheGet, cachePut, nothingLeft: NOTHING_LEFT });
export const _test = { faceKidsOf /* jumpstart-3d: node tests (test/bendmath.test.mjs) */, setMeshBoolEnabled, meshBoolReason, withoutManifold: (fn) => { setMeshBoolEnabled(false); try { return fn(); } finally { setMeshBoolEnabled(true); } }, solidFromMesh, safeVolume, shellSolid: (s, t, faces, dir, method) => shellSolid(s, t, new Set(faces.map((f) => f.hashCode)), dir, safeVolume(s), method || "auto") };

// jumpstart-3d: fill openings
Object.assign(_test, { fixSolid, scaleMod });
Object.assign(_test, { validSolid });
Object.assign(_test, { tightestRadius }); // jumpstart-3d: the Auto hollow's curvature gate, for the node tests
// (tests) how many separate solids a node makes
export function countSolids(node) { const sh = evalNode(node); const l = solidsOf(sh); const n = l.length; l.forEach((x) => x.delete()); sh.delete(); return n; }
