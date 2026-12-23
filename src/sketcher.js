// Sketch editing: drawing tools, snapping, typed dimensions, trim, editing.
import { recognize as recognizeStroke } from "./strokefit.js";
import * as THREE from "three";
import { store, findSketch, regionsFor, userLoops, regionOwners } from "./store.js";
import { planeMatrix, regionGeometry, textOutlines, sketchImageMesh } from "./scene.js";
import { sketchTexts } from "./store.js";
import { textBounds } from "./textgeo.js";
import { shapesNow, loadShapes } from "./sketchshapesload.js"; // jumpstart-3d: startup weight. the ready-made shapes load when the Shapes tool is first picked
import {
  resolveSketch, sampleCurve, distToCurve, intersect, curvePairs, trimSpan, curvePoint, d2, normAng, angIn, makeSplineCurve, nearestOnCurve,
} from "./regions.js";
import { uid, parseLength, fmt, round, el } from "./util.js";
import { getUnit } from "./units.js";
import { CONSTRAINTS, CONSTRAINT_BADGES, solveSketch, normalizeSketch, conKey, editVerdict, pruneConstraints, pickKind, wants, addConstraint, glyphSpots, autoConstrain, isPinned } from "./constraints.js";
import { buildDim, dimGraphics, measureDim } from "./dims.js";
import { applyParams, evalExpr, exprScope } from "./params.js"; // jumpstart-3d: parameters
import * as sketchMirror from "./sketchmirror.js"; // jumpstart-3d: sketch mirror
import { layoutBadges } from "./badgelayout.js"; // jumpstart-3d: badge layout (F10)

const DEG = Math.PI / 180;
// a number for each version of a sketch (each edit makes a new sketch object), and region fills
// kept per region (the regions themselves are cached by content)
const skVer = new WeakMap();
let skVerN = 0;
const sketchVer = (sk) => { let v = skVer.get(sk); if (!v) { v = ++skVerN; skVer.set(sk, v); } return v; };
const regGeo = new WeakMap();
const GLYPH_MAX = 300;
import { theme, sketchColor, sketchScaled } from "./theme.js";
const C = {
  get line() { return sketchColor(); }, get point() { return sketchColor(); }, cons: 0xc07a12, proj: 0x7d3fb0, hover: 0xe8a317,
  // brighter selection/preview colors on the dark themes, where dark blue disappears
  get sel() { return theme.name === "light" ? 0x1f4fa8 : 0x4fc3ff; },
  get dim() { return theme.name === "light" ? 0x2b3a4c : 0xb8c6d6; },
  get preview() { return theme.name === "light" ? 0x1f4fa8 : 0xffe600; },
};
// Sketch units: millimetres or inches (inputs, readouts and grid); the model stays in mm.
// (the unit itself is app-wide: see units.js and the switch in the status bar)
const skDisp = (v, d = 3) => fmt(getUnit() === "in" ? v / 25.4 : v, d);

export const SKETCH_TOOLS = {
  line: { label: "Line", key: "L", fields: ["Length", "Angle"] },
  rect: { label: "2-point rectangle", key: "R", fields: ["Width", "Height"] },
  rect3: { label: "3-point rectangle", fields: ["Length", "Angle"] },
  rectc: { label: "Center rectangle", fields: ["Width", "Height"] },
  circle: { label: "Center circle", key: "C", fields: ["Diameter"] },
  arc3: { label: "3-point arc", key: "A", fields: [] },
  arcc: { label: "Center arc", fields: ["Radius", "Sweep"] },
  polygon: { label: "Polygon", key: "P", fields: ["Radius", "Sides"] },
  shape: { label: "Shapes", fields: ["Size", "Angle"] },
  spline: { label: "Spline", fields: [] },
  freehand: { label: "Freehand", key: "H", fields: [] },
  point: { label: "Point", fields: [] },
  text: { label: "Text", fields: [] },
  trim: { label: "Trim", key: "T", fields: [] },
  dim: { label: "Sketch dimension", key: "D", fields: [] },
  select: { label: "Select", key: "S", fields: [] },
  mirror: { label: "Mirror", key: "M", fields: [] }, // jumpstart-3d: sketch mirror
  ...Object.fromEntries(Object.entries(CONSTRAINTS).map(([k, c]) => ["c-" + k, { label: c.label + " constraint", fields: [], constraint: k }])),
};

// ---------------------------------------------------------------- doc ops
export { normalizeSketch }; // jumpstart-3d: moved to constraints.js so params.js can use it
// a placed shape's loops into the sketch (see shapeEntities in sketchshapes.js)
export function addShapeLoops(sk, loops) {
  sk.ents.push(...shapesNow().shapeEntities(loops, (q) => addPt(sk, q), () => uid("e")));
}
// every sketch point an entity uses (splines use a list of fit points)
export function entPts(e) {
  return [e.a, e.b, e.c, e.p, ...(e.pts || [])].filter(Boolean);
}
function pruneOrphans(sk) {
  const used = new Set();
  for (const e of sk.ents) for (const id of entPts(e)) used.add(id);
  sk.pts = sk.pts.filter((p) => used.has(p.id));
}
function addPt(sk, p) {
  // reuse an existing point at the same spot
  const hit = sk.pts.find((q) => Math.hypot(q.x - p[0], q.y - p[1]) < 1e-6);
  if (hit) return hit.id;
  const id = uid("p");
  sk.pts.push({ id, x: p[0], y: p[1] });
  return id;
}

export class Sketcher {
  constructor(app) {
    this.app = app;
    this.vp = app.vp;
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;
    this.group.renderOrder = 6;
    this.vp.world.add(this.group);
    this.active = null; // sketch id
    this.tool = "line";
    this.state = null; // in-progress tool state
    this.sel = new Set(); // selected entity ids
    this.hover = null;
    this.snapOn = true;
    this.polySides = 6;
    // Shapes: the ready-made outline to place (sketchshapes.js), its turn and mirror
    this.shapeKind = "heart"; this.shapeAngle = 0; this.shapeFlip = false;
    this.input = this.makeInput();
    this.vp.container.append(this.input.root);
    // grid drawn on the sketch plane while sketching (spacing follows the zoom)
    this.gridGroup = new THREE.Group();
    this.gridGroup.matrixAutoUpdate = false;
    this.vp.world.add(this.gridGroup);
    (this.vp.gridHide = this.vp.gridHide || []).push(this.gridGroup);
    this.gridKey = "";
    this.coord = this.vp.addLabel("coord");
    this.coord.hidden = true;
    this.vp.afterRender.add(() => { this.ensureGrid(); this.placeGlyphs(); });
    this.handler = {
      down: (e) => this.down(e),
      move: (e) => this.move(e),
      up: (e) => this.up(e),
      hover: (e) => this.move(e),
      dblclick: () => this.finishChain(),
      leave: () => { this.cursor = null; this.coord.hidden = true; this.redraw(); },
      // on touch, a drag belongs to the sketch when it grabs geometry with Select, and always
      // with a drawing tool: a finger draws (press, drag, lift) instead of turning the view
      wantsTouch: (e) => { if (!this.sketch) return false; if (this.tool === "freehand" || this.fingerDraws()) return true; if (this.tool !== "select") return false; const raw = this.to2d(e); return !!(raw && this.pickEnt(raw)); },
      // a second finger came down: a freehand stroke in progress is dropped; a shape being drawn
      // with a finger is finished where it is and picked, so the pinch that follows sizes it
      cancel: () => {
        if (this.free) { this.free = null; this.redraw(); }
        if (this.fdraw) this.fingerLift(null, true);
        // jumpstart-3d: the first finger of a pinch landed on a line: that is not a drag of the line (it stopped the pinch from sizing the shape), and not a pick
        // either, so what was picked before stays picked: a pinch sizes that, or zooms the view
        if (this.drag) {
          if (this.drag.moved) store.setPreview(null);
          this.sel = this.drag.selBefore; this.drag = null; this.cursor = null; this.redraw();
          this.app.onSketchSelection && this.app.onSketchSelection();
        }
      },
      // while a drawing tool is in hand a finger never turns the view (the sketch lies flat facing
      // you): one finger on empty space slides the view, two fingers pan and zoom, or pinch shapes
      // picked to size them. With no tool in hand (Select) a finger turns the view as usual.
      flatNav: () => !!this.sketch && this.tool !== "select",
      tapPicks: () => !!this.sketch && this.tool === "select", // jumpstart-3d: a quick short finger slide counts as a tap only here (viewport.js)
      dblTap: () => this.tool === "spline" && !!this.state, // jumpstart-3d: only here do two quick taps mean "finished" (viewport.js); they add no point
      pinchStart: (c, pts) => this.pinchStart(c, pts),
      pinch: (k) => this.pinchMove(k),
      pinchEnd: () => this.pinchEnd(),
    };
  }

  get sketch() { return this.active ? findSketch(store.view, this.active) : null; }

