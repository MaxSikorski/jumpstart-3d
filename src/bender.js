// Bender: bend a shape like sheet metal (Fold), roll it into a curve or a ring (Curve), or vacuum
// form a sheet over shapes (Autoform). In Advanced mode it is under Modify > Advanced Modify, in
// Beginner mode it is a button on the toolbar.
//  - Fold: click the shape where the bend line goes, then drag the orange handle to bend it freely
//    (Shift: 15° steps) or type the angle (or pick 15° ... 180°). Up, down, left or right; the
//    inner radius rounds the bend like a real brake. Fold and Curve are steps on the shape (in the
//    timeline in Advanced mode): the shape can still be resized, and the bend edited or deleted.
//  - Curve: the whole length bent into an arc of the angle (360°: a ring), or to a radius.
//  - Autoform: the selected shapes are the mold; a sheet of the thickness is pulled down over them
//    (a gap keeps it off the mold so it fits back over it) with a flat flange round the edge.
import * as THREE from "three";
import { el, uid } from "./util.js";
import { store, findBody, nextSeq, IDENTITY, resolveNode } from "./store.js"; // jumpstart-3d: resolveNode, for the full-detail check
import { fullMeshAssets } from "./fullmesh.js"; // jumpstart-3d: full-detail meshes
import { bendSetup, bendMesh, bendPoint } from "./bendmath.js";
import { autoformMesh } from "./autoform.js";
import { packMesh, toB64, contentId, simplify } from "./meshimport.js";
import { nextName } from "./ops.js";

const KEY = "jumpstart3d.bender";
// jumpstart-3d: Fold and Curve are B-rep steps: on a full-detail mesh the kernel fails the whole body (kernel.js evalNodeIn, same words), so the
// jumpstart-3d: Bender refuses such a body up front. Autoform only reads the shown triangles, so a full-detail mold is fine.
export const FULL_DETAIL_BEND = "Full-detail mesh requires a CAD copy for this tool."; // jumpstart-3d
export function bendBlocked(doc, id) { // jumpstart-3d
  const b = id && findBody(doc, id); // jumpstart-3d
  if (!b) return false; // jumpstart-3d
  try { return fullMeshAssets(resolveNode(b.node, doc)).size > 0; } catch (e) { return false; } // jumpstart-3d: a node that cannot be resolved fails in the kernel as before
} // jumpstart-3d
const FOLD_PRESETS = [15, 30, 45, 60, 90, 120, 135, 180];
const CURVE_PRESETS = [45, 90, 180, 270, 360];
const DIRS = [["up", "⤴ Up", "Bend up (toward the top)"], ["down", "⤵ Down", "Bend down (toward the bottom)"], ["left", "↶ Left", "Bend sideways, flat on the table (like curved text)"], ["right", "↷ Right", "Bend sideways the other way"]];

