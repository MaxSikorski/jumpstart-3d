// Marble Run Maker (Makers, in Beginner and Advanced): build a marble run out of pieces that snap
// together (straights, curves, U-turns, hills, jumps, spirals, funnels, gates, switches, spinners),
// with 1 to 6 carved lanes, standing on roller-coaster poles. Test it with up to six coloured
// marbles racing down, then print it: every part is made to print without supports, long pieces
// are cut to fit your printer, and it all exports as 3MF or STL, or goes into the design.
// The run is saved in the design (doc.marbleRun), so it is saved, undone and redone like the rest.
import * as THREE from "three";
import { store, nextSeq, IDENTITY } from "./store.js";
import { el, uid, clone, makeZip } from "./util.js";
import { nextName } from "./ops.js";
import { packMesh, toB64, contentId } from "./meshimport.js";
import { PRINTERS } from "./printsim.js";
import { MARBLES, MARBLE_COLORS, PIECES, TRACK_COLORS, POLE_COLORS, defaultRun, starterRun, dims } from "./marbleconfig.js";
import { CATS, DROPS, toGeometry, transformMesh, meshBox, fitsBed, supportMeshes, joinMeshes, pieceGeom, isWatertight, meshVolume, signParts, standParts, podiumParts } from "./marbleparts.js";
import { traceImage, simplifyRing } from "./trace.js";
import { layout, createSim } from "./marblesim.js";
import { cleanMarbleRun as cleanRun, RUN_LIMITS } from "./marbleguard.js"; // jumpstart-3d: designs are untrusted
export { defaultRun } from "./marbleconfig.js";

const MARBLE_NAMES = { "#e53935": "Red", "#1e88e5": "Blue", "#43a047": "Green", "#fdd835": "Yellow", "#8e24aa": "Purple", "#fb8c00": "Orange", "#00acc1": "Teal", "#ec407a": "Pink", "#f5f5f5": "White", "#37474f": "Black", "#c0ca33": "Lime", "#6d4c41": "Brown" };
const SPEEDS = [[0.25, "¼×"], [0.5, "½×"], [1, "1×"], [2, "2×"]];
const MAX_TRIS_ADD = 400000;

