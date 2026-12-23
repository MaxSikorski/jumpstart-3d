// Document model, undo/redo, and resolution of sketch references for the kernel.
import { dropUnsafeMedia } from "./safeurl.js"; // jumpstart-3d: discard project URL sources
import { clone, cloneDoc, freezeAssetEntries, uid } from "./util.js"; // jumpstart-3d: share immutable assets across snapshots
import { resolveSketch, findRegions, resolveRegionRef, regionContains, polyArea } from "./regions.js";
import { textShapes, textBounds } from "./textgeo.js";
import { applyParams } from "./params.js"; // jumpstart-3d: parameters
import { assetKeySuffix, prepareMeshAssets, MAX_NODES, ownCost, outlineCost, spend } from "./meshstore.js"; // jumpstart-3d: start hashing when assets enter the document; the limit on copies of copies
import { revolveAxis, regionPoints } from "./revolveaxis.js";
import { fontEpoch } from "./fonts.js"; // jumpstart-3d: text outlines change when a font arrives

// text entities resolved to a spec the kernel and the outline code understand
export function sketchTexts(sk) {
  const P = new Map(sk.pts.map((p) => [p.id, p]));
  const out = [];
  for (const e of sk.ents) {
    if (e.t !== "text" || e.cons) continue;
    const p = P.get(e.p);
    if (!p || !String(e.str || "").trim()) continue;
    out.push({ id: e.id, spec: { str: e.str, size: e.size || 10, x: p.x, y: p.y, angle: e.angle || 0, font: e.font || "sans" } });
  }
  return out;
}

export const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export function newDoc(name = "Untitled", mode = "beginner") {
  return { v: 1, id: uid("d"), name, mode, created: Date.now(), seq: 0, grid: 1, bodies: [], sketches: [], planes: [], joints: [], params: [] };
}
// older designs have no mode: anything with sketches or features is Advanced
export function docMode(doc) {
  if (doc.mode === "beginner" || doc.mode === "advanced" || doc.mode === "chisel" || doc.mode === "arch") return doc.mode;
  const json = JSON.stringify(doc.bodies || []);
  return (doc.sketches || []).length || /"t":"(extrude|revolve|fillet|chamfer|hole|shell|bool)"/.test(json) ? "advanced" : "beginner";
}

// ------------------------------------------------------------- store
const listeners = new Set();
function commitEdit(store, next, label) {
  freezeAssetEntries(next);
  prepareMeshAssets(next); // jumpstart-3d: immutable mesh entries share a cached digest
  store.undoStack.push({ doc: store.doc, label });
  if (store.undoStack.length > 120) store.undoStack.shift();
  store.redoStack = [];
  store.doc = next;
  store.preview = null;
  store.emit("change");
}
export const store = {
  doc: newDoc(),
  revision: 0, // jumpstart-3d: counts changes and loads, so checkSpec can tell the design changed while it waited
  preview: null, // a proposed doc while a command dialog is open
  // Timeline rollback: the design shown as it was after the step with this sequence number
  // (null: the whole design). Only the view changes; the design itself is never touched.
  rollTo: null,
  rolled: null,
  undoStack: [],
  redoStack: [],
  get view() { return this.preview || (this.rollTo != null && this.rolled) || this.doc; },
  // show the design as it was after step `seq` (null: back to the latest step)
  setRoll(seq) {
    this.rollTo = seq == null ? null : seq;
    this.rolled = this.rollTo == null ? null : rolledBack(this.doc, this.rollTo);
    this.emit("roll");
  },
  // any edit goes on the whole design: leave the rolled-back view first
  endRoll() { if (this.rollTo == null) return false; this.rollTo = null; this.rolled = null; return true; },
  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  emit(kind) { if (kind === "change" || kind === "load") this.revision++; for (const f of listeners) f(kind); }, // jumpstart-3d: revision count
  load(doc) {
    this.doc = freezeAssetEntries(migrate(doc));
    prepareMeshAssets(this.doc); // jumpstart-3d: prepare inline meshes before any save or rescue
    this.droppedUnsafeMedia = dropUnsafeMedia(this.doc); // jumpstart-3d: before any load listener can render
    applyParams(this.doc); // jumpstart-3d: parameters
    this.preview = null;
    this.endRoll();
    this.undoStack = [];
    this.redoStack = [];
    this.emit("load");
  },
  // mutate a copy of the doc; push the old one on the undo stack
  update(fn, label = "Edit") {
    this.endRoll();
    const next = cloneDoc(this.doc); // jumpstart-3d: keep mesh bytes out of undo copies
    const r = fn(next);
    if (r === false) return;
    applyParams(next); // jumpstart-3d: parameters
    commitEdit(this, next, label);
    return next;
  },
  // replace doc without history (live drags); call update() at the end
  setTransient(doc) { this.endRoll(); this.preview = doc; this.emit("preview"); },
  setPreview(fn) {
    if (!fn) { if (this.preview) { this.preview = null; this.emit("preview"); } return; }
    this.endRoll();
    const next = cloneDoc(this.doc); // jumpstart-3d: drag and dialog previews share asset entries
    fn(next);
    this.preview = next;
    this.emit("preview");
  },
  commitPreview(label) {
    if (!this.preview) return;
    commitEdit(this, this.preview, label);
  },
  undo() {
    if (!this.undoStack.length) return null;
    this.endRoll();
    const { doc, label } = this.undoStack.pop();
    this.redoStack.push({ doc: this.doc, label });
    this.doc = doc;
    this.preview = null;
    this.emit("change");
    return label;
  },
  redo() {
    if (!this.redoStack.length) return null;
    this.endRoll();
    const { doc, label } = this.redoStack.pop();
    this.undoStack.push({ doc: this.doc, label });
    this.doc = doc;
    this.preview = null;
    this.emit("change");
    return label;
  },
};

