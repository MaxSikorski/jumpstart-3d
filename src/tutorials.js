// Tutorials: a chooser (Beginner / Advanced, five each, marked Easy / Proficient / Advanced) and a
// guide panel that walks through one item step by step. Each step says which tool to use, how,
// and when it's the right tool; "Show me" points at the real button, tile or field with a pulsing
// ring and a pop-up. Steps tick themselves off when the design shows they're done (or by hand).
import * as THREE from "three";
import { TUTORIALS as BASE_TUTORIALS } from "./tutorial_data.js";
import { MORE } from "./tutorial_data_more.js";
import { PRO_TUTORIALS } from "./tutorial_pro.js";
import { ARCH_TUTORIALS } from "./tutorial_arch.js";
import { CHISEL_TUTORIALS } from "./tutorial_chisel.js";
import { LAMP_TUTORIALS } from "./tutorial_lamps.js";
import { PROJECT_TUTORIALS } from "./tutorial_projects.js";
import { TOOL_TUTORIALS } from "./tutorial_tools.js";
import { MARBLE_TUTORIALS } from "./tutorial_marble.js";
import { PIECES as MARBLE_PIECES, starterRun } from "./marbleconfig.js"; // jumpstart-3d: the studio itself loads on first open
import { landArrays, GROUND, PLANTS } from "./archland.js";
// jumpstart-3d: register community lessons without changing the author's data.
import { COMMUNITY_TUTORIALS } from "./tutorial_data_community.js";
const TUTORIALS = [...BASE_TUTORIALS, ...MORE, ...PRO_TUTORIALS, ...LAMP_TUTORIALS, ...PROJECT_TUTORIALS, ...ARCH_TUTORIALS, ...CHISEL_TUTORIALS, ...TOOL_TUTORIALS, ...MARBLE_TUTORIALS, ...COMMUNITY_TUTORIALS];
import { store, resolveNode, bodyKey } from "./store.js"; // jumpstart-3d: read already-built volumes without asking the kernel to build
import { el } from "./util.js";
import { ICON } from "./icons.js";
import { animSVG, animFor } from "./tutorial_anims.js";

const LS = "jumpstart3d.tutorial.";
const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(LS + k) || "null"); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) {} };
const LEVEL_ORDER = { Easy: 0, Proficient: 1, Advanced: 2, Expert: 3 };

