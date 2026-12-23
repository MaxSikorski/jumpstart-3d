// jumpstart-3d: a maker's new object is shown whole, beside its dialog. The JumpStart original left the Lamp and Gameboard Makers zoomed in on
// one corner, and moved the view for a trophy that already fitted. The rule: while the dialog is open, the view changes only when part of the
// new object is off screen or behind the dialog, and never again once you have moved the view yourself. Edit leaves the view alone.
import * as THREE from "three";
import { store, findBody } from "./store.js";

// the biggest free strip of the view (w x h) beside the dialog (its box in the view's own pixels)
export function freeArea(w, h, d) {
  const all = { x: 0, y: 0, w, h };
  if (!d || d.right <= 0 || d.left >= w || d.bottom <= 0 || d.top >= h) return all;
  const strips = [
    { x: 0, y: 0, w: d.left, h }, { x: d.right, y: 0, w: w - d.right, h },
    { x: 0, y: 0, w, h: d.top }, { x: 0, y: d.bottom, w, h: h - d.bottom },
  ];
  // the one an object shows biggest in: the longest short side
  return strips.reduce((a, b) => (Math.min(b.w, b.h) > Math.min(a.w, a.h) ? b : a));
}

// the camera distance and target that put a ball (centre, radius) in the middle of a free area; right and up: the camera's own directions
export function ballView({ center, radius }, area, { w, h, fov, right, up }) {
  const t = Math.tan(fov / 2), side = Math.max(60, Math.min(area.w, area.h));
  const dist = Math.max((Math.max(radius, 5) * h) / (2 * t * 0.44 * side), Math.max(radius, 5) * 1.6);
  const mm = (2 * dist * t) / h; // one pixel, at the middle of the object
  const dx = area.x + area.w / 2 - w / 2, dy = area.y + area.h / 2 - h / 2;
  return { dist, target: center.clone().addScaledVector(right, -dx * mm).addScaledVector(up, dy * mm) };
}

const corners = (b) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z));

export function showWhole(app) {
  const vp = app.vp, def = app.command, at = () => [vp.view.az, vp.view.el, vp.view.dist, vp.view.roll || 0, ...vp.view.target.toArray()].map((n) => n.toFixed(4)).join();
  let mine = at(), moving = false;
  const timer = setInterval(() => {
    if (app.command !== def) { clearInterval(timer); return; }
    if (vp.isMoving()) { if (!moving && at() !== mine) clearInterval(timer); return; }
    if (moving) { moving = false; mine = at(); }
    if (at() !== mine) { clearInterval(timer); return; } // you moved the view: it is yours
    const box = new THREE.Box3();
    for (const [id, v] of app.scene.views) if (v.group.visible && v.data && !findBody(store.doc, id)) box.union(app.scene.bodyTightBox(id));
    if (box.isEmpty()) return;
    const c = vp.canvas.getBoundingClientRect(), p = document.getElementById("cmd"), r = p && !p.hidden ? p.getBoundingClientRect() : null;
    const area = freeArea(vp.w, vp.h, r && { left: r.left - c.left, right: r.right - c.left, top: r.top - c.top, bottom: r.bottom - c.top });
    if (corners(box).every((q) => { const [x, y] = vp.project(q); return x >= area.x && x <= area.x + area.w && y >= area.y && y <= area.y + area.h; })) return;
    const m = vp.camera.matrixWorld, right = new THREE.Vector3().setFromMatrixColumn(m, 0), up = new THREE.Vector3().setFromMatrixColumn(m, 1);
    const s = box.getBoundingSphere(new THREE.Sphere()), next = ballView(s, area, { w: vp.w, h: vp.h, fov: (vp.persp.fov * Math.PI) / 180, right, up });
    if (Math.abs(next.dist - vp.view.dist) < 1e-3 && next.target.distanceTo(vp.view.target) < 1e-3) return; // as good as it gets
    moving = true; vp.animateTo(next);
  }, 350);
}