function migrate(doc) {
  const d = { ...newDoc(), ...doc };
  d.bodies = d.bodies || [];
  // jumpstart-3d: rf5-key-stl. a build key (_key) is the app's own, worked out from the recipe on every sync (scene.js); one carried
  // by a file is dropped here, so no load (Open, convert, the agent, a link, a saved copy) can point a body at another body's mesh
  if (Array.isArray(d.bodies)) d.bodies = d.bodies.map((b) => (b && typeof b === "object" && Object.hasOwn(b, "_key") ? (({ _key, ...rest }) => rest)(b) : b)); // jumpstart-3d: rf5-key-stl
  d.sketches = d.sketches || [];
  d.planes = d.planes || [];
  d.joints = d.joints || [];
  d.params = d.params || [];
  d.mode = docMode(doc);
  if (Array.isArray(d.folders)) d.folders = openFolders(d.folders); // jumpstart-3d
  return d;
}
// jumpstart-3d: folders inside each other in a loop (or in one that isn't there) show nowhere in the Browser, and their bodies with them. A
// folder whose parents don't end at the top within 64 steps goes to the top itself. Each folder is checked against the ones already mended.
function openFolders(list) {
  const out = list.filter((f) => f && typeof f === "object").map((f) => ({ ...f })), byId = new Map(out.map((f) => [f.id, f]));
  for (const f of out) {
    let up = f, steps = 0;
    while (up && up.parent && steps++ < 64) up = byId.get(up.parent);
    if (!up || up.parent) delete f.parent;
  }
  return out;
}

export const nextSeq = (doc) => ++doc.seq;
export const findBody = (doc, id) => doc.bodies.find((b) => b.id === id);
export const findSketch = (doc, id) => doc.sketches.find((s) => s.id === id);

// ------------------------------------------------------------- regions cache
const regionCache = new Map();
export function sketchCurves(sk) {
  return resolveSketch(sk);
}
// The closed shapes the user drew themselves (projected face outlines left out), and for
// each profile of the sketch, which of those shapes it belongs to: the smallest one around it.
// Projected outlines split a drawn shape into pieces; the pieces belong together.
const loopCache = new Map();
export function userLoops(sk) {
  const key = JSON.stringify([sk.pts, sk.ents]);
  let r = loopCache.get(key);
  if (!r) {
    r = findRegions(resolveSketch(sk).filter((c) => !c.proj && !c.cons));
    loopCache.set(key, r);
    if (loopCache.size > 60) loopCache.delete(loopCache.keys().next().value);
  }
  return r;
}
export function regionOwners(sk) {
  const regs = regionsFor(sk), loops = userLoops(sk);
  return regs.map((r) => {
    if (r.text) return "r:" + r.key;
    let best = null;
    for (const L of loops) if (regionContains(L, r.pt) && (!best || Math.abs(polyArea(L.poly)) < Math.abs(polyArea(best.poly)))) best = L;
    return best ? "u:" + best.key : "r:" + r.key;
  });
}
// the profiles that make up the same drawn shape as profile i
export function shapeGroup(sk, i) {
  const own = regionOwners(sk);
  return own[i] && own[i].startsWith("u:") ? own.map((o, j) => (o === own[i] ? j : -1)).filter((j) => j >= 0) : [i];
}
export function regionsFor(sk) {
  const key = fontEpoch() + JSON.stringify([sk.pts, sk.ents]); // jumpstart-3d: fontEpoch, so text drawn in a stand-in font is outlined again once its own font is in
  let r = regionCache.get(key);
  if (!r) {
    r = findRegions(resolveSketch(sk));
    // each text is one profile (click any letter to pick the whole text)
    for (const t of sketchTexts(sk)) {
      const b = textBounds(t.spec);
      const shapes = textShapes(t.spec);
      if (!shapes.length) continue;
      r.push({
        key: "text:" + t.id, ents: [t.id], text: t.spec, shapes,
        poly: [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]], holePolys: [],
        area: (b.maxX - b.minX) * (b.maxY - b.minY), pt: [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2],
      });
    }
    regionCache.set(key, r);
    if (regionCache.size > 60) regionCache.delete(regionCache.keys().next().value);
  }
  return r;
}