export function initTutorials(app) {
  let cur = null; // { tut, i, done: Set, startVer, exported: Set }
  let panel = null, bubble = null, spot = null, timer = 0, bubbleT = 0;

  // ---------------------------------------------------------------- what the design looks like
  const walk = (node, fn, hole = false) => {
    fn(node, hole);
    for (const c of node.children || []) walk(c.node, fn, !!c.hole);
    for (const m of node.mods || []) if (m.tool) walk(m.tool, fn);
  };
  const near = (a, b, tol = 0.6) => Math.abs((+a || 0) - b) <= tol;
  const T = {
    near,
    doc: () => store.doc,
    bodies: () => store.doc.bodies || [],
    nameOk: () => {
      const parts = (store.doc.name || "").split(",").map((s) => s.trim()).filter(Boolean);
      return parts.length >= 3 && !/^untitled/i.test(parts[0]);
    },
    prim: (kind, hole = false) => T.bodies().filter((b) => b.node.t === "prim" && b.node.kind === kind && !!b.hole === hole),
    box(id) {
      const b = app.scene.bodyTightBox(id);
      if (!b || b.isEmpty()) return null;
      return { min: b.min, max: b.max, center: b.getCenter(new THREE.Vector3()), size: b.getSize(new THREE.Vector3()) };
    },
    groups: () => T.bodies().filter((b) => b.node.t === "group"),
    volume: (id) => { const v = app.scene.views.get(id); return v && v.data && !v.pending ? v.data.volume : null; }, // jumpstart-3d: a lesson check can ask how much material a body has left (browser test F7)
    childKinds(g) { const out = []; walk(g.node, (n) => { if (n.t === "prim") out.push(n.kind); }); return out; },
    countHoles(g) { let n = 0; const go = (node) => { for (const c of node.children || []) { if (c.hole) n++; go(c.node); } }; go(g.node); return n; },
    hasHole: (g) => T.countHoles(g) > 0,
    // jumpstart-3d: a hole counts only when it removes enough material; reuse existing meshes, never build geometry
    cuts(g) {
      const volume = T.volume(g.id);
      if (!T.hasHole(g) || !Number.isFinite(volume)) return false;
      const cached = (node) => {
        const key = bodyKey(resolveNode(node, store.doc), store.doc) + (app.scene.kernel.quality > 1 ? "@q" + app.scene.kernel.quality : "");
        const result = app.scene.kernel.get(key);
        return result?.ok && Number.isFinite(result.mesh?.volume) ? result.mesh : null;
      };
      const measure = (child) => {
        const node = child.node, mesh = cached(node), p = node.p || {};
        let v = mesh?.volume, bounds = mesh?.bbox;
        if (v == null && node.t === "prim" && !(node.mods || []).length && !p.r && !p.c) {
          const { w, d, h } = p;
          if (![w, d, h].every((x) => Number.isFinite(x) && x > 0)) return null;
          let area;
          if (node.kind === "box") area = w * d;
          if (node.kind === "cylinder") area = Math.PI * w * d / 4;
          if (node.kind === "prism") {
            const n = Math.max(3, Math.round(p.sides ?? 6));
            area = n * w * d * Math.sin(2 * Math.PI / n) / 8;
          }
          if (node.kind === "star") {
            const n = Math.max(3, Math.min(24, Math.round(p.points ?? 5))), k = Math.max(0.1, Math.min(0.95, p.inner ?? 0.5));
            const pts = Array.from({ length: 2 * n }, (_, i) => {
              const a = Math.PI / 2 + i * Math.PI / n, r = i % 2 ? k : 1;
              return [Math.cos(a) * r, Math.sin(a) * r];
            });
            const span = (axis) => Math.max(...pts.map((p) => p[axis])) - Math.min(...pts.map((p) => p[axis]));
            area = n * k * Math.sin(Math.PI / n) * w * d / (span(0) * span(1));
          }
          if (area == null) return null;
          v = area * h;
          bounds = { min: [-w / 2, -d / 2, 0], max: [w / 2, d / 2, h] };
        }
        if (v == null || !bounds) return null;
        const m = new THREE.Matrix4();
        if (child.m) m.fromArray(child.m);
        const box = new THREE.Box3(new THREE.Vector3(...bounds.min), new THREE.Vector3(...bounds.max)).applyMatrix4(m);
        return { volume: v * Math.abs(m.determinant()), box };
      };
      const solids = g.node.children.filter((c) => !c.hole), holes = g.node.children.filter((c) => c.hole);
      // holes only inside a nested group (tag and hole grouped first, then joined to the text): that cut is already made, so accept like hasHole
      if (!holes.length) return true;
      if (!solids.length) return false;
      // A previously joined solid may already have an exact cached volume, even when its children overlap.
      const joined = measure({ node: { ...g.node, children: solids, mods: [] } });
      const parts = solids.map(measure);
      let solid = joined;
      if (!solid) {
        // Unknown or overlapping solids need a new union build: retain the old hole check in that case.
        if (parts.some((p) => !p)) return T.hasHole(g);
        for (let i = 0; i < parts.length; i++) for (let j = 0; j < i; j++) {
          const a = parts[i].box, b = parts[j].box;
          if (["x", "y", "z"].every((k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) > 1e-6)) return T.hasHole(g);
        }
        solid = { volume: parts.reduce((sum, p) => sum + p.volume, 0) };
      }
      const cutters = holes.map(measure);
      // A cutter whose volume cannot be read without a build (sphere, cone, text, rounded, after a reload) keeps the plain hole check.
      if (cutters.some((c) => !c)) return T.hasHole(g);
      // Each known solid's own box, so raised lettering cannot stretch the box the cutter is compared with; the joined box only if no part is known.
      const boxes = parts.filter(Boolean).map((p) => p.box);
      if (!boxes.length && joined) boxes.push(joined.box);
      // Per cutter: its volume times the share of its box that lies inside each solid's box (all three axes), capped at the cutter's volume.
      // Cutters that overlap each other are simply summed, so the total can be a little generous; that only makes the check stricter.
      let expected = 0;
      for (const c of cutters) {
        const size = c.box.getSize(new THREE.Vector3()), whole = size.x * size.y * size.z;
        if (!(whole > 0)) continue;
        let inside = 0;
        for (const b of boxes) {
          const x = Math.min(b.max.x, c.box.max.x) - Math.max(b.min.x, c.box.min.x);
          const y = Math.min(b.max.y, c.box.max.y) - Math.max(b.min.y, c.box.min.y);
          const z = Math.min(b.max.z, c.box.max.z) - Math.max(b.min.z, c.box.min.z);
          if (x > 0 && y > 0 && z > 0) inside += x * y * z;
        }
        expected += c.volume * Math.min(1, inside / whole);
      }
      if (!(expected > 0)) return parts.some((p) => !p) ? T.hasHole(g) : false; // a solid we could not measure may be what the cutter sits in
      return solid.volume - volume >= 0.5 * expected;
    },
    // end jumpstart-3d
    countMods(t) { let n = 0; for (const b of T.bodies()) walk(b.node, (node) => { for (const m of node.mods || []) if (m.t === t) n++; }); return n; },
    hasMod: (t) => T.countMods(t) > 0,
    hasCombine(op) {
      let ok = false;
      for (const b of T.bodies()) walk(b.node, (node) => { for (const m of node.mods || []) if (m.t === "bool" && m.src === "combine" && (op === "join" ? !m.op || m.op === "join" : m.op === op)) ok = true; });
      return ok;
    },
    sketches: () => store.doc.sketches || [],
    sketchCircle: (r) => T.sketches().some((s) => s.ents.some((e) => e.t === "circle" && near(e.r, r, 0.6))),
    sketchLines: (n, z = null) => T.sketches().some((s) => s.ents.filter((e) => e.t === "line" && !e.construction).length >= n && (z == null || near(s.plane.o[2], z, 0.6))),
    sketchOn: (pl) => T.sketches().some((s) => { const n = s.plane.n; return pl === "XZ" ? Math.abs(n[1]) > 0.99 : pl === "YZ" ? Math.abs(n[0]) > 0.99 : Math.abs(n[2]) > 0.99; }),
    // a rectangle of about w × h drawn in some sketch (optionally on a plane at height z)
    sketchRect: (w, h, z = null) => T.sketches().some((s) => {
      const P = new Map(s.pts.map((q) => [q.id, q]));
      const ls = s.ents.filter((e) => e.t === "line" && !e.proj && !e.construction);
      if (ls.length < 4 || (z != null && !near(s.plane.o[2], z, 0.6))) return false;
      const xs = [], ys = [];
      for (const e of ls) for (const id of [e.a, e.b]) { const q = P.get(id); if (q) { xs.push(q.x); ys.push(q.y); } }
      const W = Math.max(...xs) - Math.min(...xs), Hh = Math.max(...ys) - Math.min(...ys);
      return (near(W, w, 0.6) && near(Hh, h, 0.6)) || (near(W, h, 0.6) && near(Hh, w, 0.6));
    }),
    feat: (t) => T.bodies().filter((b) => b.node.t === t),
    // a sketch extruded into a body that was already there (join or cut)
    extrudeMod(op) { let ok = false; for (const b of T.bodies()) walk(b.node, (node) => { for (const m of node.mods || []) if (m.t === "bool" && m.tool && m.tool.t === "extrude" && (m.op || "join") === op) ok = true; }); return ok; },
    // the Lathe: what's on it, how fast it's turning, and the turned parts it has made
    lathe: () => (app.lathe && app.lathe.active ? app.lathe._ui() : null),
    turned: () => T.bodies().filter((b) => b.turned),
    latheOpen: () => !!T.lathe() || T.turned().length > 0,
    latheWork(fn) { const u = T.lathe(); if (!u || !u.work) return T.turned().length > 0; try { return !!fn(u.work, u.st); } catch (e) { return false; } },
    latheSpinning: () => { const u = T.lathe(); return u ? u.rpmNow > 300 : T.turned().length > 0; },
    // the work's radius at a fraction of its length (0 = headstock end, 1 = tailstock end)
    rAt: (w, f) => w.rowMax[Math.max(0, Math.min(w.N - 1, Math.round(f * (w.N - 1))))],
    roundness(w) { let n = 0; for (let i = 0; i < w.N; i++) { let lo = Infinity, hi = 0; for (let j = 0; j < 96; j++) { const r = w.r[i * 96 + j]; lo = Math.min(lo, r); hi = Math.max(hi, r); } if (hi - lo < 0.3) n++; } return n / w.N; },
    saved: () => !!cur && app.projects.version() > cur.startVer,
    // Architect: the building in the design (all sizes in mm)
    arch: () => store.doc.arch || { levels: [], walls: [], openings: [], roofs: [], slabs: [] },
    archLevel: (n = 1) => (T.arch().levels[n - 1] || {}).id,
    archWalls: (n = 1) => T.arch().walls.filter((w) => w.lvl === T.archLevel(n)),
    archBox(n = 1) {
      const ws = T.archWalls(n);
      if (!ws.length) return null;
      const xs = ws.flatMap((w) => [w.a[0], w.b[0]]), ys = ws.flatMap((w) => [w.a[1], w.b[1]]);
      return { w: Math.max(...xs) - Math.min(...xs), d: Math.max(...ys) - Math.min(...ys), n: ws.length };
    },
    // walls around a w × d outline (either way round), within tol mm
    archRect(w, d, tol = 150, n = 1) { const b = T.archBox(n); return !!b && b.n >= 4 && ((Math.abs(b.w - w) < tol && Math.abs(b.d - d) < tol) || (Math.abs(b.w - d) < tol && Math.abs(b.d - w) < tol)); },
    archRaised(h, tol = 100, n = 1) { const ws = T.archWalls(n); return ws.length > 0 && ws.every((w) => w.h > 0 && (h == null || Math.abs(w.h - h) < tol)); },
    archOpens: (k, n = 1) => T.arch().openings.filter((o) => (!k || o.k === k) && T.archWalls(n).some((w) => w.id === o.wall)),
    archPreset: (ids) => T.arch().openings.filter((o) => ids.includes(o.preset)),
    // an inside wall: one that isn't on the outline of the level
    archInside(n = 1) {
      const ws = T.archWalls(n); if (ws.length < 5) return [];
      const xs = ws.flatMap((w) => [w.a[0], w.b[0]]), ys = ws.flatMap((w) => [w.a[1], w.b[1]]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), on = (v, a) => Math.abs(v - a) < 1;
      return ws.filter((w) => !((on(w.a[0], x0) && on(w.b[0], x0)) || (on(w.a[0], x1) && on(w.b[0], x1)) || (on(w.a[1], y0) && on(w.b[1], y0)) || (on(w.a[1], y1) && on(w.b[1], y1))));
    },
    archOpenAt: (k, s, tol = 80) => T.arch().openings.some((o) => o.k === k && Math.abs(o.s - s) < tol),
    archRoof: (kind) => T.arch().roofs.some((r) => !kind || r.kind === kind),
    archRoofs: () => T.arch().roofs.length,
    archSlab: () => T.arch().slabs.length > 0,
    archSent: () => T.bodies().some((b) => b.arch),
    archLogs: (kind) => { const ws = T.archWalls(); return ws.length >= 4 && ws.every((w) => w.log && (!kind || w.log === kind)); },
    archLand: () => !!T.arch().land,
    archLandArr: () => { const L = T.arch().land; return L ? landArrays(L) : null; },
    archLandRange(min) { const r = T.archLandArr(); if (!r) return false; let lo = Infinity, hi = -Infinity; for (const v of r.h) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return hi - lo >= min && hi > 200; },
    archLandWater() { const r = T.archLandArr(); return !!r && r.w.some((v) => !isNaN(v)); },
    archPainted(ids) { const r = T.archLandArr(); if (!r) return false; const want = new Set(ids.map((id) => GROUND.findIndex((g) => g.id === id)).filter((i) => i >= 0)); let n = 0; for (const v of r.m) if (want.has(v)) n++; return n >= 6; },
    archPlants(which) { const L = T.arch().land; if (!L) return 0; return L.plants.filter((p) => !which || (Array.isArray(which) ? which.includes(p.k) : (PLANTS.find((q) => q.id === p.k) || {}).cat === which)).length; },
    archWeather: () => !!(app.arch && app.arch.weather && app.arch.weather.on && app.arch.weather.kind !== "clear"),
    archFloodDone: (mode) => { const F = app.arch && app.arch.state.flood; return !!(F && F.result && !F.running && (!mode || F.mode === mode)); },
    archFloodDry: () => { const F = app.arch && app.arch.state.flood; return !!(F && F.result && !F.running && F.mode === "rain" && !F.result.flooded && !F.result.doors.some((d) => d.over > 0)); },
    archFloorRaised: () => T.arch().levels.some((l) => l.elev > 100),
    archFinished: (k) => (k === "wall" ? T.archWalls() : k === "roof" ? T.arch().roofs : T.arch().slabs).filter((q) => q.fin && q.fin.tex).length,
    archUnitsPicked: () => !!(app.arch && app.arch.state.unitsPicked),
    // Chisel (see chisel.js tut()): strokes per tool, objects, saving and exporting
    ch: () => (app.chisel && app.chisel.tut ? app.chisel.tut() : null),
    chCount: (re, n = 1) => { const c = T.ch(); return !!c && c.objs.filter((o) => o.visible && re.test(o.name)).length >= n; },
    chUsed: (key, n = 1) => { const c = T.ch(); return !!c && (c.by[key] || 0) >= n; },
    chTool: (tool) => { const c = T.ch(); return !!c && c.tool === tool; },
    chHist: (n) => { const c = T.ch(); return !!c && c.hist >= n; },
    chSym: () => { const c = T.ch(); return !!c && c.symX; },
    chPup: () => { const c = T.ch(); return !!c && c.pup; },
    chKeys: (n) => { const c = T.ch(); return !!c && c.objs.some((o) => o.keys >= n); },
    chFig: (re) => { const c = T.ch(); return !!c && c.figSets.some((s) => re.test(s)); },
    chLaid: () => { const c = T.ch(); return !!c && c.figLaid; },
    chSaved: () => { const c = T.ch(); return !!c && c.objs.length > 0 && c.objs.every((o) => o.jsId) && (store.doc.bodies || []).some((b) => b.sculpt); },
    chExported: () => { const c = T.ch(); return !!c && c.exported > 0; },
    chEl: (s) => !!(app.chisel && app.chisel.el && app.chisel.el(s)),
    archPlanSeen: () => !!(app.arch && app.arch.state.planSeen),
    archSelWall: () => !!(app.arch && app.arch.state.sel && app.arch.state.sel.k === "wall"),
    // the 3D Print Sim: its state (open or not), and whether an object was turned or copied there
    psim: () => (app.advanced && app.advanced.printSim ? app.advanced.printSim.st : null),
    psimArranged: () => { const s = T.psim(); return !!s && (s.inst || []).some((q) => q.key !== q.id || !q.X.elements.every((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) < 1e-9)); },
    planes: () => store.doc.planes || [],
    sectionOn: () => !!(app.section && app.section.info),
    exported: (ext) => !!cur && cur.exported.has(ext),
    // the Marble Run Maker
    mr: () => (app.marble && app.marble.active ? app.marble._ui() : null),
    // jumpstart-3d: the saved run may come from any file, so every list is checked before use
    mrRun: () => {
      const r = (T.mr() && T.mr().run) || store.doc.marbleRun, list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object").map((x) => (x.text == null || typeof x.text === "string" ? x : { ...x, text: String(x.text) })) : []);
      const base = { printer: "a1", lanes: 1, maxLen: 0, pieces: [], signs: [], decor: [], marbles: [] }; // no run yet: the starting printer, so "Pick your printer" waits
      return r && typeof r === "object" ? { ...base, ...r, pieces: list(r.pieces), signs: list(r.signs), decor: list(r.decor), marbles: list(r.marbles) } : base;
    },
    mrHas(type, n = 1, f) { const d = Object.hasOwn(MARBLE_PIECES, type) ? MARBLE_PIECES[type].p : {}; return T.mrRun().pieces.filter((q) => q && q.type === type && (!f || f({ ...d, ...q.p }))).length >= n; },
    mrLanes: () => T.mrRun().lanes,
    mrMarbles: () => (T.mrRun().marbles || []).length,
    mrView: (m) => !!T.mr() && T.mr().mode === m,
    mrState: () => { const u = T.mr(); return u && u.mode === "test" && u.sim ? u.sim.state : null; },
    mrRace: (n = 1) => { const s = T.mrState(); return !!s && s.running && s.order.length >= n; },
    mrDone: () => { const s = T.mrState(); return !!s && s.done; },
    mrGateOpen: () => { const s = T.mrState(), u = T.mr(); return !!s && !!u && u.lay.items.some((it) => it.pc.type === "gate" && s.gates.get(it.pc.id)); },
    mrTarget: () => { const u = T.mr(); return !!u && !!u.target; },
    mrUnder: () => T.mrRun().pieces.some((q) => q.port === 1 && T.mrRun().pieces.some((r) => r.id === q.parent && r.type === "trapdoor")),
    mrSigns: () => (T.mrRun().signs || []).length,
    mrSign: (f) => { const l = T.mrRun().signs || []; return l.length > 0 && !!f(l[l.length - 1]); },
    mrDecor: (kind, f) => (T.mrRun().decor || []).some((d) => d.kind === kind && (!f || f(d))),
    mrPrinter: () => T.mrRun().printer,
    mrMaxLen: () => T.mrRun().maxLen || 0,
    mrCuts: () => { const u = T.mr(); return u ? [...u.lay.cuts.values()].filter((c) => c.secs).length : 0; },
    mrProblems: () => { const u = T.mr(); return u ? u.lay.problems.length : -1; }, // jumpstart-3d: -1 with the studio closed, so "no problems" is not true before you look
    mrSent: () => T.bodies().some((b) => b.marble),
    mrMoved: (id) => { const u = T.mr(); return !!u && !!u.moved && u.moved.has(id); }, // jumpstart-3d: really moved, not just placed on the floor
    mrPicked: () => { const u = T.mr(); return !!u && !!u.sel; },
    mrViewMoved: () => { const u = T.mr(); return !!u && (Math.abs(u.view.az + Math.PI * 0.62) > 0.3 || Math.abs(u.view.el - 0.62) > 0.2); },
    mrRoot: () => T.mrRun().pieces.find((q) => !q.parent) || {},
    mrRootTurned: () => Math.abs(T.mrRoot().h || 0) > 0.01,
    mrRootMoved: () => Math.abs(T.mrRoot().x || 0) > 0.01 || Math.abs(T.mrRoot().y || 0) > 0.01,
    mrLift: () => { const v = Number(T.mrRun().lift); return Number.isFinite(v) ? Math.min(400, Math.max(0, v)) : 0; }, // jumpstart-3d: a closed studio reads the saved run as it is in the file, so keep it to marbleguard.js's 0..400
    mrSpeed: () => { const u = T.mr(); return u ? u.speed : 0; },
    mrFollow: () => { const u = T.mr(); return !!u && u.follow; },
    mrPausedOnce: () => { const u = T.mr(); return !!u && !!u.wasPaused; },
    // the Floor Planner (Architect → Floor Planner): its rooms, items, mode… (sizes in feet)
    fpOpen: () => !!(app.floorplan && app.floorplan.isOpen),
    fp: () => (app.floorplan && app.floorplan.state()) || { rooms: [], items: [], levels: [0], roof: {}, views: [], dl: [], done: {}, total: 0, r3: 0, shots: 0 },
    fpMode: (m) => T.fpOpen() && T.fp().mode === m,
    fpRect: (w, d, tol = 0.05) => T.fp().rooms.find((r) => r.rect && r.dims && ((Math.abs(r.dims[0] - w) < tol && Math.abs(r.dims[1] - d) < tol) || (Math.abs(r.dims[0] - d) < tol && Math.abs(r.dims[1] - w) < tol))) || null,
    fpItems: (f) => T.fp().items.filter(f),
  };
  const passes = (step) => { if (!step.check) return false; try { return !!step.check(T); } catch (e) { return false; } };

  // the app reports saves and exports
  const prevExport = app.onExport;
  app.onExport = (ext) => { prevExport && prevExport(ext); if (cur) { cur.exported.add(ext); tick(); } };

  // ---------------------------------------------------------------- the chooser
  function openChooser(mode) {
    const want = mode || (app.mode === "advanced" ? "advanced" : app.mode === "arch" ? "arch" : app.mode === "chisel" ? "chisel" : "beginner");
    const back = el("div", { class: "modal-back", onclick: (e) => { if (e.target === back) back.remove(); } });
    const list = el("div", { class: "tut-cards", id: "tut-cards" });
    const tabs = el("div", { class: "seg tut-tabs", role: "tablist" });
    const show = (m) => {
      tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.m === m)));
      const rem = back.querySelector(".tut-remind"), fpn = back.querySelector(".tut-remind-fp");
      if (rem) rem.hidden = m === "plan";
      if (fpn) fpn.hidden = m !== "plan";
      list.innerHTML = "";
      if (m === "mechlab") {
        // MechLab's own tutorial studio: the 25 principles and build challenges, Easy to Expert
        for (const { lv, name, desc, n } of app.mechlab.counts()) {
          const blurb = desc + ": " + n + " tutorials";
          list.append(el("button", { class: "tut-card", id: "tut-ml-" + lv, onclick: () => { back.remove(); app.mechlab.open("tutorials"); } },
            el("div", { class: "tut-card-top" }, el("span", { class: "tut-level " + lv }, name), el("span", { class: "tut-time" }, "MechLab")),
            el("div", { class: "tut-tags" }, el("span", { class: "tut-tag" }, "Grades 7–10"), el("span", { class: "tut-tag" }, "Mechanisms")),
            el("b", {}, "MechLab: " + name), el("p", {}, blurb), el("div", { class: "tut-learn" }, "Simulators, checked steps, questions, Build challenges, XP and trophies")));
        }
        return;
      }
      const items = TUTORIALS.filter((t) => t.mode === m).sort((a, b) => (b.first ? 1 : 0) - (a.first ? 1 : 0) || LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]); // jumpstart-3d: a lesson marked first (c-first-print, the short first project) leads its list
      for (const t of items) {
        const prog = lsGet("p." + t.id);
        const doneN = prog && prog.done ? prog.done.length : 0;
        list.append(el("button", { class: "tut-card", id: "tut-" + t.id, onclick: () => { back.remove(); start(t.id); } },
          el("div", { class: "tut-card-top" }, el("span", { class: "tut-level " + t.level.toLowerCase() }, t.level), el("span", { class: "tut-time" }, `${t.minutes} min · ${t.steps.length} steps`)),
          t.ages || t.topic ? el("div", { class: "tut-tags" }, t.ages ? el("span", { class: "tut-tag" }, "Ages " + t.ages) : null, t.topic ? el("span", { class: "tut-tag" }, t.topic) : null, /^2[5-9]|^3/.test(t.minutes) ? el("span", { class: "tut-tag proj" }, "Project") : null) : null,
          el("b", {}, t.title),
          el("p", {}, t.blurb),
          el("div", { class: "tut-learn" }, "You'll use: " + t.learn.join(", ")),
          doneN ? el("div", { class: "tut-prog" }, doneN >= t.steps.length ? "✓ Finished before" : `${doneN} of ${t.steps.length} steps done`) : null,
          t.minWidth && innerWidth < t.minWidth ? el("div", { class: "tut-narrow" }, "Some buttons in this lesson are hidden on a screen this narrow: turn your device sideways or use a computer.") : null)); // jumpstart-3d: phone tutorials
      }
    };
    for (const [m, label] of [["beginner", "Beginner"], ["advanced", "Advanced"], ["chisel", "Chisel"], ["arch", "Architect"], ["marble", "Marble Run"], ["mechlab", "MechLab"]]) tabs.append(el("button", { "data-m": m, id: "tut-tab-" + m, onclick: () => show(m) }, label));
    const modal = el("div", { class: "modal tut-modal", role: "dialog", "aria-label": "Tutorials" },
      el("header", {}, el("h2", {}, "Tutorials"),
        el("button", { class: "btn tut-academy", id: "tut-academy", title: "JumpStart Academy: your profile, your grade's course, XP and QR codes for your teacher", onclick: () => { back.remove(); app.academy.open(); } }, app.academy && app.academy.profile() ? `🎓 Academy · ${app.academy.profile().avatar} ${app.academy.profile().first}` : "🎓 Academy"),
        el("button", { class: "xbtn", "aria-label": "Close", html: ICON.close, onclick: () => back.remove() })),
      el("div", { class: "mbody" },
        el("p", { class: "tut-intro" }, "Pick a project. Each one walks you through real tools to make a real, printable item. The short ones take 5-10 minutes and the bigger projects 10-15. The largest Advanced and Expert projects make several parts with many tools and take 18-28 minutes."),
        el("div", { class: "tut-remind" }, el("b", {}, "Always start by naming your design: "), "Last name, First name, Item name ", el("span", { class: "tut-eg" }, "(Lopez, Maria, Keychain)"),
          el("br"), el("b", {}, "Always finish by saving "), "(Save or Ctrl+S: v1, v2…) ", el("b", {}, "and exporting an STL "), "(Export → STL)."),
        el("div", { class: "tut-remind tut-remind-fp", hidden: true }, el("b", {}, "Floor Planner projects "), "happen in Architect → Floor Planner, on graph paper where 1 block = 1 foot. ",
          el("b", {}, "Finish each one with Download plan "), "(PNG, JPEG or PDF) to keep it or hand it in."),
        tabs, list));
    back.append(modal);
    back.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); back.remove(); } }); // jumpstart-3d: closing the dialog must not change the selection or sketch tool
    document.body.append(back);
    show(want);
    modal.querySelector(".xbtn").focus();
  }

  // ---------------------------------------------------------------- running a tutorial
  function start(id, resume = false) {
    const tut = TUTORIALS.find((t) => t.id === id);
    if (!tut) return;
    close(true);
    app.onLessonStart && app.onLessonStart(tut); // jumpstart-3d: Simple mode. a lesson that points at top-bar buttons Simple moved into More runs in Original
    const prog = resume ? lsGet("p." + id) : null;
    if (tut.mode === "plan") {
      // Floor Planner projects happen in the planner (in Architect); the design isn't touched
      if (app.mode !== "arch") app.setMode("arch");
      if (!resume) lsSet("p." + id, null);
    } else if (tut.mode === "marble") {
      // Marble Run projects: a fresh design in Beginner (or Advanced), with an empty run (or the example) waiting
      if (app.marble && app.marble.active) app.marble.close();
      if (!resume) {
        const m = app.mode === "advanced" ? "advanced" : "beginner";
        if (app.mode !== m) app.setMode(m);
        app.projects.newDesign(m);
        store.doc.marbleRun = starterRun(tut.marbleStart || "empty");
        lsSet("p." + id, null);
      }
    } else if (!resume) {
      // a fresh design for the project (the current one is already saved), in the right mode
      if (app.mode !== tut.mode) app.setMode(tut.mode);
      app.projects.newDesign(tut.mode);
      lsSet("p." + id, null);
    }
    // Chisel tutorials use the Easy tools
    if (tut.mode === "chisel" && app.chisel && app.chisel.setLevel) setTimeout(() => { try { app.chisel.setLevel("easy"); } catch (e) {} }, 600);
    cur = { tut, i: prog ? Math.min(prog.i || 0, tut.steps.length - 1) : 0, done: new Set(prog ? prog.done || [] : []), verified: new Set(prog && Array.isArray(prog.verified) ? prog.verified : []), startVer: app.projects.version(), exported: new Set() }; // jumpstart-3d: saved progress is only trusted as a list
    lsSet("active", { id, doc: store.doc.id });
    buildPanel();
    render();
    clearInterval(timer);
    timer = setInterval(tick, 700);
    setTimeout(() => showMe(false), 350);
  }
  function save() { if (cur) lsSet("p." + cur.tut.id, { i: cur.i, done: [...cur.done], verified: [...cur.verified] }); }
  function close(quiet) {
    clearInterval(timer);
    hideSpot();
    document.body.classList.remove("tut-docname"); // jumpstart-3d: restore the compact phone top bar when a lesson closes
    if (panel) panel.remove();
    panel = null;
    if (cur && !quiet) lsSet("active", null);
    if (cur) app.onLessonEnd && app.onLessonEnd(); // jumpstart-3d: Simple mode. back to Simple after a lesson that ran in Original
    cur = null;
  }
  // ticks the current step (and any earlier ones) off when the design shows they're done
  function tick() {
    if (!cur || !panel) return;
    if (cur.tut.mode !== app.mode && app.mode !== "chisel") { /* the student switched modes: keep going */ }
    let changed = false;
    // every step the design shows is done is "verified" (even working ahead); ticked up to the current one
    cur.tut.steps.forEach((s, k) => {
      if (cur.verified.has(k) && (k > cur.i || cur.done.has(k))) return;
      if (passes(s)) { if (!cur.verified.has(k)) { cur.verified.add(k); changed = true; } if (k <= cur.i && !cur.done.has(k)) { cur.done.add(k); changed = true; } }
    });
    if (changed) { save(); render(); if (cur.done.has(cur.i)) cheer(); }
  }
  function cheer() {
    const nx = panel && panel.querySelector("#tut-next");
    if (nx) { nx.classList.remove("pulse"); void nx.offsetWidth; nx.classList.add("pulse"); }
  }
  function go(i) {
    if (!cur) return;
    cur.i = Math.max(0, Math.min(cur.tut.steps.length - 1, i));
    save(); render(); hideSpot();
    setTimeout(() => showMe(false), 120);
  }

  function buildPanel() {
    panel = el("aside", { class: "tut-panel", id: "tut-panel", role: "complementary", "aria-label": "Tutorial" });
    document.body.append(panel);
    // start at the left of the 3D view, below the toolbar
    const vpR = document.getElementById("viewport").getBoundingClientRect();
    const small = innerWidth < 700;
    panel.style.left = (small ? 8 : Math.max(8, vpR.left + 10)) + "px";
    // jumpstart-3d: a phone panel is 470 px tall at most (it was 330: the first step did not fit)
    panel.style.top = (small ? Math.max(60, innerHeight - 470) : Math.max(56, vpR.top + 10)) + "px";
    // Floor Planner projects: over the right side of its drawing area, clear of its toolbar,
    // its left menus and its Blueprint List
    if (cur && cur.tut.mode === "plan" && !small) { panel.style.left = Math.max(8, innerWidth - 430 - Math.min(340, innerWidth - 16)) + "px"; panel.style.top = "170px"; }
    // Chisel: over the left of the view, clear of its tools rail and its panel on the right
    if (cur && cur.tut.mode === "chisel" && !small) { panel.style.left = "104px"; panel.style.right = "auto"; panel.style.top = "205px"; }
    // drag by the header
    panel.addEventListener("pointerdown", (e) => {
      const h = e.target.closest(".tut-head");
      if (!h || e.target.closest("button")) return;
      const r = panel.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
      const mv = (ev) => {
        panel.style.left = Math.max(0, Math.min(innerWidth - 80, ev.clientX - ox)) + "px";
        panel.style.top = Math.max(0, Math.min(innerHeight - 40, ev.clientY - oy)) + "px";
      };
      const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); fit(); };
      addEventListener("pointermove", mv); addEventListener("pointerup", up);
      e.preventDefault();
    });
  }

  // keep the panel above Beginner's shape strip and the status bar
  function fit() {
    if (!panel) return;
    const top = panel.getBoundingClientRect().top;
    const dock = document.getElementById("shapes"), st = document.querySelector(".status");
    let bottom = st ? st.getBoundingClientRect().top - 6 : innerHeight - 6;
    if (dock && !dock.hidden && dock.getClientRects().length) { const r = dock.getBoundingClientRect(); if (r.height > 20 && r.top > top + 160) bottom = Math.min(bottom, r.top - 6); }
    panel.style.maxHeight = Math.max(140, bottom - top) + "px";
  }
  // v2.9.9.9.11: if the control a step points to is under the tutorial card (for example the
  // 3D Print Sim's panel, which opens where the card starts), move the card beside it
  function dodge(t) {
    if (!panel || !t || t.ownerDocument !== document) return;
    const r = t.getBoundingClientRect(); if (!r.width || !r.height) return;
    const p = panel.getBoundingClientRect();
    if (p.right < r.left - 4 || p.left > r.right + 4 || p.bottom < r.top - 4 || p.top > r.bottom + 4) return;
    let left = r.right + 16;
    if (left + p.width > innerWidth - 8) left = r.left - 16 - p.width;
    if (left >= 8) panel.style.left = left + "px";
    else panel.style.top = Math.max(0, Math.min(innerHeight - 140, r.bottom + 16)) + "px";
    fit();
  }
  function dodgeStep() {
    if (!panel || !cur) return;
    const step = cur.tut.steps[cur.i];
    if (step && step.show) { const t = target(step.show); if (t) dodge(t); }
  }
  function render() {
    if (!panel || !cur) return;
    requestAnimationFrame(fit);
    requestAnimationFrame(() => requestAnimationFrame(dodgeStep));
    const { tut, i } = cur, step = tut.steps[i], n = tut.steps.length;
    // jumpstart-3d: reveal the phone design name before the current step's target is measured
    document.body.classList.toggle("tut-docname", !!(step.show?.sel && document.getElementById("docname")?.matches(step.show.sel)));
    const doneN = cur.done.size, isDone = cur.done.has(i);
    panel.classList.toggle("mini", !!cur.mini);
    // jumpstart-3d: on a phone the small panel sits at the top of the 3D view, clear of the shapes in the middle that the step asks you to tap; Show me may have moved the small panel off its target (cur.dodgeTop); the open panel goes back where it was
    if (cur.mini && (innerWidth < 700 || cur.dodgeTop != null)) { if (cur.openTop == null) cur.openTop = panel.style.top; panel.style.top = (cur.dodgeTop ?? document.getElementById("viewport").getBoundingClientRect().top + 6) + "px"; }
    else if (cur.openTop != null) { panel.style.top = cur.openTop; cur.openTop = null; cur.dodgeTop = null; } // also when the phone is turned wide while the panel is small
    panel.innerHTML = "";
    const head = el("div", { class: "tut-head" },
      el("span", { class: "tut-level " + tut.level.toLowerCase() }, tut.level),
      el("b", { class: "tut-title" }, tut.title),
      el("button", { class: "tut-icon", id: "tut-min", title: cur.mini ? "Show the steps" : "Make this small", "aria-label": cur.mini ? "Expand" : "Minimize", onclick: () => { cur.mini = !cur.mini; render(); } }, cur.mini ? "▢" : "–"),
      el("button", { class: "tut-icon", id: "tut-close", title: "Close the tutorial (your design stays)", "aria-label": "Close tutorial", html: ICON.close, onclick: () => { close(); } }));
    const bar = el("div", { class: "tut-bar" }, el("i", { style: { width: Math.round((100 * doneN) / n) + "%" } }));
    panel.append(head, bar);
    if (cur.mini) {
      panel.append(el("button", { class: "tut-mini-line", onclick: () => { cur.mini = false; render(); } }, `Step ${i + 1} of ${n}: ${step.title}`, isDone ? " ✓" : ""));
      return;
    }
    // the current step
    const tool = el("div", { class: "tut-tool" },
      el("span", { class: "tut-tool-ic", html: ICON[step.icon] || ICON.select || "" }),
      el("span", {}, el("small", {}, "Tool"), el("b", {}, step.tool)),
      step.show ? el("button", { class: "btn tut-show", id: "tut-show", onclick: () => showMe(true) }, "Show me") : null);
    // a little looping animation of the step (like an animated GIF)
    const an = animFor(step), animPref = lsGet("animOff"), animOff = animPref === null ? innerWidth < 700 : !!animPref; // jumpstart-3d: a phone starts with the animation hidden (it took half the panel); the button still shows it
    let anim = null;
    if (an) {
      const svg = animOff ? null : animSVG(an);
      anim = el("div", { class: "tut-anim" + (animOff ? " off" : ""), id: "tut-anim" },
        svg ? el("div", { class: "tut-anim-box", html: svg }) : null,
        el("button", { class: "tut-anim-tog", id: "tut-anim-tog", title: animOff ? "Show the animation for each step" : "Hide the animations", onclick: () => { lsSet("animOff", !animOff); render(); } }, animOff ? "▶ Show animation" : "Hide animation"));
      const sv = anim.querySelector("svg");
      if (sv && matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) setTimeout(() => { try { sv.pauseAnimations(); sv.setCurrentTime(4.2); } catch (e) {} }, 0);
    }
    const card = el("section", { class: "tut-step" + (isDone ? " done" : "") },
      el("div", { class: "tut-stepno" }, `Step ${i + 1} of ${n}`, isDone ? el("span", { class: "tut-ok" }, "✓ Done") : null),
      el("h3", {}, step.title),
      tool,
      anim,
      el("div", { class: "tut-sub" }, "How"),
      el("ol", { class: "tut-how" }, ...step.how.map((h) => el("li", { html: h }))),
      step.when ? el("div", { class: "tut-when" }, el("b", {}, "When to use it: "), step.when) : null, // jumpstart-3d: no empty label
      step.tip ? el("div", { class: "tut-tip" }, el("b", {}, "Tip: "), step.tip) : null);
    // naming helper: quick boxes that fill in "Last, First, Item" (also handy on phones)
    if (step.show && step.show.name) {
      const parts = (store.doc.name || "").split(",").map((s) => s.trim());
      const named = T.nameOk();
      const last = el("input", { class: "num", id: "tut-last", placeholder: "Last name", value: named ? parts[0] : "" });
      const first = el("input", { class: "num", id: "tut-first", placeholder: "First name", value: named ? parts[1] : "" });
      const item = el("input", { class: "num", id: "tut-item", placeholder: "Item name", value: named ? parts.slice(2).join(", ") : tut.item });
      for (const f of [last, first, item]) f.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") apply.click(); });
      const apply = el("button", { class: "btn primary", id: "tut-name-apply", onclick: () => {
        const v = [last.value, first.value, item.value].map((s) => s.trim().replace(/,/g, " "));
        if (!v[0] || !v[1] || !v[2]) { app.toast("Fill in your last name, first name and the item name."); return; }
        store.update((d) => { d.name = v.join(", "); }, "Rename");
        tick();
      } }, "Use this name");
      card.append(el("div", { class: "tut-namebox" }, el("div", { class: "tut-sub" }, "Quick name"), el("div", { class: "tut-name3" }, last, first, item), apply));
    }
    panel.append(card);
    // navigation
    panel.append(el("div", { class: "tut-nav" },
      el("button", { class: "btn", id: "tut-back", disabled: i === 0, onclick: () => go(i - 1) }, "← Back"),
      el("label", { class: "check tut-mark" }, el("input", { type: "checkbox", id: "tut-check", checked: isDone, onchange: (e) => { if (e.target.checked) cur.done.add(i); else cur.done.delete(i); save(); render(); } }), "I did this"),
      i < n - 1
        ? el("button", { class: "btn primary" + (isDone ? " ready" : ""), id: "tut-next", onclick: () => { /* jumpstart-3d: a strict step only moves on once its check passes (F7); "I did this" overrides */ if (step.strict && !cur.done.has(i) && !passes(step)) { app.toast(step.strict, "err"); return; } cur.done.add(i); go(i + 1); } }, "Next →")
        : el("button", { class: "btn primary" + (isDone ? " ready" : ""), id: "tut-next", onclick: () => finish() }, "Finish ✓")));
    if (app.academy && app.academy.profile() && tut.mode !== "plan") panel.append(el("button", { class: "btn tut-acheck", id: "tut-acheck", title: "JumpStart Academy: check your design against every step of this tutorial", onclick: () => checkWork() }, "🎓 Check my work"));
    // the checklist of every step
    const list = el("ol", { class: "tut-list", id: "tut-list" });
    tut.steps.forEach((s, k) => list.append(el("li", { class: (k === i ? "cur " : "") + (cur.done.has(k) ? "done" : "") },
      el("button", { onclick: () => go(k) }, el("span", { class: "tut-box", "aria-hidden": "true" }, cur.done.has(k) ? "✓" : ""), s.title))));
    panel.append(el("details", { class: "tut-check", open: !innerWidth || innerWidth > 700 }, el("summary", {}, `Checklist · ${doneN} of ${n} done`), list));
  }
  // ---------------------------------------------------------------- checking the work (Academy)
  // Every step with a check is checked again now, on the design as it is. Some checks are about
  // something the student did (saving, exporting, testing, a window being open) rather than the
  // design itself: those count if the app saw them happen during the tutorial.
  const STATE_T = new Set("near doc bodies nameOk prim box groups childKinds countHoles hasHole countMods hasMod hasCombine sketches sketchCircle sketchLines sketchOn sketchRect feat extrudeMod turned planes arch archLevel archWalls archBox archRect archRaised archOpens archPreset archInside archOpenAt archRoof archRoofs archSlab archLand archLandArr archLandRange archLandWater archPainted archPlants archFloorRaised archFinished archUnitsPicked mrRun mrHas mrLanes mrMarbles mrUnder mrSigns mrSign mrDecor mrPrinter mrMaxLen mrSent mrRoot mrRootTurned mrRootMoved mrLift volume cuts".split(" ")); // jumpstart-3d: our volume and cuts (a hole really removes material) check the design itself
  const kindOf = (step) => {
    if (!step.check) return "manual";
    const names = [...String(step.check).matchAll(/\.\s*([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]).filter((n) => n in T);
    return names.some((n) => !STATE_T.has(n)) ? "process" : "state";
  };
  const plain = (h) => { const d = document.createElement("template"); d.innerHTML = h || ""; return d.content.textContent.trim(); }; // jumpstart-3d: a template parses inertly (no image loads or handlers), so step text never runs
  // A step passes if the design shows it now, or the app saw it done while the student worked
  // (later steps, like grouping, change how earlier parts look). The last step that checks the
  // design itself (usually the finished, grouped item) must pass now: if it doesn't, the design
  // has changed since and no longer matches the tutorial.
  function evaluate() {
    if (!cur) return null;
    const kinds = cur.tut.steps.map(kindOf), lastState = kinds.lastIndexOf("state");
    const steps = cur.tut.steps.map((s, k) => {
      const kind = kinds[k], now = s.check ? passes(s) : false;
      if (now) cur.verified.add(k);
      let status;
      if (kind === "manual") status = cur.done.has(k) ? "manual" : "todo";
      else if (now) status = "ok";
      else if (cur.verified.has(k)) status = k === lastState ? "changed" : "auto";
      else status = "todo";
      return { k, title: s.title, status, kind, how: (s.how || []).map(plain).filter((x) => x && x.length < 400).slice(0, 4).join(" "), when: plain(s.when) };
    });
    return { tut: cur.tut, steps, ok: steps.every((s) => s.status !== "todo" && s.status !== "changed") };
  }
  function checkWork() {
    const rep = evaluate(); if (!rep) return;
    for (const s of rep.steps) if (s.status === "ok" || s.status === "auto") cur.done.add(s.k);
    save(); render();
    const passed = app.academy.report(rep, { fix: (k) => { if (cur) go(k); } });
    if (passed) close();
  }
  function finish() {
    if (!cur) return;
    if (app.academy && app.academy.profile() && cur.tut.mode !== "plan") { cur.done.add(cur.i); save(); checkWork(); return; }
    cur.done.add(cur.i); save();
    const t = cur.tut, all = cur.done.size >= t.steps.length;
    close();
    const back = el("div", { class: "modal-back", onclick: (e) => { if (e.target === back) back.remove(); } });
    back.append(el("div", { class: "modal tut-modal tut-done", role: "dialog", "aria-label": "Tutorial finished" },
      el("header", {}, el("h2", {}, all ? "Nice work! 🎉" : "Tutorial closed"), el("button", { class: "xbtn", "aria-label": "Close", html: ICON.close, onclick: () => back.remove() })),
      el("div", { class: "mbody" },
        el("p", {}, all ? `You made the ${t.item.toLowerCase()}. Your design is saved as "${app.projects.versionName()}".` : "Some steps aren't ticked yet. Your design is kept; you can open the tutorial again to continue."),
        el("p", { class: "tut-intro" }, "Ideas: change a size and save again (it becomes the next version), or try a harder tutorial."),
        el("div", { class: "tut-done-btns" },
          el("button", { class: "btn", onclick: () => { back.remove(); openChooser(t.mode); } }, "More tutorials"),
          el("button", { class: "btn primary", onclick: () => back.remove() }, "Keep designing")))));
    document.body.append(back);
  }

  // ---------------------------------------------------------------- "Show me": point at the tool
  function target(show) {
    if (show.fp) {
      // inside the Floor Planner (its window covers the page, so its coordinates are the page's)
      if (!app.floorplan || !app.floorplan.isOpen) return show.sel ? document.querySelector(show.sel) : document.querySelector("#ar-floorplanner");
      return app.floorplan.el(show.fp);
    }
    // jumpstart-3d: below 801 px the top bar hides the name box, so the name step points at the lesson's own quick name boxes
    if (show.name && panel) { const d = document.querySelector(show.sel); if (!d || !d.getClientRects().length) return panel.querySelector("#tut-last"); }
    if (show.tile && app.face === "simple") app.simple?.revealBottom(); // jumpstart-3d: reveal a collapsed dock before pointing to a tile
    if (show.tile) return app.beginner && app.beginner.showTile ? app.beginner.showTile(show.tile, !!show.hole) : null;
    if (show.ch) {
      // inside Chisel's frame: the first of the selectors that is showing there
      if (app.mode !== "chisel" || !app.chisel) return null;
      for (const s of show.ch.split(",").map((x) => x.trim())) { const e = app.chisel.el(s); if (e && e.getClientRects().length) { const d = e.ownerDocument; if (!d.getElementById("tut-spot-css")) { const st = d.createElement("style"); st.id = "tut-spot-css"; st.textContent = ".tut-spot{outline:3px solid #f2a65a!important;outline-offset:2px;border-radius:8px;animation:tutpulse 1.2s ease-in-out infinite}@keyframes tutpulse{50%{outline-color:rgba(242,166,90,.35)}}"; d.head.append(st); } try { const pn = e.closest("#panel"), dr = d.getElementById("panel"), tg = d.getElementById("panelToggle"); if (tg && tg.getClientRects().length) { if (dr && !!pn !== dr.classList.contains("open") && (pn || !e.closest("#top"))) { tg.click(); const tr = dr.style.transition; dr.style.transition = "none"; void dr.offsetWidth; dr.style.transition = tr; } e.scrollIntoView({ block: "nearest", inline: "center" }); } } catch (x) {} /* jumpstart-3d: on a phone Chisel's side panel is a drawer (the Panel button) with scrolling lists: open it (or close it when the target is not in it, as the animator's timeline) and bring the target into view before the pop-up points at it; the slide-in is skipped so the target is measured where it ends up */ return e; } }
      return null;
    }
    for (const s of (show.sel || "").split(",").map((x) => x.trim()).filter(Boolean)) {
      const e = document.querySelector(s);
      if (app.face === "simple") app.simple?.reveal(e); // jumpstart-3d: reveal the target before measuring it
      if (e && e.getClientRects().length) return e;
      // jumpstart-3d: Simple mode redirects hidden ribbon targets to their proxies or menu buttons
      if (app.face === "simple") { const id = e ? e.id : (/^#([\w-]+)$/.exec(s) || [])[1]; const p = id && app.simple?.proxyFor(id); if (p) return p; }
      // in a closed Beginner toolbar menu: point at the menu's button
      const m = e && e.closest(".bb-menu"), t = m && document.getElementById(m.id.replace(/-menu$/, ""));
      if (t && t.getClientRects().length) return t;
    }
    // jumpstart-3d: a list of menu buttons, the first one on screen (the same lesson starts in Beginner or Advanced)
    for (const s of (show.via || "").split(",").map((x) => x.trim()).filter(Boolean)) { const v = document.querySelector(s); if (v && v.getClientRects().length) return v; }
    return null;
  }
  function hideSpot() {
    clearTimeout(bubbleT);
    if (spot) spot.classList.remove("tut-spot");
    spot = null;
    if (bubble) bubble.remove();
    bubble = null;
  }
  function showMe(loud) {
    if (!cur || !panel || cur.mini) return;
    const step = cur.tut.steps[cur.i];
    hideSpot();
    if (!step.show) return;
    const t = target(step.show);
    if (!t) { if (loud) app.toast(cur.tut.minWidth && innerWidth < cur.tut.minWidth && step.show.sel && step.show.sel.split(",").every((q) => { const e = document.querySelector(q.trim()); return e && !e.getClientRects().length; }) ? "This button is hidden on a screen this narrow. Turn your device sideways, or tick “I did this” and go on." /* jumpstart-3d: lessons that need a wider screen (phone tutorials): only when every button the step names exists but is hidden by the narrow layout */ : step.show.via ? "Find it in the toolbar menus." : cur.tut.mode === "beginner" && app.mode !== "beginner" ? "Switch to Beginner mode to see this." : "It appears when the step before is done."); return; }
    dodge(t);
    spot = t;
    t.classList.add("tut-spot");
    { // jumpstart-3d: our phone and scrolling help (targets inside Chisel's frame are measured in page coordinates below)
      try { if (t.closest(".bbar, #ribbon, .menu, #simple-more, #simple-shapes")) t.scrollIntoView({ block: "nearest", inline: "nearest" }); } catch (e) {} // jumpstart-3d: a toolbar button past the right edge (Beginner has a CosForge button now), or an item low in an open menu that scrolls on a phone (Code CAD in Open/Export) or in Simple's More panel (Laser cut file), scrolls into view before the pop-up points at it
      // jumpstart-3d: phone and tablet lessons: a target inside a box that scrolls (the right panel's fields, the lesson's own name boxes) is scrolled into that box's view, and Show me never points at something the lesson panel covers
      const box = t.closest("#tut-panel, .float .body");
      if (box && (loud || box.id !== "tut-panel")) { const b = box.getBoundingClientRect(), q = t.getBoundingClientRect(); if (q.top < b.top || q.bottom > b.bottom) box.scrollTop += q.top - b.top - Math.max(0, (b.height - q.height) / 2); }
      const covered = () => { const q = t.getBoundingClientRect(), f = t.ownerDocument !== document && app.chisel && app.chisel.frameRect && app.chisel.frameRect(), hit = document.elementFromPoint(q.left + (f ? f.left : 0) + q.width / 2, q.top + (f ? f.top : 0) + q.height / 2); return !!hit && !panel.contains(t) && panel.contains(hit); };
      if (covered()) {
        if (!loud) { hideSpot(); return; } // the automatic pointer at a new step has nothing to show under the open panel
        cur.mini = true; render(); // Show me makes the panel small; on a phone render() moves it to the top of the 3D view
        if (covered()) { // still covered (the small panel at the top left of a tablet): move it to the other half of the 3D view
          const vp = document.getElementById("viewport").getBoundingClientRect(), r = t.getBoundingClientRect(), fr = t.ownerDocument !== document && app.chisel && app.chisel.frameRect && app.chisel.frameRect(), q = { top: r.top + (fr ? fr.top : 0), height: r.height }, h = panel.getBoundingClientRect().height; // jumpstart-3d: a target inside Chisel's frame is measured in page coordinates
          const st = document.querySelector(".status"), dk = document.getElementById("shapes");
          let bottom = (st ? st.getBoundingClientRect().top : innerHeight) - 6;
          if (dk && !dk.hidden && dk.getClientRects().length && dk.getBoundingClientRect().height > 20) bottom = Math.min(bottom, dk.getBoundingClientRect().top - 6);
          cur.dodgeTop = q.top + q.height / 2 < (vp.top + vp.bottom) / 2 ? Math.max(vp.top + 6, bottom - h) : vp.top + 6;
          render();
        }
      }
    }
    // end jumpstart-3d
    let r = t.getBoundingClientRect();
    if (t.ownerDocument !== document && app.chisel && app.chisel.frameRect) { const f = app.chisel.frameRect(); if (f) r = { left: r.left + f.left, right: r.right + f.left, top: r.top + f.top, bottom: r.bottom + f.top, width: r.width, height: r.height, x: r.x + f.left, y: r.y + f.top }; }
    const via = (step.show.via && t.matches(step.show.via)) || t.classList.contains("bb-dd") || (app.face === "simple" && (t.id === "sr-more" || t.id === "sr-shapes")); // jumpstart-3d: Simple mode menu buttons act as tutorial vias
    bubble = el("div", { class: "tut-bubble", id: "tut-bubble", role: "status" },
      el("b", {}, step.tool), el("span", {}, via ? (t.matches(".panel-toggle") ? "Open this panel, then tap Show me again." : "Open this menu, then pick it from the list.") : step.show.name ? (t.id === "tut-last" ? "Type your name in these boxes, then tap Use this name." : "Click here and type your name.") : bubbleText(step))); // jumpstart-3d: the Browser panel and the quick name boxes (phone tutorials)
    document.body.append(bubble);
    // below the target when there's room, otherwise above
    const bw = Math.min(260, innerWidth - 40 /* jumpstart-3d: room for the box's 24 px of padding, so it fits a screen under 276 px too */), below = r.bottom + 120 < innerHeight;
    bubble.style.width = bw + "px";
    bubble.style.left = Math.max(8, Math.min(innerWidth - bw - 32 /* jumpstart-3d: the box is bw + 24 px of padding wide, so on a phone its right edge ran 16 px off the screen */, r.left + r.width / 2 - bw / 2)) + "px";
    bubble.style.top = (below ? r.bottom + 12 : Math.max(8, r.top - 12 - 70)) + "px";
    bubble.classList.add(below ? "below" : "above");
    bubble.style.setProperty("--ax", Math.max(14, Math.min(bw - 14, r.left + r.width / 2 - parseFloat(bubble.style.left))) + "px");
    // jumpstart-3d: on a phone the automatic pointer's pop-up must not sit on the open lesson's text; the outline stays
    if (!loud && innerWidth < 700 && !cur.mini) { const a = bubble.getBoundingClientRect(), p = panel.getBoundingClientRect(); if (a.bottom > p.top && a.top < p.bottom && a.right > p.left && a.left < p.right) { bubble.remove(); bubble = null; } }
    bubbleT = setTimeout(hideSpot, loud ? 6000 : 4500);
  }
  function bubbleText(step) {
    if (step.show.tile) return step.show.hole ? "Click this hole tile (Holes tab)." : "Click this tile to add it.";
    if (/^#insp-|^#pr-|^#ex-/.test(step.show.sel || "")) return "Type the numbers in these boxes.";
    return "Click here.";
  }
  addEventListener("pointerdown", (e) => { if (bubble && !e.target.closest("#tut-show")) { clearTimeout(bubbleT); bubbleT = setTimeout(hideSpot, 900); } }, true);
  addEventListener("resize", () => { if (panel) { fit(); const r = panel.getBoundingClientRect(); if (r.left > innerWidth - 80) panel.style.left = Math.max(0, innerWidth - r.width - 8) + "px"; if (r.top > innerHeight - 40) panel.style.top = Math.max(0, innerHeight - 200) + "px"; } });

  // reopen a tutorial that was running on this design when the page closed
  function resumeIfAny() {
    const a = lsGet("active");
    if (a && a.doc === store.doc.id && TUTORIALS.some((t) => t.id === a.id)) start(a.id, true);
  }
  return { open: openChooser, start, close, resumeIfAny, get current() { return cur ? { id: cur.tut.id, step: cur.i, done: [...cur.done], verified: [...cur.verified] } : null; }, list: TUTORIALS, T, evaluate, checkWork, kindOf };
}