export function initBender(app, X) {
  const { vp, openCmd, closeCmd, commit, schedulePreview, baseOf, pickBaseFace, row, seg, pickbox, deleteFeature } = X;
  const G = new THREE.Group();
  G.renderOrder = 14;
  vp.overlay.add(G);
  // the see-through previews are lit (the overlay has no lights of its own; its handles don't use any)
  { const L = new THREE.Group(); L.add(new THREE.HemisphereLight(0xffffff, 0x8a94a6, 1.6)); const d = new THREE.DirectionalLight(0xffffff, 1.4); d.position.set(0.4, -0.6, 1); L.add(d); vp.overlay.add(L); }
  const clearG = () => { for (const c of [...G.children]) { G.remove(c); c.geometry && c.geometry.dispose(); c.material && c.material.dispose && c.material.dispose(); } vp.request(); };

  // a shape's own size along its three axes (from what is shown), and its thin and long ways
  function axesOf(data) {
    const V = data.vertices, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < V.length; i += 3) for (let k = 0; k < 3; k++) { if (V[i + k] < lo[k]) lo[k] = V[i + k]; if (V[i + k] > hi[k]) hi[k] = V[i + k]; }
    const ext = [0, 1, 2].map((k) => hi[k] - lo[k]);
    // thin: the smallest size (a sheet's thickness); flat shapes lying on the table bend up
    const order = [0, 1, 2].sort((a, b) => ext[a] - ext[b]);
    let thin = order[0];
    if (ext[2] <= ext[order[0]] * 1.6) thin = 2;
    const planar = [0, 1, 2].filter((k) => k !== thin).sort((a, b) => ext[b] - ext[a]);
    return { lo, hi, ext, thin, long: planar[0], short: planar[1] };
  }

  function benderCmd(editing = null, mode0 = null) {
    let pref = { mode: "fold", dir: "up", angle: 90, r: 1, curve: 180, t: 1, gap: 0.3, margin: 5 };
    try { pref = { ...pref, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch (e) {}
    const st = {
      mode: mode0 || pref.mode, body: null, dir: pref.dir, across: false, angle: pref.angle, r: pref.r, f: 0.5, side: 1,
      curve: pref.curve, curveBy: "angle", radius: 20,
      molds: [], t: pref.t, gap: pref.gap, margin: pref.margin, keepMold: true,
    };
    let fixed = null; // editing: the stored directions
    if (editing) {
      const b = findBody(store.doc, editing.body), m = b && (b.node.mods || []).find((x) => x.id === editing.mod);
      if (!m) return;
      st.body = b.id; st.mode = m.kind === "curve" ? "curve" : "fold";
      fixed = { u: m.u, n: m.n, sgn: m.sgn };
      Object.assign(st, { angle: m.kind === "curve" ? pref.angle : m.angle, curve: m.kind === "curve" ? m.angle : pref.curve, r: m.r ?? st.r, f: m.f ?? 0.5, side: m.side || 1 });
      st.dir = m.dirName || st.dir;
    } else {
      const sel = app.selected().filter((b) => !b.hole && !b.locked);
      if (st.mode === "autoform") st.molds = sel.map((b) => b.id);
      else if (sel.length) { const ok = sel.find((b) => !bendBlocked(store.doc, b.id)); if (ok) st.body = ok.id; else app.toast(FULL_DETAIL_BEND, "err"); } // jumpstart-3d: never a full-detail body
      if (st.mode !== "autoform" && sel.length > 1) st.molds = sel.map((b) => b.id);
    }
    let drag = null, hoverHandle = false, ghost = null;
    const isAuto = () => st.mode === "autoform";

    // the bend's directions on this shape
    function frame() {
      if (!st.body) return null;
      const base = baseOf(st.body);
      if (!base) return null;
      const ax = axesOf(base.data);
      let u, n, sgn;
      if (fixed) ({ u, n, sgn } = fixed);
      else {
        u = st.across ? ax.short : ax.long;
        const side3 = [0, 1, 2].find((k) => k !== u && k !== ax.thin);
        n = st.dir === "left" || st.dir === "right" ? side3 : ax.thin;
        sgn = st.dir === "down" || st.dir === "right" ? -1 : 1;
      }
      return { base, ax, u, n, sgn };
    }
    function params(F) {
      F = F || frame();
      if (!F) return null;
      if (st.mode === "curve") {
        let angle = st.curve;
        if (st.curveBy === "radius" && !fixed) { const L = F.ax.ext[F.u]; angle = Math.min(360, (L / Math.max(0.5, st.radius + F.ax.ext[F.n] / 2)) * (180 / Math.PI)); }
        return { kind: "curve", u: F.u, n: F.n, sgn: F.sgn, angle: +angle.toFixed(3), dirName: st.dir };
      }
      return { kind: "fold", u: F.u, n: F.n, sgn: F.sgn, angle: +(+st.angle).toFixed(3), r: Math.max(0, +st.r), f: +st.f.toFixed(5), side: st.side, dirName: st.dir };
    }

    // ------------------------------------------------------------ what is drawn in the view
    function draw() {
      clearG();
      if (isAuto()) { drawAuto(); return; }
      const F = frame();
      if (!F || fixed) { vp.request(); return; }
      const P = params(F), S = bendSetup(F.base.data.vertices, P), M = F.base.m;
      const w = [0, 1, 2].find((k) => k !== S.u && k !== S.n);
      const pt = (uu, nn, ww) => { const p = [0, 0, 0]; p[S.u] = uu; p[S.n] = nn; p[w] = ww; return new THREE.Vector3(...p).applyMatrix4(M); };
      const line = (pts, color, opacity = 1) => {
        const g = new THREE.BufferGeometry().setFromPoints(pts);
        const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity }));
        l.renderOrder = 15; G.add(l);
      };
      const w0 = F.ax.lo[w] - 1, w1 = F.ax.hi[w] + 1;
      if (S.kind === "fold") {
        // the bend line on the top and the bottom, and where the bend ends
        for (const nn of [S.n0, S.n1]) line([pt(S.pos, nn, w0), pt(S.pos, nn, w1)], 0xff7a1a);
        line([pt(S.pos, S.n0, w0), pt(S.pos, S.n1, w0), pt(S.pos, S.n1, w1), pt(S.pos, S.n0, w1), pt(S.pos, S.n0, w0)], 0xff7a1a, 0.6);
      }
      // the bent shape, see-through, while the handle is dragged (the real one follows)
      if (drag || ghost) {
        const o = bendMesh(F.base.data.vertices, F.base.data.triangles, P);
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(o.V, 3));
        g.setIndex(new THREE.BufferAttribute(o.I, 1));
        g.computeVertexNormals();
        const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
        m.matrixAutoUpdate = false; m.matrix.copy(M); m.renderOrder = 14;
        G.add(m);
      }
      // the handle: the moving end of the bent shape
      const h = handlePoint(F, S);
      const s = vp.pixelSize(h) * (hoverHandle || drag ? 11 : 9);
      const ring = new THREE.Mesh(new THREE.SphereGeometry(s * 1.4, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false, transparent: true, opacity: 0.9 }));
      ring.position.copy(h); ring.renderOrder = 15; G.add(ring);
      const hm = new THREE.Mesh(new THREE.SphereGeometry(s, 20, 14), new THREE.MeshBasicMaterial({ color: hoverHandle || drag ? 0xffb020 : 0xff6a00, depthTest: false, depthWrite: false, transparent: true, opacity: 1 }));
      hm.position.copy(h); hm.renderOrder = 16; G.add(hm);
      vp.request();
    }
    function handlePoint(F, S) {
      const w = [0, 1, 2].find((k) => k !== S.u && k !== S.n);
      const p = [0, 0, 0];
      p[S.u] = S.kind === "fold" ? (S.side > 0 ? S.u1 : S.u0) : S.u1;
      p[S.n] = (S.n0 + S.n1) / 2; p[w] = (F.ax.lo[w] + F.ax.hi[w]) / 2;
      const o = bendPoint(S, p, [0, 0, 0]);
      return new THREE.Vector3(...o).applyMatrix4(F.base.m);
    }
    // the angle from where the pointer is: in the plane square to the bend line, through the bend
    function angleAt(e, F) {
      const P = params(F), S = bendSetup(F.base.data.vertices, P), M = F.base.m;
      const w = [0, 1, 2].find((k) => k !== S.u && k !== S.n);
      const wn = new THREE.Vector3(...[0, 1, 2].map((k) => (k === w ? 1 : 0))).transformDirection(M);
      const pivotL = [0, 0, 0];
      pivotL[S.u] = S.kind === "fold" ? S.pos : S.mid; pivotL[S.n] = (S.n0 + S.n1) / 2; pivotL[w] = (F.ax.lo[w] + F.ax.hi[w]) / 2;
      const pivot = new THREE.Vector3(...pivotL).applyMatrix4(M);
      const hit = vp.rayPlane(e, new THREE.Plane().setFromNormalAndCoplanarPoint(wn, pivot));
      if (!hit) return null;
      const L = hit.applyMatrix4(M.clone().invert()).toArray();
      const du = (L[S.u] - pivotL[S.u]) * (S.kind === "fold" ? S.side : 1), dn = L[S.n] - pivotL[S.n];
      let a = (Math.atan2(dn, du) * 180) / Math.PI;
      if (S.kind === "curve") a *= 2;
      return a; // + toward +n
    }

    // ------------------------------------------------------------ Autoform
    let autoCache = null;
    function moldMeshes() {
      const out = [];
      for (const id of st.molds) {
        const base = baseOf(id);
        if (!base) continue;
        const V = new Float32Array(base.data.vertices.length), v = new THREE.Vector3();
        for (let i = 0; i < V.length; i += 3) { v.set(base.data.vertices[i], base.data.vertices[i + 1], base.data.vertices[i + 2]).applyMatrix4(base.m); V[i] = v.x; V[i + 1] = v.y; V[i + 2] = v.z; }
        out.push({ V, I: base.data.triangles });
      }
      return out;
    }
    function autoResult(fine) {
      const key = JSON.stringify([st.molds, st.t, st.gap, st.margin, fine, store.doc.bodies.filter((b) => st.molds.includes(b.id)).map((b) => b.m)]);
      if (autoCache && autoCache.key === key) return autoCache.r;
      const ms = moldMeshes();
      const r = ms.length ? autoformMesh(ms, { t: st.t, gap: st.gap, margin: st.margin, cells: fine ? 220 : 110 }) : null;
      autoCache = { key, r };
      return r;
    }
    function drawAuto() {
      if (!st.molds.length) { vp.request(); return; }
      const r = autoResult(false);
      if (!r) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(r.V, 3));
      g.setIndex(new THREE.BufferAttribute(r.I, 1));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0x7cc4f5, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
      m.renderOrder = 14; G.add(m);
      vp.request();
    }
    function makeAutoform() {
      const r = autoResult(true);
      if (!r) { app.toast("Pick the shapes to form the sheet over first.", "err"); return; }
      const sm = simplify({ V: r.V, I: r.I }, 9000).mesh;
      const ids = [];
      store.update((doc) => {
        doc.assets = doc.assets || {};
        const bytes = packMesh({ V: sm.V, I: sm.I }), id = contentId(bytes);
        if (!doc.assets[id]) doc.assets[id] = { kind: "mesh", name: "Formed sheet", data: toB64(bytes) };
        const b = { id: uid("b"), name: nextName(doc, "Formed sheet"), seq: nextSeq(doc), color: "#7cc4f5", hole: false, hidden: false, m: IDENTITY.slice(), node: { t: "mesh", asset: id, keepPos: true, mods: [] }, autoform: { t: st.t, gap: st.gap, margin: st.margin } };
        doc.bodies.push(b); ids.push(b.id);
        if (!st.keepMold) doc.bodies = doc.bodies.filter((x) => !st.molds.includes(x.id));
        else for (const id2 of st.molds) { const x = findBody(doc, id2); if (x) x.hidden = true; }
      }, "Autoform");
      savePref();
      closeCmd(true);
      app.select(ids);
      app.toast(st.keepMold ? "Formed! The mold is hidden: show it again with the eye in the list (or Ctrl+Z to undo)." : "Formed!");
    }

    function savePref() { try { localStorage.setItem(KEY, JSON.stringify({ mode: st.mode, dir: st.dir, angle: st.angle, r: st.r, curve: st.curve, t: st.t, gap: st.gap, margin: st.margin })); } catch (e) {} }

    let angleIn = null, slider = null;
    const def = {
      keepSelection: true,
      title: editing ? "Edit bend" : "Bender",
      valid: () => (isAuto() ? st.molds.length > 0 : !!st.body && (st.mode === "curve" ? st.curve > 0 : st.angle > 0)),
      canOk: () => def.valid(),
      okLabel: editing ? "OK" : undefined,
      apply(doc) {
        if (isAuto()) return;
        const b = findBody(doc, st.body);
        if (!b) return;
        if (!editing && bendBlocked(doc, b.id)) throw new Error(FULL_DETAIL_BEND); // jumpstart-3d: a last guard (commit shows it as a message)
        const P = params();
        if (!P) return;
        b.node.mods = b.node.mods || [];
        if (editing) { const m = b.node.mods.find((x) => x.id === editing.mod); if (m) Object.assign(m, P, { u: fixed.u, n: fixed.n, sgn: fixed.sgn }); return; }
        b.node.mods.push({ id: uid("f"), seq: nextSeq(doc), t: "bend", ...P });
      },
      ok() {
        if (isAuto()) { makeAutoform(); return; }
        savePref();
        commit(def, st.mode === "curve" ? `Curve ${Math.round(params().angle)}°` : `Bend ${Math.round(st.angle)}°`);
      },
      onDelete: editing ? () => deleteFeature(editing) : null,
      build(body) {
        if (!editing) body.append(row("Tool", seg([["fold", "Fold"], ["curve", "Curve"], ["autoform", "Autoform"]], st.mode, (v) => { st.mode = v; if (v === "autoform" && !st.molds.length && st.body) st.molds = [st.body]; if (v !== "autoform" && !st.body && st.molds.length) st.body = st.molds.find((id) => !bendBlocked(store.doc, id)) || null; refresh(); }, "bd-mode"), "bd-mode")); // jumpstart-3d: Fold/Curve never take a full-detail mold
        if (isAuto()) return buildAuto(body);
        const b = st.body && findBody(store.doc, st.body);
        body.append(pickbox(!b, b ? el("span", {}, el("b", {}, b.name)) : "Click the shape to bend", null));
        if (!b) { body.append(el("div", { class: "hint", style: { padding: 0 } }, "Flat shapes bend best, like a strip of metal or plastic: a box 2 to 4 mm thick, text, a star…")); return; }
        if (!fixed) {
          body.append(row("Bend", el("div", { class: "seg", id: "bd-dir" }, ...DIRS.map(([v, l, tt]) => el("button", { "aria-pressed": String(st.dir === v), title: tt, onclick: () => { st.dir = v; refresh(); } }, l)))));
          body.append(row("Across", seg([[false, "the length"], [true, "the width"]], st.across, (v) => { st.across = v; refresh(); }, "bd-across")));
        }
        if (st.mode === "fold") {
          angleIn = app.numField({ value: st.angle, id: "bd-angle", min: 0, max: 180, step: 5, angle: true, onCommit: (v) => { st.angle = v; refresh(false); } });
          body.append(row("Angle °", angleIn, "bd-angle"));
          slider = el("input", { type: "range", min: 0, max: 180, step: 1, value: st.angle, id: "bd-slider", style: { width: "100%" }, oninput: (e) => { st.angle = +e.target.value; angleIn.setValue(st.angle); if (!ghost) store.setPreview(null); ghost = true; draw(); }, onchange: () => { ghost = false; refresh(false); } });
          body.append(slider);
          body.append(el("div", { class: "seg", id: "bd-presets", style: { flexWrap: "wrap" } }, ...FOLD_PRESETS.map((a) => el("button", { "aria-pressed": String(Math.abs(st.angle - a) < 1e-6), onclick: () => { st.angle = a; refresh(); } }, a + "°"))));
          const r3 = el("div", { class: "row3" });
          r3.append(el("label", {}, "Inner radius", app.numField({ value: st.r, id: "bd-r", min: 0, step: 0.5, onCommit: (v) => { st.r = v; refresh(false); } })));
          if (!fixed) {
            const F = frame(), L = F ? F.ax.ext[F.u] : 0;
            r3.append(el("label", {}, "Bend line at", app.numField({ value: +(st.f * L).toFixed(2), id: "bd-pos", min: 0, max: L, step: 1, onCommit: (v) => { st.f = L > 0 ? v / L : 0.5; refresh(false); } })));
          }
          r3.append(el("label", {}, "Moving end", el("button", { class: "btn", id: "bd-side", title: "Swap which end of the shape moves", onclick: () => { st.side = -st.side; refresh(); } }, "⇄ Swap")));
          body.append(r3);
          body.append(el("div", { class: "hint", style: { padding: 0 } }, fixed ? "Change the angle or radius, or Delete the bend." : "Click the shape where the bend line goes. Drag the orange ball to bend it by hand (hold Shift for 15° steps), or type an exact angle."));
        } else {
          body.append(row("Curve by", seg([["angle", "Angle"], ["radius", "Radius"]], st.curveBy, (v) => { st.curveBy = v; refresh(); }, "bd-curveby")));
          if (st.curveBy === "angle" || fixed) {
            angleIn = app.numField({ value: st.curve, id: "bd-curve", min: 0, max: 360, step: 15, angle: true, onCommit: (v) => { st.curve = v; refresh(false); } });
            body.append(row("Angle °", angleIn, "bd-curve"));
            slider = el("input", { type: "range", min: 0, max: 360, step: 1, value: st.curve, id: "bd-slider", style: { width: "100%" }, oninput: (e) => { st.curve = +e.target.value; angleIn.setValue(st.curve); if (!ghost) store.setPreview(null); ghost = true; draw(); }, onchange: () => { ghost = false; refresh(false); } });
            body.append(slider);
            body.append(el("div", { class: "seg", id: "bd-presets" }, ...CURVE_PRESETS.map((a) => el("button", { "aria-pressed": String(Math.abs(st.curve - a) < 1e-6), onclick: () => { st.curve = a; refresh(); } }, a === 360 ? "360° ring" : a + "°"))));
          } else body.append(row("Inner radius", app.numField({ value: st.radius, id: "bd-radius", min: 0.5, step: 1, onCommit: (v) => { st.radius = v; refresh(false); } }), "bd-radius"));
          body.append(el("div", { class: "hint", style: { padding: 0 } }, "The whole length curves round evenly; 360° closes it into a ring (a bracelet, a napkin ring). Left or Right curves it flat on the table, like text round an arc."));
        }
      },
      start() { refresh(); },
      cleanup() { clearG(); },
      handler: {
        hover(e) {
          if (isAuto()) { const f = pickBaseFace(e, (b) => !b.hole && !b.locked); vp.canvas.style.cursor = f ? "pointer" : "default"; return; }
          const F = !fixed && frame();
          let near = false;
          if (F) { const S = bendSetup(F.base.data.vertices, params(F)); const p = vp.project(handlePoint(F, S)), [mx, my] = vp.local(e); near = Math.hypot(p[0] - mx, p[1] - my) < vp.tol(16); }
          if (near !== hoverHandle) { hoverHandle = near; draw(); }
          if (near) { vp.canvas.style.cursor = "grab"; return; }
          const f = pickBaseFace(e, (b) => !b.hole && !b.locked && (!editing || b.id === st.body));
          vp.canvas.style.cursor = f ? "crosshair" : "default";
        },
        down(e) {
          if (isAuto()) {
            const f = pickBaseFace(e, (b) => !b.hole && !b.locked);
            if (!f) return false;
            const i = st.molds.indexOf(f.body);
            if (i >= 0) st.molds.splice(i, 1); else st.molds.push(f.body);
            refresh();
            return true;
          }
          if (hoverHandle && !fixed) { drag = { shift: e.shiftKey }; vp.canvas.style.cursor = "grabbing"; store.setPreview(null); draw(); return true; }
          const f = pickBaseFace(e, (b) => !b.hole && !b.locked && (!editing || b.id === st.body));
          if (!f) return false;
          if (f.body !== st.body) { if (editing) return true; if (bendBlocked(store.doc, f.body)) { app.toast(FULL_DETAIL_BEND, "err"); return true; } st.body = f.body; st.f = 0.5; } // jumpstart-3d: a full-detail body is refused with the kernel's words
          else if (st.mode === "fold" && !fixed) {
            const F = frame(), L = F.base.m.clone().invert(), q = f.point.clone().applyMatrix4(L).toArray();
            const len = F.ax.ext[F.u];
            st.f = len > 0 ? Math.max(0, Math.min(1, (q[F.u] - F.ax.lo[F.u]) / len)) : 0.5;
          }
          refresh();
          return true;
        },
        move(e) {
          if (!drag) return;
          const F = frame();
          if (!F) return;
          let a = angleAt(e, F);
          if (a == null) return;
          // past straight the other way: bend the other way (a is measured toward +n)
          const flat = a * F.sgn < 0;
          a = Math.abs(a);
          const step = e.shiftKey ? 15 : 1;
          if (st.mode === "fold") { a = Math.min(180, Math.round(a / step) * step); }
          else a = Math.min(360, Math.round(a / step) * step);
          const wantDir = flat ? (st.dir === "up" ? "down" : st.dir === "down" ? "up" : st.dir === "left" ? "right" : "left") : st.dir;
          if (flat && a > 2) st.dir = wantDir;
          if (st.mode === "fold") st.angle = a; else st.curve = a;
          if (angleIn) angleIn.setValue(a);
          if (slider) slider.value = a;
          draw();
        },
        up() {
          if (!drag) return;
          drag = null;
          vp.canvas.style.cursor = "grab";
          refresh();
        },
      },
    };
    function buildAuto(body) {
      const n = st.molds.length;
      body.append(pickbox(!n, n ? el("span", {}, el("b", {}, n === 1 ? findBody(store.doc, st.molds[0])?.name || "1 shape" : `${n} shapes`), " · the mold") : "Click the shapes to form the sheet over", n ? () => { st.molds = []; refresh(); } : null));
      const r3 = el("div", { class: "row3" });
      r3.append(el("label", {}, "Sheet", app.numField({ value: st.t, id: "af-t", min: 0.2, max: 10, step: 0.2, onCommit: (v) => { st.t = v; refresh(false); } })));
      r3.append(el("label", {}, "Gap", app.numField({ value: st.gap, id: "af-gap", min: 0, max: 10, step: 0.1, onCommit: (v) => { st.gap = v; refresh(false); } })));
      r3.append(el("label", {}, "Flange", app.numField({ value: st.margin, id: "af-margin", min: 0, max: 50, step: 1, onCommit: (v) => { st.margin = v; refresh(false); } })));
      body.append(r3);
      body.append(el("label", { class: "check" }, el("input", { type: "checkbox", id: "af-keep", checked: st.keepMold, onchange: (e) => { st.keepMold = e.target.checked; } }), "Keep the mold (hidden)"));
      body.append(el("div", { class: "hint", style: { padding: 0 } }, "Like a vacuum former: a hot sheet is pulled down over the shapes. The sheet is the thickness of the plastic, the gap lets the formed part fit back over the mold, and the flange is the flat rim round it. Click shapes to add or take them out of the mold. It can't go under overhangs, just like the real thing."));
      def.okLabel = "Form it";
    }
    function refresh(rerender = true) {
      if (!isAuto()) def.okLabel = editing ? "OK" : undefined;
      if (rerender) def.render();
      draw();
      if (!isAuto()) schedulePreview(def); else store.setPreview(null);
      def.refreshOk && def.refreshOk();
    }
    openCmd(def);
  }
  return { benderCmd };
}