  enter(id, look = true) {
    this.active = id;
    this.gridKey = "";
    this.vp.grid.visible = false; // the sketch draws its own grid on its plane
    this.sel.clear();
    this.state = null;
    // jumpstart-3d: Fusion-style. A sketch always opens with Select; L, R, C or the Create buttons start drawing (a tool asked for before the plane was picked is set after, in makeSketch)
    this.setTool("select");
    const sk = this.sketch;
    this.mat = planeMatrix(sk.plane);
    this.inv = this.mat.clone().invert();
    this.group.matrix.copy(this.mat);
    this.group.matrixWorldNeedsUpdate = true;
    this.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...sk.plane.n).normalize(), new THREE.Vector3(...sk.plane.o));
    if (look) {
      const n = new THREE.Vector3(...sk.plane.n);
      const y = new THREE.Vector3().crossVectors(n, new THREE.Vector3(...sk.plane.x));
      const regs = regionsFor(sk);
      let center = new THREE.Vector3(...sk.plane.o);
      // keep the zoom the user had (zooming in on a face made the camera jump); only back off
      // when the sketch wouldn't fit on screen
      // jumpstart-3d: that is for a sketch on a body's face. One on a plane comes closer or fits, as before the JumpStart original 3.0.8.81: at
      // the unchanged distance the grid snapped to 5 mm
      const onFace = !!sk.onBody;
      let dist = onFace ? this.vp.view.dist : Math.max(120, this.vp.view.dist * 0.8);
      if (sk.pts.length) {
        const b = new THREE.Box3();
        for (const p of sk.pts) b.expandByPoint(new THREE.Vector3(p.x, p.y, 0).applyMatrix4(this.mat));
        const fp = this.vp.fitParams(b);
        center = fp.target; dist = Math.max(60, fp.dist, onFace ? this.vp.view.dist : 0);
      } else {
        // keep looking at the area the user was viewing, projected onto the plane
        const t = this.vp.view.target.clone();
        center = this.plane.projectPoint(t, new THREE.Vector3());
      }
      this.vp.lookAlong(n, y, center, dist);
      void regs;
    }
    this.vp.handler = this.handler;
    this.redraw();
  }
  exit() {
    for (const g of this.glyphEls || []) g.remove();
    this.glyphEls = []; this.glyphSig = null;
    this.conHover = null; // jumpstart-3d: badge layout (F10)
    for (const d of this.dimEls || []) d.remove();
    this.dimEls = []; this.dimSig = null; this.dimPicks = []; this.dimPreview = null;
    this.active = null;
    this.state = null;
    this.hideInput();
    this.vp.grid.visible = true;
    this.coord.hidden = true;
    this.clearGrid();
    if (this.app.originMarker) this.app.originMarker.visible = true;
    for (const gg of [this.gS, this.gD]) if (gg) for (const c of [...gg.children]) { gg.remove(c); if (c.geometry && !c.geometry.userData.keep) c.geometry.dispose(); }
    for (const c of [...this.group.children]) { this.group.remove(c); c.geometry && !c.geometry.userData.keep && c.geometry.dispose(); }
    this._sKey = null;
    this.vp.request();
  }

  setTool(t) {
    // "rect*" = the rectangle kind used last (R key), like Fusion's remembered choice
    if (t === "rect*") t = this.rectMode || "rect";
    if (this.tool === "spline" && this.state && t !== "spline") this.finishSpline(); // keep a spline in progress
    if (t === "rect" || t === "rect3" || t === "rectc") this.rectMode = t;
    this.tool = t;
    if (t === "mirror") sketchMirror.begin(this); // jumpstart-3d: sketch mirror
    this.state = null;
    this.free = null;
    this.cpicks = [];
    this.dimPicks = []; this.dimPreview = null;
    // a constraint chosen with shapes already selected applies to them straight away
    if (t.startsWith("c-") && this.sketch && this.sel.size) {
      const sk = this.sketch, picks = [...this.sel].map((id) => pickKind(sk, id)).filter(Boolean);
      const w = picks.length ? wants(t.slice(2), picks) : "bad";
      if (w === "done") { this.applyConstraint(t.slice(2), picks); this.sel.clear(); }
      else if (w === "more") this.cpicks = picks; // keep them as the first picks
      else this.sel.clear();
    }
    this.hideInput();
    this.redraw();
    this.app.onSketchTool && this.app.onSketchTool(t);
    if (t === "shape" && !shapesNow()) this.needShapes(); // jumpstart-3d: startup weight
  }
  // jumpstart-3d: startup weight. The Shapes tool was picked before its outlines are here: fetch them once, then redraw the tool's panel. A click made
  // meanwhile places nothing; after a failed download the message says so, and the next click (or picking Shapes again) tries again.
  needShapes() {
    if (this.shapesWait) return;
    this.shapesWait = loadShapes().then(
      () => { this.shapesWait = null; if (this.active && this.tool === "shape") { this.app.onSketchTool && this.app.onSketchTool("shape"); this.redraw(); } },
      (err) => { this.shapesWait = null; console.warn("Sketch shapes did not load", err); if (this.active && this.tool === "shape") this.app.toast && this.app.toast("The shapes could not be loaded: " + ((err && err.message) || "check the connection") + ". Then click in the sketch to try again.", "err"); },
    );
  }

  // ------------------------------------------------------------ coordinates
  to2d(e) {
    const p = this.vp.rayPlane(e, this.plane);
    if (!p) return null;
    p.applyMatrix4(this.inv);
    return [p.x, p.y];
  }
  px() { return this.vp.pixelSize(new THREE.Vector3(...this.sketch.plane.o)); }

  // Everything a point can snap to in a sketch (points, middles, centers, quadrants, crossings,
  // shape centers), worked out once per version of the sketch rather than on every pointer move.
  // It comes from the saved sketch, which stays put while a drag is previewed; each one lists
  // the points it depends on, so what's being dragged doesn't snap to itself.
  // A sketch on a face: the face's box in the sketch, from its outline (projected in when the
  // sketch was made). The grid starts at the face's corner, so grid points line up with its edges,
  // and its corners, middles, quarters and thirds snap, instead of a grid that starts somewhere
  // off the face (the world's origin).
  faceBox(sk) {
    if (!sk || !sk.faceCenter) return null;
    const base = (this.active && findSketch(store.doc, this.active)) || sk;
    if (this._fb && this._fb.sk === base) return this._fb.box;
    let mn = [Infinity, Infinity], mx = [-Infinity, -Infinity];
    for (const c of resolveSketch(base)) {
      if (!c.proj || c.t === "point") continue;
      for (const q of sampleCurve(c)) { mn = [Math.min(mn[0], q[0]), Math.min(mn[1], q[1])]; mx = [Math.max(mx[0], q[0]), Math.max(mx[1], q[1])]; }
    }
    const box = isFinite(mn[0]) && mx[0] - mn[0] > 1e-6 && mx[1] - mn[1] > 1e-6 ? { min: mn, max: mx } : null;
    this._fb = { sk: base, box };
    return box;
  }
  // where the grid starts: the face's corner (a face sketch) or the sketch's origin
  gridOrigin(sk) { const b = this.faceBox(sk); return b ? b.min : [0, 0]; }
  snapCands(sk) {
    const base = (this.active && findSketch(store.doc, this.active)) || sk;
    if (this._snapC && this._snapC.sk === base) return this._snapC.list;
    const list = [], curves = resolveSketch(base);
    // the face's corners, edge middles, quarters and thirds, and its middle lines' ends
    const fb = this.faceBox(base);
    if (fb) {
      const [x0, y0] = fb.min, [x1, y1] = fb.max;
      for (const fx of [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1]) for (const fy of [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1]) {
        const edge = fx === 0 || fx === 1 || fy === 0 || fy === 1, half = (fx === 1 / 2 && (fy === 0 || fy === 1)) || (fy === 1 / 2 && (fx === 0 || fx === 1));
        if (!edge) continue; // along the face's edges (its middle is the face center already)
        const corner = (fx === 0 || fx === 1) && (fy === 0 || fy === 1);
        list.push({ p: [x0 + (x1 - x0) * fx, y0 + (y1 - y0) * fy], kind: corner ? "face corner" : half ? "face middle" : "face edge", pr: corner ? 4 : half ? 3 : 2, deps: [] });
      }
    }
    const deps = (c) => (c.src ? entPts(c.src) : []);
    for (const p of base.pts) list.push({ p: [p.x, p.y], kind: "point", pr: 5, pid: p.id, deps: [p.id] });
    for (const c of curves) {
      const dp = deps(c);
      if (c.t === "line") list.push({ p: [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2], kind: "mid", pr: 3, ent: c.id, deps: dp });
      if (c.t === "circle" || c.t === "arc") {
        list.push({ p: c.c, kind: "center", pr: 3, ent: c.id, deps: dp });
        for (let k = 0; k < 4; k++) {
          const ang = k * Math.PI / 2;
          if (c.t === "arc" && !angIn(ang, c.a0, c.a1)) continue;
          list.push({ p: curvePoint(c, ang), kind: "quad", pr: 2, ent: c.id, deps: dp });
        }
      }
    }
    const geo = curves.filter((c) => c.t !== "point");
    curvePairs(geo, (i, j) => { for (const p of intersect(geo[i], geo[j])) list.push({ p, kind: "int", pr: 4, deps: [...deps(geo[i]), ...deps(geo[j])], int: true }); });
    // centers of closed shapes (rectangles, polygons...)
    const E = new Map(base.ents.map((e) => [e.id, e]));
    for (const r of regionsFor(base)) if (r.poly && r.poly.length > 2 && !r.text) list.push({ p: polyCentroid(r.poly), kind: "center", pr: 2, deps: [].concat(...(r.ents || []).map((id) => (E.get(id) ? entPts(E.get(id)) : []))) });
    this._snapC = { sk: base, list };
    return list;
  }
  liveCurves(sk) {
    if (this._liveC && this._liveC.sk === sk) return this._liveC.curves;
    const curves = resolveSketch(sk);
    this._liveC = { sk, curves };
    return curves;
  }
  snap(raw, anchor, opts = {}) {
    const sk = this.sketch;
    const tol = this.vp.tol(9) * this.px();
    let best = null;
    const consider = (p, kind, extra = {}, pr = 0) => {
      const d = d2(p, raw);
      if (d < tol && (!best || pr > best.pr || (pr === best.pr && d < best.d))) best = { p: [...p], kind, d, pr, ...extra };
    };
    if (this.snapOn || true) {
      const ex = opts.exclude, exE = opts.excludeEnt;
      for (const q of this.snapCands(sk)) {
        if (Math.abs(q.p[0] - raw[0]) > tol || Math.abs(q.p[1] - raw[1]) > tol) continue;
        if (ex && q.deps.some((d) => ex.has(d))) continue;
        if (exE && (q.int || (q.ent && exE.has(q.ent)))) continue;
        consider(q.p, q.kind, q.pid ? { pid: q.pid } : {}, q.pr);
      }
      consider([0, 0], "origin", {}, 4);
      if (sk.faceCenter) consider(sk.faceCenter, "face center", {}, 4);
      const curves = this.liveCurves(sk);
      // the bodies' corners, edge middles and round-edge centers that lie on the sketch plane
      if (this.app.objectSnap) for (const q of this.bodySnapPts()) consider(q.p, q.kind, {}, q.pr);
      if (!best) {
        // nearest point on a curve
        for (const c of curves) {
          if (c.t === "point" || (opts.excludeEnt && opts.excludeEnt.has(c.id))) continue;
          if (distToCurve(c, raw) < tol * 0.7) {
            consider(nearestOnCurve(c, raw), "on", { ent: c.id }, 1);
          }
        }
      }
    }
    if (best) return best;
    // grid and inference
    const g = this.snapStep();
    let p = [...raw];
    const guides = [];
    if (g > 0) { const o = this.gridOrigin(sk); p = [o[0] + round(p[0] - o[0], g), o[1] + round(p[1] - o[1], g)]; }
    if (anchor) {
      if (Math.abs(raw[1] - anchor[1]) < tol * 0.7) { p[1] = anchor[1]; guides.push("h"); }
      if (Math.abs(raw[0] - anchor[0]) < tol * 0.7) { p[0] = anchor[0]; guides.push("v"); }
    }
    // align with other points
    let align = null;
    for (const q of sk.pts) {
      if (opts.exclude && opts.exclude.has(q.id)) continue;
      if (!guides.includes("v") && Math.abs(raw[0] - q.x) < tol * 0.5) { p[0] = q.x; align = { x: q.x, from: [q.x, q.y] }; }
      if (!guides.includes("h") && Math.abs(raw[1] - q.y) < tol * 0.5) { p[1] = q.y; align = { ...(align || {}), y: q.y, fromY: [q.x, q.y] }; }
    }
    return { p, kind: g > 0 && this.snapOn ? "grid" : "free", guides, align };
  }

  // body points on this sketch's plane (cached briefly; bodies don't change while drawing)
  bodySnapPts() {
    const scene = this.app.scene, key = JSON.stringify(this.sketch.plane) + "|" + [...scene.views.values()].map((v) => v.dataVer).join(",");
    if (this._bsp && this._bsp.key === key && performance.now() - this._bsp.t < 2000) return this._bsp.pts;
    const out = [], tol = 1e-3 * Math.max(1, this.px()), tmp = new THREE.Vector3();
    const local = (L, i, m) => tmp.set(L[i * 3], L[i * 3 + 1], L[i * 3 + 2]).applyMatrix4(m).applyMatrix4(this.inv).clone();
    for (const v of scene.views.values()) {
      if (!v.data || !v.data.edgeGroups || !v.group || !v.group.visible || (v.body && v.body.hidden)) continue;
      v.group.updateMatrixWorld(true);
      const m = v.group.matrixWorld, L = v.data.lines;
      for (const [s, c] of v.data.edgeGroups) {
        if (c < 2 || c > 2000) continue;
        const a = local(L, s, m), b = local(L, s + c - 1, m);
        const onA = Math.abs(a.z) < tol, onB = Math.abs(b.z) < tol;
        if (onA) out.push({ p: [a.x, a.y], kind: "corner", pr: 5 });
        if (onB) out.push({ p: [b.x, b.y], kind: "corner", pr: 5 });
        if (c === 2 && onA && onB) out.push({ p: [(a.x + b.x) / 2, (a.y + b.y) / 2], kind: "mid", pr: 3 });
        // a closed round edge (a hole or a cylinder's rim) on the plane: its center
        if (c > 6 && a.distanceTo(b) < 1e-6) {
          let x = 0, y = 0, z = 0;
          for (let i = s; i < s + c - 1; i++) { const q = local(L, i, m); x += q.x; y += q.y; z = Math.max(z, Math.abs(q.z)); }
          if (z < tol) out.push({ p: [x / (c - 1), y / (c - 1)], kind: "center", pr: 4 });
        }
      }
    }
    this._bsp = { key, pts: out, t: performance.now() };
    return out;
  }
  // ------------------------------------------------------------ grid
  // The visible grid spacing: the snap size, or a multiple of it when zoomed out,
  // so grid lines never get closer than ~12 px. Sketch points snap to it.
  gridSpacing() {
    const inch = getUnit() === "in";
    const base = this.app.gridStep() || +this.app.snapSize() || (inch ? 25.4 / 16 : 1); // jumpstart-3d: move step. the last chosen size while Off · free
    const pxPerMm = 1 / Math.max(1e-9, this.px());
    for (const m of inch ? [1, 2, 4, 8, 16, 32, 64, 160, 320, 800, 1600] : [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000]) if (base * m * pxPerMm >= 12) return base * m;
    return base * 10000;
  }
  snapStep() { return this.app.snapOn ? this.gridSpacing() : 0; }
  clearGrid() {
    for (const c of [...this.gridGroup.children]) { this.gridGroup.remove(c); c.geometry.dispose(); c.material.dispose(); }
    this.gridKey = "";
  }
  ensureGrid() {
    const sk = this.active && this.sketch;
    if (!sk) return;
    const step = this.gridSpacing();
    // centre the grid on the part of the plane you're looking at
    const c = this.plane.projectPoint(this.vp.view.target, new THREE.Vector3()).applyMatrix4(this.inv);
    const major = step * 10;
    const ext = Math.ceil((this.px() * Math.max(this.vp.w, this.vp.h) * 0.8) / major) * major;
    const go = this.gridOrigin(sk);
    const cx = go[0] + Math.round((c.x - go[0]) / major) * major, cy = go[1] + Math.round((c.y - go[1]) / major) * major;
    const key = [step, cx, cy, ext, theme.name, this.app.snapOn].join("|");
    if (key === this.gridKey) return;
    this.clearGrid();
    this.gridKey = key;
    this.gridGroup.matrix.copy(this.mat);
    this.gridGroup.matrixWorldNeedsUpdate = true;
    const minor = [], maj = [];
    const n = Math.round(ext / step);
    for (let i = -n; i <= n; i++) {
      const x = cx + i * step, y = cy + i * step;
      const arr = Math.round((x - go[0]) / step) % 10 === 0 ? maj : minor;
      arr.push(x, cy - ext, 0, x, cy + ext, 0);
      const arr2 = Math.round((y - go[1]) / step) % 10 === 0 ? maj : minor;
      arr2.push(cx - ext, y, 0, cx + ext, y, 0);
    }
    const T = this.vp.gridStyle === "workplane" ? theme.c.wp : theme.c.lines;
    const mk = (arr, color, opacity) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
      const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
      l.renderOrder = 1;
      this.gridGroup.add(l);
    };
    mk(minor, T.minor, this.app.snapOn ? 0.9 : 0.45);
    mk(maj, T.major, 1);
  }
  // live X / Y readout next to the cursor
  showCoord() {
    const cur = this.cursor;
    if (!cur || !this.cursorPx || !this.input.root.hidden) { this.coord.hidden = true; return; }
    const p = this.applyTyped(cur.p);
    const step = this.snapStep();
    const dp = step && step < 1 ? Math.min(3, Math.ceil(-Math.log10(step))) : 1;
    this.coord.hidden = false;
    const SNAP_NAMES = { point: "Point", origin: "Origin", "face center": "Face center", "face corner": "Face corner", "face middle": "Middle of face edge", "face edge": "Along face edge", center: "Center", mid: "Midpoint", quad: "Quadrant", int: "Intersection", on: "On curve" };
    const what = SNAP_NAMES[cur.kind];
    const ddp = getUnit() === "in" ? 3 : dp;
    this.coord.textContent = (what ? what + " · " : "") + `${skDisp(p[0], ddp)}, ${skDisp(p[1], ddp)} ${getUnit()}`;
    this.coord.classList.toggle("snapped", !!what);
    this.coord.style.transform = `translate(${this.cursorPx[0] + 16}px, ${this.cursorPx[1] - 22}px)`;
  }

  // ------------------------------------------------------------ input box
  makeInput() {
    const root = el("div", { class: "sk-input", hidden: true });
    const fields = [0, 1].map((i) => {
      const lab = el("label", { class: "sk-f" });
      const name = el("span");
      const inp = el("input", { type: "text", inputmode: "decimal", autocomplete: "off", spellcheck: "false", id: "sk-field-" + i });
      lab.append(name, inp);
      root.append(lab);
      inp.addEventListener("keydown", (e) => this.inputKey(e, i));
      inp.addEventListener("input", () => { this.locked[i] = inp.value.trim() !== ""; this.preview(); });
      return { lab, name, inp };
    });
    const ok = el("button", { class: "sk-ok", type: "button", "aria-label": "Use these values", title: "Use these values (Enter)" }, "✓");
    ok.addEventListener("pointerdown", (e) => e.preventDefault());
    ok.addEventListener("click", () => { for (let i = 0; i < 2; i++) if (fields[i].inp.value.trim()) this.locked[i] = true; this.commitTyped(); });
    root.append(ok);
    this.locked = [false, false];
    return { root, fields };
  }
  showInput(names, values, at) {
    const f = this.input.fields;
    values = values.map((v, i) => (getUnit() === "in" && names[i] && /Length|Width|Height|Diameter|Radius/.test(names[i]) && v !== "" && v != null && isFinite(parseFloat(v)) ? skDisp(parseFloat(v)) : v));
    this.input.root.hidden = false;
    names.forEach((n, i) => {
      f[i].lab.hidden = false;
      f[i].name.textContent = n;
      if (!this.locked[i] && document.activeElement !== f[i].inp) f[i].inp.value = values[i] ?? "";
      if (!this.locked[i]) f[i].inp.placeholder = values[i] ?? "";
    });
    for (let i = names.length; i < 2; i++) f[i].lab.hidden = true;
    if (at) {
      const off = this.vp.touchMode ? 34 : 18;
      const x = Math.max(4, Math.min(at[0] + off, this.vp.w - 250)), y = Math.max(4, Math.min(at[1] + off, this.vp.h - 70));
      this.input.root.style.transform = `translate(${x}px, ${y}px)`;
    }
  }
  hideInput() {
    this.input.root.hidden = true;
    this.locked = [false, false];
    for (const f of this.input.fields) { f.inp.value = ""; }
    if (this.input.root.contains(document.activeElement)) this.vp.canvas.focus();
  }
  fieldVal(i) {
    if (!this.locked[i]) return null;
    const isAngle = /Angle|Sweep/.test(this.input.fields[i].name.textContent);
    const v = parseLength(this.input.fields[i].inp.value, isAngle ? "mm" : getUnit());
    return isFinite(v) ? v * (isAngle ? 1 : 1) : null;
  }
  inputKey(e, i) {
    if (e.key === "Tab") {
      e.preventDefault();
      const n = this.input.fields.filter((f) => !f.lab.hidden).length;
      const j = (i + (e.shiftKey ? -1 : 1) + n) % n;
      if (this.input.fields[i].inp.value.trim()) this.locked[i] = true;
      this.input.fields[j].inp.focus();
      this.input.fields[j].inp.select();
    } else if (e.key === "Enter") {
      e.preventDefault();
      this.commitTyped();
    } else if (e.key === "Escape") {
      e.preventDefault();
      this.escape();
    } else if ((e.key === "e" || e.key === "E") && !e.ctrlKey && !e.metaKey) {
      // E goes on to Extrude even while a value is being typed (any typed value is used first)
      e.preventDefault();
      if (this.input.fields.some((f) => f.inp.value.trim())) this.commitTyped();
      this.app.quickExtrude();
    }
    e.stopPropagation();
  }
  // typing a digit while drawing jumps into the first field
  typeKey(e) {
    if (this.input.root.hidden) return false;
    if (/^[0-9.\-]$/.test(e.key)) {
      const f = this.input.fields[0].inp;
      f.focus();
      f.value = "";
      return false; // let the key go into the field
    }
    if (e.key === "Tab") {
      e.preventDefault();
      this.input.fields[0].inp.focus();
      this.input.fields[0].inp.select();
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------ events
  down(e) {
    const sk = this.sketch;
    if (!sk) return false;
    const raw = this.to2d(e);
    if (!raw) return false;
    this.cursorPx = this.vp.local(e);
    this.lastTouch = !!(e && e.pointerType === "touch");
    const t = this.tool;
    if (t === "select") return this.selectDown(e, raw);
    if (t === "trim") { this.doTrim(raw); return true; }
    if (t === "dim") { this.dimClick(raw, e); return true; }
    if (t.startsWith("c-")) { this.constraintPick(this.pickEnt(raw)); return true; }
    if (t === "mirror") return sketchMirror.click(this, raw); // jumpstart-3d: sketch mirror
    if (t === "freehand") { this.freeDown(raw, e); return true; }
    if (t === "shape" && !shapesNow()) { this.needShapes(); return true; } // jumpstart-3d: startup weight
    if (e && e.pointerType && this.vp.touchMode && this.fingerDraws()) {
      this.fingerDown(e);
      // jumpstart-3d: the second click and later ones land where the finger lifts, so a pinch to zoom half way through a shape adds nothing to it
      if (this.state) { this.cursor = this.snap(raw, this.state.anchor); this.preview(); return true; }
    }
    this.clickAt(raw, e);
    return true;
  }
  clickAt(raw, e) { // jumpstart-3d: one click of a drawing tool (a press, or a finger lifting: see fingerLift)
    const s = this.snap(raw, this.state && this.state.anchor);
    const n0 = this.sketch.ents.length, had = !!this.state, tool = this.tool;
    this.click(s, e);
    // a shape finished with taps of a finger: the tool is put away (not lines: a chain of lines
    // goes on until a double tap)
    if (e && e.pointerType === "touch" && had && !this.state && tool === this.tool && tool !== "line" && (this.sketch?.ents.length || 0) > n0) this.releaseTool(tool);
    this.app.status && this.app.status(); // jumpstart-3d: stale hint. the status line follows every click (after the first corner it asks for the opposite one)
  }
  move(e) {
    if (!this.sketch) return;
    const raw = this.to2d(e);
    if (!raw) return;
    this.cursorPx = this.vp.local(e);
    this.rawCursor = raw;
    if (this.fdraw && !this.fdraw.moved && Math.hypot(e.clientX - this.fdraw.x, e.clientY - this.fdraw.y) > 12) {
      this.fdraw.moved = true;
      if (this.sel.size) { this.sel.clear(); this.app.onSketchSelection && this.app.onSketchSelection(); }
    }
    if (this.drag) return this.dragMove(raw, e);
    if (this.tool === "mirror") return sketchMirror.hover(this, raw); // jumpstart-3d: sketch mirror
    if (this.tool === "freehand") { this.freeMove(raw, e); return; }
    if (this.tool === "select" || this.tool === "trim" || this.tool === "dim" || this.tool.startsWith("c-")) {
      this.hover = this.pickEnt(raw);
      this.cursor = null;
      // the dimension being placed follows the pointer
      if (this.tool === "dim") this.dimPreview = this.dimPicks && this.dimPicks.length ? buildDim(this.sketch, this.dimPicks, raw) : null;
      this.redraw();
      return;
    }
    this.cursor = this.snap(raw, this.state && this.state.anchor);
    this.showCoord();
    this.preview();
  }
  up(e) {
    if (this.drag) this.dragEnd();
    if (this.free) this.freeUp();
    if (this.fdraw) this.fingerLift(e, !!e && e.type === "pointercancel"); // jumpstart-3d: a cancelled touch draws nothing
  }

  // ------------------------------------------------------------ drawing with a finger
  // On a touch screen a drawing tool takes a finger drag: the press is the first click (a corner,
  // a center, a line's start), dragging shows the shape and lifting is the second click. Taps
  // still work click by click (a chain of lines, three-click arcs). The shape just drawn is
  // picked, and pinching it with two fingers makes it bigger or smaller.
  fingerDraws() {
    return !["select", "trim", "dim", "freehand", "text", "point", "mirror"].includes(this.tool) && !this.tool.startsWith("c-");
  }
  fingerDown(e) {
    const sk = this.sketch;
    // (what's picked stays picked until this finger really draws: it may be the first finger of a
    // pinch that sizes it)
    this.fdraw = { x: e.clientX, y: e.clientY, moved: false, fresh: !this.state, before: new Set(sk.ents.map((x) => x.id)), touch: e.pointerType === "touch" };
    if (!this.fingerTold) {
      this.fingerTold = true;
      this.app.toast && this.app.toast("Draw with a finger: press, drag and lift. Pinch a shape you drew to make it bigger or smaller. Two fingers elsewhere move and zoom the view.");
    }
  }
  fingerLift(e, early) {
    const f = this.fdraw;
    this.fdraw = null;
    if (f && !f.fresh) { const q = !early && this.state && e && this.to2d(e); if (q) this.clickAt(q, e); return; } // jumpstart-3d: a later click, where the finger lifts
    // a second finger came down before the first one moved: that's a pinch, not a shape
    if (f && early && (!f.moved || e)) { this.state = null; this.hideInput(); this.redraw(); return; }
    if (!f || !f.moved || !this.state) return;
    // the second click goes where the finger let go (or where the shape got to, when a second
    // finger came down)
    const raw = e ? this.to2d(e) : this.cursor ? this.cursor.p : this.rawCursor;
    if (!raw) return;
    const s = e ? this.snap(raw, this.state.anchor) : (this.cursor || { p: raw });
    const tool = this.tool;
    this.click(s, e || {});
    // a line drawn with a finger ends where the finger lifts, and the Line tool stays ready for
    // the next one (drag after drag)
    if (tool === "line" && this.state) { this.state = null; this.hideInput(); }
    if (tool === "line" && this.tool !== "line") this.setTool("line");
    // pick what was just drawn
    const sk = this.sketch;
    if (sk) {
      const made = sk.ents.filter((x) => !f.before.has(x.id)).map((x) => x.id);
      // drawn with a finger and finished: the tool is put away, so the next touch turns the view
      // (tap the tool again, or press its key, to draw another); the shape stays picked
      if (made.length && !this.state && f.touch) this.releaseTool(tool);
      if (made.length && !this.state) { this.sel = new Set(made); this.redraw(); this.app.onSketchSelection && this.app.onSketchSelection(); }
    }
    this.app.status && this.app.status(); // jumpstart-3d: stale hint
  }

  // ------------------------------------------------------------ pinch to size
  // Two fingers on (or around) the picked shapes: spreading them makes the shapes bigger,
  // pinching smaller, about their middle. Dimensions on them scale along.
  pinchStart(c, pts) {
    const sk = this.sketch;
    if (!sk || !this.sel.size || this.state || this.drag) return false;
    const ents = sk.ents.filter((x) => this.sel.has(x.id));
    const P = new Map(sk.pts.map((q) => [q.id, q]));
    const pids = new Set();
    for (const x of ents) for (const id of entPts(x)) pids.add(id);
    // the shapes' box on screen, with room for fingers
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const corners = [];
    for (const x of ents) {
      if (x.t === "circle") { const q = P.get(x.c); if (q) corners.push([q.x - x.r, q.y - x.r], [q.x + x.r, q.y + x.r]); }
      else for (const id of entPts(x)) { const q = P.get(id); if (q) corners.push([q.x, q.y]); }
      if (x.t === "text") { const q = P.get(x.p), b = q && textBounds({ str: x.str, size: x.size || 10, x: q.x, y: q.y, angle: x.angle || 0, font: x.font || "sans" }); if (b) corners.push([b.minX, b.minY], [b.maxX, b.maxY]); } // jumpstart-3d: a text is as big as its letters, not as its one point
      if (x.t === "arc") { const cc = P.get(x.c), a = P.get(x.a); if (cc && a) { const r = Math.hypot(a.x - cc.x, a.y - cc.y); corners.push([cc.x - r, cc.y - r], [cc.x + r, cc.y + r]); } }
    }
    if (!corners.length) return false;
    let mx0 = Infinity, my0 = Infinity, mx1 = -Infinity, my1 = -Infinity;
    for (const [x, y] of corners) {
      mx0 = Math.min(mx0, x); my0 = Math.min(my0, y); mx1 = Math.max(mx1, x); my1 = Math.max(my1, y);
      const q = this.vp.project(new THREE.Vector3(x, y, 0).applyMatrix4(this.mat));
      x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]);
    }
    if (!(Math.max(mx1 - mx0, my1 - my0) > 1e-6)) return false; // jumpstart-3d: only a point is picked: it has no size, so the pinch zooms the view
    const pad = 60;
    const inside = (p) => { const [lx, ly] = this.vp.local(p); return lx > x0 - pad && lx < x1 + pad && ly > y0 - pad && ly < y1 + pad; };
    if (!inside(c) && !(pts || []).some(inside)) return false;
    const mid = [(mx0 + mx1) / 2, (my0 + my1) / 2];
    // a circle on its own grows about its center
    if (ents.length === 1 && ents[0].t === "circle") { const q = P.get(ents[0].c); if (q) { mid[0] = q.x; mid[1] = q.y; } }
    // jumpstart-3d: a point that stays put (on the origin, Fixed, or a face's own edge) is what the shapes grow about; with two of them, or with a
    // dimension that follows a parameter, sizing by hand would fight the sketch, so the pinch zooms the view instead
    const held = [...pids].filter((id) => isPinned(sk, id)), eids = new Set(ents.map((x) => x.id));
    if (held.length > 1 || (sk.cons || []).some((k) => k.t === "dim" && k.expr && k.k !== "ang" && this.dimWithin(k, pids, eids))) return false;
    if (held.length) { const q = P.get(held[0]); mid[0] = q.x; mid[1] = q.y; }
    this.pinchSt = {
      id: this.active, mid, k: 1,
      orig: new Map([...pids].map((id) => { const q = P.get(id); return [id, [q.x, q.y]]; }).filter((x) => x[1])),
      ents: new Set(ents.map((x) => x.id)), size0: Math.max(mx1 - mx0, my1 - my0),
    };
    this.vp.canvas.style.cursor = "default";
    return true;
  }
  // jumpstart-3d: does this dimension measure only these points and shapes?
  dimWithin(c, pids, eids) {
    const refs = [c.p1, c.p2, c.p].filter(Boolean), es = [c.e, c.e1, c.e2].filter(Boolean);
    return refs.length + es.length > 0 && refs.every((id) => pids.has(id)) && es.every((id) => eids.has(id));
  }
  pinchMove(k) {
    const ps = this.pinchSt;
    if (!ps) return;
    // never so small it vanishes; steps of 1% so the sizes come out tidy
    k = Math.max(0.05, Math.round(k * 100) / 100);
    k = Math.max(k, Math.min(1, 0.5 / ps.size0)); // jumpstart-3d: a shape already under 0.5 mm does not jump up to it
    ps.k = k;
    store.setPreview((doc) => {
      const sk = findSketch(doc, ps.id);
      if (!sk) return;
      for (const q of sk.pts) if (ps.orig.has(q.id)) { const o = ps.orig.get(q.id); q.x = ps.mid[0] + (o[0] - ps.mid[0]) * k; q.y = ps.mid[1] + (o[1] - ps.mid[1]) * k; }
      const pidsIn = new Set(ps.orig.keys());
      for (const x of sk.ents) if (ps.ents.has(x.id)) {
        if (x.t === "circle") x.r *= k;
        if (x.t === "text" && x.size) x.size *= k;
      }
      // a dimension measuring only what's being sized grows along with it
      for (const c of sk.cons || []) {
        if (c.t !== "dim" || c.k === "ang") continue;
        if (this.dimWithin(c, pidsIn, ps.ents)) c.v *= k;
      }
      solveSketch(sk, pidsIn);
      normalizeSketch(sk);
      applyParams(doc); // jumpstart-3d: parameters. whatever is worked out from a dimension that grew follows in the same step
    });
    this.redraw();
  }
  pinchEnd() {
    const ps = this.pinchSt;
    this.pinchSt = null;
    if (!ps) return;
    if (Math.abs(ps.k - 1) < 0.005) { store.setPreview(null); this.redraw(); return; }
    store.commitPreview("Resize sketch shapes");
    this.redraw();
    this.app.toast && this.app.toast(`Sized to ${Math.round(ps.k * 100)}%`);
  }

  // ------------------------------------------------------------ freehand
  // Draw with a finger, a pen or the mouse. The stroke is evened out and, with Smart shapes on,
  // a nearly straight stroke becomes a line, a round one a circle, a rough box a rectangle and a
  // few straight strokes joined at corners straight lines; anything else becomes a smooth spline
  // with editable points. Its ends join points already in the sketch when they start or stop on one.
  freeDown(raw, e) {
    const s = this.snap(raw, null);
    this.free = { pts: [s.pid ? s.p : raw], startPid: s.pid || null, pen: e && e.pointerType === "pen", touch: e && e.pointerType === "touch" };
    this.redraw();
  }
  freeMove(raw, e) {
    const f = this.free;
    this.cursor = null;
    if (!f) { this.freeHover = raw; this.redraw(); return; }
    const last = f.pts[f.pts.length - 1];
    const step = this.px() * 1.5;
    // pointer events can bunch several samples into one (a pen at 240 Hz): take them all
    const list = e && e.getCoalescedEvents ? e.getCoalescedEvents().map((c) => this.to2d(c)).filter(Boolean) : [];
    for (const q of list.length ? list : [raw]) if (Math.hypot(q[0] - last[0], q[1] - last[1]) >= step) { f.pts.push(q); }
    this.redraw();
  }
  freeUp() {
    const f = this.free;
    this.free = null;
    if (!f || f.pts.length < 3) { this.redraw(); return; }
    const end = this.snap(f.pts[f.pts.length - 1], null);
    const pts = f.pts.slice();
    if (end.pid) pts[pts.length - 1] = end.p;
    const opt = this.freeOpts || (this.freeOpts = { smart: true, smooth: 0.5 });
    const shape = recognizeStroke(pts, { smart: opt.smart, smooth: opt.smooth, tol: this.px() * 18 });
    if (!shape) { this.redraw(); return; }
    const startPid = f.startPid, endPid = end.pid || null;
    const label = { line: "Freehand line", circle: "Freehand circle", rect: "Freehand rectangle", poly: "Freehand lines", spline: "Freehand curve" }[shape.kind];
    this.edit(label, (sk) => {
      const P = (p, pid) => (pid && sk.pts.some((x) => x.id === pid) ? pid : addPt(sk, p));
      if (shape.kind === "line") sk.ents.push({ id: uid("e"), t: "line", a: P(shape.a, startPid), b: P(shape.b, endPid) });
      else if (shape.kind === "circle") sk.ents.push({ id: uid("e"), t: "circle", c: addPt(sk, shape.c), r: shape.r });
      else if (shape.kind === "rect") {
        const [a, b] = [shape.a, shape.b];
        const ids = [a, [b[0], a[1]], b, [a[0], b[1]]].map((q) => addPt(sk, q));
        const L = [0, 1, 2, 3].map((i) => { const e = { id: uid("e"), t: "line", a: ids[i], b: ids[(i + 1) % 4] }; sk.ents.push(e); return e.id; });
        sk.cons = sk.cons || [];
        L.forEach((id, i) => sk.cons.push({ id: uid("k"), t: i % 2 ? "vertical" : "horizontal", e1: id }));
      } else if (shape.kind === "poly") {
        const n = shape.closed ? shape.pts.length - 1 : shape.pts.length;
        const ids = shape.pts.slice(0, n).map((q, i) => (i === 0 ? P(q, startPid) : i === n - 1 && !shape.closed ? P(q, endPid) : addPt(sk, q)));
        for (let i = 0; i < n - (shape.closed ? 0 : 1); i++) sk.ents.push({ id: uid("e"), t: "line", a: ids[i], b: ids[(i + 1) % n] });
      } else {
        const ids = shape.pts.map((q, i) => (i === 0 && !shape.closed ? P(q, startPid) : i === shape.pts.length - 1 && !shape.closed ? P(q, endPid) : addPt(sk, q)));
        sk.ents.push({ id: uid("e"), t: "spline", pts: ids, closed: !!shape.closed && ids.length >= 3 });
      }
    });
    // drawn with a finger: the tool is put away, so the next touch turns the view
    if (f.touch) this.releaseTool("freehand");
    this.redraw();
    this.app.status && this.app.status();
  }

  pickEnt(raw) {
    const hit = this.pickEnt0(raw);
    // in Select, fixed (projected) edges and points under a text don't stop you grabbing the text
    if (this.tool === "select" && hit && hit !== "origin") {
      const sk = this.sketch;
      const fixed = hit.startsWith("pt:") ? sk.ents.some((x) => x.proj && entPts(x).includes(hit.slice(3))) && !sk.ents.some((x) => !x.proj && x.t !== "text" && entPts(x).includes(hit.slice(3))) : !!(sk.ents.find((x) => x.id === hit) || {}).proj;
      if (fixed) {
        const tol = this.vp.tol(7) * this.px();
        for (const t of sketchTexts(sk)) {
          const b = textBounds(t.spec);
          if (raw[0] > b.minX - tol && raw[0] < b.maxX + tol && raw[1] > b.minY - tol && raw[1] < b.maxY + tol) return t.id;
        }
      }
    }
    return hit;
  }
  pickEnt0(raw) {
    const sk = this.sketch;
    const tol = this.vp.tol(7) * this.px();
    let best = null, bd = tol;
    for (const c of resolveSketch(sk)) {
      const d = distToCurve(c, raw);
      if (d < bd) { bd = d; best = c.id; }
    }
    // points take priority in select mode and for point constraints
    // jumpstart-3d: fixed constraint
    if (this.tool === "c-fixed" || this.tool === "select" || this.tool === "dim" || this.tool === "c-coincident" || this.tool === "c-horizontal" || this.tool === "c-vertical" || this.tool === "c-midpoint") {
      const already = new Set((this.cpicks || []).map((k) => k.pid).filter(Boolean));
      for (const p of sk.pts) if (Math.hypot(p.x - raw[0], p.y - raw[1]) < tol && !sk.ents.some((e) => e.t === "text" && e.p === p.id) && !(this.tool === "c-coincident" && already.has(p.id) && Math.hypot(raw[0], raw[1]) < tol)) return "pt:" + p.id;
    }
    // the sketch origin can be picked to pin a point on it (Coincident)
    if (this.tool === "c-coincident" && Math.hypot(raw[0], raw[1]) < tol) return "origin";
    if (best) return best;
    // texts: anywhere inside their bounds
    for (const t of sketchTexts(sk)) {
      const b = textBounds(t.spec);
      if (raw[0] > b.minX - tol && raw[0] < b.maxX + tol && raw[1] > b.minY - tol && raw[1] < b.maxY + tol) return t.id;
    }
    return null;
  }

  // ------------------------------------------------------------ tool clicks
  click(s, e) {
    const t = this.tool;
    const st = this.state;
    const p = this.applyTyped(s.p);
    if (t === "point") {
      this.edit("Sketch point", (sk) => { const id = addPt(sk, p); sk.ents.push({ id: uid("e"), t: "point", p: id }); });
      return;
    }
    if (t === "text") {
      // drop a text at the click (left end of its baseline), then edit it in the palette
      const id = uid("e");
      this.edit("Text", (sk) => { const pid = addPt(sk, p); sk.ents.push({ id, t: "text", p: pid, str: "Text", size: 10, angle: 0, font: "sans" }); });
      this.setTool("select");
      this.sel = new Set([id]);
      this.redraw();
      this.app.onSketchSelection && this.app.onSketchSelection();
      setTimeout(() => { const f = document.getElementById("pal-text"); if (f) { f.focus(); f.select(); } }, 30);
      return;
    }
    if (t === "spline") {
      // click fit points; click the first point to close, double-click / Enter / Esc to finish
      if (!st) {
        this.state = { anchor: p, start: p, fit: [p], pids: [s.pid || null], step: 1 };
        this.preview();
        return;
      }
      const last = st.fit[st.fit.length - 1];
      if (st.fit.length >= 3 && d2(p, st.fit[0]) < 1e-6) { st.closed = true; this.finishSpline(); this.setTool("select"); return; }
      if (d2(p, last) < 1e-6) return this.finishSpline();
      st.fit.push(p); st.pids.push(s.pid || null); st.anchor = p;
      this.preview();
      return;
    }
    if (!st) {
      // first click
      this.state = { anchor: s.p, start: s.p, startPid: s.pid || null, lastPid: s.pid || null, step: 1, chainStart: s.p };
      this.locked = [false, false];
      for (const f of this.input.fields) f.inp.value = "";
      this.preview();
      return;
    }
    if (t === "line") {
      if (d2(st.anchor, p) < 1e-6) return;
      const closes = st.chainStart && d2(p, st.chainStart) < 1e-6 && st.segs > 0;
      this.edit("Line", (sk) => {
        const a = st.lastPid && sk.pts.find((q) => q.id === st.lastPid) ? st.lastPid : addPt(sk, st.anchor);
        const b = addPt(sk, p);
        sk.ents.push({ id: uid("e"), t: "line", a, b });
        st.lastPid = b;
      });
      st.segs = (st.segs || 0) + 1;
      // one line each time: the Line tool puts itself down; press L (or pick Line) for the next
      void closes;
      return this.done();
      st.anchor = p;
      this.locked = [false, false];
      for (const f of this.input.fields) f.inp.value = "";
      this.vp.canvas.focus();
      this.preview();
      return;
    }
    if (t === "rect3") {
      // 1st click: corner, 2nd: end of the first side, 3rd: how wide
      if (st.step === 1) {
        if (d2(st.start, p) < 1e-6) return;
        st.end = p; st.step = 2; st.anchor = null;
        this.locked = [false, false];
        for (const f of this.input.fields) f.inp.value = "";
        this.preview();
        return;
      }
      const q = this.rect3Corners(st, p);
      if (!q) return;
      this.edit("Rectangle", (sk) => {
        const ids = q.map((c) => addPt(sk, c));
        const L = [0, 1, 2, 3].map((i) => { const e = { id: uid("e"), t: "line", a: ids[i], b: ids[(i + 1) % 4] }; sk.ents.push(e); return e.id; });
        // square corners and opposite sides parallel, at any angle (like Fusion)
        sk.cons = sk.cons || [];
        sk.cons.push({ id: uid("k"), t: "perpendicular", e1: L[0], e2: L[1] }, { id: uid("k"), t: "parallel", e1: L[0], e2: L[2] }, { id: uid("k"), t: "parallel", e1: L[1], e2: L[3] });
      });
      return this.done();
    }
    if (t === "rect" || t === "rectc") {
      const [a, b] = this.rectCorners(st.start, p);
      if (Math.abs(a[0] - b[0]) < 1e-6 || Math.abs(a[1] - b[1]) < 1e-6) return;
      const centered = t === "rectc", center = st.start;
      this.edit("Rectangle", (sk) => {
        const ids = [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]].map((q) => addPt(sk, q));
        const L = [0, 1, 2, 3].map((i) => { const e = { id: uid("e"), t: "line", a: ids[i], b: ids[(i + 1) % 4] }; sk.ents.push(e); return e.id; });
        // sides stay horizontal and vertical, so the corners stay square (like Fusion)
        sk.cons = sk.cons || [];
        L.forEach((id, i) => sk.cons.push({ id: uid("k"), t: i % 2 ? "vertical" : "horizontal", e1: id }));
        if (centered) {
          // a center rectangle keeps its center: a construction diagonal with the center point at its middle
          const diag = { id: uid("e"), t: "line", a: ids[0], b: ids[2], cons: true };
          sk.ents.push(diag);
          const cp = addPt(sk, center);
          sk.ents.push({ id: uid("e"), t: "point", p: cp });
          sk.cons.push({ id: uid("k"), t: "midpoint", p: cp, e: diag.id });
        }
      });
      return this.done();
    }
    if (t === "circle") {
      const r = this.circleR(st.start, p);
      if (r < 1e-6) return;
      this.edit("Circle", (sk) => sk.ents.push({ id: uid("e"), t: "circle", c: addPt(sk, st.start), r }));
      return this.done();
    }
    if (t === "polygon") {
      const pts = this.polyPts(st.start, p);
      if (!pts) return;
      this.edit("Polygon", (sk) => {
        const ids = pts.map((q) => addPt(sk, q));
        for (let i = 0; i < ids.length; i++) sk.ents.push({ id: uid("e"), t: "line", a: ids[i], b: ids[(i + 1) % ids.length] });
      });
      return this.done();
    }
    if (t === "shape") {
      const loops = this.shapeLoops(st.start, p);
      if (!loops) return;
      const sh = shapesNow().shapeById(this.shapeKind);
      this.edit(sh.name, (sk) => addShapeLoops(sk, loops));
      return this.done();
    }
    if (t === "arc3") {
      if (st.step === 1) { if (d2(st.start, p) < 1e-6) return; st.end = p; st.step = 2; st.anchor = null; this.preview(); return; }
      const arc = arcFrom3(st.start, st.end, p);
      if (!arc) return;
      this.edit("Arc", (sk) => {
        const c = addPt(sk, arc.c);
        const a = addPt(sk, arc.ccw ? st.start : st.end), b = addPt(sk, arc.ccw ? st.end : st.start);
        sk.ents.push({ id: uid("e"), t: "arc", c, a, b });
      });
      return this.done();
    }
    if (t === "arcc") {
      if (st.step === 1) {
        if (d2(st.start, p) < 1e-6) return;
        st.a = p; st.step = 2; st.anchor = null;
        this.locked = [false, false];
        this.preview();
        return;
      }
      const end = this.arcEnd(st, p);
      this.edit("Arc", (sk) => {
        const c = addPt(sk, st.start), a = addPt(sk, st.a), b = addPt(sk, end);
        sk.ents.push({ id: uid("e"), t: "arc", c, a, b });
      });
      return this.done();
    }
  }
  done() {
    const wasLine = this.tool === "line" && this.state && this.state.segs > 0;
    this.state = null;
    this.hideInput();
    this.vp.canvas.focus();
    // a finished line puts the Line tool down: pick it again (or press L) for the next one
    if (wasLine) { this.setTool("select"); this.app.status && this.app.status(); return; }
    this.redraw();
    this.app.status && this.app.status();
  }
  // A shape drawn with a finger is finished: put the tool away (the sketch stays open), so a
  // finger on the screen turns the view again. The tool comes back from the toolbar or its key.
  releaseTool(tool) {
    if (this.tool !== tool || this.tool === "select") return;
    this.setTool("select");
    if (!this.releaseTold) {
      this.releaseTold = true;
      const LABEL = { rect: "Rectangle", rect3: "Rectangle", rectc: "Rectangle", circle: "Circle", arc3: "Arc", arcc: "Arc", polygon: "Polygon", line: "Line", spline: "Spline", shape: "Shapes", freehand: "Freehand" };
      const KEY = { rect: "R", rect3: "R", rectc: "R", circle: "C", line: "L", arc3: "A", polygon: "P", freehand: "H" };
      const name = LABEL[tool] || "the tool", key = KEY[tool];
      this.app.toast && this.app.toast(`Done: ${name} put away, so your finger turns the view. Tap ${name}${key ? ` (or press ${key})` : ""} to draw another.`);
    }
  }
  finishChain() {
    if (this.tool === "line" && this.state && this.lastTouch) { this.done(); this.releaseTool("line"); return; }
    if (this.tool === "line" && this.state) this.done();
    if (this.tool === "spline" && this.state) this.finishSpline();
  }
  finishSpline() {
    const st = this.state;
    if (st && st.fit && st.fit.length >= 2) {
      const closed = !!st.closed && st.fit.length >= 3;
      this.edit("Spline", (sk) => {
        const ids = st.fit.map((q, i) => (st.pids[i] && sk.pts.some((x) => x.id === st.pids[i]) ? st.pids[i] : addPt(sk, q)));
        sk.ents.push({ id: uid("e"), t: "spline", pts: ids, closed });
      });
    }
    this.done();
  }
  escape() {
    if (this.dimPicks && this.dimPicks.length) { this.dimPicks = []; this.dimPreview = null; this.redraw(); return true; }
    if (this.state && this.tool === "spline") { this.finishSpline(); return true; }
    if (this.state) { this.done(); return true; }
    if (this.tool === "mirror") { this.setTool("select"); return true; } // jumpstart-3d: sketch mirror (Esc cancels, the picked shapes stay)
    if (this.sel.size) { this.sel.clear(); this.redraw(); this.app.onSketchSelection && this.app.onSketchSelection(); return true; }
    if (this.tool !== "select") { this.setTool("select"); return true; }
    return false;
  }

  mirrorHint() { return sketchMirror.hint(this); } // jumpstart-3d: sketch mirror

  // typed value overrides for the second point
  applyTyped(p) {
    const st = this.state;
    if (!st) return p;
    const t = this.tool;
    const v0 = this.fieldVal(0), v1 = this.fieldVal(1);
    if (t === "line") {
      const a = st.anchor;
      let L = d2(a, p), ang = Math.atan2(p[1] - a[1], p[0] - a[0]);
      if (v0 != null) L = v0;
      if (v1 != null) ang = v1 * DEG;
      return [a[0] + L * Math.cos(ang), a[1] + L * Math.sin(ang)];
    }
    if (t === "rect3" && st.step === 1) {
      const a = st.start;
      let L = d2(a, p), ang = Math.atan2(p[1] - a[1], p[0] - a[0]);
      if (v0 != null) L = v0;
      if (v1 != null) ang = v1 * DEG;
      return [a[0] + L * Math.cos(ang), a[1] + L * Math.sin(ang)];
    }
    if (t === "rect3" && st.step === 2 && v0 != null) {
      const n = this.rect3Normal(st);
      if (!n) return p;
      const side = (p[0] - st.start[0]) * n[0] + (p[1] - st.start[1]) * n[1] >= 0 ? 1 : -1;
      return [st.end[0] + n[0] * v0 * side, st.end[1] + n[1] * v0 * side];
    }
    if (t === "rect") {
      const sx = Math.sign(p[0] - st.start[0]) || 1, sy = Math.sign(p[1] - st.start[1]) || 1;
      return [v0 != null ? st.start[0] + sx * v0 : p[0], v1 != null ? st.start[1] + sy * v1 : p[1]];
    }
    if (t === "rectc") {
      return [v0 != null ? st.start[0] + v0 / 2 : p[0], v1 != null ? st.start[1] + v1 / 2 : p[1]];
    }
    if (t === "circle" && v0 != null) {
      const ang = Math.atan2(p[1] - st.start[1], p[0] - st.start[0]) || 0;
      return [st.start[0] + (v0 / 2) * Math.cos(ang), st.start[1] + (v0 / 2) * Math.sin(ang)];
    }
    if (t === "shape" && v0 != null) {
      const ang = Math.atan2(p[1] - st.start[1], p[0] - st.start[0]) || 0;
      return [st.start[0] + (v0 / 2) * Math.cos(ang), st.start[1] + (v0 / 2) * Math.sin(ang)];
    }
    if (t === "polygon" && v0 != null) {
      const ang = Math.atan2(p[1] - st.start[1], p[0] - st.start[0]) || Math.PI / 2;
      return [st.start[0] + v0 * Math.cos(ang), st.start[1] + v0 * Math.sin(ang)];
    }
    if (t === "arcc" && st.step === 1 && v0 != null) {
      const ang = Math.atan2(p[1] - st.start[1], p[0] - st.start[0]) || 0;
      return [st.start[0] + v0 * Math.cos(ang), st.start[1] + v0 * Math.sin(ang)];
    }
    return p;
  }
  commitTyped() {
    if (!this.state) return;
    if (this.tool === "spline") return this.finishSpline();
    const p = this.cursor ? this.cursor.p : this.state.anchor || this.state.start;
    this.click({ p }, null);
  }
  rect3Normal(st) {
    const dx = st.end[0] - st.start[0], dy = st.end[1] - st.start[1], L = Math.hypot(dx, dy);
    return L > 1e-9 ? [-dy / L, dx / L] : null;
  }
  // corners of a 3-point rectangle: first side start→end, width from the third point
  rect3Corners(st, p) {
    const n = this.rect3Normal(st);
    if (!n) return null;
    const h = (p[0] - st.end[0]) * n[0] + (p[1] - st.end[1]) * n[1];
    if (Math.abs(h) < 1e-6) return null;
    const a = st.start, b = st.end;
    return [a, b, [b[0] + n[0] * h, b[1] + n[1] * h], [a[0] + n[0] * h, a[1] + n[1] * h]];
  }
  rectCorners(s, p) {
    if (this.tool === "rectc") return [[2 * s[0] - p[0], 2 * s[1] - p[1]], p];
    return [s, p];
  }
  circleR(c, p) { return d2(c, p); }
  // the shape being placed: centred where you clicked; its size is twice the distance to the
  // pointer (or typed); upright unless an angle is typed or set
  shapeLoops(c, p) {
    const M = shapesNow(); // jumpstart-3d: startup weight
    const size = this.fieldVal(0) ?? 2 * d2(c, p);
    if (!M || !(size > 1e-6)) return null;
    const ang = this.fieldVal(1) ?? this.shapeAngle ?? 0;
    return M.placeShape(M.shapeById(this.shapeKind), c, size, ang * DEG, this.shapeFlip);
  }
  polyPts(c, p) {
    const r = d2(c, p);
    if (r < 1e-6) return null;
    const n = Math.max(3, Math.min(64, Math.round(this.fieldVal(1) ?? this.polySides)));
    this.polySides = n;
    const a0 = Math.atan2(p[1] - c[1], p[0] - c[0]);
    const pts = [];
    for (let i = 0; i < n; i++) pts.push([c[0] + r * Math.cos(a0 + (i / n) * Math.PI * 2), c[1] + r * Math.sin(a0 + (i / n) * Math.PI * 2)]);
    return pts;
  }
  arcEnd(st, p) {
    const c = st.start, r = d2(c, st.a);
    const a0 = Math.atan2(st.a[1] - c[1], st.a[0] - c[0]);
    let ang = Math.atan2(p[1] - c[1], p[0] - c[0]);
    const sweep = this.fieldVal(1);
    if (sweep != null) ang = a0 + sweep * DEG;
    return [c[0] + r * Math.cos(ang), c[1] + r * Math.sin(ang)];
  }

  edit(label, fn) {
    const id = this.active;
    // drawing something new: points dropped on the origin or a line's middle stay there
    const drawing = /^(Line|Rectangle|Circle|Arc|Polygon|Spline|Sketch point|Slot|Ellipse)$/.test(label);
    // closed shapes before this edit (so a newly closed one can be told apart)
    const sk0 = drawing && this.app.onShapeClosed ? findSketch(store.doc, id) : null;
    const before = sk0 ? { loops: new Set(userLoops(sk0).map((l) => l.key)), regs: new Set(regionsFor(sk0).map((r) => r.key)) } : null;
    // jumpstart-3d: sketch solver. A constraint or dimension edit that leaves the sketch unsolvable is refused: nothing changes and a toast names the clash.
    // One that only repeats others is kept, with a warning. A sketch that already clashed before the edit may keep its old clash, but no new one (editVerdict in sketchsolve.js decides).
    const guarded = /^(?!Delete).*constraint$|^(Dimension|Edit dimension)$/.test(label);
    let refused = false, note = null;
    store.update((doc) => {
      const sk = findSketch(doc, id);
      const was = guarded ? { pre: solveSketch(JSON.parse(JSON.stringify({ pts: sk.pts, ents: sk.ents, cons: sk.cons || [] }))), cons: new Map((sk.cons || []).map((c) => [c.id, conKey(c)])) } : null;
      const oldPts = drawing ? new Set(sk.pts.map((q) => q.id)) : null, oldEnts = drawing ? new Set(sk.ents.map((e) => e.id)) : null;
      fn(sk);
      if (drawing) autoConstrain(sk, oldPts, oldEnts);
      pruneConstraints(sk);
      const st = solveSketch(sk, this.keepPts || new Set());
      normalizeSketch(sk);
      if (guarded) {
        const v = editVerdict(was.pre, st, was.cons, sk.cons);
        note = v.toast;
        if (v.refuse) { refused = true; return false; }
      }
    }, label);
    if (note && this.app.toast) this.app.toast(note);
    // end jumpstart-3d
    if (before) {
      const sk1 = findSketch(store.doc, id);
      if (sk1) {
        // the shapes you just closed (drawn lines only), and every profile inside them
        const loops = new Set(userLoops(sk1).filter((l) => !before.loops.has(l.key)).map((l) => "u:" + l.key));
        const regs = regionsFor(sk1), own = regionOwners(sk1);
        const fresh = regs.filter((r, i) => loops.has(own[i])).map((r) => r.key);
        // (a line that closes a profile only together with a face's outline: Extrude opens, nothing picked)
        if (fresh.length || regs.some((r) => !before.regs.has(r.key))) this.app.onShapeClosed(id, fresh);
      }
    }
    return { refused, toasted: !!note }; // jumpstart-3d: sketch solver
  }

  // ------------------------------------------------------------ select & drag
  selectDown(e, raw) {
    const hit = this.pickEnt(raw), selBefore = new Set(this.sel); // jumpstart-3d: selBefore: put back when a second finger makes it a pinch
    if (!hit) {
      if (!e.shiftKey) this.sel.clear();
      this.redraw();
      this.app.onSketchSelection && this.app.onSketchSelection();
      return true;
    }
    if (e.shiftKey) { this.sel.has(hit) ? this.sel.delete(hit) : this.sel.add(hit); }
    else if (!this.sel.has(hit)) { this.sel.clear(); this.sel.add(hit); }
    this.app.onSketchSelection && this.app.onSketchSelection();
    // start drag
    const sk = this.sketch;
    let pids = [];
    if (hit.startsWith("pt:")) pids = [hit.slice(3)];
    else {
      const ent = sk.ents.find((x) => x.id === hit);
      if (ent && !ent.proj) pids = entPts(ent);
      if (ent && ent.t === "arc") pids = [ent.c, ent.a, ent.b];
    }
    if (pids.some((pid) => sk.ents.some((x) => x.proj && entPts(x).includes(pid)))) pids = [];
    // jumpstart-3d: fixed constraint. A pinned point (on the origin, or Fixed) stays and the solver moves the rest about it: a drag is refused only when the grabbed point is pinned, or when every point of the shape is
    else if (hit.startsWith("pt:") ? isPinned(sk, pids[0]) : pids.length && pids.every((pid) => isPinned(sk, pid))) pids = [];
    const textEnt = !hit.startsWith("pt:") && sk.ents.find((x) => x.id === hit && x.t === "text");
    this.drag = { start: raw, pids, orig: new Map(sk.pts.filter((p) => pids.includes(p.id)).map((p) => [p.id, [p.x, p.y]])), moved: false, hit, add: e.shiftKey, text: textEnt ? textEnt.id : null, selBefore };
    this.redraw();
    return true;
  }
  dragMove(raw, e) {
    const d = this.drag;
    if (!d.pids.length) return;
    let delta;
    if (d.text) {
      // a text keeps where you grabbed it; its middle snaps (face center, origin, points, shape
      // centers, the grid), or it moves freely with Snap off or while Alt is held
      const ent = this.sketch.ents.find((x) => x.id === d.text), o = d.orig.get(d.pids[0]);
      const free = [raw[0] - d.start[0], raw[1] - d.start[1]];
      const snapOn = this.app.snapOn !== !!(e && e.altKey);
      if (!snapOn) { delta = free; this.cursor = null; }
      else {
        const b = textBounds({ str: ent.str, size: ent.size || 10, x: o[0], y: o[1], angle: ent.angle || 0, font: ent.font || "sans" });
        const mid = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
        const want = [mid[0] + free[0], mid[1] + free[1]];
        const s = this.snap(want, null, { exclude: new Set(d.pids), excludeEnt: new Set([d.text]) });
        // line the middle up with the face center or the origin along one direction when close
        const tol = this.vp.tol(9) * this.px();
        const lines = [[0, 0], ...(this.sketch.faceCenter ? [this.sketch.faceCenter] : [])];
        const out = [...s.p];
        if (s.kind === "grid" || s.kind === "free" || !s.kind) for (const c of lines) { if (Math.abs(want[0] - c[0]) < tol) out[0] = c[0]; if (Math.abs(want[1] - c[1]) < tol) out[1] = c[1]; }
        delta = [out[0] - mid[0], out[1] - mid[1]];
        this.cursor = { ...s, p: out };
      }
    } else if (d.pids.length === 1) {
      const s = this.snap(raw, null, { exclude: new Set(d.pids) });
      const o = d.orig.get(d.pids[0]);
      delta = [s.p[0] - o[0], s.p[1] - o[1]];
      this.cursor = s;
    } else {
      const g = this.snapStep();
      delta = [round(raw[0] - d.start[0], g), round(raw[1] - d.start[1], g)];
    }
    if (Math.hypot(...delta) > 0) d.moved = true;
    const id = this.active;
    store.setPreview((doc) => {
      const sk = findSketch(doc, id);
      for (const p of sk.pts) if (d.orig.has(p.id)) { const o = d.orig.get(p.id); p.x = o[0] + delta[0]; p.y = o[1] + delta[1]; }
      solveSketch(sk, new Set(d.pids));
      normalizeSketch(sk);
    });
    this.redraw();
  }
  dragEnd() {
    const d = this.drag;
    this.drag = null;
    this.cursor = null;
    if (d.moved) store.commitPreview("Move sketch geometry");
    else store.setPreview(null);
    this.redraw();
    // a plain click on a line, circle or arc: type its size right there
    if (!d.moved && d.hit && !d.add && !d.hit.startsWith("pt:")) setTimeout(() => this.quickSize(d.hit, d.start), 30);
  }
  // Fusion-style quick sizing: the clicked shape's size (a line's length, a circle's diameter, an
  // arc's radius) appears in a box. The typed value becomes a sketch dimension that drives the
  // shape; nothing changes until a value is entered. A shape that already has a dimension just
  // edits that one.
  quickSize(id, at) {
    const sk = this.sketch;
    if (!sk || this.tool !== "select") return;
    const kind = pickKind(sk, id);
    if (!kind || (kind.kind !== "line" && kind.kind !== "round") || kind.e.proj || kind.e.t === "text" || kind.e.t === "spline") return;
    const e = kind.e;
    const ex = (sk.cons || []).find((c) => c.t === "dim" && (kind.kind === "line"
      ? c.k === "dist" && ((c.p1 === e.a && c.p2 === e.b) || (c.p1 === e.b && c.p2 === e.a))
      : (c.k === "dia" || c.k === "rad") && c.e1 === e.id));
    if (ex) { this.editDim(ex.id); return; }
    let off = at.slice();
    if (kind.kind === "line") {
      const P = new Map(sk.pts.map((q) => [q.id, [q.x, q.y]])), a = P.get(e.a), b = P.get(e.b);
      if (a && b) {
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L, g = 14 * this.px();
        off = [mx + nx * g, my + ny * g];
      }
    }
    const d = buildDim(sk, [kind], off);
    if (!d) return;
    const lp = this.vp.project(new THREE.Vector3(off[0], off[1], 0).applyMatrix4(this.mat));
    this.app.promptValue({
      at: [lp[0] - 20, lp[1] - 30],
      label: d.k === "dia" ? `Diameter (${getUnit()})` : d.k === "rad" ? `Radius (${getUnit()})` : `Length (${getUnit()})`,
      value: skDisp(d.v, 3),
      unit: getUnit(),
      resolve: (t) => evalExpr(t, exprScope(store.view), { unit: getUnit() }), // jumpstart-3d: parameters
      onOk: (v, text) => {
        if (!(v > 0)) { this.app.toast && this.app.toast("Use a size above 0."); return; }
        const did = "dm" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        const expr = isFinite(parseLength(text, getUnit())) ? {} : { expr: text.trim(), ...(getUnit() !== "mm" && { unit: getUnit() }) }; // jumpstart-3d: parameters
        const { refused, toasted } = this.edit("Dimension", (s2) => { s2.cons = s2.cons || []; s2.cons.push({ id: did, ...d, v, ...expr }); }); // jumpstart-3d: sketch solver (a clash has its own toast)
        this.redraw();
        const now = this.sketch && (this.sketch.cons || []).find((x) => x.id === did);
        if (!refused && !toasted && now && Math.abs(measureDim(this.sketch, now) - v) > Math.max(1e-3, v * 1e-3)) this.app.toast && this.app.toast("The sketch couldn't fully reach that size: other dimensions or constraints are holding it.");
      },
    });
  }
  // ------------------------------------------------------------ constraints
  constraintPick(id) {
    const type = this.tool.slice(2), sk = this.sketch;
    const k = pickKind(sk, id);
    if (!k) return;
    const picks = [...(this.cpicks || []), k];
    const w = wants(type, picks);
    if (w === "bad") {
      // start over with this pick if it can begin the constraint
      if (picks.length > 1 && wants(type, [k]) !== "bad") { this.cpicks = [k]; this.sel = new Set([id]); }
      else { this.cpicks = []; this.sel.clear(); this.app.toast && this.app.toast(`${CONSTRAINTS[type].label}: pick ${CONSTRAINTS[type].picks.toLowerCase()}.`); }
      this.redraw();
      return;
    }
    if (w === "more") { this.cpicks = picks; this.sel.add(id); this.redraw(); return; }
    this.applyConstraint(type, picks);
    this.cpicks = []; this.sel.clear(); this.redraw();
  }
  applyConstraint(type, picks) {
    let msg = null;
    this.edit(CONSTRAINTS[type].label + " constraint", (sk) => {
      // picks hold entities from the shown sketch; use this copy's
      const local = picks.map((p) => (p.e ? { ...p, e: sk.ents.find((x) => x.id === p.e.id) } : p));
      msg = addConstraint(sk, type, local);
    });
    if (msg && this.app.toast) this.app.toast(msg);
  }
  // little badges showing each constraint; click one to select it (Delete removes it)
  drawGlyphs(force) {
    const sk = this.sketch;
    this.selCons = this.selCons || new Set();
    let spots = sk && sk.cons ? glyphSpots(sk) : [];
    // a big sketch: only the constraints of what's selected get badges (hundreds of badges cover
    // the drawing and slow every frame down)
    if (spots.length > GLYPH_MAX) {
      const on = new Set([...this.sel].map((k) => (k.startsWith("pt:") ? k.slice(3) : k)));
      for (const k of this.sel) { const e = sk.ents.find((x) => x.id === k); if (e) for (const q of entPts(e)) on.add(q); }
      spots = on.size ? spots.filter((q) => Object.values(q.c).some((v) => typeof v === "string" && on.has(v))) : [];
    }
    const sig = JSON.stringify(spots.map((q) => [q.c.id, q.at.map((v) => +v.toFixed(4))])) + [...this.selCons].join();
    if (!force && sig === this.glyphSig) return;
    this.glyphSig = sig;
    for (const g of this.glyphEls || []) g.remove();
    this.glyphEls = [];
    this.conHover = null; // jumpstart-3d: badge layout (F10): the old badges are gone, so none can send pointerleave
    if (!spots.length) return;
    for (const s2 of spots) {
      const d = el("button", { class: "cglyph" + (this.selCons.has(s2.c.id) ? " on" : ""), title: CONSTRAINT_BADGES[s2.c.t].label + " (click, then Delete to remove)", "aria-label": CONSTRAINT_BADGES[s2.c.t].label + " constraint" }, s2.g);
      d.onpointerdown = (e) => e.stopPropagation();
      d.onclick = (e) => { e.stopPropagation(); this.selCons.has(s2.c.id) ? this.selCons.delete(s2.c.id) : this.selCons.add(s2.c.id); this.drawGlyphs(true); };
      // jumpstart-3d: badge layout (F10): a badge knows its constraint and its line; hovering it lights the pair and the geometry
      d._at = s2.at; d._c = s2.c; d._on = s2.on;
      d._key = s2.on ? "e:" + s2.on : s2.at.map((v) => Math.round(v * 10)).join(",");
      d.onpointerenter = () => { this.conHover = s2.c.id; this.redraw(); };
      d.onpointerleave = () => { if (this.conHover === s2.c.id) { this.conHover = null; this.redraw(); } };
      // end jumpstart-3d
      this.vp.labels.append(d);
      this.glyphEls.push(d);
    }
    this.placeGlyphs();
  }
  placeGlyphs() {
    if (this.mat) for (const d of this.dimEls || []) {
      const p = this.vp.project(new THREE.Vector3(d._at[0], d._at[1], 0).applyMatrix4(this.mat));
      d.style.transform = `translate(${Math.round(p[0])}px, ${Math.round(p[1])}px) translate(-50%, -50%)`;
    }
    if (!this.glyphEls || !this.glyphEls.length || !this.mat) return;
    // jumpstart-3d: badge layout (F10): one row of badges per line (or per spot), none on another badge, a corner or a dimension label
    const sk = this.sketch;
    if (!sk) return;
    const proj = (x, y) => this.vp.project(new THREE.Vector3(x, y, 0).applyMatrix4(this.mat));
    let guessed = false;
    const size = (d) => {
      if (d._sz) return d._sz;
      const w = d.offsetWidth, h = d.offsetHeight;
      if (!w || !h) { guessed = true; return [18, 18]; }
      return (d._sz = [w, h]);
    };
    // the layout only changes with the camera, the sketch, the badges or the dimension labels: skip it otherwise (it runs on every render)
    const cam = this.vp.camera, key = [...this.mat.elements, ...cam.matrixWorldInverse.elements, ...cam.projectionMatrix.elements, this.vp.w, this.vp.h, this.glyphSig, this.dimSig, sk.pts.map((p) => p.x + "," + p.y).join(";")].join("|");
    const pass = this.tool === "dim" && !!(this.dimPicks && this.dimPicks.length); // a dimension label click goes through the badges
    const done = this.badgeLay;
    if (done && done.key === key && done.els === this.glyphEls) {
      done.rows.forEach((ds) => ds.forEach((d) => { d.classList.toggle("pair", this.conHover === d._c.id); d.classList.toggle("pass", pass); }));
      return;
    }
    const P = new Map(sk.pts.map((p) => [p.id, proj(p.x, p.y)]));
    const obstacles = [...P.values()].map((q) => [q[0] - 9, q[1] - 9, q[0] + 9, q[1] + 9]); // 9 px: a lit corner's halo is wider than 6
    for (const d of this.dimEls || []) if (!d.classList.contains("preview")) {
      const q = proj(d._at[0], d._at[1]), [w, h] = size(d);
      obstacles.push([q[0] - w / 2, q[1] - h / 2, q[0] + w / 2, q[1] + h / 2]);
    }
    let mx = 0, my = 0;
    for (const q of P.values()) { mx += q[0]; my += q[1]; }
    if (P.size) { mx /= P.size; my /= P.size; }
    const E = new Map(sk.ents.map((e) => [e.id, e]));
    const rows = new Map();
    for (const d of this.glyphEls) { if (!rows.has(d._key)) rows.set(d._key, []); rows.get(d._key).push(d); }
    const groups = [...rows.values()].map((ds) => {
      const q = proj(ds[0]._at[0], ds[0]._at[1]), e = E.get(ds[0]._on);
      let nx = 0, ny = 0, from = [mx, my];
      const a = e && e.t === "line" && P.get(e.a), b = e && e.t === "line" && P.get(e.b);
      if (a && b) {
        nx = -(b[1] - a[1]); ny = b[0] - a[0];
        const len = Math.hypot(nx, ny) || 1; nx /= len; ny /= len;
        const dot = nx * (q[0] - mx) + ny * (q[1] - my);
        if (Math.abs(dot) < 1e-6 ? (ny > 1e-9 || (Math.abs(ny) <= 1e-9 && nx < 0)) : dot < 0) { nx = -nx; ny = -ny; }
      } else {
        if (e && P.get(e.c)) from = P.get(e.c);
        nx = q[0] - from[0]; ny = q[1] - from[1];
      }
      const len = Math.hypot(nx, ny);
      if (len < 1e-9) { nx = 0.7071; ny = -0.7071; } else { nx /= len; ny /= len; }
      return { x: q[0], y: q[1], nx, ny, sizes: ds.map(size) };
    });
    const spots = layoutBadges(groups, obstacles);
    this.badgeLay = guessed ? null : { key, els: this.glyphEls, rows: [...rows.values()] }; // sizes read from a hidden panel are guesses: do not keep them
    [...rows.values()].forEach((ds, i) => ds.forEach((d, j) => {
      d.style.transform = `translate(${spots[i][j][0]}px, ${spots[i][j][1]}px)`;
      d.classList.toggle("pair", this.conHover === d._c.id);
      d.classList.toggle("pass", pass);
    }));
    // end jumpstart-3d
  }
  // jumpstart-3d: badge layout (F10): the lines and points that the selected or hovered constraints are about
  litByCons() {
    const lit = new Set(), ids = new Set(this.selCons || []);
    if (this.conHover) ids.add(this.conHover);
    if (!ids.size || !this.sketch) return lit;
    for (const c of this.sketch.cons || []) {
      if (!ids.has(c.id)) continue;
      for (const k of ["e1", "e2"]) if (c[k]) lit.add(c[k]);
      for (const k of ["p", "p1", "p2"]) if (c[k]) lit.add("pt:" + c[k]);
    }
    return lit;
  }
  // end jumpstart-3d
  deleteSelection() {
    if (this.selCons && this.selCons.size) {
      const ids = new Set(this.selCons);
      this.edit("Delete constraint", (sk) => { sk.cons = (sk.cons || []).filter((c) => !ids.has(c.id)); });
      this.selCons.clear();
      this.redraw();
      return true;
    }
    if (!this.sel.size) return false;
    const ids = new Set(this.sel);
    this.edit("Delete sketch geometry", (sk) => {
      const ptIds = new Set([...ids].filter((s) => s.startsWith("pt:")).map((s) => s.slice(3)));
      // a deleted fit point just leaves the spline (if it still has two points)
      for (const e of sk.ents) if (e.t === "spline" && e.pts.some((p) => ptIds.has(p))) {
        const left = e.pts.filter((p) => !ptIds.has(p));
        if (left.length >= 2) e.pts = left;
      }
      sk.ents = sk.ents.filter((e) => !ids.has(e.id) && !entPts(e).some((p) => ptIds.has(p)));
      pruneOrphans(sk);
    });
    this.sel.clear();
    this.app.onSketchSelection && this.app.onSketchSelection();
    this.redraw();
    return true;
  }
  toggleConstruction() {
    const ids = [...this.sel].filter((s) => !s.startsWith("pt:"));
    if (!ids.length) return;
    this.edit("Construction", (sk) => {
      for (const e of sk.ents) if (ids.includes(e.id) && !e.proj) e.cons = !e.cons;
    });
    this.redraw();
  }

  // ------------------------------------------------------------ trim / dimension
  doTrim(raw) {
    const hit = this.pickEnt(raw);
    if (!hit || hit.startsWith("pt:")) return;
    const sk = this.sketch;
    const ent = sk.ents.find((e) => e.id === hit);
    if (!ent || ent.proj) return;
    const curves = resolveSketch(sk).filter((c) => !c.cons || c.id === hit);
    const span = trimSpan(curves, hit, raw);
    if (!span) return;
    this.edit("Trim", (sk2) => {
      const e = sk2.ents.find((x) => x.id === hit);
      const idx = sk2.ents.indexOf(e);
      const keep = [];
      const c = span.c;
      if (span.whole) { /* remove entire curve */ }
      else if (c.t === "spline") {
        // keep the parts outside the trimmed span, through the original fit points
        const n = c.n, ids = e.pts, near = (x, y) => Math.abs(x - y) < 1e-6;
        const part = (from, to, wrap) => {
          const out = [];
          out.push(addPt(sk2, curvePoint(c, from)));
          void near;
          const idx = [];
          if (!wrap) for (let i = Math.ceil(from + 1e-6); i < to - 1e-6; i++) idx.push(i);
          else { for (let i = Math.ceil(from + 1e-6); i < n; i++) idx.push(i); for (let i = 0; i < to - 1e-6; i++) idx.push(i); }
          for (const i of idx) out.push(ids[i % ids.length]);
          out.push(addPt(sk2, curvePoint(c, to)));
          return [...new Set(out)];
        };
        if (c.closed) { const pts = part(span.hi, span.lo, true); if (pts.length >= 2) keep.push({ id: uid("e"), t: "spline", pts, cons: e.cons }); }
        else {
          if (span.lo > 1e-7) { const pts = [ids[0], ...part(0, span.lo, false).slice(1)]; if (pts.length >= 2) keep.push({ id: uid("e"), t: "spline", pts: [...new Set(pts)], cons: e.cons }); }
          if (span.hi < n - 1e-7) { const pts = part(span.hi, n, false); pts[pts.length - 1] = ids[ids.length - 1]; if (pts.length >= 2) keep.push({ id: uid("e"), t: "spline", pts: [...new Set(pts)], cons: e.cons }); }
        }
      } else if (c.t === "line") {
        if (span.lo > 1e-7) keep.push({ id: uid("e"), t: "line", a: e.a, b: addPt(sk2, curvePoint(c, span.lo)), cons: e.cons });
        if (span.hi < 1 - 1e-7) keep.push({ id: uid("e"), t: "line", a: addPt(sk2, curvePoint(c, span.hi)), b: e.b, cons: e.cons });
      } else if (c.t === "circle") {
        // remaining arc goes from hi around to lo
        keep.push({ id: uid("e"), t: "arc", c: e.c, a: addPt(sk2, curvePoint(c, span.hi)), b: addPt(sk2, curvePoint(c, span.lo)), cons: e.cons });
      } else {
        if (span.lo - span.start > 1e-7) keep.push({ id: uid("e"), t: "arc", c: e.c, a: e.a, b: addPt(sk2, curvePoint(c, span.lo)), cons: e.cons });
        if (span.start + span.sweep - span.hi > 1e-7) keep.push({ id: uid("e"), t: "arc", c: e.c, a: addPt(sk2, curvePoint(c, span.hi)), b: e.b, cons: e.cons });
      }
      sk2.ents.splice(idx, 1, ...keep);
      pruneOrphans(sk2);
    });
    this.hover = null;
    this.redraw();
  }
  // ------------------------------------------------------------ dimensions (D), like Fusion
  // Click a line, circle or arc (or two points / lines / round shapes), move to place the
  // dimension, click, then type its value. Dimensions drive the sketch.
  dimClick(raw, e) {
    const sk = this.sketch;
    this.dimPicks = this.dimPicks || [];
    const hit = this.pickEnt(raw);
    const kind = hit ? pickKind(sk, hit) : null;
    const usable = kind && kind.kind !== "other" && !(kind.e && (kind.e.t === "text" || kind.e.t === "spline"));
    if (hit && kind && kind.e && kind.e.t === "spline") { this.app.toast && this.app.toast("Splines are shaped by their points: dimension the points instead."); return; }
    const same = (a, b) => a.kind === b.kind && (a.kind === "pt" ? a.pid === b.pid : a.e.id === b.e.id);
    if (usable && this.dimPicks.length < 2 && !this.dimPicks.some((p) => same(p, kind))) {
      // a second pick joins the first, unless the first is already a complete circle/arc size
      this.dimPicks.push(kind);
      this.dimPreview = buildDim(sk, this.dimPicks, raw);
      this.redraw();
      return;
    }
    if (!this.dimPicks.length) return;
    // a click anywhere else places the dimension
    const d = buildDim(sk, this.dimPicks, raw);
    this.dimPicks = []; this.dimPreview = null;
    if (!d) { this.app.toast && this.app.toast("Those can't be dimensioned together. Pick a line, circle or arc, or two points or lines."); this.redraw(); return; }
    const id = "dm" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    this.edit("Dimension", (s2) => { s2.cons = s2.cons || []; s2.cons.push({ id, ...d }); });
    this.redraw();
    // after the click has finished (the canvas takes focus on mouse down), ask for the value
    setTimeout(() => this.editDim(id), 60);
  }
  // type a new value for a dimension, at its label
  editDim(id) {
    const sk = this.sketch;
    const c = sk && (sk.cons || []).find((x) => x.id === id);
    if (!c) return;
    const isAng = c.k === "ang";
    const lab = this.dimEls && this.dimEls.find((d) => d._id === id);
    const at = lab ? this.vp.project(new THREE.Vector3(lab._at[0], lab._at[1], 0).applyMatrix4(this.mat)) : this.cursorPx || [100, 100];
    const unit = isAng ? "mm" : getUnit();
    const shown = c.expr || (isAng ? fmt(c.v, 3) : skDisp(c.v, 3)); // jumpstart-3d: parameters
    this.app.promptValue({
      at: [at[0] - 20, at[1] - 30],
      label: (c.name ? c.name + " · " : "") + (isAng ? "Angle (°)" : c.k === "dia" ? `Diameter (${getUnit()})` : c.k === "rad" ? `Radius (${getUnit()})` : `Distance (${getUnit()})`), // jumpstart-3d: parameters (the dimension's name)
      value: shown,
      unit,
      // jumpstart-3d: parameters. A number is a plain value; anything else is an expression of parameter names, read in the unit typed
      resolve: (t) => evalExpr(t, exprScope(store.view, c), { unit: getUnit(), angle: isAng }),
      onOk: (v, text) => {
        if (!(v > 0) || (isAng && v >= 180)) { this.app.toast && this.app.toast(isAng ? "Use an angle between 0° and 180°." : "Use a size above 0."); return; }
        const plain = isFinite(parseLength(text, unit));
        const { refused, toasted } = this.edit("Edit dimension", (s2) => { const k = (s2.cons || []).find((x) => x.id === id); if (k) { k.v = v; delete k.unit; if (plain) delete k.expr; else { k.expr = text.trim(); if (unit !== "mm") k.unit = unit; } } }); // jumpstart-3d: sketch solver (a clash has its own toast)
        this.redraw();
        const now = this.sketch && (this.sketch.cons || []).find((x) => x.id === id);
        if (!refused && !toasted && now && Math.abs(measureDim(this.sketch, now) - v) > Math.max(1e-3, v * 1e-3)) this.app.toast && this.app.toast("The sketch couldn't fully reach that value: other dimensions or constraints are holding it.");
      },
    });
  }
  // what the dimensions look like, plus their labels
  drawDims(px, arr) {
    const sk = this.sketch;
    const list = [];
    const fmtLen = (v) => skDisp(v, 2) + (getUnit() === "in" ? " in" : "");
    for (const c of (sk && sk.cons) || []) {
      if (c.t !== "dim") continue;
      const g = dimGraphics(sk, c, px, fmtLen);
      if (!g) continue;
      arr.push(...g.segs);
      list.push({ id: c.id, at: g.at, text: g.text });
    }
    // size tags: in Select, every line, circle and arc without a dimension shows its size in a
    // small dashed tag; click it to type a size (it becomes a dimension). Equal opposite sides of
    // a rectangle get one tag between them.
    if (sk && this.tool === "select" && !this.dimPreview) for (const t of this.sizeTags(sk, px)) list.push(t);
    if (this.dimPreview) {
      const g = dimGraphics(sk, this.dimPreview, px, fmtLen);
      if (g) { arr.preview = g.segs; list.push({ id: "__preview", at: g.at, text: g.text, preview: true }); }
    }
    const sig = JSON.stringify(list.map((d) => [d.id, d.text, (this.selCons || new Set()).has(d.id)]));
    if (sig !== this.dimSig) {
      this.dimSig = sig;
      for (const d of this.dimEls || []) d.remove();
      this.dimEls = list.map((d) => {
        if (d.tag) {
          const b = el("button", { class: "dimlabel sizetag", title: "Click to type this size (it becomes a dimension)", "aria-label": "Set size " + d.text }, d.text);
          b._id = d.id;
          b.onpointerdown = (e) => { e.stopPropagation(); e.preventDefault(); };
          b.onmousedown = (e) => e.preventDefault();
          b.onclick = (e) => { e.stopPropagation(); const at = b._at; setTimeout(() => this.quickSize(d.eid, at), 30); };
          this.vp.labels.append(b);
          return b;
        }
        const b = el("button", { class: "dimlabel" + (d.preview ? " preview" : "") + ((this.selCons || new Set()).has(d.id) ? " on" : ""), title: d.preview ? "Click to place" : "Click to change the size (Shift-click, then Delete, to remove it)" }, d.text);
        b._id = d.id;
        if (!d.preview) {
          // keep focus where it is (a focused button would steal it from the value box)
          b.onpointerdown = (e) => { e.stopPropagation(); e.preventDefault(); };
          b.onmousedown = (e) => e.preventDefault();
          // one click types a new size; Shift (or Ctrl / ⌘) click selects it, e.g. to delete it
          b.onclick = (e) => {
            e.stopPropagation();
            if (!(e.shiftKey || e.ctrlKey || e.metaKey)) { setTimeout(() => this.editDim(d.id), 30); return; }
            this.selCons = this.selCons || new Set();
            this.selCons.has(d.id) ? this.selCons.delete(d.id) : this.selCons.add(d.id);
            this.redraw();
          };
          b.ondblclick = (e) => { e.stopPropagation(); };
        } else b.style.pointerEvents = "none";
        this.vp.labels.append(b);
        return b;
      });
    }
    (this.dimEls || []).forEach((b, i) => { b._at = list[i] ? list[i].at : [0, 0]; });
    this.placeGlyphs();
  }
  // the size tags for undimensioned lines, circles and arcs (see drawDims)
  sizeTags(sk, px) {
    const out = [], P = new Map(sk.pts.map((q) => [q.id, [q.x, q.y]]));
    const ents = sk.ents.filter((e) => !e.proj && !e.cons && (e.t === "line" || e.t === "circle" || e.t === "arc"));
    if (ents.length > 40) return out; // a busy sketch: use the Dimension tool instead
    const dimmed = (e) => (sk.cons || []).some((c) => c.t === "dim" && (e.t === "line"
      ? c.k === "dist" && ((c.p1 === e.a && c.p2 === e.b) || (c.p1 === e.b && c.p2 === e.a))
      : (c.k === "dia" || c.k === "rad") && c.e1 === e.id));
    let cx = 0, cy = 0; for (const q of sk.pts) { cx += q.x; cy += q.y; } cx /= sk.pts.length || 1; cy /= sk.pts.length || 1;
    const g = 18 * px, shown = [];
    const lines = ents.filter((e) => e.t === "line");
    for (const e of ents) {
      if (dimmed(e)) continue;
      if (e.t === "line") {
        const a = P.get(e.a), b = P.get(e.b); if (!a || !b) continue;
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-6) continue;
        // the opposite side of a rectangle (parallel, the same length, joined by a line) already has a tag
        const twin = shown.find((o) => { const oa = P.get(o.a), ob = P.get(o.b); const L2 = Math.hypot(ob[0] - oa[0], ob[1] - oa[1]); if (Math.abs(L2 - L) > 1e-6 * Math.max(1, L)) return false; const cr = ((b[0] - a[0]) * (ob[1] - oa[1]) - (b[1] - a[1]) * (ob[0] - oa[0])) / (L * L2); if (Math.abs(cr) > 1e-6) return false; return lines.some((m) => m !== e && m !== o && ((m.a === e.a || m.a === e.b || m.b === e.a || m.b === e.b) && (m.a === o.a || m.a === o.b || m.b === o.a || m.b === o.b))); });
        if (twin) continue;
        shown.push(e);
        let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        if ((mx - cx) * nx + (my - cy) * ny < 0) { nx = -nx; ny = -ny; }
        // a little off the middle, so the H / V marks at the midpoint stay clear
        const t = 0.32, ax = a[0] + (b[0] - a[0]) * t, ay = a[1] + (b[1] - a[1]) * t;
        out.push({ id: "__tag" + e.id, eid: e.id, tag: true, at: [ax + nx * g, ay + ny * g], text: skDisp(L, 2) + (getUnit() === "in" ? " in" : "") });
      } else {
        const c = P.get(e.c); if (!c) continue;
        const r = e.t === "circle" ? e.r : (() => { const a = P.get(e.a); return a ? Math.hypot(a[0] - c[0], a[1] - c[1]) : 0; })();
        if (!(r > 0)) continue;
        const k = Math.SQRT1_2;
        out.push({ id: "__tag" + e.id, eid: e.id, tag: true, at: [c[0] + (r + g * 0.7) * k, c[1] + (r + g * 0.7) * k], text: (e.t === "circle" ? "Ø" + skDisp(2 * r, 2) : "R" + skDisp(r, 2)) + (getUnit() === "in" ? " in" : "") });
      }
    }
    return out;
  }
  setEntSize(entId, v) {
    if (!(v > 0)) return;
    this.edit("Dimension", (sk) => {
      const e = sk.ents.find((x) => x.id === entId);
      const P = (id) => sk.pts.find((p) => p.id === id);
      if (e.t === "line") {
        const a = P(e.a), b = P(e.b);
        const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        b.x = a.x + ((b.x - a.x) / L) * v; b.y = a.y + ((b.y - a.y) / L) * v;
      } else if (e.t === "circle") e.r = v / 2;
      else if (e.t === "arc") {
        const c = P(e.c);
        for (const q of [P(e.a), P(e.b)]) {
          const L = Math.hypot(q.x - c.x, q.y - c.y) || 1;
          q.x = c.x + ((q.x - c.x) / L) * v; q.y = c.y + ((q.y - c.y) / L) * v;
        }
      }
    });
    this.redraw();
  }
  // used by the inspector
  // jumpstart-3d: fixed constraint. A projected, origin-pinned or Fixed point is not moved by typing or by the arrow keys (the solver would snap it back and skew the shape)
  pinnedNote(pids) {
    const sk = this.sketch;
    if (!sk || !pids.some((pid) => isPinned(sk, pid))) return false;
    if (this.app.toast) this.app.toast("That point is fixed.");
    return true;
  }
  setEntProps(entId, props) {
    const ent0 = this.sketch && this.sketch.ents.find((x) => x.id === entId);
    if (ent0) {
      const has = (...k) => k.some((q) => props[q] != null), t = ent0.t, touched = [];
      if (t === "line") { if (has("ax", "ay")) touched.push(ent0.a); if (has("bx", "by", "len", "ang")) touched.push(ent0.b); }
      else if (t === "circle") { if (has("cx", "cy")) touched.push(ent0.c); }
      else if (t === "arc") { if (has("cx", "cy")) touched.push(ent0.c, ent0.a, ent0.b); if (props.r > 0) touched.push(ent0.a, ent0.b); }
      else if ((t === "point" || t === "text") && has("x", "y")) touched.push(ent0.p);
      if (this.pinnedNote(touched)) return;
    }
    this.edit("Edit sketch geometry", (sk) => {
      const e = sk.ents.find((x) => x.id === entId);
      const P = (id) => sk.pts.find((p) => p.id === id);
      if (!e) return;
      if (e.t === "spline") { if (props.closed != null) e.closed = !!props.closed && e.pts.length >= 3; return; }
      if (e.t === "line") {
        const a = P(e.a), b = P(e.b);
        if (props.ax != null) a.x = props.ax; if (props.ay != null) a.y = props.ay;
        if (props.bx != null) b.x = props.bx; if (props.by != null) b.y = props.by;
        if (props.len != null || props.ang != null) {
          const L = props.len ?? Math.hypot(b.x - a.x, b.y - a.y);
          const A = props.ang != null ? props.ang * DEG : Math.atan2(b.y - a.y, b.x - a.x);
          b.x = a.x + L * Math.cos(A); b.y = a.y + L * Math.sin(A);
        }
      } else if (e.t === "circle") {
        const c = P(e.c);
        if (props.cx != null) c.x = props.cx; if (props.cy != null) c.y = props.cy;
        if (props.dia > 0) e.r = props.dia / 2;
      } else if (e.t === "arc") {
        const c = P(e.c), a = P(e.a), b = P(e.b);
        if (props.cx != null || props.cy != null) {
          const dx = (props.cx ?? c.x) - c.x, dy = (props.cy ?? c.y) - c.y;
          for (const q of [c, a, b]) { q.x += dx; q.y += dy; }
        }
        if (props.r > 0) for (const q of [a, b]) {
          const L = Math.hypot(q.x - c.x, q.y - c.y) || 1;
          q.x = c.x + ((q.x - c.x) / L) * props.r; q.y = c.y + ((q.y - c.y) / L) * props.r;
        }
      } else if (e.t === "point") {
        const p = P(e.p);
        if (props.x != null) p.x = props.x; if (props.y != null) p.y = props.y;
      } else if (e.t === "text") {
        const p = P(e.p);
        if (props.x != null) p.x = props.x; if (props.y != null) p.y = props.y;
        if (props.str != null) e.str = props.str;
        if (props.size > 0) e.size = props.size;
        if (props.angle != null) e.angle = props.angle;
        if (props.font) e.font = props.font;
      }
      if (props.cons != null && !e.proj) e.cons = props.cons;
    });
  }
  // arrow keys move the selected geometry (texts, points, shapes): one grid step, Shift ×10, Alt ×0.1
  nudge(e) {
    const sk = this.sketch;
    if (!sk || this.tool !== "select" || !this.sel.size) return false;
    const pids = new Set();
    for (const id of this.sel) {
      if (id.startsWith("pt:")) { pids.add(id.slice(3)); continue; }
      const ent = sk.ents.find((x) => x.id === id);
      if (ent && !ent.proj) for (const q of (ent.t === "arc" ? [ent.c, ent.a, ent.b] : entPts(ent))) pids.add(q);
    }
    if (!pids.size) return false;
    const step = (e.shiftKey ? 10 : e.altKey ? 0.1 : 1) * (this.snapStep() || 1);
    const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0, dy = e.key === "ArrowUp" ? step : e.key === "ArrowDown" ? -step : 0;
    if (!dx && !dy) return false;
    if (this.pinnedNote([...pids])) return true; // jumpstart-3d: fixed constraint
    this.edit("Nudge sketch geometry", (s2) => { for (const p of s2.pts) if (pids.has(p.id)) { p.x += dx; p.y += dy; } solveSketch(s2, pids); normalizeSketch(s2); });
    this.redraw();
    this.app.onSketchSelection && this.app.onSketchSelection();
    return true;
  }
  // put a text's middle on the face center (or the origin), across, up or both
  centerText(entId, how = "both") {
    const sk = this.sketch;
    const ent = sk && sk.ents.find((x) => x.id === entId && x.t === "text");
    if (!ent) return;
    const p = sk.pts.find((q) => q.id === ent.p);
    const b = textBounds({ str: ent.str, size: ent.size || 10, x: p.x, y: p.y, angle: ent.angle || 0, font: ent.font || "sans" });
    const c = sk.faceCenter || [0, 0];
    const dx = how === "v" ? 0 : c[0] - (b.minX + b.maxX) / 2, dy = how === "h" ? 0 : c[1] - (b.minY + b.maxY) / 2;
    this.setEntProps(entId, { x: p.x + dx, y: p.y + dy });
  }
  setPointProps(pid, x, y) {
    if (this.pinnedNote([pid])) return; // jumpstart-3d: fixed constraint
    this.edit("Move point", (sk) => { const p = sk.pts.find((q) => q.id === pid); if (p) { p.x = x; p.y = y; } });
  }

  // ------------------------------------------------------------ preview & drawing
  preview() {
    const st = this.state;
    const t = this.tool;
    const cur = this.cursor;
    if (!st || !cur) {
      this.hideInputIfIdle();
      this.redraw();
      return;
    }
    const p = this.applyTyped(cur.p);
    const at = this.cursorPx;
    if (t === "line") {
      const L = d2(st.anchor, p), A = normAng(Math.atan2(p[1] - st.anchor[1], p[0] - st.anchor[0])) / DEG;
      this.showInput(["Length", "Angle"], [fmt(L, 2), fmt(A, 1)], at);
    } else if (t === "rect3") {
      if (st.step === 1) this.showInput(["Length", "Angle"], [fmt(d2(st.start, p), 2), fmt(normAng(Math.atan2(p[1] - st.start[1], p[0] - st.start[0])) / DEG, 1)], at);
      else { const q = this.rect3Corners(st, p); this.showInput(["Width"], [fmt(q ? d2(q[1], q[2]) : 0, 2)], at); }
    } else if (t === "rect" || t === "rectc") {
      const [a, b] = this.rectCorners(st.start, p);
      this.showInput(["Width", "Height"], [fmt(Math.abs(b[0] - a[0]), 2), fmt(Math.abs(b[1] - a[1]), 2)], at);
    } else if (t === "circle") this.showInput(["Diameter"], [fmt(d2(st.start, p) * 2, 2)], at);
    else if (t === "polygon") this.showInput(["Radius", "Sides"], [fmt(d2(st.start, p), 2), String(this.polySides)], at);
    else if (t === "shape") this.showInput(["Size", "Angle"], [fmt(d2(st.start, p) * 2, 2), fmt(this.shapeAngle || 0, 1)], at);
    else if (t === "arcc") {
      if (st.step === 1) this.showInput(["Radius"], [fmt(d2(st.start, p), 2)], at);
      else {
        const a0 = Math.atan2(st.a[1] - st.start[1], st.a[0] - st.start[0]);
        const a1 = Math.atan2(p[1] - st.start[1], p[0] - st.start[0]);
        this.showInput(["Radius", "Sweep"], [fmt(d2(st.start, st.a), 2), fmt(normAng(a1 - a0) / DEG, 1)], at);
      }
    } else this.hideInput();
    this.redraw();
  }
  hideInputIfIdle() { if (!this.state) this.input.root.hidden = true; }

  // the app-wide unit changed (status bar switch): redraw the grid and readouts in it
  unitChanged() {
    this.gridKey = "";
    if (this.input) this.input.root.hidden = true;
    this.locked = [false, false];
    if (this.active) this.redraw();
  }
  // The sketch is drawn in two layers: what's drawn in it (rebuilt only when the sketch, the
  // selection, the hover or the zoom changes) and what follows the pointer (the shape being
  // drawn, the snap marker and guides; rebuilt on every move). Rebuilding everything on every
  // pointer move made big sketches lag.
  redraw() {
    const root = this.group;
    if (!this.gS || this.gS.parent !== root) { this.gS = new THREE.Group(); this.gD = new THREE.Group(); root.add(this.gS, this.gD); this._sKey = null; }
    const clear = (gg) => { for (const c of [...gg.children]) { gg.remove(c); if (c.geometry && !c.geometry.userData.keep) c.geometry.dispose(); c.material && c.material.dispose(); } };
    const sk = this.sketch;
    // the 3D origin marker would show up off-plane while sketching on a face
    if (this.app.originMarker) this.app.originMarker.visible = !sk;
    if (!sk) { clear(this.gS); clear(this.gD); this._sKey = null; this.vp.request(); return; }
    const px = this.px();
    const lit = this.litByCons(); // jumpstart-3d: badge layout (F10)
    this._sTick = (this._sTick || 0) + 1;
    const sKey = [sketchVer(sk), sk.pts.length, sk.ents.length, (sk.cons || []).length, [...this.sel].join(), this.tool === "trim" ? this.hover : "", px.toPrecision(6), sketchColor(), sketchScaled(1), theme.name, this.tool === "trim" || this.tool === "dim" || this.dimPreview ? this._sTick : 0, [...(this.selCons || [])].join(), this.conHover, this.active].join("|");
    const full = sKey !== this._sKey;
    if (full) { clear(this.gS); this._sKey = sKey; if (this.active) this.drawGlyphs(); }
    clear(this.gD);
    let g = this.gS;
    const curves = this.liveCurves(sk);
    const segs = { line: [], cons: [], proj: [], hover: [], sel: [], preview: [] };
    const dyn = { cons: [], preview: [] };
    const pushPoly = (arr, pts) => { for (let i = 0; i < pts.length - 1; i++) arr.push(pts[i][0], pts[i][1], 0, pts[i + 1][0], pts[i + 1][1], 0); };
    // (the hovered shape is drawn over the rest in the pointer's layer, except while trimming)
    const hv = this.tool === "trim" ? this.hover : null;
    if (full) for (const c of curves) {
      if (c.t === "point") continue;
      const pts = sampleCurve(c);
      const k = this.sel.has(c.id) ? "sel" : hv === c.id || lit.has(c.id) /* jumpstart-3d: badge layout (F10) */ ? "hover" : c.proj ? "proj" : c.cons ? "cons" : "line";
      pushPoly(segs[k], pts);
    }
    if (full) for (const { id, pts } of textOutlines(sk)) pushPoly(segs[this.sel.has(id) ? "sel" : hv === id ? "hover" : "line"], pts);
    const dynHover = [];
    if (this.hover && !hv && !this.hover.startsWith("pt:") && !this.sel.has(this.hover)) {
      const c = curves.find((q) => q.id === this.hover);
      if (c && c.t !== "point") pushPoly(dynHover, sampleCurve(c));
      else if (!c) for (const { id, pts } of textOutlines(sk)) if (id === this.hover) pushPoly(dynHover, pts);
    }
    // jumpstart-3d: identify rejected reference pictures without logging their URL.
    if (full && sk.image?.src) { const im = sketchImageMesh(sk.image, () => this.vp.request(), sk.id); im.material.depthTest = false; im.renderOrder = 4; g.add(im); }
    // profiles
    const regs = full ? regionsFor(sk) : [];
    for (const r of regs) {
      let rg = regGeo.get(r);
      if (!rg) { rg = regionGeometry(r); rg.userData.keep = true; regGeo.set(r, rg); }
      const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0x9fbfec, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
      m.renderOrder = 5;
      g.add(m);
    }
    // trim preview
    if (full && this.tool === "trim" && this.hover && !this.hover.startsWith("pt:") && this.rawCursor) {
      const span = trimSpan(curves.filter((c) => !c.cons || c.id === this.hover), this.hover, this.rawCursor);
      if (span) {
        const c = span.c;
        let pts;
        if (span.whole) pts = sampleCurve(c);
        else if (c.t === "line") pts = [curvePoint(c, span.lo), curvePoint(c, span.hi)];
        else { pts = []; for (let i = 0; i <= 40; i++) pts.push(curvePoint(c, span.lo + ((span.hi - span.lo) * i) / 40)); }
        segs.hover = [];
        pushPoly(segs.preview, pts);
      }
    }
    // a freehand stroke being drawn
    if (this.free && this.free.pts.length > 1) pushPoly(dyn.preview, this.free.pts);
    // tool preview
    const st = this.state, cur = this.cursor;
    if (st && cur) {
      const p = this.applyTyped(cur.p);
      const t = this.tool;
      if (t === "spline") {
        const fit = [...st.fit];
        if (d2(fit[fit.length - 1], p) > 1e-6) fit.push(p);
        const c = makeSplineCurve(fit, false);
        if (c) pushPoly(dyn.preview, c.poly); else pushPoly(dyn.preview, [st.start, p]);
      } else if (t === "line") pushPoly(dyn.preview, [st.anchor, p]);
      else if (t === "rect3") {
        if (st.step === 1) pushPoly(dyn.preview, [st.start, p]);
        else { const q = this.rect3Corners(st, p); if (q) pushPoly(dyn.preview, [...q, q[0]]); else pushPoly(dyn.preview, [st.start, st.end]); }
      } else if (t === "rect" || t === "rectc") {
        const [a, b] = this.rectCorners(st.start, p);
        pushPoly(dyn.preview, [a, [b[0], a[1]], b, [a[0], b[1]], a]);
      } else if (t === "circle") pushPoly(dyn.preview, sampleCurve({ t: "circle", c: st.start, r: d2(st.start, p) }));
      else if (t === "polygon") { const pts = this.polyPts(st.start, p); if (pts) pushPoly(dyn.preview, [...pts, pts[0]]); }
      else if (t === "shape") { const L = this.shapeLoops(st.start, p); if (L) for (const l of L) pushPoly(dyn.preview, [...l, l[0]].map((q) => [q[0], q[1]])); }
      else if (t === "arc3") {
        if (st.step === 1) pushPoly(dyn.preview, [st.start, p]);
        else { const a = arcFrom3(st.start, st.end, p); if (a) pushPoly(dyn.preview, sampleCurve({ t: "arc", c: a.c, r: a.r, a0: a.a0, a1: a.a1 })); }
      } else if (t === "arcc") {
        if (st.step === 1) pushPoly(dyn.preview, [st.start, p]);
        else {
          const end = this.arcEnd(st, p), c = st.start;
          pushPoly(dyn.preview, sampleCurve({ t: "arc", c, r: d2(c, st.a), a0: Math.atan2(st.a[1] - c[1], st.a[0] - c[0]), a1: Math.atan2(end[1] - c[1], end[0] - c[0]) }));
          pushPoly(dyn.cons, [c, st.a]);
        }
      }
    }
    const mk = (arr, color, extra = {}) => {
      if (!arr.length) return;
      if (!extra.dashed && extra.w) {
        // thick lines: one quad per segment, extra.w pixels wide
        const q = [], hw = (extra.w * px) / 2;
        for (let k = 0; k < arr.length; k += 6) {
          const ax = arr[k], ay = arr[k + 1], bx = arr[k + 3], by = arr[k + 4];
          let dx = bx - ax, dy = by - ay;
          const L = Math.hypot(dx, dy);
          if (L < 1e-12) continue;
          dx /= L; dy /= L;
          const nx = -dy * hw, ny = dx * hw, p0x = ax - dx * hw, p0y = ay - dy * hw, p1x = bx + dx * hw, p1y = by + dy * hw;
          q.push(p0x + nx, p0y + ny, 0, p0x - nx, p0y - ny, 0, p1x + nx, p1y + ny, 0, p0x - nx, p0y - ny, 0, p1x - nx, p1y - ny, 0, p1x + nx, p1y + ny, 0);
        }
        if (!q.length) return;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(q, 3));
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, side: THREE.DoubleSide }));
        m.renderOrder = 8;
        g.add(m);
        return;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
      const dashed = extra.dashed;
      const mat = dashed ? new THREE.LineDashedMaterial({ color, dashSize: 5 * px, gapSize: 3 * px, depthTest: false, transparent: true })
        : new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true });
      const l = new THREE.LineSegments(geo, mat);
      if (dashed) l.computeLineDistances();
      l.renderOrder = 8;
      g.add(l);
    };
    // dimensions (only while this sketch is being edited)
    const dimSegs = [];
    if (full && this.active) this.drawDims(px, dimSegs);
    // thin lines, so small and narrow profiles stay easy to see and click
    // (the width and colour of sketch lines are set in the theme menu)
    const SW = sketchScaled;
    mk(dimSegs, C.dim, { w: 1.1 });
    if (dimSegs.preview) mk(dimSegs.preview, C.preview, { w: 1.2 });
    mk(segs.line, C.line, { w: SW(1.5) }); mk(segs.cons, C.cons, { dashed: true }); mk(segs.proj, C.proj, { w: SW(1.2) });
    mk(segs.sel, C.sel, { w: Math.max(SW(2.4), SW(1.5) + 0.8) }); mk(segs.hover, C.hover, { w: Math.max(SW(2.4), SW(1.5) + 0.8) }); mk(segs.preview, C.preview, { w: SW(1.5) });
    // points
    const pp = [], ps = [];
    if (full) for (const p of sk.pts) (this.sel.has("pt:" + p.id) || hv === "pt:" + p.id || lit.has("pt:" + p.id) /* jumpstart-3d: badge layout (F10) */ ? ps : pp).push(p.x, p.y, 0);
    const pts = (arr, color, size) => {
      if (!arr.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
      const m = new THREE.Points(geo, new THREE.PointsMaterial({ color, size, sizeAttenuation: false, depthTest: false, transparent: true }));
      m.renderOrder = 9;
      g.add(m);
    };
    // points with a white halo so they show on any background
    pts(pp, 0xffffff, 13); pts(pp, C.point, 9);
    pts(ps, 0xffffff, 17); pts(ps, C.hover, 12);
    // (the pointer's layer)
    g = this.gD;
    mk(dyn.cons, C.cons, { dashed: true }); mk(dyn.preview, C.preview, { w: SW(1.5) });
    mk(dynHover, C.hover, { w: Math.max(SW(2.4), SW(1.5) + 0.8) });
    if (this.hover && !hv && this.hover.startsWith("pt:") && !this.sel.has(this.hover)) { const q = sk.pts.find((x) => "pt:" + x.id === this.hover); if (q) { pts([q.x, q.y, 0], 0xffffff, 17); pts([q.x, q.y, 0], C.hover, 12); } }
    // snap marker + guides
    if (cur && this.tool !== "select") {
      const sp = this.applyTyped(cur.p);
      const color = cur.kind === "grid" || cur.kind === "free" ? 0x1f4fa8 : 0xe8a317;
      pts([sp[0], sp[1], 0], color, cur.kind === "grid" || cur.kind === "free" ? 9 : 14);
      const guide = [];
      const L = 4000;
      if (cur.guides && st && st.anchor) {
        if (cur.guides.includes("h")) guide.push(st.anchor[0] - L, st.anchor[1], 0, st.anchor[0] + L, st.anchor[1], 0);
        if (cur.guides.includes("v")) guide.push(st.anchor[0], st.anchor[1] - L, 0, st.anchor[0], st.anchor[1] + L, 0);
      }
      if (cur.align) {
        if (cur.align.x != null) guide.push(cur.align.from[0], cur.align.from[1], 0, sp[0], sp[1], 0);
        if (cur.align.y != null) guide.push(cur.align.fromY[0], cur.align.fromY[1], 0, sp[0], sp[1], 0);
      }
      mk(guide, 0x6d8fbf, { dashed: true });
    }
    // (the pointer's layer is drawn over everything else)
    for (const c of this.gD.children) c.renderOrder += 4;
    g = this.gS;
    if (!full) { this.vp.request(); return; }
    // origin: faint axis lines across the sketch, bold arrows and a dot at the center
    const L0 = 4000;
    mk([-L0, 0, 0, L0, 0, 0], 0xd9534f, { dashed: true });
    mk([0, -L0, 0, 0, L0, 0], 0x3f9b52, { dashed: true });
    const bar = (x0, y0, x1, y1, w, color) => {
      const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * w, ny = (dx / l) * w;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute([x0 + nx, y0 + ny, 0, x1 + nx, y1 + ny, 0, x1 - nx, y1 - ny, 0, x0 + nx, y0 + ny, 0, x1 - nx, y1 - ny, 0, x0 - nx, y0 - ny, 0], 3));
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, side: THREE.DoubleSide }));
      m.renderOrder = 10;
      g.add(m);
    };
    const tri = (x, y, dx, dy, s, color) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute([x + dx * s, y + dy * s, 0, x - dy * s * 0.55, y + dx * s * 0.55, 0, x + dy * s * 0.55, y - dx * s * 0.55, 0], 3));
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, side: THREE.DoubleSide }));
      m.renderOrder = 10;
      g.add(m);
    };
    const A = 34 * px, W = 1.4 * px;
    bar(0, 0, A, 0, W, 0xd9534f); tri(A, 0, 1, 0, 8 * px, 0xd9534f);
    bar(0, 0, 0, A, W, 0x3f9b52); tri(0, A, 0, 1, 8 * px, 0x3f9b52);
    pts([0, 0, 0], 0x18202a, 13);
    pts([0, 0, 0], 0xffd34d, 7);
    // the center of the face this sketch sits on: an orange crosshair you can snap to
    if (sk.faceCenter) {
      const [fx, fy] = sk.faceCenter, r = 7 * px;
      mk([fx - r * 1.8, fy, 0, fx - r * 0.4, fy, 0, fx + r * 0.4, fy, 0, fx + r * 1.8, fy, 0, fx, fy - r * 1.8, 0, fx, fy - r * 0.4, 0, fx, fy + r * 0.4, 0, fx, fy + r * 1.8, 0], 0xe8730c);
      const ring = [];
      for (let i = 0; i < 24; i++) { const a0 = (i / 24) * Math.PI * 2, a1 = ((i + 1) / 24) * Math.PI * 2; ring.push(fx + r * Math.cos(a0), fy + r * Math.sin(a0), 0, fx + r * Math.cos(a1), fy + r * Math.sin(a1), 0); }
      mk(ring, 0xe8730c);
    }
    // what the cursor snapped to
    this.vp.request();
  }
}