// little top-down drawings of the pieces for the palette
const PI_SVG = {
  start: '<rect x="3" y="7" width="12" height="10" rx="1"/><path d="M15 12h6M18 9l3 3-3 3" stroke="#1f4fa8"/><path d="M11 7v10" stroke="#e8453c"/>',
  straight: '<path d="M3 9h18M3 15h18"/><path d="M6 12h12" stroke="#1f4fa8" stroke-dasharray="2 2"/>',
  curveL: '<path d="M4 20V14a9 9 0 0 1 9-9h7"/><path d="M8 20v-5a6 6 0 0 1 6-6h6" opacity=".55"/>',
  curveR: '<path d="M4 4v6a9 9 0 0 0 9 9h7"/><path d="M8 4v5a6 6 0 0 0 6 6h6" opacity=".55"/>',
  uturnL: '<path d="M20 4H11a7 7 0 0 0 0 14h9"/><path d="M20 8h-8a3 3 0 0 0 0 6h8" opacity=".55"/>',
  uturnR: '<path d="M4 4h9a7 7 0 0 1 0 14H4"/><path d="M4 8h8a3 3 0 0 1 0 6H4" opacity=".55"/>',
  sbendL: '<path d="M3 17h5c4 0 4-10 8-10h5"/><path d="M3 20h5c5 0 5-10 9-10h4" opacity=".55"/>',
  sbendR: '<path d="M3 7h5c4 0 4 10 8 10h5"/><path d="M3 4h5c5 0 5 10 9 10h4" opacity=".55"/>',
  zigzag: '<path d="M3 12c3-6 6-6 9 0s6 6 9 0"/>',
  wave: '<path d="M3 18c3-10 5-10 7-2s4 8 6-2 4-6 5 2"/>',
  step: '<path d="M3 8h8v8h10"/><path d="M11 9v6" stroke="#1f4fa8"/>',
  jump: '<path d="M3 16h5l3-4"/><path d="M15 18h6"/><path d="M11 10c2-3 4-2 5 4" stroke="#1f4fa8" stroke-dasharray="1.5 2"/>',
  spiral: '<path d="M12 12a2 2 0 1 1 2 2 4 4 0 1 1-4-4 6 6 0 1 1 6 6 8 8 0 0 1-8-8"/>',
  vortex: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 4a8 8 0 0 1 6 12" stroke="#1f4fa8"/>',
  gate: '<path d="M3 9h18M3 15h18"/><rect x="11" y="5" width="2.5" height="14" fill="#e8453c" stroke="#e8453c"/>',
  switchY: '<path d="M3 12h6c3 0 5-6 12-6M9 12c3 0 5 6 12 6"/><path d="M8 12l5-2" stroke="#e8453c"/>',
  merge: '<path d="M3 6c7 0 9 6 12 6h6M3 18c7 0 9-6 12-6"/>',
  paddle: '<path d="M3 17h18"/><circle cx="12" cy="10" r="2"/><path d="M12 3v5M12 12v5M5 10h5M14 10h5M7 5l3.5 3.5M13.5 11.5 17 15M17 5l-3.5 3.5M10.5 11.5 7 15" stroke="#1f4fa8"/>',
  pinwheel: '<path d="M3 18h18"/><path d="M12 10l-5-5h5zM12 10l5-5v5zM12 10l5 5h-5zM12 10l-5 5v-5z" stroke="#1f4fa8"/>',
  droptower: '<rect x="8" y="3" width="8" height="18" rx="1"/><path d="M8 9h8M8 15h8"/><circle cx="12" cy="6" r="1.6" fill="#e8453c" stroke="#e8453c"/>',
  loop: '<path d="M3 20h7a5 5 0 1 0-2-4l2 4h11"/>',
  pegs: '<path d="M4 4l3 16h10l3-16"/><circle cx="9" cy="8" r="1" fill="currentColor"/><circle cx="15" cy="8" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="9" cy="16" r="1" fill="currentColor"/><circle cx="15" cy="16" r="1" fill="currentColor"/>',
  trapdoor: '<path d="M3 9h18M3 15h7M14 15h7"/><path d="M12 12v8M10 18l2 2 2-2" stroke="#1f4fa8"/>',
  finish: '<path d="M3 15h14v4H3z"/><path d="M19 3v18"/><path d="M19 3h-6l2 2.5-2 2.5h6" fill="#e8453c" stroke="#e8453c"/>',
};
const RAY = { rc: new THREE.Raycaster(), ndc: new THREE.Vector2(), floor: new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), move: new THREE.Matrix4() };
const icon = (t) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${Object.hasOwn(PI_SVG, t) ? PI_SVG[t] : ""}</svg>`;

export function initMarble(app) {
  let ui = null;

  // ------------------------------------------------------------------ opening
  function open() {
    if (ui) return;
    if (app.command && app.advanced && app.advanced.cancel) { try { app.advanced.cancel(); } catch (e) {} }
    const hasSavedRun = Object.hasOwn(store.doc, "marbleRun");
    const run = hasSavedRun ? cleanRun(store.doc.marbleRun) : null;
    // jumpstart-3d: initialise the renderer before mounting the studio, and clean up on a layout failure.
    try {
      buildUI(run || defaultRun());
      relayout(true);
    } catch (error) {
      close();
      throw error;
    }
    if (!hasSavedRun) app.toast("Here is a marble run to start with. Pick a piece to change it, or add pieces from the list on the right.");
    else if (!run) {
      store.update((d) => { delete d.marbleRun; }, "Remove invalid marble run");
      app.toast("The saved marble run could not be opened. The example run is shown.", "err");
    }
  }
  const bedOf = (run) => { const P = PRINTERS[run.printer] || PRINTERS.a1; return { w: P.w, d: P.d, h: P.h, name: P.name }; };

  // ------------------------------------------------------------------ edits (go into the design, with undo)
  function edit(fn, label) {
    const r = clone(ui.run);
    if (fn(r) === false) return;
    for (const [key, limit] of Object.entries(RUN_LIMITS)) {
      if (r[key].length > limit) { app.toast(`A run can have up to ${limit} ${key === "decor" ? "grandstands and podiums" : key}.`, "err"); return; }
    }
    const run = cleanRun(r);
    if (!run) {
      app.toast("This run is too large to lay out. Try shorter pieces or fewer lanes.", "err");
      renderBar();
      renderSide();
      return;
    }
    ui.run = run;
    ui.selfEdit = true;
    try { store.update((d) => { d.marbleRun = clone(ui.run); }, "Marble run: " + label); }
    finally { ui.selfEdit = false; }
    relayout();
    return true;
  }
  function onStore(kind) {
    if (!ui || ui.selfEdit || (kind !== "change" && kind !== "load")) return;
    cancelDrag(); // jumpstart-3d: the held sign's preview belongs to the run that just changed
    const r = cleanRun(store.doc.marbleRun) || defaultRun();
    if (JSON.stringify(r) === JSON.stringify(ui.run)) return;
    ui.run = r;
    if (ui.sel && !r.pieces.some((p) => p.id === ui.sel)) ui.sel = null;
    relayout();
  }

  // ------------------------------------------------------------------ the studio
  function buildUI(run) {
    const root = el("div", { class: "s3d bricks marble", id: "marble", role: "dialog", "aria-label": "Marble Run Maker" });
    const bar = el("div", { class: "s3d-bar" });
    const panes = el("div", { class: "s3d-panes bk-panes" });
    const canvas = el("canvas", { class: "s3d-canvas", id: "marble-canvas" });
    const side = el("aside", { class: "bk-side mr-side", id: "marble-side" });
    const lab = el("div", { class: "s3d-lab l", id: "mr-lab" }, el("b", {}, "Build"), el("span", {}, "Tap a piece to pick it · drag to turn · scroll or pinch to zoom · right-drag to slide"));
    const hud = el("div", { class: "mr-hud", id: "mr-hud", style: { display: "none" } });
    const view3 = el("div", { class: "bk-view" }, canvas, lab, hud);
    panes.append(view3, side);
    root.append(bar, panes);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    document.body.append(root);
    document.body.classList.add("s3d-on");
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(getComputedStyle(document.body).getPropertyValue("--vp-bg").trim() || "#e9edf3");
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.05));
    const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(-1, -1.4, 2.6); scene.add(sun);
    const grid = new THREE.GridHelper(2000, 50, 0xb7c3d3, 0xd5dde8); grid.rotation.x = Math.PI / 2; scene.add(grid);
    const cam = new THREE.PerspectiveCamera(36, 1, 1, 40000); cam.up.set(0, 0, 1);
    const world = new THREE.Group(), marblesG = new THREE.Group(), marks = new THREE.Group();
    scene.add(world, marblesG, marks);
    ui = { run, mode: "build", moved: new Set(), root, bar, side, canvas, view3, hud, lab, renderer, scene, cam, world, marblesG, marks, grid, view: { az: -Math.PI * 0.62, el: 0.62, dist: 900, target: new THREE.Vector3() }, raf: 0, dirty: true, pointers: new Map(), sel: null, target: null, speed: 1, follow: false, out: "built", geoCache: new WeakMap(), supCache: new Map() };
    ui.unsub = store.on(onStore);
    const ro = new ResizeObserver(() => resize()); ro.observe(view3); ui.ro = ro;
    resize();
    bindPointers();
    ui.onKey = (e) => {
      if (!ui) return;
      const inField = e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName);
      if (inField && e.key !== "Escape") return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === "Escape") { if (cancelDrag()) { /* jumpstart-3d: Escape puts a dragged sign back first */ } else { const m = ui.root.querySelector(".s3d-modal-back"); if (m) m.remove(); else close(); } }
      else if (mod && (e.key === "z" || e.key === "Z")) { if (e.shiftKey) store.redo(); else store.undo(); }
      else if (mod && (e.key === "y" || e.key === "Y")) store.redo();
      else if ((e.key === "Delete" || e.key === "Backspace") && ui.mode === "build" && ui.sel) removePiece(ui.sel);
      else if ((e.key === "Delete" || e.key === "Backspace") && ui.mode === "build" && ui.signSel) { const id = ui.signSel; edit((r) => { r.signs = r.signs.filter((g) => g.id !== id); r.decor = (r.decor || []).filter((g) => g.id !== id); }, "remove"); ui.signSel = null; renderSide(); }
      // jumpstart-3d: the picked sign, grandstand or podium moves with the arrow keys (Shift: small steps) and turns with R (Shift+R: the other way)
      else if (/^Arrow(Left|Right|Up|Down)$/.test(e.key) && ui.mode === "build" && ui.signSel && !ui.sel && !ui.drag) { const k = e.shiftKey ? 5 : 20; moveItem(ui.signSel, e.key === "ArrowLeft" ? -k : e.key === "ArrowRight" ? k : 0, e.key === "ArrowUp" ? k : e.key === "ArrowDown" ? -k : 0, 0); }
      else if ((e.key === "r" || e.key === "R") && ui.mode === "build" && ui.signSel && !ui.sel && !ui.drag) moveItem(ui.signSel, 0, 0, (e.shiftKey ? 1 : -1) * (Math.PI / 12));
      else if (e.key === " " && ui.mode === "test") { ui.sim && ui.sim.state.running ? resetSim() : play(); }
      else if ((e.key === "r" || e.key === "R") && ui.mode === "build" && ui.sel) turnRoot(ui.sel);
      else if (e.key === "f" || e.key === "F") frame();
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    addEventListener("keydown", ui.onKey, true);
    loop();
  }
  function resize() {
    if (!ui) return;
    const r = ui.view3.getBoundingClientRect();
    ui.renderer.setSize(r.width, r.height, false);
    ui.canvas.style.width = r.width + "px"; ui.canvas.style.height = r.height + "px";
    ui.w = r.width; ui.h = r.height;
    ui.cam.aspect = r.width / Math.max(1, r.height); ui.cam.updateProjectionMatrix();
    ui.dirty = true;
  }
  function loop(now) {
    if (!ui) return;
    ui.raf = requestAnimationFrame(loop);
    if (ui.mode === "test" && ui.sim) {
      const t = (now || 0) / 1000, dt = ui.lastT ? Math.min(0.05, t - ui.lastT) : 0;
      ui.lastT = t;
      if (dt > 0 && !ui.paused) { ui.sim.advance(dt * ui.speed); animate(); ui.dirty = true; }
    } else ui.lastT = 0;
    if (!ui.dirty) return;
    ui.dirty = false;
    const v = ui.view, dir = new THREE.Vector3(Math.cos(v.el) * Math.cos(v.az), Math.cos(v.el) * Math.sin(v.az), Math.sin(v.el));
    ui.cam.position.copy(v.target).addScaledVector(dir, v.dist); ui.cam.lookAt(v.target);
    ui.renderer.render(ui.scene, ui.cam);
  }
  function bindPointers() {
    const c = ui.canvas;
    c.addEventListener("contextmenu", (e) => e.preventDefault());
    c.addEventListener("pointerdown", (e) => {
      e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch (err) {}
      cancelDrag(true); // jumpstart-3d: a second finger means pinch, not drag
      ui.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, b: e.button, shift: e.shiftKey });
      // press on a sign, grandstand or podium (in Build) and drag it anywhere on the floor
      if (ui.mode === "build" && e.button === 0 && ui.pointers.size === 1) {
        const h = rayHit(e), d = h && h.object.userData, id = d && (d.sign || d.decor);
        const g0 = id && groundAt(e);
        if (id && g0) {
          const objs = ui.world.children.filter((o) => o.userData.sign === id || o.userData.decor === id);
          ui.drag = { id, start: g0, objs: objs.map((o) => ({ o, m: o.matrixAutoUpdate ? null : o.matrix.clone(), p: o.position.clone() })), moved: false, pointer: e.pointerId, was: { sel: ui.sel, signSel: ui.signSel } };
        }
      }
    });
    c.addEventListener("pointermove", (e) => {
      const p = ui.pointers.get(e.pointerId); if (!p || p.dead) return;
      if (ui.drag && ui.drag.pointer === e.pointerId) {
        p.x = e.clientX; p.y = e.clientY;
        const g = groundAt(e); if (!g) return;
        const dx = g.x - ui.drag.start.x, dy = g.y - ui.drag.start.y;
        if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 4) ui.drag.moved = true;
        ui.drag.dx = dx; ui.drag.dy = dy;
        const T = RAY.move.makeTranslation(dx, dy, 0);
        for (const q of ui.drag.objs) { if (q.m) q.o.matrix.copy(q.m).premultiply(T); else q.o.position.set(q.p.x + dx, q.p.y + dy, q.p.z); }
        if (!ui.signSel || ui.signSel !== ui.drag.id) { ui.signSel = ui.drag.id; ui.sel = null; }
        ui.dirty = true;
        return;
      }
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      const all = [...ui.pointers.values()].filter((q) => !q.dead);
      if (all.length >= 2) {
        const [a, b] = all, sp = Math.hypot(a.x - b.x, a.y - b.y);
        if (ui.sp0) ui.view.dist = Math.max(40, Math.min(20000, ui.view.dist * (ui.sp0 / Math.max(1, sp))));
        ui.sp0 = sp;
      } else if (p.b === 2 || p.b === 1 || p.shift) {
        const d = ui.cam.position.distanceTo(ui.view.target), k = (2 * d * Math.tan((ui.cam.fov * Math.PI) / 360)) / ui.h;
        const right = new THREE.Vector3().setFromMatrixColumn(ui.cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(ui.cam.matrixWorld, 1);
        ui.view.target.addScaledVector(right, -dx * k).addScaledVector(up, dy * k);
      } else { ui.view.az -= dx * 0.008; ui.view.el = Math.max(-0.1, Math.min(1.55, ui.view.el + dy * 0.008)); }
      ui.dirty = true;
    });
    const up = (e) => {
      const p = ui.pointers.get(e.pointerId);
      if (p && p.dead) { ui.pointers.delete(e.pointerId); if (ui.pointers.size < 2) ui.sp0 = 0; return; }
      if (ui.drag && ui.drag.pointer === e.pointerId && e.type === "pointercancel") { cancelDrag(); ui.pointers.delete(e.pointerId); ui.sp0 = 0; return; }
      if (ui.drag && ui.drag.pointer === e.pointerId) {
        const dr = ui.drag; ui.drag = null;
        ui.pointers.delete(e.pointerId); ui.sp0 = 0;
        if (dr.moved) { moveItem(dr.id, dr.dx || 0, dr.dy || 0, 0); return; }
      }
      ui.pointers.delete(e.pointerId); if (ui.pointers.size < 2) ui.sp0 = 0;
      if (p && p.b === 0 && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 6 && e.type === "pointerup") pick(e);
    };
    c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up);
    c.addEventListener("lostpointercapture", (e) => { if (ui.drag && ui.drag.pointer === e.pointerId) { cancelDrag(); ui.pointers.delete(e.pointerId); ui.sp0 = 0; } }); // jumpstart-3d
    c.addEventListener("wheel", (e) => { e.preventDefault(); ui.view.dist = Math.max(40, Math.min(20000, ui.view.dist * Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)))); ui.dirty = true; }, { passive: false });
  }
  // jumpstart-3d: one ray, floor and matrix for every pointer move instead of new ones each time
  function rayOf(e) {
    const r = ui.canvas.getBoundingClientRect();
    RAY.rc.setFromCamera(RAY.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), ui.cam);
    return RAY.rc;
  }
  // jumpstart-3d: put a dragged ornament back where it was; the pointer that held it no longer turns the view
  function cancelDrag(keepPointer) {
    const dr = ui && ui.drag; if (!dr) return false;
    ui.drag = null;
    for (const q of dr.objs) { if (q.m) q.o.matrix.copy(q.m); else q.o.position.copy(q.p); }
    ui.sel = dr.was.sel; ui.signSel = dr.was.signSel; // the side panel and Delete keep pointing at the same thing
    const p = ui.pointers.get(dr.pointer); if (p && !keepPointer) p.dead = true;
    ui.dirty = true;
    return true;
  }
  function rayHit(e) { return rayOf(e).intersectObjects([...ui.marks.children, ...ui.world.children], true).find((h) => h.object.userData.pid || h.object.userData.port || h.object.userData.sign || h.object.userData.decor); }
  function groundAt(e) { const p = new THREE.Vector3(); return rayOf(e).ray.intersectPlane(RAY.floor, p) ? p : null; }
  // where a sign / grandstand / podium is now, in the world
  function itemPlace(id) {
    const s = ui.lay.signs.find((q) => q.sign.id === id), d = ui.lay.decor.find((q) => q.d.id === id);
    const M = s ? s.base : d ? d.M : null; if (!M) return null;
    const e = M.elements; return { x: e[12], y: e[13], h: Math.atan2(e[1], e[0]) };
  }
  // moving or turning one: from then on it stands where it was put (not tied to a piece)
  function moveItem(id, dx, dy, dh) {
    const at = itemPlace(id); if (!at) return;
    edit((r) => {
      const g = (r.signs || []).find((q) => q.id === id) || (r.decor || []).find((q) => q.id === id); if (!g) return false;
      g.x = +(at.x + dx).toFixed(1); g.y = +(at.y + dy).toFixed(1); g.h = +Math.atan2(Math.sin(at.h + dh), Math.cos(at.h + dh)).toFixed(4);
      g.piece = null; // jumpstart-3d: it stands on its own now, so removing its old piece keeps it
    }, dh ? "turn" : "move");
    ui.moved.add(id);
    ui.signSel = id; ui.sel = null;
    renderSide(); show();
  }
  function placeRow(id) {
    const at = (label, title, fn) => el("button", { class: "btn", title, onclick: fn }, label);
    const step = 20;
    return el("div", { class: "mr-move", id: "mr-itemmove" },
      at("⟲", "Turn it left 15°", () => moveItem(id, 0, 0, Math.PI / 12)), at("⟳", "Turn it right 15°", () => moveItem(id, 0, 0, -Math.PI / 12)),
      at("←", "Move toward −X", () => moveItem(id, -step, 0, 0)), at("→", "Move toward +X", () => moveItem(id, step, 0, 0)),
      at("↑", "Move toward +Y", () => moveItem(id, 0, step, 0)), at("↓", "Move toward −Y", () => moveItem(id, 0, -step, 0)),
      el("span", { class: "hint", style: { padding: 0 } }, "or drag it in the view; arrow keys move it (Shift: small steps), R turns it"));
  }
  // tapping the run: a piece (build), a gate (test), an open end (build)
  function pick(e) {
    const r = ui.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const rc = new THREE.Raycaster(); rc.setFromCamera(ndc, ui.cam);
    const hit = rc.intersectObjects([...ui.marks.children, ...ui.world.children], true).find((h) => h.object.userData.pid || h.object.userData.port || h.object.userData.sign || h.object.userData.decor);
    if (!hit) { if (ui.mode === "build") { ui.sel = null; ui.target = null; ui.signSel = null; renderSide(); paintSel(); } return; }
    const d = hit.object.userData;
    if (d.sign || d.decor) { if (ui.mode === "build") { ui.signSel = d.sign || d.decor; ui.sel = null; ui.target = null; renderSide(); show(); } return; }
    ui.signSel = null;
    if (d.port) { ui.target = d.port; ui.sel = d.port.id; renderSide(); paintSel(); return; }
    if (ui.mode === "test") {
      const it = ui.lay.byId.get(d.pid);
      if (it && (it.pc.type === "gate" || it.pc.type === "start") && ui.sim) { ui.sim.toggleGate(d.pid); renderSide(); animate(); ui.dirty = true; }
      return;
    }
    if (ui.mode === "build") { ui.sel = d.pid; ui.target = null; renderSide(); paintSel(); }
  }

  // ------------------------------------------------------------------ the top bar
  function renderBar() {
    const run = ui.run, b = ui.bar;
    b.innerHTML = "";
    const grp = (label, ...kids) => el("div", { class: "s3d-grp" }, label ? el("small", {}, label) : null, ...kids);
    const seg = (id, items, cur, on) => el("div", { class: "seg s3d-seg", id }, ...items.map(([v, l, t]) => el("button", { "aria-pressed": String(cur === v), title: t || "", "data-v": String(v), onclick: () => on(v) }, l)));
    const oneLane = run.pieces.some((p) => PIECES[p.type].one);
    b.append(
      el("div", { class: "s3d-title" }, el("b", {}, "Marble Run Maker")),
      grp("", seg("mr-mode", [["build", "Build", "Snap pieces together"], ["test", "Test", "Race up to six marbles down your run"], ["print", "Print", "The parts to print, cut to fit your printer"]], ui.mode, (v) => setMode(v))),
      grp("Marbles", el("select", { class: "num", id: "mr-size", title: "The size of your marbles: the lanes are carved to fit them", onchange: (e) => edit((r) => { r.marble = +e.target.value; }, "marble size") }, ...MARBLES.map((m) => el("option", { value: m.d, selected: m.d === run.marble }, m.label)))),
      grp("Lanes", seg("mr-lanes", [1, 2, 3, 4, 5, 6].map((n) => [n, String(n), oneLane && n > 1 ? "Spirals, funnels, switches and merges are one lane only: take them out first" : `${n} lane${n > 1 ? "s" : ""} side by side`]), run.lanes, (v) => {
        if (v > 1 && oneLane) { app.toast("Spirals, funnels, switches and merges only have one lane. Take them out first, then pick more lanes.", "err"); return; }
        edit((r) => { r.lanes = v; }, "lanes");
      })),
      grp("Track", el("div", { class: "s3d-colors", id: "mr-trackcol" }, ...TRACK_COLORS.map((c) => el("button", { class: "s3d-col" + (c === run.trackColor ? " on" : ""), style: { background: c }, title: "Track colour", "aria-label": "Track colour " + c, onclick: () => edit((r) => { r.trackColor = c; }, "track colour") })))),
      grp("Poles", el("div", { class: "s3d-colors", id: "mr-polecol" }, ...POLE_COLORS.map((c) => el("button", { class: "s3d-col" + (c === run.poleColor ? " on" : ""), style: { background: c }, title: "Pole colour", "aria-label": "Pole colour " + c, onclick: () => edit((r) => { r.poleColor = c; }, "pole colour") })))),
      el("span", { class: "s3d-sp" }),
      grp("", el("button", { class: "btn", id: "mr-send", title: "Bring the run, one piece, or one of each part into Beginner or Advanced as shapes you can change", onclick: () => sendDialog() }, "Send to design…"),
        el("button", { class: "btn", id: "mr-fit", title: "See the whole run (F)", onclick: () => frame() }, "Fit"), el("button", { class: "btn", id: "mr-close", title: "Close (Esc). The run is kept in your design.", onclick: () => close() }, "Close")),
    );
  }
  function setMode(m) {
    if (ui.mode === m) return;
    ui.mode = m;
    if (m === "test") newSim(); else { ui.sim = null; clearMarbles(); }
    ui.lab.querySelector("b").textContent = m === "build" ? "Build" : m === "test" ? "Test" : "Print";
    ui.lab.querySelector("span").textContent = m === "build" ? "Tap a piece to pick it · drag to turn · scroll or pinch to zoom · right-drag to slide" : m === "test" ? "Press Play · tap a gate to open or close it" : "Every part of the run, ready for your printer";
    renderBar(); renderSide(); show(); hud();
  }

  // ------------------------------------------------------------------ layout and drawing
  function relayout(first) {
    if (!ui) return;
    ui.lay = layout(ui.run, bedOf(ui.run));
    if (ui.target && !ui.lay.byId.has(ui.target.id)) ui.target = null;
    renderBar();
    show();
    renderSide();
    if (ui.mode === "test") newSim();
    if (first) frame();
  }
  function geo(m) { let g = ui.geoCache.get(m); if (!g) { g = toGeometry(m); ui.geoCache.set(m, g); } return g; }
  function clearGroup(g) { for (const c of [...g.children]) { g.remove(c); c.traverse((o) => { if (o.material) o.material.dispose(); }); } }
  function show() {
    const lay = ui.lay, run = ui.run;
    clearGroup(ui.world); clearGroup(ui.marks);
    ui.moving = [];
    const trackMat = new THREE.MeshStandardMaterial({ color: run.trackColor, roughness: 0.45, metalness: 0.05 });
    const towerMat = new THREE.MeshStandardMaterial({ color: run.trackColor, roughness: 0.3, metalness: 0.05, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
    const poleMat = new THREE.MeshStandardMaterial({ color: run.poleColor, roughness: 0.5 });
    const movMat = new THREE.MeshStandardMaterial({ color: "#e8453c", roughness: 0.4 });
    const pinMat = new THREE.MeshStandardMaterial({ color: "#9aa3ad", roughness: 0.4, metalness: 0.3 });
    const cutMat = new THREE.LineBasicMaterial({ color: 0x111111 });
    for (const it of lay.items) {
      const grp = new THREE.Group(); grp.matrixAutoUpdate = false; grp.matrix.copy(it.M); grp.userData.pid = it.pc.id;
      for (const pt of it.g.parts) {
        const mat = pt.kind === "track" ? trackMat.clone() : pt.kind === "tower" ? towerMat : pt.kind === "pin" ? pinMat : movMat;
        const mesh = new THREE.Mesh(geo(pt.mesh), mat);
        mesh.userData.pid = it.pc.id; mesh.userData.kind = pt.kind;
        if (pt.place) { mesh.matrixAutoUpdate = false; mesh.matrix.copy(pt.place); }
        if (pt.kind === "moving") ui.moving.push({ mesh, it, pt });
        grp.add(mesh);
      }
      // where a long piece is cut to fit the printer
      const cut = lay.cuts.get(it.pc.id);
      if (cut && cut.cuts && it.g.path) for (const s of cut.cuts) {
        const q = it.g.path.at(s), n = new THREE.Vector2(-q[3], q[2]), e = it.g.ext || [-lay.dm.W / 2, lay.dm.W / 2], z = it.g.base + 0.2;
        const g2 = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(q[0] + n.x * e[0], q[1] + n.y * e[0], z + lay.dm.wallH + 8), new THREE.Vector3(q[0] + n.x * e[1], q[1] + n.y * e[1], z + lay.dm.wallH + 8)]);
        grp.add(new THREE.Line(g2, cutMat));
      }
      ui.world.add(grp);
    }
    // poles
    const bedH = bedOf(run).h;
    for (const c of lay.supports) {
      const key = JSON.stringify([lay.dm.D, lay.dm.N, bedH, c.seats.map((q) => [q.s, +q.z.toFixed(2), +q.u0.toFixed(2), +q.u1.toFixed(2)])]);
      let secs = ui.supCache.get(key);
      if (!secs) { secs = supportMeshes(lay.dm, c.seats, bedH); ui.supCache.set(key, secs); if (ui.supCache.size > 600) ui.supCache.delete(ui.supCache.keys().next().value); }
      const grp = new THREE.Group(); grp.matrixAutoUpdate = false;
      grp.matrix.makeRotationZ(c.h).setPosition(c.p.x, c.p.y, 0);
      for (const s of secs) {
        const m = new THREE.Mesh(geo(s.mesh), poleMat); m.position.z = s.z0; m.userData.pid = c.seats[0].owner; m.userData.pole = true;
        grp.add(m);
      }
      ui.world.add(grp);
    }
    // signs
    const signMat = new THREE.MeshStandardMaterial({ color: "#fbfbf7", roughness: 0.6 }), inkMat = new THREE.MeshStandardMaterial({ color: "#20242a", roughness: 0.5 });
    for (const sp of lay.signs) {
      const sg = signGeo(sp.sign), on = ui.signSel === sp.sign.id;
      const add = (m, mat, M) => { const o = new THREE.Mesh(geo(m), on ? mat.clone() : mat); if (on) o.material.emissive = new THREE.Color(0x2a3a00); o.matrixAutoUpdate = false; o.matrix.copy(M); o.userData.sign = sp.sign.id; ui.world.add(o); };
      add(sg.plateOnly, signMat, sp.plate);
      if (sg.relief) add(sg.relief, inkMat, sp.plate);
      add(sg.base, poleMat, sp.base);
    }
    // grandstands (with their crowd of spare marbles) and podiums
    ui.crowd = []; ui.podiumSeats = [];
    const ballG = new THREE.SphereGeometry(lay.dm.D / 2, 20, 14);
    for (const dc of lay.decor) {
      const dp = decorGeo(dc.d), on = ui.signSel === dc.d.id;
      const mat = new THREE.MeshStandardMaterial({ color: dc.d.kind === "podium" ? "#e9c349" : run.poleColor, roughness: 0.45, metalness: dc.d.kind === "podium" ? 0.35 : 0, emissive: on ? 0x2a3a00 : 0x000000 });
      const o = new THREE.Mesh(geo(dp.mesh), mat); o.matrixAutoUpdate = false; o.matrix.copy(dc.M); o.userData.decor = dc.d.id; ui.world.add(o);
      if (dc.d.kind === "stand") {
        const n = Math.round(dp.seats.length * [0, 0.5, 1][dc.d.crowd ?? 2]);
        dp.seats.forEach((sp, i) => {
          if (((i * 7 + 3) % dp.seats.length) >= n) return;
          const b = new THREE.Mesh(ballG, new THREE.MeshStandardMaterial({ color: MARBLE_COLORS[(i * 5 + dc.d.id.length) % MARBLE_COLORS.length], roughness: 0.15 }));
          const p0 = new THREE.Vector3(...sp).applyMatrix4(dc.M);
          b.position.copy(p0); b.userData.decor = dc.d.id; ui.world.add(b);
          ui.crowd.push({ mesh: b, p0, ph: i * 1.7 });
        });
      } else dp.seats.forEach((sp, k) => ui.podiumSeats.push({ place: k, p: new THREE.Vector3(...sp).applyMatrix4(dc.M) }));
    }
    // the floor grid under the run
    const box = runBox();
    if (!box.isEmpty()) ui.grid.position.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, -0.05);
    paintSel();
    if (ui.mode === "test") { buildMarbles(); animate(); }
    ui.dirty = true;
  }
  function decorGeo(d) {
    const key = JSON.stringify([d.kind, d.rows, d.seats, ui.lay.dm.D, d.text || "", d.size || 1, d.font || "sans"]);
    ui.decorCache = ui.decorCache || new Map();
    let g = ui.decorCache.get(key);
    if (!g) { g = d.kind === "podium" ? podiumParts(ui.lay.dm, d) : standParts(ui.lay.dm, d); ui.decorCache.set(key, g); if (ui.decorCache.size > 40) ui.decorCache.delete(ui.decorCache.keys().next().value); }
    return g;
  }
  function signGeo(sign) {
    const key = JSON.stringify([sign.text, sign.font, sign.size, sign.postH, sign.pic?.rings]);
    ui.signCache = ui.signCache || new Map();
    let g = ui.signCache.get(key);
    if (!g) { g = signParts(sign); ui.signCache.set(key, g); if (ui.signCache.size > 60) ui.signCache.delete(ui.signCache.keys().next().value); }
    return g;
  }
  function runBox() {
    const b = new THREE.Box3();
    ui.world.updateMatrixWorld(true);
    for (const g of ui.world.children) b.expandByObject(g);
    return b;
  }
  function frame() {
    const b = runBox();
    if (b.isEmpty()) { ui.view.target.set(0, 0, 0); ui.view.dist = 600; ui.dirty = true; return; }
    const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    ui.view.target.copy(c);
    ui.view.dist = Math.max(200, Math.max(s.x, s.y, s.z) * 1.9);
    ui.dirty = true;
  }
  // the picked piece glows; its free ends get "add here" markers
  function paintSel() {
    clearGroup(ui.marks);
    for (const g of ui.world.children) g.traverse((o) => { if (o.isMesh && o.userData.kind === "track" && o.material.emissive) o.material.emissive.set(o.userData.pid === ui.sel && ui.mode === "build" ? 0x3a3a00 : 0x000000); });
    if (ui.mode === "build") {
      const t = addTarget();
      const lay = ui.lay;
      for (const pt of lay.ports) {
        if (pt.used) continue;
        const on = t && t.id === pt.it.pc.id && t.port === pt.k;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(on ? 9 : 6, on ? 22 : 15, 20), new THREE.MeshStandardMaterial({ color: on ? "#2bb24c" : "#9fd8ad", emissive: on ? 0x0a4a1a : 0x000000 }));
        cone.geometry.rotateZ(-Math.PI / 2);
        cone.position.copy(pt.p).add(new THREE.Vector3(Math.cos(pt.h) * 14, Math.sin(pt.h) * 14, lay.dm.D * 0.8));
        cone.rotation.z = pt.h;
        cone.userData.port = { id: pt.it.pc.id, port: pt.k };
        ui.marks.add(cone);
      }
    }
    ui.dirty = true;
  }
  // where the next piece goes: the chosen end, the picked piece's free end, or the end of the run
  function addTarget() {
    const lay = ui.lay;
    if (!lay) return null;
    if (ui.target && lay.byId.has(ui.target.id)) return ui.target;
    if (ui.sel) {
      const it = lay.byId.get(ui.sel);
      if (it && it.g.outs.length) {
        const k = it.g.outs.findIndex((o, k2) => !it.kids[k2]);
        return { id: it.pc.id, port: k >= 0 ? k : 0, insert: k < 0 };
      }
      return null;
    }
    const free = lay.ports.filter((p) => !p.used);
    const last = free[free.length - 1];
    return last ? { id: last.it.pc.id, port: last.k } : null;
  }

  // ------------------------------------------------------------------ building
  function addPiece(type) {
    const def = PIECES[type];
    if (def.one && ui.run.lanes > 1) { app.toast(`${def.name} has one lane: set Lanes to 1 to use it.`, "err"); return; }
    const t = addTarget();
    const id = uid("mr");
    if (!ui.run.pieces.length || !t) {
      if (ui.run.pieces.length && !t) { app.toast("Pick the end of the track (the green arrow) where the new piece goes.", "err"); return; }
      if (!edit((r) => { r.pieces.push({ id, type, p: {}, parent: null, port: 0, x: 0, y: 0, h: 0, z: 0 }); }, "add " + def.name)) return;
    } else {
      const parentIt = ui.lay.byId.get(t.id);
      if (parentIt && parentIt.pc.type === "finish") { app.toast("The finish is the end of the run: pick another piece to add after.", "err"); return; }
      if (!edit((r) => {
        // in between: whatever was on that end now follows the new piece
        const was = r.pieces.find((p) => p.parent === t.id && (p.port || 0) === t.port);
        r.pieces.push({ id, type, p: {}, parent: t.id, port: t.port, x: 0, y: 0, h: 0, z: 0 });
        if (was) { if (PIECES[type].root || type === "finish" || !pieceHasOut(type)) { was.parent = null; Object.assign(was, worldPlace(was.id)); } else { was.parent = id; was.port = 0; } }
      }, "add " + def.name)) return;
    }
    ui.sel = id; ui.target = null;
    relayout();
    const lay = ui.lay;
    if (lay.problems.some((p) => p.id === id)) app.toast(lay.problems.find((p) => p.id === id).msg + " Try another piece, or turn or move the run.", "err");
  }
  const pieceHasOut = (type) => type !== "finish";
  // where a piece is in the world (before the run is lifted), as a root's own place
  function worldPlace(id) {
    const it = ui.lay.byId.get(id);
    if (!it) return { x: 0, y: 0, h: 0, z: 0 };
    const e = it.M.elements;
    return { x: e[12], y: e[13], z: e[14] - ui.lay.lift, h: Math.round(Math.atan2(e[1], e[0]) / (Math.PI / 2)) * (Math.PI / 2) };
  }
  function removePiece(id) {
    const pc = ui.run.pieces.find((p) => p.id === id);
    if (!pc) return;
    const keep = new Map(ui.run.pieces.filter((p) => p.parent === id).map((p) => [p.id, worldPlace(p.id)]));
    edit((r) => {
      r.pieces = r.pieces.filter((p) => p.id !== id);
      r.signs = (r.signs || []).filter((g) => g.piece !== id || g.x != null); // jumpstart-3d: keep ones moved to their own spot
      r.decor = (r.decor || []).filter((g) => g.piece !== id || g.x != null);
      for (const ch of r.pieces.filter((p) => p.parent === id)) {
        if ((ch.port || 0) === 0 && pc.parent) { ch.parent = pc.parent; ch.port = pc.port; }
        else { ch.parent = null; Object.assign(ch, keep.get(ch.id)); }
      }
    }, "remove " + PIECES[pc.type].name);
    ui.sel = pc.parent || null; ui.target = null;
    relayout();
  }
  // the first piece of a run (or a piece standing on its own) can be turned and moved
  const rootOf = (id) => { let p = ui.run.pieces.find((q) => q.id === id); const ids = new Set(ui.run.pieces.map((q) => q.id)); let n = 0; while (p && p.parent && ids.has(p.parent) && n++ < 500) p = ui.run.pieces.find((q) => q.id === p.parent); return p; };
  function turnRoot(id, dir = 1) { const r0 = rootOf(id); if (!r0) return; edit((r) => { const p = r.pieces.find((q) => q.id === r0.id); p.h = (((p.h || 0) + (dir * Math.PI) / 2) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2); }, "turn"); }
  // the lowest track always stands on its poles, so raising the run that holds the lowest piece
  // means taller poles for the whole run (run.lift); another run on its own just moves up or down
  function lowestRoot() {
    let low = null, z = Infinity;
    for (const it of ui.lay.items) { const v = it.M.elements[14] + it.g.base; if (v < z) { z = v; low = it.pc.id; } }
    return low ? rootOf(low) : null;
  }
  function moveRoot(id, dx, dy, dz) {
    const r0 = rootOf(id); if (!r0) return;
    const lowR = dz ? lowestRoot() : null;
    edit((r) => {
      const p = r.pieces.find((q) => q.id === r0.id); p.x = (p.x || 0) + dx; p.y = (p.y || 0) + dy;
      if (dz && lowR && lowR.id === r0.id) { const v = Math.min(400, Math.max(0, (r.lift || 0) + dz)); if (v === (r.lift || 0)) return false; r.lift = v; } // jumpstart-3d: the same 0..400 as setLift and marbleguard.js, so a raise past the top is no undo step
      else p.z = (p.z || 0) + dz;
    }, dz ? (dz > 0 ? "raise" : "lower") : "move");
    if (dz && lowR && lowR.id === r0.id && (ui.run.lift || 0) === 0 && dz < 0) app.toast("That's as low as it goes: the lowest track sits just above the poles' feet.");
  }
  function setLift(v) { edit((r) => { const n = Math.max(0, Math.min(400, Math.round(v))); if (n === (r.lift || 0)) return false; r.lift = n; }, "pole height"); }
  function setP(id, k, v, label) { edit((r) => { const p = r.pieces.find((q) => q.id === id); if (!p) return false; p.p = { ...p.p, [k]: v }; }, label || "change " + k); }

  // ------------------------------------------------------------------ the side panel
  function renderSide() {
    const s = ui.side;
    s.innerHTML = "";
    if (ui.mode === "build") sideBuild(s); else if (ui.mode === "test") sideTest(s); else sidePrint(s);
  }
  const seg = (id, items, cur, on) => el("div", { class: "seg s3d-seg", id }, ...items.map(([v, l, t]) => el("button", { "aria-pressed": String(cur === v), title: t || "", "data-v": String(v), onclick: () => on(v) }, l)));
  const stepper = (id, v, min, max, on, unit = "") => el("div", { class: "mr-step", id }, el("button", { class: "btn", "aria-label": "Less", disabled: v <= min, onclick: () => on(v - 1) }, "−"), el("span", {}, v + unit), el("button", { class: "btn", "aria-label": "More", disabled: v >= max, onclick: () => on(v + 1) }, "+"));
  function sideBuild(s) {
    const run = ui.run, lay = ui.lay, dm = lay.dm;
    s.append(el("h3", {}, "Pieces"),
      el("p", { class: "hint", style: { padding: 0 } }, ui.run.pieces.length ? "Tap a piece to add it at the green arrow." : "Start with a Start gate, then add pieces one after another."));
    for (const [cat, label] of CATS) {
      const list = Object.entries(PIECES).filter(([, d]) => d.cat === cat);
      s.append(el("small", { class: "bk-ph" }, label), el("div", { class: "mr-pal" }, ...list.map(([t, d]) => el("button", { class: "mr-pc" + (d.one && run.lanes > 1 ? " off" : ""), id: "mr-add-" + t, title: d.tip + (d.one && run.lanes > 1 ? " (one lane only)" : ""), onclick: () => addPiece(t) }, el("span", { class: "mr-ic", html: icon(t) }), el("span", {}, d.name)))));
    }
    // the picked piece
    const it = ui.sel && lay.byId.get(ui.sel);
    if (it) {
      const pc = it.pc, d = PIECES[pc.type], p = { ...d.p, ...pc.p };
      const box = el("div", { class: "mr-box", id: "mr-piece" }, el("b", {}, d.name), el("p", { class: "hint", style: { padding: 0 } }, d.tip));
      const row = (label, ctl) => el("div", { class: "mr-row" }, el("span", {}, label), ctl);
      if ("len" in d.p) box.append(row("Length", stepper("mr-len", p.len, pc.type === "sbendL" || pc.type === "sbendR" || pc.type === "wave" || pc.type === "pegs" ? 2 : 1, pc.type === "straight" ? 8 : pc.type === "start" ? 6 : pc.type.startsWith("sbend") ? 4 : pc.type === "pegs" ? 5 : 6, (v) => setP(pc.id, "len", v, "length"), " sq")));
      if ("drop" in d.p) box.append(row("Slope", seg("mr-drop", DROPS.map(([v, l]) => [v, l]), p.drop, (v) => setP(pc.id, "drop", v, "slope"))));
      if ("r" in d.p) box.append(row("Turn", seg("mr-r", [[1, "Tight"], [2, "Wide"]], p.r, (v) => setP(pc.id, "r", v, "curve size"))));
      if ("bank" in d.p) box.append(row("Banked", el("input", { type: "checkbox", id: "mr-bank", checked: !!p.bank, title: "Tilt each lane into the turn, like a race track", onchange: (e) => setP(pc.id, "bank", e.target.checked ? 1 : 0, "banking") })));
      if (pc.type === "wave") { box.append(row("Hills", stepper("mr-hills", p.hills, 1, 4, (v) => setP(pc.id, "hills", v, "hills"))), row("Hill height", stepper("mr-hh", p.height, 1, 3, (v) => setP(pc.id, "height", v, "hill height")))); }
      if (pc.type === "step") box.append(row("Drop", stepper("mr-sh", p.height, 1, 4, (v) => setP(pc.id, "height", v, "drop"))));
      if (pc.type === "jump") box.append(row("Gap", stepper("mr-gap", p.gap, 1, 2, (v) => setP(pc.id, "gap", v, "gap"))), row("Ramp", stepper("mr-kick", p.kick, 1, 2, (v) => setP(pc.id, "kick", v, "ramp"))));
      if (pc.type === "spiral") box.append(row("Turns", stepper("mr-turns", p.turns, 1, 3, (v) => setP(pc.id, "turns", v, "turns"))), row("Size", seg("mr-ssize", [[1, "Small"], [2, "Medium"], [3, "Big"]], p.size, (v) => setP(pc.id, "size", v, "size"))));
      if (pc.type === "vortex") box.append(row("Size", seg("mr-vsize", [[1, "Small"], [2, "Medium"], [3, "Big"], [4, "Giant"]], p.size, (v) => setP(pc.id, "size", v, "size"))));
      if (pc.type === "droptower") box.append(row("Sections", stepper("mr-segs", p.segs, 1, 8, (v) => setP(pc.id, "segs", v, "tower sections"))), el("p", { class: "hint", style: { padding: 0 } }, "Each section is printed on its own and pushes onto the one below. More sections drop the track lower."));
      if (pc.type === "loop") box.append(row("Size", seg("mr-lsize", [[1, "Small"], [2, "Big"]], p.size, (v) => setP(pc.id, "size", v, "loop size"))));
      if (pc.type === "pegs") box.append(row("Pegs", seg("mr-rows", [[1, "Few"], [2, "Some"], [3, "Lots"]], p.rows, (v) => setP(pc.id, "rows", v, "pegs"))));
      if (pc.type === "trapdoor") box.append(row("Hole in", seg("mr-tside", [[1, "Left lane"], [-1, "Right lane"]], p.side >= 0 ? 1 : -1, (v) => setP(pc.id, "side", v, "hole side"))), el("p", { class: "hint", style: { padding: 0 } }, "Add the shortcut track at the arrow under the hole."));
      if (pc.type === "pinwheel") box.append(row("Side", seg("mr-side", [[1, "Left"], [-1, "Right"]], p.side, (v) => setP(pc.id, "side", v, "side"))));
      if (pc.type === "switchY") box.append(row("Sends", seg("mr-swmode", [["alt", "Each way in turn"], ["left", "Straight on"], ["right", "Left"]], p.mode, (v) => setP(pc.id, "mode", v, "switch"))));
      if (pc.type === "gate") box.append(row("Starts", seg("mr-open", [[0, "Closed"], [1, "Open"]], p.open ? 1 : 0, (v) => setP(pc.id, "open", v, "gate"))));
      // turning and moving the whole run (from its first piece)
      const isRoot = !pc.parent;
      box.append(el("small", { class: "bk-ph" }, isRoot ? "Move this run" : "Move the whole run"),
        el("div", { class: "mr-move" },
          el("button", { class: "btn", id: "mr-turnl", title: "Turn the run left (R turns right)", onclick: () => turnRoot(pc.id, 1) }, "⟲"),
          el("button", { class: "btn", id: "mr-turnr", title: "Turn the run right (R)", onclick: () => turnRoot(pc.id, -1) }, "⟳"),
          el("button", { class: "btn", title: "Move toward −X", onclick: () => moveRoot(pc.id, -dm.C / 2, 0, 0) }, "←"),
          el("button", { class: "btn", title: "Move toward +X", onclick: () => moveRoot(pc.id, dm.C / 2, 0, 0) }, "→"),
          el("button", { class: "btn", title: "Move toward +Y", onclick: () => moveRoot(pc.id, 0, dm.C / 2, 0) }, "↑"),
          el("button", { class: "btn", title: "Move toward −Y", onclick: () => moveRoot(pc.id, 0, -dm.C / 2, 0) }, "↓"),
          el("button", { class: "btn", id: "mr-raise", title: "Raise this run 10 mm (taller poles)", onclick: () => moveRoot(pc.id, 0, 0, 10) }, "▲ 10"),
          el("button", { class: "btn", id: "mr-lower", title: "Lower this run 10 mm", onclick: () => moveRoot(pc.id, 0, 0, -10) }, "▼ 10")),
        el("div", { class: "mr-row" }, el("button", { class: "btn", id: "mr-sendpiece", title: "Bring just this piece into Beginner or Advanced", onclick: () => sendDialog("piece") }, "Send this piece…")),
        el("div", { class: "mr-row" }, el("button", { class: "btn", id: "mr-addstand", title: "A grandstand beside this piece: rows of seats for spare marbles to watch the race", onclick: () => addDecor(pc.id, "stand") }, "🏟 Add a grandstand"),
          el("button", { class: "btn", id: "mr-addpodium", title: "A winners' podium beside this piece: the top three marbles stand on it after the race", onclick: () => addDecor(pc.id, "podium") }, "🏆 Add a podium")),
        el("div", { class: "mr-row" }, el("button", { class: "btn", id: "mr-addsign", title: "Put a sign on a post beside this piece: words, or a picture you trace", onclick: () => addSign(pc.id) }, "🪧 Add a sign here"),
          el("button", { class: "btn danger", id: "mr-del", title: "Remove this piece (Delete). The pieces after it join up to the piece before.", onclick: () => removePiece(pc.id) }, "Remove piece")));
      s.append(box);
    }
    const sg = ui.signSel && (run.signs || []).find((g) => g.id === ui.signSel);
    if (sg) s.append(signEditor(sg));
    const dc = ui.signSel && (run.decor || []).find((g) => g.id === ui.signSel);
    if (dc) s.append(decorEditor(dc));
    // how tall the poles are: the lowest track's height above the table
    const low = Math.round(16 + (run.lift || 0));
    s.append(el("small", { class: "bk-ph" }, "Pole height"),
      el("div", { class: "mr-row", id: "mr-height" }, el("span", { title: "How high the lowest part of the track stands above the table. Every pole grows or shrinks with it." }, "Lowest track"),
        el("div", { class: "mr-step" },
          el("button", { class: "btn", id: "mr-lift-down", "aria-label": "Shorter poles", title: "Shorter poles (10 mm)", disabled: !(run.lift > 0), onclick: () => setLift((run.lift || 0) - 10) }, "▼"),
          el("span", {}, low + " mm up"),
          el("button", { class: "btn", id: "mr-lift-up", "aria-label": "Taller poles", title: "Taller poles (10 mm)", disabled: (run.lift || 0) >= 400, onclick: () => setLift((run.lift || 0) + 10) }, "▲"))), // jumpstart-3d: 400 mm is the most marbleguard.js keeps
      el("p", { class: "hint", style: { padding: 0 } }, "Taller poles lift the whole run. To make one part higher than another, change the slopes, or add a Drop tower or Drop step where you want the track to go lower."));
    // decorations: always here (beside the picked piece, or on the floor in front of the run)
    const pickedId = ui.sel && lay.byId.has(ui.sel) ? ui.sel : null;
    s.append(el("small", { class: "bk-ph" }, "Signs and crowd"),
      el("div", { class: "mr-pal" },
        el("button", { class: "mr-pc", id: "mr-deco-sign", title: "A sign on a post: words or a traced picture. Drag it anywhere.", onclick: () => addSign(pickedId) }, el("span", { class: "mr-ic" }, "🪧"), el("span", {}, "Sign")),
        el("button", { class: "mr-pc", id: "mr-deco-stand", title: "Grandstand: seats for spare marbles to watch. Drag it anywhere.", onclick: () => addDecor(pickedId, "stand") }, el("span", { class: "mr-ic" }, "🏟"), el("span", {}, "Grandstand")),
        el("button", { class: "mr-pc", id: "mr-deco-podium", title: "Winners' podium: the top three stand on it after a race. Drag it anywhere.", onclick: () => addDecor(pickedId, "podium") }, el("span", { class: "mr-ic" }, "🏆"), el("span", {}, "Podium"))),
      el("p", { class: "hint", style: { padding: 0 } }, pickedId ? "They go beside the picked piece. Tap one to change it; drag it to move it." : "They go in front of the run. Tap one to change it; drag it to move it."));
    // what's wrong
    const probs = ui.lay.problems;
    if (probs.length) s.append(el("div", { class: "bk-warn", id: "mr-probs" }, ...probs.slice(0, 4).map((p) => el("div", {}, p.msg))));
    const n = ui.run.pieces.length, poles = ui.lay.supports.length;
    s.append(el("p", { class: "bk-dim", id: "mr-count" }, `${n} piece${n === 1 ? "" : "s"} · ${poles} pole${poles === 1 ? "" : "s"} · ${dm.N} lane${dm.N > 1 ? "s" : ""} for ${dm.D} mm marbles`),
      el("p", { class: "hint", style: { padding: 0 } }, "Your run is saved in your design: save the design to keep it. Undo and redo work here too."),
      el("button", { class: "btn", id: "mr-new", title: "Start again with the example run", onclick: () => { if (confirm("Start again with the example run? (Undo brings this one back.)")) { const d = defaultRun(); edit((r) => { r.pieces = d.pieces; }, "start again"); ui.sel = null; relayout(true); } } }, "Start again"));
  }

  // ------------------------------------------------------------------ signs
  // with no piece picked, a new sign / stand / podium goes on the floor in front of the run
  function freeSpot(k) {
    const b = runBox(), n = (ui.run.signs || []).length + (ui.run.decor || []).length;
    if (b.isEmpty()) return { x: n * 60, y: -80, h: 0 };
    return { x: b.min.x + 40 + ((n * 70) % Math.max(70, b.max.x - b.min.x)), y: b.min.y - 40 - k, h: 0 };
  }
  function addSign(pid) {
    const id = uid("sg");
    const n = (ui.run.signs || []).filter((g) => g.piece === pid).length;
    const where = pid ? { piece: pid, side: n % 2 ? -1 : 1, at: 0.5 } : { piece: null, side: 1, ...freeSpot(10), h: Math.PI };   // in front of the run, facing you
    edit((r) => { r.signs = r.signs || []; r.signs.push({ id, ...where, text: "My sign", size: 2, postH: 80, font: "sans" }); }, "add a sign");
    ui.signSel = id; ui.sel = null;
    renderSide(); show();
    setTimeout(() => { const t = document.getElementById("mr-signtext"); if (t) { t.focus(); t.select(); } }, 50);
  }
  function setSign(id, fn, label) { edit((r) => { const g = (r.signs || []).find((q) => q.id === id); if (!g) return false; fn(g); }, label); }
  function signEditor(sg) {
    const row = (label, ctl) => el("div", { class: "mr-row" }, el("span", {}, label), ctl);
    const box = el("div", { class: "mr-box", id: "mr-sign" }, el("b", {}, "Sign"),
      el("textarea", { id: "mr-signtext", class: "mr-signtext", rows: 2, maxlength: 60, placeholder: "Words on the sign (up to 3 lines)", onchange: (e) => setSign(sg.id, (g) => { g.text = e.target.value.slice(0, 60); }, "sign words") }, sg.text || ""),
      row("Letters", seg("mr-signfont", [["sans", "Rounded"], ["serif", "Serif"], ["mono", "Mono"]], sg.font || "sans", (v) => setSign(sg.id, (g) => { g.font = v; }, "sign letters"))),
      row("Size", seg("mr-signsize", [[1, "S"], [2, "M"], [3, "L"], [4, "XL"]], sg.size || 2, (v) => setSign(sg.id, (g) => { g.size = v; }, "sign size"))),
      row("Post", stepper("mr-signpost", Math.round((sg.postH || 80) / 10), 3, 25, (v) => setSign(sg.id, (g) => { g.postH = v * 10; }, "post height"), "0 mm")),
      row(sg.x == null ? "Side" : "Faces", seg("mr-signside", sg.x == null ? [[1, "Left"], [-1, "Right"]] : [[1, "Front"], [-1, "Back"]], (sg.side ?? 1) >= 0 ? 1 : -1, (v) => setSign(sg.id, (g) => { g.side = v; }, "sign side"))),
      sg.x == null ? row("Along", seg("mr-signat", [[0.15, "Start"], [0.5, "Middle"], [0.85, "End"]], sg.at ?? 0.5, (v) => setSign(sg.id, (g) => { g.at = v; }, "sign place"))) : "",
      el("small", { class: "bk-ph" }, "Move"), placeRow(sg.id),
      row("Picture", el("div", { class: "mr-row" },
        el("label", { class: "btn", id: "mr-signpic", title: "Pick a picture: its dark shapes are traced and raised on the sign (simple, bold pictures work best)" }, sg.pic ? "Change…" : "Trace a picture…", el("input", { type: "file", accept: "image/*", style: { display: "none" }, onchange: (e) => { const f = e.target.files && e.target.files[0]; if (f) tracePicture(sg.id, f); } })),
        sg.pic ? el("button", { class: "btn", id: "mr-signnopic", onclick: () => setSign(sg.id, (g) => { delete g.pic; }, "sign picture off") }, "Take it off") : "")),
      el("p", { class: "hint", style: { padding: 0 } }, "The sign prints flat with its words or picture raised 1 mm (change filament at that layer for two colours), then stands in its stand."),
      el("button", { class: "btn danger", id: "mr-signdel", onclick: () => { edit((r) => { r.signs = r.signs.filter((g) => g.id !== sg.id); }, "remove sign"); ui.signSel = null; renderSide(); } }, "Remove sign"));
    return box;
  }
  function addDecor(pid, kind) {
    const id = uid("dc");
    const n = (ui.run.decor || []).filter((g) => g.piece === pid).length + (ui.run.signs || []).filter((g) => g.piece === pid).length;
    const where = (sd) => (pid ? { piece: pid, side: sd, at: 0.5 } : { piece: null, side: 1, ...freeSpot(kind === "stand" ? 90 : 60), h: kind === "stand" ? Math.PI : 0 });   // a grandstand faces the run
    edit((r) => { r.decor = r.decor || []; r.decor.push(kind === "stand" ? { id, kind, ...where(n % 2 ? 1 : -1), rows: 3, seats: 6, crowd: 2, text: "" } : { id, kind, ...where(n % 2 ? -1 : 1), size: 1 }); }, kind === "stand" ? "add a grandstand" : "add a podium");
    ui.signSel = id; ui.sel = null;
    renderSide(); show();
  }
  function setDecor(id, fn, label) { edit((r) => { const g = (r.decor || []).find((q) => q.id === id); if (!g) return false; fn(g); }, label); }
  function decorEditor(dc) {
    const row = (label, ctl) => el("div", { class: "mr-row" }, el("span", {}, label), ctl);
    const stand = dc.kind === "stand";
    const box = el("div", { class: "mr-box", id: "mr-decor" }, el("b", {}, stand ? "Grandstand" : "Winners' podium"),
      el("p", { class: "hint", style: { padding: 0 } }, stand ? "Each seat is a cup a spare marble sits in: your audience. They cheer when the race goes past." : "After a race, the first three marbles stand on it. Print it and put the winners on top."));
    if (stand) box.append(
      row("Rows", stepper("mr-rows-s", dc.rows || 3, 1, 4, (v) => setDecor(dc.id, (g) => { g.rows = v; }, "grandstand rows"))),
      row("Seats in a row", stepper("mr-seats", dc.seats || 6, 2, 12, (v) => setDecor(dc.id, (g) => { g.seats = v; }, "grandstand seats"))),
      row("Crowd", seg("mr-crowd", [[0, "Empty"], [1, "Half"], [2, "Full"]], dc.crowd ?? 2, (v) => setDecor(dc.id, (g) => { g.crowd = v; }, "crowd"))),
      el("input", { type: "text", id: "mr-standtext", class: "mr-signtext", maxlength: 30, placeholder: "Words along the back (e.g. GO TEAM!)", value: dc.text || "", onchange: (e) => setDecor(dc.id, (g) => { g.text = e.target.value.slice(0, 30); }, "grandstand words") }));
    else box.append(row("Size", seg("mr-psize", [[1, "Small"], [2, "Medium"], [3, "Big"]], dc.size || 1, (v) => setDecor(dc.id, (g) => { g.size = v; }, "podium size"))));
    box.append(
      dc.x == null ? row("Side", seg("mr-dside", [[1, "Left"], [-1, "Right"]], (dc.side ?? 1) >= 0 ? 1 : -1, (v) => setDecor(dc.id, (g) => { g.side = v; }, "side"))) : "",
      dc.x == null ? row("Along", seg("mr-dat", [[0.15, "Start"], [0.5, "Middle"], [0.85, "End"]], dc.at ?? 0.5, (v) => setDecor(dc.id, (g) => { g.at = v; }, "place"))) : "",
      el("small", { class: "bk-ph" }, "Move"), placeRow(dc.id),
      el("button", { class: "btn danger", id: "mr-decordel", onclick: () => { edit((r) => { r.decor = r.decor.filter((g) => g.id !== dc.id); }, "remove"); ui.signSel = null; renderSide(); } }, stand ? "Remove grandstand" : "Remove podium"));
    return box;
  }
  // a picture → its outlines, kept small (0..1 square, y up)
  async function tracePicture(id, file) {
    if (!/^image\/(?:png|jpeg|webp|gif|bmp|avif)$/i.test(file.type)) { app.toast("Choose a raster picture such as PNG or JPEG.", "err"); return; }
    const studio = ui, url = URL.createObjectURL(file);
    try {
      const bmp = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; });
      if (ui !== studio) return;
      const k = Math.min(1, 220 / Math.max(bmp.width, bmp.height)), W = Math.max(8, Math.round(bmp.width * k)), H = Math.max(8, Math.round(bmp.height * k));
      const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
      const cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, W, H); cx.drawImage(bmp, 0, 0, W, H);
      const tr = traceImage(cx.getImageData(0, 0, W, H), { tol: 1.2, minArea: 0.004, maxRings: 60 });
      let rings = tr.rings.filter((r) => r.length >= 3);
      if (!rings.length) { app.toast("That picture has no dark shapes to trace. Try a bold drawing or logo on a light background.", "err"); return; }
      let tol = 1.2; const count = () => rings.reduce((a, r) => a + r.length, 0);
      while (count() > 2500 && tol < 8) { tol *= 1.5; rings = rings.map((r) => simplifyRing(r, tol)).filter((r) => r.length >= 3); }
      const S = Math.max(W, H);
      const out = rings.map((r) => r.map(([x, y]) => [+(x / S).toFixed(4), +((H - y) / S).toFixed(4)]));
      setSign(id, (g) => { g.pic = { rings: out }; }, "sign picture");
      renderSide();
    } catch (e) { if (ui === studio) app.toast("Couldn't read that picture.", "err"); }
    finally { URL.revokeObjectURL(url); }
  }

  // ------------------------------------------------------------------ testing
  function newSim() {
    ui.sim = createSim(ui.run, ui.lay, ui.run.marbles);
    ui.sim.advance(0.4); // settle behind the gate
    ui.shownOrder = 0;
    buildMarbles(); animate(); renderSide();
  }
  function clearMarbles() { clearGroup(ui.marblesG); ui.marbleMeshes = []; ui.winners = []; ui.winnersKey = null; ui.dirty = true; }
  function buildMarbles() {
    clearMarbles();
    if (!ui.sim) return;
    const R = ui.lay.dm.D / 2, g = new THREE.SphereGeometry(R, 28, 20);
    ui.marbleMeshes = ui.sim.state.marbles.map((m) => {
      const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: m.color, roughness: 0.12, metalness: 0.05 }));
      // a swirl so you can see it roll
      const sw = new THREE.Mesh(new THREE.TorusGeometry(R * 0.72, R * 0.12, 8, 28), new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.2 }));
      sw.rotation.x = 0.5; mesh.add(sw);
      ui.marblesG.add(mesh);
      return mesh;
    });
  }
  function animate() {
    if (!ui.sim) return;
    const st = ui.sim.state, R = ui.lay.dm.D / 2;
    st.marbles.forEach((m, i) => {
      const mesh = ui.marbleMeshes[i]; if (!mesh) return;
      const prev = mesh.position.clone();
      mesh.position.copy(m.pos);
      const d = m.pos.clone().sub(prev); d.z = 0;
      const l = d.length();
      if (l > 1e-4 && l < 50) { const ax = new THREE.Vector3(-d.y, d.x, 0).normalize(); mesh.rotateOnWorldAxis(ax, l / R); }
    });
    // gates, spinners, flippers
    for (const mv of ui.moving || []) {
      const { mesh, it, pt } = mv;
      const M = pt.place.clone();
      if (pt.gate) { const open = st.gates.get(it.pc.id); if (open) M.premultiply(new THREE.Matrix4().makeTranslation(0, 0, pt.lift || 20)); }
      else if (pt.spin) { const a = (st.spinA && st.spinA.get(it.pc.id)) || 0; M.multiply(new THREE.Matrix4().makeRotationZ(pt.name === "Paddle wheel" ? a : -a)); }
      if (pt.name === "Flipper") { const sw = st.switches.get(it.pc.id) || 0; M.multiply(new THREE.Matrix4().makeRotationZ(sw ? 0.3 : -0.3)); }
      mesh.matrix.copy(M);
    }
    // the crowd bounces when racers are near (and all of them at the end); the winners go on the podium
    const tt = st.t;
    for (const c of ui.crowd || []) {
      const near = st.running && st.marbles.some((m) => (m.status === "rolling" || m.status === "flying") && m.pos.distanceTo(c.p0) < 220);
      const party = st.done && st.order.length;
      c.mesh.position.z = c.p0.z + (near || party ? Math.abs(Math.sin(tt * 11 + c.ph)) * ui.lay.dm.D * 0.35 : 0);
    }
    if (ui.podiumSeats && ui.podiumSeats.length) {
      ui.winners = ui.winners || [];
      const want = st.order.slice(0, 3).join(",");
      if (ui.winnersKey !== want) {
        for (const w of ui.winners) { ui.marblesG.remove(w); w.material.dispose(); }
        ui.winners = [];
        const g = new THREE.SphereGeometry(ui.lay.dm.D / 2, 24, 16);
        st.order.slice(0, 3).forEach((mi, k) => { for (const ps of ui.podiumSeats.filter((q) => q.place === k)) { const w = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: st.marbles[mi].color, roughness: 0.12 })); w.position.copy(ps.p); ui.marblesG.add(w); ui.winners.push(w); } });
        ui.winnersKey = want;
      }
    }
    // follow the leader
    if (ui.follow) {
      const live = st.marbles.filter((m) => m.status === "rolling" || m.status === "flying");
      if (live.length) { const c = new THREE.Vector3(); for (const m of live) c.add(m.pos); c.divideScalar(live.length); ui.view.target.lerp(c, 0.08); }
    }
    hud();
    if (st.done !== ui.shownDone) { ui.shownDone = st.done; renderSide(); }
    else if (st.running && st.t - (ui.raceT || 0) > 0.3) { ui.raceT = st.t; const box = document.getElementById("mr-race"); if (box) box.replaceWith(raceBox()); }
    ui.dirty = true;
  }
  function hud() {
    const st = ui.sim && ui.sim.state;
    if (!st || ui.mode !== "test") { ui.hud.textContent = ""; ui.hud.style.display = "none"; return; }
    ui.hud.style.display = "";
    ui.hud.textContent = st.running ? `${st.t.toFixed(2)} s${st.done ? " · done" : ""}` : "Ready";
  }
  function play() {
    if (!ui.sim || ui.sim.state.running) newSim();
    ui.sim.openStarts();
    ui.paused = false;
    renderSide();
  }
  function resetSim() { newSim(); ui.paused = false; }
  const nameOf = (m) => MARBLE_NAMES[m.color] || "Marble " + (m.i + 1);
  function sideTest(s) {
    const run = ui.run, st = ui.sim && ui.sim.state;
    const starts = ui.lay.items.filter((it) => it.pc.type === "start").length;
    s.append(el("h3", {}, "Test run"));
    if (!starts) s.append(el("p", { class: "bk-warn" }, "Add a Start gate (in Build) for the marbles to start from."));
    s.append(el("div", { class: "mr-row" },
      el("button", { class: "btn primary", id: "mr-play", title: "Open the start gate (Space)", onclick: () => play() }, st && st.running ? "▶ Again" : "▶ Play"),
      el("button", { class: "btn", id: "mr-reset", title: "Put the marbles back at the start", onclick: () => resetSim() }, "⟲ Reset"),
      el("button", { class: "btn", id: "mr-pause", title: "Pause or carry on", onclick: () => { ui.paused = !ui.paused; if (ui.paused) ui.wasPaused = true; renderSide(); } }, ui.paused ? "Carry on" : "Pause")),
      el("div", { class: "mr-row" }, el("span", {}, "Speed"), seg("mr-speed", SPEEDS, ui.speed, (v) => { ui.speed = v; renderSide(); })),
      el("label", { class: "check" }, el("input", { type: "checkbox", id: "mr-follow", checked: ui.follow, onchange: (e) => { ui.follow = e.target.checked; } }), "Follow the marbles"));
    // the marbles
    s.append(el("small", { class: "bk-ph" }, "Marbles"),
      el("div", { class: "mr-row" }, el("span", {}, "How many"), stepper("mr-count-m", run.marbles.length, 1, 6, (v) => edit((r) => { while (r.marbles.length < v) r.marbles.push({ color: MARBLE_COLORS.find((c) => !r.marbles.some((m) => m.color === c)) || MARBLE_COLORS[0] }); r.marbles.length = v; }, "marbles"))));
    run.marbles.forEach((mb, i) => {
      s.append(el("div", { class: "mr-mb" }, el("span", { class: "mr-dot", style: { background: mb.color } }), el("div", { class: "s3d-colors mr-cols" }, ...MARBLE_COLORS.map((c) => el("button", { class: "s3d-col" + (c === mb.color ? " on" : ""), style: { background: c }, title: MARBLE_NAMES[c], "aria-label": `Marble ${i + 1}: ${MARBLE_NAMES[c]}`, onclick: () => edit((r) => { r.marbles[i].color = c; }, "marble colour") })))));
    });
    // gates
    const gates = ui.lay.items.filter((it) => it.pc.type === "gate");
    if (gates.length && st) s.append(el("small", { class: "bk-ph" }, "Gates"), ...gates.map((it, k) => el("div", { class: "mr-row" }, el("span", {}, "Gate " + (k + 1)), el("button", { class: "btn", id: "mr-gate-" + k, onclick: () => { ui.sim.toggleGate(it.pc.id); animate(); renderSide(); } }, st.gates.get(it.pc.id) ? "Open · close it" : "Closed · open it"))));
    s.append(raceBox());
  }
  function raceBox() {
    const st = ui.sim && ui.sim.state, s = el("div", { id: "mr-race", class: "mr-race" });
    if (st && st.running) {
      const rows = st.marbles.map((m) => ({ m, place: st.order.indexOf(m.i) })).sort((a, b) => (a.place < 0 ? 99 : a.place) - (b.place < 0 ? 99 : b.place));
      const word = { rolling: "rolling…", flying: "flying off!", "fell off": "fell off the track", stopped: "stopped", stuck: "stuck", waiting: "waiting at a gate", finished: "finished" };
      s.append(el("small", { class: "bk-ph" }, st.done ? "Results" : "Race"),
        el("table", { class: "bk-parts", id: "mr-results" }, el("tbody", {}, ...rows.map(({ m, place }) => el("tr", {}, el("td", {}, place >= 0 ? ["🥇", "🥈", "🥉"][place] || String(place + 1) : "–"), el("td", {}, el("span", { class: "mr-dot", style: { background: m.color } }), " " + nameOf(m)), el("td", { class: "n" }, m.finish != null ? m.finish.toFixed(2) + " s" : word[m.status] || m.status))))));
      if (st.done) {
        const lost = st.marbles.filter((m) => m.status === "fell off").length, stuck = st.marbles.filter((m) => m.status === "stopped" || m.status === "stuck").length;
        const tips = [];
        if (lost) tips.push("Marbles fell off where the track ends in the air: finish every branch, or catch them with a Finish.");
        if (stuck) tips.push("Some marbles stopped: make the track before that spot steeper, or the hills lower.");
        if (!lost && !stuck && st.order.length === st.marbles.length) tips.push("Every marble made it. Print it!");
        s.append(...tips.map((t) => el("p", { class: "hint", style: { padding: 0 } }, t)));
      }
    } else s.append(el("p", { class: "hint", style: { padding: 0 } }, "The marbles wait behind the start gate. Press Play to let them go."));
    return s;
  }

  // ------------------------------------------------------------------ printing
  // every part to print, lying the way it prints, with how many
  function printParts() {
    const run = ui.run, lay = ui.lay, bed = bedOf(run), list = [], warn = [];
    let pid = null;
    const add = (name, mesh, color, kind) => {
      const b = meshBox(mesh);
      let m = transformMesh(mesh, new THREE.Matrix4().makeTranslation(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -b.min.z));
      const f = fitsBed(m, bed);
      if (typeof f === "number") m = transformMesh(m, new THREE.Matrix4().makeRotationZ((f * Math.PI) / 180));
      list.push({ name, mesh: m, color, kind, fits: f !== false, n0: 1, pid });
    };
    for (const it of lay.items) {
      const cut = lay.cuts.get(it.pc.id), nm = PIECES[it.pc.type].name;
      pid = it.pc.id;
      it.g.parts.forEach((pt, k) => {
        if (k === 0 && cut && cut.secs) cut.secs.forEach((sc, j) => add(`${nm} (part ${j + 1} of ${cut.secs.length})`, sc.mesh, run.trackColor, "track"));
        else {
          add(pt.kind === "track" ? nm : pt.name, pt.print && pt.print.isMatrix4 ? transformMesh(pt.mesh, pt.print) : pt.mesh, pt.kind === "track" || pt.kind === "tower" ? run.trackColor : pt.kind === "pin" ? "#9aa3ad" : "#e8453c", pt.kind);
          if (k === 0 && cut && cut.cant) warn.push(`${nm} is bigger than the ${bed.name} bed and can't be cut. Pick a bigger printer, or fewer lanes.`);
        }
      });
    }
    pid = null;
    lay.supports.forEach((c) => {
      const secs = supportMeshes(lay.dm, c.seats, bed.h), h = c.plan.top;
      secs.forEach((sc, j) => add(`Pole ${Math.round(h)} mm` + (secs.length > 1 ? ` (part ${j + 1} of ${secs.length})` : ""), sc.mesh, run.poleColor, "pole"));
    });
    for (const sp of lay.signs) {
      pid = sp.sign.piece;
      const sg = signParts(sp.sign), nm = String(sp.sign.text || "").trim().split(/\n/)[0].slice(0, 20);
      add("Sign" + (nm ? ` "${nm}"` : ""), sg.plate, "#fbfbf7", "sign");
      add("Sign stand", sg.base, run.poleColor, "sign");
    }
    for (const dc of lay.decor) {
      pid = dc.d.piece;
      const dp = decorGeo(dc.d);
      add(dc.d.kind === "stand" ? `Grandstand (${dp.seats.length} seats)` : "Winners' podium", dp.mesh, dc.d.kind === "stand" ? run.poleColor : "#e9c349", "decor");
    }
    for (const p of list) if (!p.fits) warn.push(`${p.name} doesn't fit on the ${bed.name} bed.`);
    // the same part more than once: printed (and saved) once, with a count
    const groups = new Map();
    for (const p of list) {
      const key = contentId(packMesh(p.mesh));
      const g = groups.get(key);
      if (g) g.n++; else groups.set(key, { ...p, n: 1, key });
    }
    return { list, groups: [...groups.values()], warn: [...new Set(warn)], bed };
  }
  // shelf-pack parts onto beds side by side
  function packBeds(list, bed) {
    const gap = 5, out = [];
    const order = list.map((p, i) => i).sort((a, b) => { const A = meshBox(list[a].mesh), B = meshBox(list[b].mesh); return (B.max.y - B.min.y) - (A.max.y - A.min.y); });
    let n = 0, x = gap, y = gap, rowH = 0;
    for (const i of order) {
      const b = meshBox(list[i].mesh), w = b.max.x - b.min.x, d = b.max.y - b.min.y;
      if (x + w > bed.w - gap) { x = gap; y += rowH + gap; rowH = 0; }
      if (y + d > bed.d - gap) { n++; x = gap; y = gap; rowH = 0; }
      out[i] = { bed: n, x: n * (bed.w + 30) + x - b.min.x, y: y - b.min.y };
      x += w + gap; rowH = Math.max(rowH, d);
    }
    return { pos: out, beds: n + 1 };
  }
  function sidePrint(s) {
    const run = ui.run, P = printParts(), dm = ui.lay.dm;
    ui.print = P;
    s.append(el("h3", {}, "Print it"));
    // printer
    const brands = new Map();
    for (const [k, p] of Object.entries(PRINTERS)) { if (!brands.has(p.brand)) brands.set(p.brand, []); brands.get(p.brand).push([k, p]); }
    s.append(el("div", { class: "mr-row" }, el("span", {}, "Printer"), el("select", { class: "num", id: "mr-printer", onchange: (e) => edit((r) => { r.printer = e.target.value; }, "printer") }, ...[...brands].map(([b, l]) => el("optgroup", { label: b }, ...l.map(([k, p]) => el("option", { value: k, selected: k === run.printer }, `${p.name} (${p.w}×${p.d})`)))))),
      el("div", { class: "mr-row" }, el("span", { title: "Cut track pieces so none is longer than this (0: as long as the bed allows)" }, "Longest piece"), app.numField({ value: run.maxLen || 0, id: "mr-maxlen", min: 0, max: 1000, step: 10, len: true, onCommit: (v) => edit((r) => { r.maxLen = v >= 40 ? v : 0; }, "longest piece") })),
      el("p", { class: "hint", style: { padding: 0 } }, `Pieces longer than ${run.maxLen ? run.maxLen + " mm" : "the bed"} are cut into parts that sit on a pole where they meet. Poles taller than the printer are cut too, and slot together.`));
    if (P.warn.length) s.append(el("div", { class: "bk-warn", id: "mr-pwarn" }, ...P.warn.slice(0, 5).map((w) => el("div", {}, w))));
    const total = P.list.length, kinds = P.groups.length;
    const vol = P.list.reduce((a, p) => a + Math.abs(volumeOf(p.mesh)) * p.n0, 0);
    const pk = packBeds(P.list, P.bed);
    s.append(el("p", { class: "bk-dim", id: "mr-psum" }, `${total} parts (${kinds} different) · about ${pk.beds} bed${pk.beds > 1 ? "s" : ""} · roughly ${Math.max(1, Math.round((vol / 1000) * 1.24 * 0.3 / 10) * 10)} g of PLA at 15% infill`),
      el("table", { class: "bk-parts", id: "mr-parts" }, el("tbody", {}, ...P.groups.map((g) => el("tr", {}, el("td", {}, el("span", { class: "bk-sw", style: { background: g.color } })), el("td", {}, g.name), el("td", { class: "n" }, "× " + g.n))))),
      el("p", { class: "hint", style: { padding: 0 } }, "Every part prints flat side down with no supports. Gate plates, wheels and flippers print lying flat; push a 3 mm pin (or a piece of 1.75 mm filament) through each paddle wheel. Glue cut poles at the slots if you like. Grandstand seats and the podium are cups for spare marbles."));
    s.append(el("small", { class: "bk-ph" }, "Export"),
      el("div", { class: "mr-row" }, el("button", { class: "btn primary", id: "mr-3mf", title: "One 3MF with every part laid out on print beds", onclick: () => exportFile("3mf") }, "3MF (all parts)"), el("button", { class: "btn", id: "mr-stl", title: "A zip of STL files, one for each different part, named with how many to print", onclick: () => exportFile("stl") }, "STL files (zip)")),
      el("small", { class: "bk-ph" }, "Use the parts in your design"),
      el("button", { class: "btn", id: "mr-add", title: "Bring the run, one piece, or one of each part into Beginner or Advanced", onclick: () => sendDialog() }, "Send to Beginner / Advanced…"),
      el("p", { class: "hint", style: { padding: 0 } }, `Lanes are carved for ${dm.D} mm marbles with 1 mm to spare.`));
  }
  function volumeOf(m) { let v = 0; const V = m.V; for (let t = 0; t < m.I.length; t += 3) { const a = m.I[t] * 3, b = m.I[t + 1] * 3, c = m.I[t + 2] * 3; v += (V[a] * (V[b + 1] * V[c + 2] - V[b + 2] * V[c + 1]) - V[a + 1] * (V[b] * V[c + 2] - V[b + 2] * V[c]) + V[a + 2] * (V[b] * V[c + 1] - V[b + 1] * V[c])) / 6; } return v; }

  // ------------------------------------------------------------------ files
  const num = (x) => { const r = Math.round(x * 1e4) / 1e4; return Object.is(r, -0) ? "0" : String(r); };
  function stlBytes(m, name) {
    const n = m.I.length / 3, dv = new DataView(new ArrayBuffer(84 + n * 50));
    const head = new TextEncoder().encode(("JumpStart 3D " + name).slice(0, 79));
    new Uint8Array(dv.buffer, 0, head.length).set(head);
    dv.setUint32(80, n, true);
    let o = 84; const V = m.V;
    for (let t = 0; t < m.I.length; t += 3) {
      const a = m.I[t] * 3, b = m.I[t + 1] * 3, c = m.I[t + 2] * 3;
      const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
      for (const f of [nx / l, ny / l, nz / l, V[a], V[a + 1], V[a + 2], V[b], V[b + 1], V[b + 2], V[c], V[c + 1], V[c + 2]]) { dv.setFloat32(o, f, true); o += 4; }
      o += 2;
    }
    return new Uint8Array(dv.buffer);
  }
  async function threeMF(objs, title) {
    const esc = (t) => String(t).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);
    const cols = [...new Set(objs.map((o) => o.color))];
    const out = ['<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">', ' <metadata name="Application">JumpStart 3D</metadata>', ' <metadata name="Title">' + esc(title) + "</metadata>", ' <resources>\n  <basematerials id="1">'];
    cols.forEach((c) => out.push('   <base name="' + esc(c) + '" displaycolor="' + c.toUpperCase() + 'FF"/>'));
    out.push("  </basematerials>");
    objs.forEach((o, k) => {
      out.push('  <object id="' + (k + 2) + '" type="model" name="' + esc(o.name) + '" pid="1" pindex="' + cols.indexOf(o.color) + '">\n   <mesh>\n    <vertices>');
      const V = o.mesh.V, I = o.mesh.I, parts = [];
      for (let i = 0; i < V.length; i += 3) parts.push('     <vertex x="' + num(V[i]) + '" y="' + num(V[i + 1]) + '" z="' + num(V[i + 2]) + '"/>');
      out.push(parts.join("\n"), "    </vertices>\n    <triangles>");
      const tr = [];
      for (let t = 0; t < I.length; t += 3) tr.push('     <triangle v1="' + I[t] + '" v2="' + I[t + 1] + '" v3="' + I[t + 2] + '"/>');
      out.push(tr.join("\n"), "    </triangles>\n   </mesh>\n  </object>");
    });
    out.push(" </resources>\n <build>");
    objs.forEach((o, k) => out.push('  <item objectid="' + (k + 2) + '"/>'));
    out.push(" </build>\n</model>\n");
    const enc = new TextEncoder();
    const z = makeZip([
      { name: "[Content_Types].xml", data: enc.encode('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>') },
      { name: "_rels/.rels", data: enc.encode('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>') },
      { name: "3D/3dmodel.model", data: enc.encode(out.join("\n")) },
    ]);
    return new Uint8Array(await z.arrayBuffer());
  }
  const runName = () => ((store.doc.name && store.doc.name !== "Untitled" ? store.doc.name + " " : "") + "marble run").replace(/[\\/:*?"<>|]+/g, "").trim();
  async function exportFile(fmt) {
    const P = ui.print || printParts();
    if (!P.list.length) { app.toast("There's nothing to print yet: add some pieces.", "err"); return; }
    const name = runName();
    let bytes, file;
    if (fmt === "3mf") {
      const pk = packBeds(P.list, P.bed);
      const objs = P.list.map((p, i) => ({ name: p.name + (pk.beds > 1 ? ` · bed ${pk.pos[i].bed + 1}` : ""), color: p.color, mesh: transformMesh(p.mesh, new THREE.Matrix4().makeTranslation(pk.pos[i].x, pk.pos[i].y, 0)) }));
      bytes = await threeMF(objs, name); file = name + ".3mf";
    } else {
      const used = new Set(), files = [];
      for (const g of P.groups) {
        let base = `${g.name} x${g.n}`.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim(), nm = base, k = 2;
        while (used.has(nm)) nm = base + " " + k++;
        used.add(nm);
        files.push({ name: nm + ".stl", data: stlBytes(g.mesh, g.name) });
      }
      const z = makeZip(files);
      bytes = new Uint8Array(await z.arrayBuffer()); file = name + " STL.zip";
    }
    ui.lastExport = { fmt, size: bytes.length, parts: P.list.length };
    if (app.projects && app.projects.saveModel) await app.projects.saveModel(file, bytes);
    app.onExport && app.onExport(fmt);
  }
  // the run's parts as mesh bodies, in a folder: standing (built) or laid out on beds
  // where the parts go: the whole run, the picked piece, or one of each kind of part;
  // standing as built or laid out for printing; then Beginner or Advanced
  function sendDialog(what) {
    const old = ui.root.querySelector(".s3d-modal-back"); if (old) old.remove();
    const st = { what: what || (ui.sel ? ui.sendWhat || "run" : "run"), out: ui.out || "built", mode: app.mode === "beginner" || app.mode === "advanced" ? app.mode : "advanced" };
    const back = el("div", { class: "s3d-modal-back", id: "mr-senddlg" });
    const draw = () => {
      back.innerHTML = "";
      const picked = ui.sel && ui.lay.byId.get(ui.sel);
      const opt = (k, v, label, sub, dis) => el("div", { class: "s3d-base-opt" + (st[k] === v ? " on" : ""), "data-v": v, role: "button", tabindex: 0, "aria-disabled": dis ? "true" : null, style: dis ? { opacity: 0.45, pointerEvents: "none" } : null, onclick: () => { st[k] = v; if (k === "what" && v === "kinds") st.out = "print"; draw(); } }, el("b", {}, label), sub ? el("span", { class: "hint", style: { padding: 0 } }, " " + sub) : "");
      back.append(el("div", { class: "s3d-modal" },
        el("h3", {}, "Send to the design"),
        el("small", {}, "What"),
        el("div", { class: "s3d-bases", id: "mr-send-what" },
          opt("what", "run", "The whole run", "every piece, pole and sign"),
          opt("what", "piece", picked ? "Just the " + PIECES[picked.pc.type].name : "Just the picked piece", picked ? ((ui.run.signs || []).some((g) => g.piece === picked.pc.id) ? "with its signs" : "on its own") : "(pick a piece first)", !picked),
          opt("what", "kinds", "One of each part", "for printing or changing one")),
        el("small", {}, "How"),
        el("div", { class: "s3d-bases", id: "mr-send-out" },
          opt("out", "built", "Standing, as built", "where it is in the run"),
          opt("out", "print", "Laid out for printing", "flat on print beds, beside the design")),
        el("small", {}, "Open in"),
        el("div", { class: "s3d-bases", id: "mr-send-mode" },
          opt("mode", "beginner", "Beginner", "drag, resize, colour and group the parts"),
          opt("mode", "advanced", "Advanced", "in a folder in the Browser, to cut, join and fillet")),
        el("p", { class: "hint", style: { padding: 0 } }, "The parts become shapes in your design. Your marble run stays here too, so you can come back and change it."),
        el("div", { class: "s3d-modal-btns" }, el("button", { class: "btn", onclick: () => back.remove() }, "Cancel"), el("button", { class: "btn primary", id: "mr-send-go", onclick: () => { back.remove(); ui.out = st.out; addToDesign(st); } }, "Send"))));
    };
    if (st.what === "piece" && !ui.sel) st.what = "run";
    draw();
    ui.root.append(back);
  }
  function addToDesign(opts = {}) {
    const run = ui.run, lay = ui.lay, out = opts.what === "kinds" ? "print" : opts.out || ui.out || "built", only = opts.what === "piece" ? ui.sel : null;
    const items = [];
    const owned = (c) => !only || c.seats.some((q) => q.owner === only);
    if (out === "print") {
      const P = printParts();
      let list = only ? P.list.filter((p) => p.pid === only) : P.list;
      if (opts.what === "kinds") list = P.groups.map((g) => ({ ...g, name: g.n > 1 ? `${g.name} (print ${g.n})` : g.name }));
      const pk = packBeds(list, P.bed);
      const box = runBox(), ox = (box.isEmpty() ? 0 : box.max.x) + 60, oy = box.isEmpty() ? 0 : box.min.y;
      list.forEach((p, i) => items.push({ name: p.name, color: p.color, mesh: transformMesh(p.mesh, new THREE.Matrix4().makeTranslation(ox + pk.pos[i].x, oy + pk.pos[i].y, 0)) }));
    } else {
      for (const it of lay.items) if (!only || it.pc.id === only) for (const pt of it.g.parts) {
        const M = it.M.clone(); if (pt.place) M.multiply(pt.place);
        items.push({ name: pt.kind === "track" ? PIECES[it.pc.type].name : pt.name, color: pt.kind === "track" || pt.kind === "tower" ? run.trackColor : pt.kind === "pin" ? "#9aa3ad" : "#e8453c", mesh: transformMesh(pt.mesh, M) });
      }
      for (const dc of lay.decor) if (!only || dc.d.piece === only) {
        const dp = decorGeo(dc.d);
        items.push({ name: dc.d.kind === "stand" ? "Grandstand" : "Winners' podium", color: dc.d.kind === "stand" ? run.poleColor : "#e9c349", mesh: transformMesh(dp.mesh, dc.M) });
      }
      for (const sp of lay.signs) if (!only || sp.sign.piece === only) {
        const sg = signParts(sp.sign);
        items.push({ name: "Sign", color: "#fbfbf7", mesh: transformMesh(sg.plate, sp.plate) }, { name: "Sign stand", color: run.poleColor, mesh: transformMesh(sg.base, sp.base) });
      }
      const bedH = bedOf(run).h;
      for (const c of lay.supports) if (owned(c) && !only) {
        const secs = supportMeshes(lay.dm, c.seats, bedH);
        const M = new THREE.Matrix4().makeRotationZ(c.h).setPosition(c.p.x, c.p.y, 0);
        items.push({ name: `Pole ${Math.round(c.plan.top)} mm`, color: run.poleColor, mesh: joinMeshes(secs.map((s) => transformMesh(s.mesh, M.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, s.z0))))) });
      }
    }
    if (!items.length) { app.toast("There's nothing to add yet.", "err"); return; }
    const nt = items.reduce((a, m) => a + m.mesh.I.length / 3, 0);
    if (nt > MAX_TRIS_ADD && !confirm(`This run has ${Math.round(nt / 1000)}k triangles, so it will make the design slow and take a while to appear. Add it anyway? (Export 3MF or STL is quicker for printing.)`)) return;
    const ids = [], fid = uid("fd");
    store.update((doc) => {
      doc.assets = doc.assets || {};
      doc.folders = doc.folders || [];
      const base = only ? PIECES[lay.byId.get(only).pc.type].name : opts.what === "kinds" ? "Marble run parts" : "Marble run";
      const names = new Set(doc.folders.map((f) => f.name)); let fname = base, n = 2; while (names.has(fname)) fname = base + " " + n++;
      doc.folders.push({ id: fid, name: fname, open: false });
      doc.marbleRun = clone(run);
      for (const m of items) {
        const bytes = packMesh({ V: m.mesh.V, I: m.mesh.I }), id = contentId(bytes);
        if (!doc.assets[id]) doc.assets[id] = { kind: "mesh", name: m.name, data: toB64(bytes) };
        const b = { id: uid("b"), name: nextName(doc, m.name), seq: nextSeq(doc), color: m.color, hole: false, hidden: false, m: IDENTITY.slice(), node: { t: "mesh", asset: id, keepPos: true, mods: [] }, folder: fid, marble: true }; // jumpstart-3d: marks them as from the marble run (the lesson's Send check)
        doc.bodies.push(b); ids.push(b.id);
      }
    }, "Marble run: add to design");
    close();
    if (opts.mode && app.mode !== opts.mode && app.switchMode) app.switchMode(opts.mode);
    setTimeout(() => { try { app.select && app.select(ids); } catch (e) {} }, 300);
    app.toast(`Added ${ids.length} part${ids.length === 1 ? "" : "s"} from the marble run${opts.mode === "advanced" ? " (in a folder in the Browser)" : ""}. They take a few moments to appear.`);
    if (app.vp && app.scene.allBox) setTimeout(() => { const bx = app.scene.allBox(); if (!bx.isEmpty()) app.vp.fit(bx); }, 2500);
  }

  function close() {
    if (!ui) return;
    cancelAnimationFrame(ui.raf);
    removeEventListener("keydown", ui.onKey, true);
    ui.ro.disconnect();
    ui.unsub && ui.unsub();
    clearGroup(ui.world); clearGroup(ui.marks); clearGroup(ui.marblesG);
    ui.renderer.dispose();
    ui.root.remove();
    document.body.classList.remove("s3d-on");
    ui = null;
  }
  // tutorials: start the next open with an empty run (or the example)
  function prepare(kind) { store.doc.marbleRun = starterRun(kind); }
  return { open, close, prepare, get active() { return !!ui; }, _ui: () => ui, _play: () => play(), _setMode: (m) => setMode(m), _add: (t) => addPiece(t), _print: () => printParts(), _export: (f) => exportFile(f), _lib: { PIECES, pieceGeom, isWatertight, meshVolume, supportMeshes, dims, layout, createSim } };
}