// ------------------------------------------------------------- sweep paths
// Ends of a sketch curve (lines and arcs; circles are closed).
function curveEnds(c) {
  if (c.t === "line") return [c.a, c.b];
  if (c.t === "arc" || (c.t === "spline" && !c.closed)) return [c.pa, c.pb];
  return null;
}
const isClosed = (c) => c.t === "circle" || (c.t === "spline" && c.closed);
const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6;
// The chain of connected curves through a picked one, stopping at branches (like Fusion).
export function pathChain(curves, startId) {
  const cs = curves.filter((c) => c.t === "line" || c.t === "arc" || c.t === "circle" || c.t === "spline");
  const start = cs.find((c) => c.id === startId);
  if (!start) return [];
  if (isClosed(start)) return [start.id];
  const ids = new Set([start.id]);
  const grow = (pt) => {
    for (;;) {
      const touching = cs.filter((c) => !isClosed(c) && curveEnds(c).some((q) => near(q, pt)));
      if (touching.length !== 2) return; // an open end or a branch
      const next = touching.find((c) => !ids.has(c.id));
      if (!next) return; // closed loop
      ids.add(next.id);
      const [e0, e1] = curveEnds(next);
      pt = near(e0, pt) ? e1 : e0;
    }
  };
  const [a, b] = curveEnds(start);
  grow(a); grow(b);
  return [...ids];
}
// Ordered, oriented path segments in sketch coordinates: {t, a, b, m?} or a circle.
export function orderPath(curves, ids) {
  const segs = curves.filter((c) => ids.includes(c.id));
  if (!segs.length) return [];
  const circ = segs.find((c) => c.t === "circle");
  if (circ) return [{ t: "circle", c: circ.c, r: circ.r }];
  const loop = segs.find((c) => c.t === "spline" && c.closed);
  if (loop) return [{ t: "bez", a: loop.pa, b: loop.pb, spans: loop.spans }];
  const mid = (c) => { let sw = ((c.a1 - c.a0) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI; const t = c.a0 + sw / 2; return [c.c[0] + c.r * Math.cos(t), c.c[1] + c.r * Math.sin(t)]; };
  const items = segs.map((c) => ({ c, ends: curveEnds(c) }));
  // start at an end used once (an open path); a closed loop can start anywhere
  const count = (pt) => items.reduce((n, it) => n + it.ends.filter((q) => near(q, pt)).length, 0);
  let first = items.find((it) => count(it.ends[0]) === 1 || count(it.ends[1]) === 1) || items[0];
  let pt = count(first.ends[0]) === 1 || count(first.ends[1]) !== 1 ? first.ends[0] : first.ends[1];
  const out = [], used = new Set();
  for (let guard = 0; guard < items.length; guard++) {
    const it = guard === 0 ? first : items.find((x) => !used.has(x) && x.ends.some((q) => near(q, pt)));
    if (!it) break;
    used.add(it);
    const fwd = near(it.ends[0], pt);
    const a = fwd ? it.ends[0] : it.ends[1], b = fwd ? it.ends[1] : it.ends[0];
    if (it.c.t === "spline") out.push({ t: "bez", a, b, spans: fwd ? it.c.spans : it.c.spans.slice().reverse().map((q) => [q[3], q[2], q[1], q[0]]) });
    else out.push(it.c.t === "line" ? { t: "line", a, b } : { t: "arc", a, b, m: mid(it.c) });
    pt = b;
  }
  return out;
}

export function sketchPathSegs(psk, ents) {
  const M = psk.plane, y = [M.n[1] * M.x[2] - M.n[2] * M.x[1], M.n[2] * M.x[0] - M.n[0] * M.x[2], M.n[0] * M.x[1] - M.n[1] * M.x[0]];
  const W = (p) => [0, 1, 2].map((i) => M.o[i] + M.x[i] * p[0] + y[i] * p[1]);
  return orderPath(resolveSketch(psk), ents).map((s) => s.t === "circle" ? { t: "circle", c: W(s.c), r: s.r, n: M.n } : { t: s.t, a: W(s.a), b: W(s.b), m: s.m && W(s.m), spans: s.spans && s.spans.map((b) => b.map(W)) });
}
// ------------------------------------------------------------- resolution
// Replace sketch references with concrete geometry so the kernel can build it.
// Picked profiles that touch each other (a rectangle and a circle drawn overlapping, or a shape
// split by a face's outline) are joined into one outline before extruding. Each profile's
// boundary is a loop of pieces; a piece two profiles share runs in opposite directions in each,
// so those cancel, and what is left is the outline of the whole picked area (plus its holes).
// Extruding touching pieces separately makes solids that only touch, and joins or cuts with
// those can quietly lose pieces.
export function mergeRegions(regions) {
  const flat = regions.filter((r) => !r.text && r.outer);
  if (flat.length < 2) return regions;
  const R6 = (v) => Math.round(v * 1e5) / 1e5;
  const pk = (p) => R6(p[0]) + "," + R6(p[1]);
  const keyOf = (g) => g.t === "circle" ? "c" + pk(g.c) + ":" + R6(g.r) : [g.t, pk(g.a), pk(g.b), g.m ? pk(g.m) : g.spans ? pk(g.spans[0][1]) : ""].join("|");
  const revKey = (g) => g.t === "circle" ? keyOf(g) : [g.t, pk(g.b), pk(g.a), g.m ? pk(g.m) : g.spans ? pk(g.spans[g.spans.length - 1][2]) : ""].join("|");
  const all = [];
  for (const r of flat) for (const loop of [r.outer, ...(r.holes || [])]) for (const g of loop) all.push(g);
  // count each piece; a piece and its reverse cancel
  const cnt = new Map();
  for (const g of all) cnt.set(keyOf(g), (cnt.get(keyOf(g)) || 0) + 1);
  const left = [];
  const used = new Map();
  for (const g of all) {
    const k = keyOf(g), rk = revKey(g);
    if (g.t === "circle") { // no direction: the same circle twice (a disc and the ring around it) cancels in pairs
      const n = cnt.get(k); if (n % 2 === 0 || (used.get(k) || 0) < n - 1) { used.set(k, (used.get(k) || 0) + 1); continue; }
      left.push(g); continue;
    }
    if (cnt.get(rk) && (used.get(rk) || 0) < cnt.get(rk)) { used.set(rk, (used.get(rk) || 0) + 1); continue; }
    left.push(g);
  }
  if (left.length === all.length) return regions; // nothing shared: they don't touch
  // chain the remaining pieces into closed loops
  const loops = [], pool = left.filter((g) => g.t !== "circle");
  for (const c of left.filter((g) => g.t === "circle")) loops.push([c]);
  while (pool.length) {
    const loop = [pool.shift()];
    for (let guard = 0; guard < 10000; guard++) {
      const end = pk(loop[loop.length - 1].b);
      if (end === pk(loop[0].a)) break;
      const i = pool.findIndex((g) => pk(g.a) === end);
      if (i < 0) return regions; // didn't close up: keep the profiles as they were
      loop.push(pool.splice(i, 1)[0]);
    }
    loops.push(loop);
  }
  // signed area (sampled) tells outer loops (counter-clockwise) from holes
  const samp = (loop) => {
    const pts = [];
    for (const g of loop) {
      if (g.t === "circle") { for (let k = 0; k < 48; k++) pts.push([g.c[0] + g.r * Math.cos((k / 48) * 2 * Math.PI), g.c[1] + g.r * Math.sin((k / 48) * 2 * Math.PI)]); continue; }
      pts.push(g.a);
      if (g.m) pts.push(g.m);
      if (g.spans) for (const sp of g.spans) pts.push(sp[1], sp[2], sp[3]);
    }
    return pts;
  };
  const area = (P) => { let a = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) a += (P[j][0] + P[i][0]) * (P[j][1] - P[i][1]); return -a / 2; };
  const inside = (q, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > q[1]) !== (P[j][1] > q[1]) && q[0] < ((P[j][0] - P[i][0]) * (q[1] - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
  const info = loops.map((l) => { const P = samp(l); return { l, P, A: area(P) }; });
  // a lone circle has no direction: it's an outer loop unless it sits inside another outer loop
  const outers = info.filter((x) => x.A > 0 || (x.l[0].t === "circle" && !info.some((o) => o !== x && o.A > 0 && inside(x.P[0], o.P))));
  const holes = info.filter((x) => !outers.includes(x));
  const out = outers.map((o) => ({ outer: o.l, holes: [], _P: o.P, _A: Math.abs(o.A) }));
  for (const h of holes) {
    const host = out.filter((o) => inside(h.P[0], o._P)).sort((a, b) => a._A - b._A)[0];
    if (host) host.holes.push(h.l);
  }
  return [...regions.filter((r) => r.text || !r.outer), ...out.map(({ outer, holes }) => ({ outer, holes }))];
}
// A live mirror ({t:"mirror", srcBody}) follows its source body. When that body is used up
// (combined into another body, grouped, deleted) or the mirror itself is built into another body,
// it becomes a fixed copy of the source as it is now; otherwise a body could end up mirroring
// itself (Combine of a body with its own mirrors) and nothing would build.
export function freezeNode(node, doc, seen = new Set(), work = { left: MAX_NODES }) { // jumpstart-3d: work
  if (!node || typeof node !== "object") return node;
  spend(work, ownCost(node) + outlineCost(node.regions)); // jumpstart-3d
  const n = { ...node };
  if (node.t === "mirror" && node.srcBody) {
    const src = doc.bodies.find((b) => b.id === node.srcBody);
    delete n.srcBody;
    if (src && !seen.has(src.id)) { seen.add(src.id); n.src = freezeNode(clone(src.node), doc, seen, work); n.srcM = src.m.slice(); seen.delete(src.id); }
    else n.src = null;
  } else if ((node.t === "mirror" || node.t === "placed" || node.t === "puzzle") && node.src && typeof node.src === "object") n.src = freezeNode(node.src, doc, seen, work);
  if (Array.isArray(node.children)) n.children = node.children.map((c) => ({ ...c, node: freezeNode(c.node, doc, seen, work) }));
  if (Array.isArray(node.mods)) n.mods = node.mods.map((m) => (m && m.t === "bool" && m.tool ? { ...m, tool: freezeNode(m.tool, doc, seen, work) } : m));
  return n;
}
// does this node (anywhere inside) follow one of these bodies live?
export function followsBody(node, ids) {
  if (!node || typeof node !== "object") return false;
  if (node.t === "mirror" && node.srcBody && ids.has(node.srcBody)) return true;
  if (node.src && typeof node.src === "object" && followsBody(node.src, ids)) return true;
  if (Array.isArray(node.children) && node.children.some((c) => followsBody(c.node, ids))) return true;
  return Array.isArray(node.mods) && node.mods.some((m) => m && m.t === "bool" && followsBody(m.tool, ids));
}
// bodies about to go: every other body that mirrors one of them keeps its shape as a fixed copy
export function freezeMirrorsOf(doc, ids) {
  const set = new Set(ids);
  for (const b of doc.bodies) if (!set.has(b.id) && followsBody(b.node, set)) {
    try { b.node = freezeNode(b.node, doc); } catch (e) { if (!e.tooMany) throw e; } // jumpstart-3d: it could not be built either, so it must not stop the Delete
  }
}
export function resolveNode(node, doc, chain = [], work = { left: MAX_NODES }) { // jumpstart-3d: work
  spend(work, ownCost(node)); // jumpstart-3d
  const n = { ...node };
  // a Puzzlefier piece carries the whole shape it was cut from
  if (node.t === "puzzle" && node.src) n.src = resolveNode(node.src, doc, chain, work);
  if (node.t === "pipe") {
    // a sketch path, or body edges picked as fixed world-space segments
    const psk = node.path && findSketch(doc, node.path.sketch);
    if (psk) n.pathSegs = sketchPathSegs(psk, node.path.ents);
    else n.pathSegs = node.edgeSegs || [];
    delete n.path; delete n.edgeSegs;
  }
  if (node.t === "sweep") {
    // path: ordered world-space segments from the path sketch
    const psk = node.path && findSketch(doc, node.path.sketch);
    if (psk) {
      const M = psk.plane, y = [M.n[1] * M.x[2] - M.n[2] * M.x[1], M.n[2] * M.x[0] - M.n[0] * M.x[2], M.n[0] * M.x[1] - M.n[1] * M.x[0]];
      const W = (p) => [0, 1, 2].map((i) => M.o[i] + M.x[i] * p[0] + y[i] * p[1]);
      n.pathSegs = orderPath(resolveSketch(psk), node.path.ents).map((s) => s.t === "circle" ? { t: "circle", c: W(s.c), r: s.r, n: M.n } : { t: s.t, a: W(s.a), b: W(s.b), m: s.m && W(s.m), spans: s.spans && s.spans.map((b) => b.map(W)) });
    } else n.pathSegs = node.edgeSegs || [];
    // the guide rail, the same way
    const rsk = node.rail && findSketch(doc, node.rail.sketch);
    if (rsk) n.railSegs = sketchPathSegs(rsk, node.rail.ents);
    else if (node.railEdgeSegs) n.railSegs = node.railEdgeSegs;
    delete n.path; delete n.edgeSegs; delete n.rail; delete n.railEdgeSegs;
  }
  if (node.t === "extrude" || node.t === "revolve" || node.t === "sweep") {
    const sk = findSketch(doc, node.sketch);
    if (sk) {
      const regs = regionsFor(sk);
      n.plane = sk.plane;
      const picked = (node.profiles || [])
        .map((ref) => resolveRegionRef(regs, ref))
        .filter(Boolean)
        .filter((r, i, a) => a.indexOf(r) === i);
      n.regions = mergeRegions(picked.map((r) => (r.text ? { text: r.text } : { outer: r.outer, holes: r.holes })));
      if (node.t === "revolve" && node.axis) {
        // where the axis goes: in the sketch's plane, through the spot node.axisAt names (revolveaxis.js)
        // jumpstart-3d: old designs build the same. A world X/Y/Z saved without axisAt goes through the world origin, as it always did (on a sketch
        // that lies off the origin, the original's 3.0.8.63 moves that axis onto the plane, which changes the shape), and a sketch line keeps its
        // old form, so the meshes saved with a design still match. The Revolve dialog writes axisAt every time ("origin" too).
        const gap = node.axisGap > 0, dir = ["X", "Y", "Z", "H", "V", "A", "E"].includes(node.axis);
        const spec = { axis: node.axis, axisAt: node.axisAt || (gap ? "origin" : "world"), axisGap: node.axisGap, axisAngle: node.axisAngle, axisEdge: node.axisEdge };
        const c = !dir && resolveSketch(sk).find((c) => c.id === node.axis);
        if (c && c.t === "line") spec.axisLine = { a: c.a, b: c.b };
        if (!dir && !gap) n.axis = spec.axisLine || null;
        // jumpstart-3d: words have no outline here, only their box (as the dialog uses). A step without the mark g: 90 keeps the axis it was saved with
        else { n.axisWorld = dir || spec.axisLine ? revolveAxis(sk.plane, spec, [...regionPoints(n.regions), ...(node.g === 90 ? picked.flatMap((r) => (r.text ? r.poly : [])) : [])]) : null; n.axis = null; }
        delete n.axisAt; delete n.axisGap; delete n.axisAngle; delete n.axisEdge;
      }
    } else if (!(node.regions && node.regions.length)) {
      n.regions = []; // (gears carry their own profile, with no sketch)
    }
    spend(work, outlineCost(n.regions)); // jumpstart-3d
    delete n.sketch;
    delete n.profiles;
  }
  if (node.t === "loft") {
    // sections: sketch profiles (or points) turned into planes and loops; an optional centerline
    n.sections = (node.sections || []).map((sec) => {
      if (sec.point) {
        const sk = findSketch(doc, sec.point.sketch);
        if (!sk) return null;
        const p = resolveSketch(sk).find((c) => c.id === sec.point.id) || (sk.pts || []).find((q) => q.id === sec.point.id);
        const xy = p ? (p.t === "point" ? p.p : [p.x, p.y]) : null;
        if (!xy) return null;
        const M = sk.plane, y = [M.n[1] * M.x[2] - M.n[2] * M.x[1], M.n[2] * M.x[0] - M.n[0] * M.x[2], M.n[0] * M.x[1] - M.n[1] * M.x[0]];
        return { pt: [0, 1, 2].map((i) => M.o[i] + M.x[i] * xy[0] + y[i] * xy[1]) };
      }
      const sk = findSketch(doc, sec.sketch);
      if (!sk) return null;
      const r = resolveRegionRef(regionsFor(sk), sec.ref);
      return r ? { plane: sk.plane, region: r.text ? { text: r.text } : { outer: r.outer, holes: r.holes } } : null;
    }).filter(Boolean);
    const rsk = node.rail && findSketch(doc, node.rail.sketch);
    if (rsk) {
      const M = rsk.plane, y = [M.n[1] * M.x[2] - M.n[2] * M.x[1], M.n[2] * M.x[0] - M.n[0] * M.x[2], M.n[0] * M.x[1] - M.n[1] * M.x[0]];
      const W = (p) => [0, 1, 2].map((i) => M.o[i] + M.x[i] * p[0] + y[i] * p[1]);
      n.railSegs = orderPath(resolveSketch(rsk), node.rail.ents).map((s) => s.t === "circle" ? { t: "circle", c: W(s.c), r: s.r, n: M.n } : { t: s.t, a: W(s.a), b: W(s.b), m: s.m && W(s.m), spans: s.spans && s.spans.map((b) => b.map(W)) });
    }
    delete n.rail;
  }
  if (node.t === "mirror" && node.srcBody) {
    // a live mirror of another body: follows it when it changes
    // (a mirror of a mirror works too; a loop of bodies following each other doesn't)
    const src = doc.bodies.find((b) => b.id === node.srcBody);
    if (src && !chain.includes(src.id)) { n.src = resolveNode(src.node, doc, [...chain, src.id], work); n.srcM = src.m; }
    else n.src = null;
    delete n.srcBody;
  } else if ((node.t === "mirror" || node.t === "placed") && node.src) n.src = resolveNode(node.src, doc, chain, work);
  if (node.t === "group") {
    n.children = node.children.map((c) => ({ node: resolveNode(c.node, doc, chain, work), m: c.m, hole: !!c.hole }));
  }
  if (node.mods && node.mods.length) {
    n.mods = node.mods.map((m, i) => {
      if (m.t === "bool") return { ...m, tool: resolveNode(m.tool, doc, chain, work) };
      if (m.t === "pattern" && m.what === "feats") return { ...m, feats: patternFeats(m, node.mods.slice(0, i), doc, chain, work) }; // jumpstart-3d: pattern
      return m;
    });
  }
  return n;
}

// jumpstart-3d: pattern. A feature pattern lists the ids of the earlier mods it repeats; the kernel gets them as
// resolved copies, so editing the source hole changes every copy. An id that is gone is dropped.
function patternFeats(m, before, doc, chain, work) {
  spend(work, (m.feats || []).length);
  return (m.feats || []).map((id) => before.find((x) => x.id === id)).filter((f) => f && ["hole", "emboss", "bool"].includes(f.t)).map((f) => (f.t === "bool" ? { ...f, tool: resolveNode(f.tool, doc, chain, work) } : f));
}

export function bodyKey(resolved, doc) {
  return JSON.stringify(resolved, (k, v) => (k === "id" || k === "seq" || k === "name" || k === "color" || k === "exprs" || k === "exprUnits" ? undefined : v))
    + assetKeySuffix(resolved, doc?.assets);
}

// ------------------------------------------------------------- timeline
// Every creation step gets a sequence number; the timeline lists them in order.
const PRIM_NAMES = { box: "Box", cylinder: "Cylinder", sphere: "Sphere", cone: "Cone", pyramid: "Pyramid", wedge: "Wedge", torus: "Torus", tube: "Tube", hemisphere: "Hemisphere", prism: "Prism", text: "Text", star: "Star", heart: "Heart", roof: "Roof", roundroof: "Round roof", paraboloid: "Paraboloid", gem: "Gem", spring: "Spring", capsule: "Capsule", arrow: "Arrow" };
export function primName(kind) { return PRIM_NAMES[kind] || kind; }

// jumpstart-3d: parameters. " (dist = t)" after the label of a feature with bound values
const exprTag = (o) => { const e = Object.entries(o.exprs || {}); return e.length ? ` (${e.map(([k, v]) => `${k} = ${v}`).join(", ")})` : ""; };
// The design as it was after the step with sequence number K: later sketches, planes, joints,
// bodies, features and textures left out, and bodies that a later Combine or Group used up
// brought back as they were. Used to step through the timeline; the design itself isn't changed.
export function rolledBack(doc, K) {
  const d = cloneDoc(doc); // jumpstart-3d: timeline previews share asset entries
  const keepMods = (node, seq0) => {
    if (!node || !Array.isArray(node.mods)) return node;
    const out = [];
    for (const m of node.mods) { if ((m.seq || seq0) > K) break; out.push(m); }
    node.mods = out;
    return node;
  };
  const bodies = [];
  const ids = new Set();
  const addBody = (b) => {
    if (!b || ids.has(b.id)) return;
    ids.add(b.id);
    keepMods(b.node, b.seq);
    if (b.textures) b.textures = b.textures.filter((t) => (t.seq || b.seq) <= K);
    bodies.push(b);
  };
  for (const b of d.bodies) {
    if (b.seq <= K) addBody(b);
    else if (b.node && b.node.t === "group" && Array.isArray(b.node.children)) {
      // a Group made after this step: its bodies were separate then
      b.node.children.forEach((c, i) => {
        if (c.hole && b.node.op !== "cut") return;
        const m = new Array(16).fill(0); // group matrix × child matrix (column-major)
        const A = b.m || IDENTITY, B = c.m || IDENTITY;
        for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) { let v = 0; for (let j = 0; j < 4; j++) v += A[j * 4 + r] * B[k * 4 + j]; m[k * 4 + r] = v; }
        addBody({ id: b.id + "~" + i, name: c.name || "Body", seq: b.seq - 0.5, color: c.color || b.color, hole: !!c.hole, hidden: false, m, node: clone(c.node) });
      });
    }
  }
  // bodies a Combine after this step took in (kept with the feature to bring back on delete)
  for (const b of d.bodies) for (const m of (b.node && b.node.mods) || []) {
    if ((m.seq || b.seq) > K && m.src === "combine" && Array.isArray(m.tools)) for (const t of m.tools) if (t && t.seq <= K) addBody(clone(t));
  }
  d.bodies = bodies;
  d.sketches = (d.sketches || []).filter((s) => s.seq <= K);
  // a sketch that is the step itself is shown, even if a later feature tucked it away
  for (const sk of d.sketches) if (sk.seq === K) sk.hidden = false;
  d.planes = (d.planes || []).filter((p) => p.seq <= K);
  d.joints = (d.joints || []).filter((j) => j.seq <= K);
  return d;
}

export function timeline(doc) {
  const items = [];
  for (const s of doc.sketches) items.push({ seq: s.seq, kind: "sketch", label: s.name, sketch: s.id });
  for (const p of doc.planes || []) items.push({ seq: p.seq, kind: "plane", label: p.name, plane: p.id });
  for (const j of doc.joints || []) items.push({ seq: j.seq, kind: "joint", label: j.name, joint: j.id });
  for (const b of doc.bodies) {
    if (b.cutPreview) continue;
    const n = b.node;
    const kind = n.t === "prim" || n.t === "mesh" || n.t === "step" ? "prim" : n.t === "group" ? "combine" : n.t;
    const label = n.t === "mesh" ? (b.sculpt ? "Sculpt" : "Imported mesh") : n.t === "step" ? "Imported STEP" : n.t === "prim" ? primName(n.kind) : n.t === "group" ? (n.op === "intersect" ? "Intersect" : "Combine") : n.t === "extrude" ? "Extrude" : n.t === "sweep" ? "Sweep" : n.t === "pipe" ? "Pipe" : n.t === "puzzle" ? "Puzzle piece" : n.t === "coil" ? "Coil" : n.t === "loft" ? "Loft" : n.t === "mirror" ? "Mirror" : n.t === "storage" ? "Storage" : n.t === "embossed" ? "Embossed shape" : "Revolve"; // jumpstart-3d: names for the storage and embossed bodies of the JumpStart original 3.0.8.72
    items.push({ seq: b.seq, kind, label: label + exprTag(n), body: b.id }); // jumpstart-3d: parameters
    for (const m of n.mods || []) {
      // jumpstart-3d: fill openings. STEP parts (#173): a keeppiece of an imported file reads "Part N of the file"
      const lab = { piece: "Separate piece", fillopen: "Fill openings", keeppiece: m.src === "import" ? `Part ${m.piece + 1} of the file` : `Keep piece ${m.piece + 1}`, halfspace: "Split body", sketchsplit: "Split body", splitface: "Split face", fillet: "Fillet", chamfer: "Chamfer", hole: "Hole", shell: "Shell", offset: "Offset face", smartremove: "Smart Remove", wrap: "Wrapped drawing", bend: m.kind === "twist" ? `Twist ${Math.round(m.angle)}°` : m.kind === "curve" ? `Curve ${Math.round(m.angle)}°` : `Bend ${Math.round(m.angle)}°`, thread: "Thread", scale: "Scale", emboss: m.mode === "deboss" ? "Deboss text" : "Emboss text", facepat: m.lattice ? "Lattice" : "Pattern on face", honeycomb: "Paper honeycomb", route: "Freehand route", pattern: "Pattern", bool: ({ sweep: "Sweep ", revolve: "Revolve ", pipe: "Pipe ", coil: "Coil ", loft: "Loft ", mirror: "Mirror " }[m.tool && m.tool.t] || "Extrude ") + (m.op === "cut" ? "cut" : m.op === "intersect" ? "intersect" : "join") }[m.t]; // jumpstart-3d: pattern (label); bend from the JumpStart original 3.0.8.5
      if (m.src === "rib" || m.src === "keyhole") { items.push({ seq: m.seq || b.seq, kind: m.src, label: m.src === "rib" ? (m.rib && m.rib.shape === "gusset" ? "Gusset" : "Rib") + (m.rib && m.rib.count > 1 ? " ×" + m.rib.count : "") : "Keyhole slot" + (m.kh && m.kh.at.length > 1 ? " ×" + m.kh.at.length : ""), body: b.id, mod: m.id }); continue; }
      if (m.src === "clearance") { items.push({ seq: m.seq || b.seq, kind: "offset", label: "Clearance " + (m.gap || 0) + " mm", body: b.id, mod: m.id }); continue; }
      if (m.src === "combine") { items.push({ seq: m.seq || b.seq, kind: "combine", label: "Combine" + (m.op === "cut" ? " (cut)" : m.op === "intersect" ? " (intersect)" : ""), body: b.id, mod: m.id }); continue; }
      items.push({ seq: m.seq || b.seq, kind: m.t === "bool" ? (m.tool && ["sweep", "pipe", "coil", "loft", "mirror"].includes(m.tool.t) ? m.tool.t : "extrude") : m.t, label: lab && lab + exprTag(m.t === "bool" ? m.tool : m), body: b.id, mod: m.id }); // jumpstart-3d: parameters
    }
    for (const tx of b.textures || []) items.push({ seq: tx.seq || b.seq, kind: "texture", label: "Texture", body: b.id, tex: tx.id });
  }
  return items.sort((a, b) => a.seq - b.seq);
}