// Add imported curves (sketch coordinates) to a sketch. Points that land within
// `tol` of each other are joined so imported outlines become closed profiles.
export function addImportedCurves(sk, curves, tol = 1e-4) {
  const grid = new Map();
  const keyOf = (x, y) => Math.round(x / tol) + "," + Math.round(y / tol);
  for (const p of sk.pts) grid.set(keyOf(p.x, p.y), p.id);
  const pt = (q) => {
    const k = keyOf(q[0], q[1]);
    // look in neighbouring cells too
    const [ix, iy] = k.split(",").map(Number);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const h = grid.get(ix + dx + "," + (iy + dy)); if (h) return h; }
    const id = uid("p");
    sk.pts.push({ id, x: q[0], y: q[1] });
    grid.set(k, id);
    return id;
  };
  let n = 0;
  for (const c of curves) {
    if (c.t === "line") { const a = pt(c.a), b = pt(c.b); if (a !== b) { sk.ents.push({ id: uid("e"), t: "line", a, b }); n++; } }
    else if (c.t === "circle") { if (c.r > 1e-6) { sk.ents.push({ id: uid("e"), t: "circle", c: pt(c.c), r: c.r }); n++; } }
    else if (c.t === "arc") { const a = pt(c.a), b = pt(c.b); if (a !== b) { sk.ents.push({ id: uid("e"), t: "arc", c: pt(c.c), a, b }); n++; } }
    else if (c.t === "spline") {
      const ids = [];
      for (const q of c.pts) { const id = pt(q); if (ids[ids.length - 1] !== id) ids.push(id); }
      if (c.closed && ids.length > 1 && ids[0] === ids[ids.length - 1]) ids.pop();
      if (ids.length >= 2) { sk.ents.push({ id: uid("e"), t: "spline", pts: ids, closed: !!c.closed && ids.length >= 3 }); n++; }
    }
  }
  normalizeSketch(sk);
  return n;
}
// area centroid of a closed polygon (the visual center of a rectangle, polygon...)
export function polyCentroid(poly) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], k = p[0] * q[1] - q[0] * p[1];
    a += k; cx += (p[0] + q[0]) * k; cy += (p[1] + q[1]) * k;
  }
  if (Math.abs(a) < 1e-12) return poly[0];
  return [cx / (3 * a), cy / (3 * a)];
}
// circle through three points; ccw tells whether start->end is counter-clockwise via mid
export function arcFrom3(a, b, m) {
  const ax = a[0], ay = a[1], bx = m[0], by = m[1], cx = b[0], cy = b[1];
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) return null;
  const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
  const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
  const c = [ux, uy];
  const r = d2(c, a);
  const aa = Math.atan2(a[1] - uy, a[0] - ux), ab = Math.atan2(b[1] - uy, b[0] - ux), am = Math.atan2(m[1] - uy, m[0] - ux);
  const ccw = angIn(am, aa, ab);
  return { c, r, ccw, a0: ccw ? aa : ab, a1: ccw ? ab : aa };
}
