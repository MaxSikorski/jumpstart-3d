// Marble Run Maker: putting the pieces together (where each one goes, where the supports stand,
// what has to be cut to fit the printer) and the simulation (marbles rolling, racing, flying off).
import * as THREE from "three";
import { dims, pieceGeom, PIECES, sectionsToFit, supportPlan } from "./marbleparts.js";
export const SIGN_GAP = 22;

const G = 9810; // mm/s²
export const CLEAR = 16; // the lowest track's underside stands this high (room for the pole's foot)

// ------------------------------------------------------------------ layout
const rz = (h) => new THREE.Matrix4().makeRotationZ(h);
const tr = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const headingOf = (M) => Math.atan2(M.elements[1], M.elements[0]);
export function layout(run, bed) {
  const dm = dims(run);
  const pieces = run.pieces || [];
  const ids = new Set(pieces.map((p) => p.id));
  const kids = new Map();
  for (const pc of pieces) if (pc.parent && ids.has(pc.parent)) { if (!kids.has(pc.parent)) kids.set(pc.parent, []); kids.get(pc.parent).push(pc); }
  const items = [], byId = new Map(), problems = [];
  const place = (pc, M, depth) => {
    if (byId.has(pc.id) || depth > 400) return;
    let g;
    try { g = pieceGeom(run, pc); } catch (e) { problems.push({ id: pc.id, msg: "This piece can't be made: " + e.message }); return; }
    const it = { pc, g, M, kids: [] };
    items.push(it); byId.set(pc.id, it);
    for (const ch of kids.get(pc.id) || []) {
      const out = g.outs[ch.port || 0];
      if (!out) continue;
      const Mc = M.clone().multiply(tr(out.x, out.y, out.z)).multiply(rz(out.h));
      it.kids[ch.port || 0] = ch.id;
      place(ch, Mc, depth + 1);
    }
  };
  for (const pc of pieces) if (!pc.parent || !ids.has(pc.parent)) place(pc, tr(pc.x || 0, pc.y || 0, pc.z || 0).multiply(rz(pc.h || 0)), 0);
  // lift everything so the lowest underside is CLEAR above the floor (plus the user's extra)
  let minZ = Infinity;
  for (const it of items) minZ = Math.min(minZ, it.M.elements[14] + it.g.base);
  const lift = items.length ? CLEAR + (run.lift || 0) - minZ : 0;
  const L = tr(0, 0, lift);
  for (const it of items) it.M.premultiply(L);
  // open ends, and ends that meet a Merge's second way in
  const ports = [];
  for (const it of items) it.g.outs.forEach((o, k) => {
    const p = new THREE.Vector3(o.x, o.y, o.z).applyMatrix4(it.M), h = o.h + headingOf(it.M);
    ports.push({ it, k, p, h, used: !!it.kids[k] });
  });
  const near = (a, b) => a.distanceTo(b) < 4;
  const angClose = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.08;
  for (const pt of ports) {
    if (pt.used) continue;
    for (const it of items) {
      if (it === pt.it || it.g.ins.length < 2) continue;
      const i1 = it.g.ins[1], w = new THREE.Vector3(i1.x, i1.y, i1.z).applyMatrix4(it.M);
      if (near(w, pt.p) && angClose(pt.h, headingOf(it.M))) { pt.joins = { it, from: 1 }; pt.used = true; }
    }
  }
  // overlapping pieces (two pieces in the same place)
  const boxes = items.map((it) => { const b = new THREE.Box3(); for (const pt of it.g.parts) if (pt.kind === "track" || pt.kind === "tower") { const m = pt.mesh; const v = new THREE.Vector3(); for (let i = 0; i < m.V.length; i += 3 * 37) { v.set(m.V[i], m.V[i + 1], m.V[i + 2]).applyMatrix4(pt.place ? it.M.clone().multiply(pt.place) : it.M); b.expandByPoint(v); } } return b.expandByScalar(-3); });
  for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) {
    const A = items[a], B = items[b];
    if (A.pc.parent === B.pc.id || B.pc.parent === A.pc.id) continue;
    if (boxes[a].intersectsBox(boxes[b])) { problems.push({ id: B.pc.id, msg: `${PIECES[B.pc.type].name} runs into ${PIECES[A.pc.type].name}.`, other: A.pc.id }); }
  }
  const res = { dm, items, byId, ports, lift, problems };
  res.cuts = cutsFor(run, res, bed);
  res.supports = supportsFor(run, res, bed);
  // signs stand on the floor beside their piece, facing out
  res.signs = [];
  for (const sg of run.signs || []) {
    const side = (sg.side ?? 1) >= 0 ? 1 : -1;
    let base;
    if (sg.x != null) base = new THREE.Matrix4().makeRotationZ(sg.h || 0).setPosition(sg.x, sg.y, 0);   // moved: stands where it was put
    else {
      const it = byId.get(sg.piece); if (!it) continue;
      const g = it.g, q = g.path ? g.path.at(g.path.L * (sg.at ?? 0.5)) : [0, 0, 1, 0];
      const e = g.ext || [-dm.W / 2, dm.W / 2];
      const off = side > 0 ? e[1] + SIGN_GAP : e[0] - SIGN_GAP;
      const pw = new THREE.Vector3(q[0] - q[3] * off, q[1] + q[2] * off, 0).applyMatrix4(it.M);
      base = new THREE.Matrix4().makeRotationZ(Math.atan2(q[3], q[2]) + headingOf(it.M)).setPosition(pw.x, pw.y, 0);
    }
    const S = side > 0 ? new THREE.Matrix4().set(-1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1) : new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1);
    const plate = base.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 3)).multiply(S).multiply(new THREE.Matrix4().makeTranslation(0, 0, -1.5));
    res.signs.push({ sign: sg, base, plate });
  }
  // grandstands and podiums: beside their piece, the front toward the track
  res.decor = [];
  for (const d of run.decor || []) {
    if (d.x != null) { res.decor.push({ d, M: new THREE.Matrix4().makeRotationZ(d.h || 0).setPosition(d.x, d.y, 0) }); continue; }
    const it = byId.get(d.piece); if (!it) continue;
    const g = it.g, q = g.path ? g.path.at(g.path.L * (d.at ?? 0.5)) : [0, 0, 1, 0];
    const e = g.ext || [-dm.W / 2, dm.W / 2], side = (d.side ?? 1) >= 0 ? 1 : -1;
    const off = side > 0 ? e[1] + 10 : e[0] - 10;
    const pw = new THREE.Vector3(q[0] - q[3] * off, q[1] + q[2] * off, 0).applyMatrix4(it.M);
    const h = Math.atan2(q[3], q[2]) + headingOf(it.M) + (side > 0 ? 0 : Math.PI);
    res.decor.push({ d, M: new THREE.Matrix4().makeRotationZ(h).setPosition(pw.x, pw.y, 0) });
  }
  return res;
}
// long pieces that have to be cut to fit the printer
function cutsFor(run, lay, bed) {
  const out = new Map();
  if (!bed) return out;
  for (const it of lay.items) {
    const r = sectionsToFit(run, it.pc, bed, run.maxLen || 0);
    if (r) out.set(it.pc.id, r);
  }
  return out;
}
// where the poles stand: one under every joint (both ends sit in the same cradle), every open end,
// and every cut
function supportsFor(run, lay, bed) {
  const dm = lay.dm, cols = [];
  const add = (p, h, z, s, u0, u1, owner) => {
    const dir = new THREE.Vector2(Math.cos(h), Math.sin(h)), nrm = new THREE.Vector2(-dir.y, dir.x);
    for (const c of cols) {
      const dh = Math.atan2(Math.sin(h - c.h), Math.cos(h - c.h));
      const same = Math.abs(dh) < 0.05, opp = Math.abs(Math.abs(dh) - Math.PI) < 0.05;
      if (!same && !opp) continue;
      const d = new THREE.Vector2(p.x - c.p.x, p.y - c.p.y);
      const along = d.dot(c.dir), across = d.dot(c.nrm);
      if (Math.abs(along) > 2 || Math.abs(across) > 400) continue;
      // within reach of this cradle (touching or overlapping it across)
      const lo = Math.min(...c.seats.map((q) => q.u0)) - 6, hi = Math.max(...c.seats.map((q) => q.u1)) + 6;
      const a0 = same ? across + u0 : across - u1, a1 = same ? across + u1 : across - u0;
      if (a1 < lo || a0 > hi) continue;
      c.seats.push({ s: same ? s : -s, z, u0: a0, u1: a1, owner });
      return;
    }
    cols.push({ p: p.clone(), h, dir, nrm, seats: [{ s, z, u0, u1, owner }] });
  };
  for (const it of lay.items) {
    const hW = headingOf(it.M);
    for (const st of it.g.seats) {
      // the end that hangs over a spiral or funnel is held further back
      let x = st.x, y = st.y;
      if (st.end === "out") {
        const k = it.g.outs.findIndex((o) => Math.abs(o.x - st.x) < 1e-6 && Math.abs(o.y - st.y) < 1e-6);
        const kid = k >= 0 && it.kids[k] ? lay.byId.get(it.kids[k]) : null;
        if (kid && kid.g.drop) {
          const back = (kid.g.towerR || 45) + 20;
          if (!it.g.path || it.g.path.L < back + 20) continue;
          const q = it.g.path.at(it.g.path.L - back); x = q[0]; y = q[1];
        }
      }
      const p = new THREE.Vector3(x, y, 0).applyMatrix4(it.M);
      const z = it.M.elements[14] + st.z;
      add(p, st.h + hW, z, st.end === "in" ? 1 : -1, st.u0 ?? -dm.W / 2, st.u1 ?? dm.W / 2, it.pc.id);
    }
    const cut = lay.cuts.get(it.pc.id);
    if (cut && cut.cuts && it.g.path) for (const s of cut.cuts) {
      const q = it.g.path.at(s), p = new THREE.Vector3(q[0], q[1], 0).applyMatrix4(it.M), h = Math.atan2(q[3], q[2]) + hW, z = it.M.elements[14] + it.g.base, e = it.g.ext || [-dm.W / 2, dm.W / 2];
      add(p, h, z, -1, e[0], e[1], it.pc.id); add(p, h, z, 1, e[0], e[1], it.pc.id);
    }
  }
  for (const c of cols) c.plan = supportPlan(dm, c.seats, bed ? bed.h : 0);
  return cols;
}

// ------------------------------------------------------------------ the marbles' paths
// every lane of every piece as a line in the world the marble's centre follows
function polyline(pts, M) {
  const P = pts.map(([x, y, z]) => new THREE.Vector3(x, y, z).applyMatrix4(M));
  const cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + P[i].distanceTo(P[i - 1]));
  // curvature across (for the extra rub on bends)
  const kap = P.map((p, i) => {
    if (i === 0 || i === P.length - 1) return 0;
    const a = new THREE.Vector2(p.x - P[i - 1].x, p.y - P[i - 1].y), b = new THREE.Vector2(P[i + 1].x - p.x, P[i + 1].y - p.y);
    const la = a.length(), lb = b.length(); if (la < 1e-6 || lb < 1e-6) return 0;
    // only turns on the level count (not going up and over, as in a loop)
    if (la < 0.7 * p.distanceTo(P[i - 1]) || lb < 0.7 * P[i + 1].distanceTo(p)) return 0;
    const ang = Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.dot(b)));
    return ang / ((la + lb) / 2);
  });
  return { P, cum, len: cum[cum.length - 1], kap };
}
export function buildTracks(run, lay) {
  const segs = new Map();
  for (const it of lay.items) {
    it.segs = [];
    it.Minv = it.M.clone().invert();
    it.g.routes.forEach((r, ri) => {
      r.lanes.forEach((pts, k) => {
        const pl = polyline(pts, it.M);
        const sc = r.L ? pl.len / r.L : 1;
        const seg = { key: it.pc.id + ":" + ri + ":" + k, it, ri, k, route: r, ...pl, events: (r.events || []).filter((e) => e.lane == null || e.lane === k).map((e) => ({ ...e, sp: e.s * sc, sp1: e.s1 != null ? e.s1 * sc : null, spB: e.sBottom != null ? e.sBottom * sc : null })) };
        segs.set(seg.key, seg);
        it.segs.push(seg);
      });
    });
  }
  return segs;
}

// ------------------------------------------------------------------ simulation
export function createSim(run, lay, marbles) {
  const dm = lay.dm, D = dm.D, R = D / 2;
  const segs = buildTracks(run, lay);
  const state = { t: 0, marbles: [], order: [], gates: new Map(), spin: new Map(), switches: new Map(), running: false, done: false, events: [] };
  for (const it of lay.items) {
    if (it.pc.type === "gate") state.gates.set(it.pc.id, !!(it.pc.p && it.pc.p.open));
    if (it.pc.type === "start") state.gates.set(it.pc.id, false);
    if (it.pc.type === "switchY") state.switches.set(it.pc.id, it.pc.p && it.pc.p.mode === "right" ? 1 : 0);
  }
  const segOf = (it, ri, k) => segs.get(it.pc.id + ":" + ri + ":" + k);
  // the marbles wait behind the start gates, in their lanes
  const starts = lay.items.filter((it) => it.pc.type === "start");
  const pos = new THREE.Vector3();
  marbles.forEach((mb, i) => {
    const st = starts[i % Math.max(1, starts.length)];
    const m = { pSeg: null, pMax: -Infinity, pT: 0, i, color: mb.color, name: mb.name || "Marble " + (i + 1), seg: null, s: 0, v: 0, air: null, status: "waiting", trail: [], rest: 0, spinA: 0, pos: new THREE.Vector3(), q: new THREE.Quaternion(), crr: 0.0055 * (1 + 0.09 * Math.sin(i * 12.9898 + 1.3)), finish: null, passed: new Set() };
    if (st) {
      const per = Math.floor(i / Math.max(1, starts.length));
      const k = per % dm.N, row = Math.floor(per / dm.N);
      const seg = segOf(st, 0, Math.min(k, st.segs.length - 1));
      const gate = seg.events.find((e) => e.type === "gate");
      m.seg = seg; m.s = Math.max(R, (gate ? gate.sp - R - 0.6 : seg.len * 0.6) - row * (D + 0.6));
    } else m.status = "nowhere";
    state.marbles.push(m);
    place(m);
  });
  function pointAt(seg, s, out) {
    const { P, cum } = seg;
    if (s <= 0) return out.copy(P[0]);
    if (s >= seg.len) return out.copy(P[P.length - 1]);
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const mI = (lo + hi) >> 1; if (cum[mI] < s) lo = mI; else hi = mI; }
    const t = (s - cum[lo]) / Math.max(1e-9, cum[hi] - cum[lo]);
    return out.copy(P[lo]).lerp(P[hi], t);
  }
  function idxAt(seg, s) {
    const { cum } = seg; let lo = 0, hi = cum.length - 1;
    if (s <= 0) return 0; if (s >= seg.len) return cum.length - 2;
    while (hi - lo > 1) { const mI = (lo + hi) >> 1; if (cum[mI] < s) lo = mI; else hi = mI; }
    return lo;
  }
  function place(m) {
    if (m.air) m.pos.copy(m.air.p);
    else if (m.seg) pointAt(m.seg, m.s, m.pos);
  }
  // where a marble goes at the end of a lane
  function nextOf(seg) {
    const it = seg.it, to = seg.route.to;
    if (to < 0) return { wall: true };
    const kidId = it.kids[to];
    let kid = kidId ? lay.byId.get(kidId) : null, from = 0;
    if (!kid) {
      const pt = lay.ports.find((q) => q.it === it && q.k === to && q.joins);
      if (pt) { kid = pt.joins.it; from = pt.joins.from; }
    }
    if (!kid) return null;
    const routes = kid.g.routes.map((r, ri) => [r, ri]).filter(([r]) => r.from === from);
    if (!routes.length) return null;
    let pick = routes[0];
    if (routes.length > 1) {
      const sw = state.switches.get(kid.pc.id) || 0;
      pick = routes[Math.min(routes.length - 1, sw)];
      if (!(kid.pc.p && (kid.pc.p.mode === "left" || kid.pc.p.mode === "right"))) state.switches.set(kid.pc.id, 1 - sw);
      state.events.push({ type: "switch", id: kid.pc.id });
    }
    const k = Math.min(seg.k, pick[0].lanes.length - 1);
    return { seg: segOf(kid, pick[1], k) };
  }
  // ---- stepping
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
  function stepRoll(m, dt) {
    const seg = m.seg;
    const i = idxAt(seg, m.s), a = seg.P[i], b = seg.P[i + 1];
    const l = Math.max(1e-6, seg.cum[i + 1] - seg.cum[i]);
    const sin = (a.z - b.z) / l, cos = Math.sqrt(Math.max(0, 1 - sin * sin));
    const kap = (seg.kap[i] + seg.kap[i + 1]) / 2;
    let acc = (5 / 7) * G * sin;
    const rub = m.crr * G * cos + 0.03 * m.v * m.v * kap + 1e-5 * m.v * m.v;
    if (Math.abs(m.v) > 1e-3) acc -= Math.sign(m.v) * rub;
    else if (Math.abs(acc) <= rub) acc = 0; else acc -= Math.sign(acc) * rub;
    m.v += acc * dt;
    if (m.v > 4000) m.v = 4000;
    let s1 = m.s + m.v * dt;
    // events on the way
    for (const e of seg.events) {
      if (e.type === "gate") {
        const closed = !state.gates.get(seg.it.pc.id);
        const bar = e.sp - R - 0.3;
        if (closed && m.s <= bar + 0.01 && s1 > bar) { s1 = bar; m.v = m.v > 200 ? -m.v * 0.2 : 0; }
      } else if (e.type === "jump" && m.v > 0 && m.s < e.sp && s1 >= e.sp) {
        // off the kicker and into the air, along the track's direction
        pointAt(seg, e.sp, tmpA); pointAt(seg, e.sp - 2, tmpB);
        const d = tmpA.clone().sub(tmpB).normalize();
        m.air = { p: tmpA.clone(), v: d.multiplyScalar(m.v), seg, from: e.sp };
        m.s = e.sp;
        return;
      } else if (e.type === "spinner" && !m.passed.has(seg.key + e.id) && m.s < e.sp && s1 >= e.sp) {
        const pin = seg.it.g.pin;
        if (e.id === "pinwheel" && pin && seg.k !== pin.lane) continue;
        m.passed.add(seg.key + e.id);
        state.spin.set(seg.it.pc.id, (state.spin.get(seg.it.pc.id) || 0) + m.v / (e.r || D));
        m.v *= 0.9;
      } else if (e.type === "thud" && m.s < e.sp && s1 >= e.sp) {
        m.v *= 0.3;                                                     // landing at the bottom of a drop
      } else if (e.type === "hole" && m.v >= 0 && m.s < e.sp && s1 >= e.sp) {
        // over the hole: fast marbles jump it, slow ones drop through
        const t = m.v > 1 ? e.gap / m.v : 1, fall = 0.5 * G * t * t;
        if (fall > D * 0.45) {
          pointAt(seg, e.sp + R, tmpA);
          const kid = seg.it.kids[e.port] ? lay.byId.get(seg.it.kids[e.port]) : null;
          const to = kid ? kid.segs.find((q) => q.route.from === 0 && q.k === 0) : null;
          m.air = { p: tmpA.clone(), v: new THREE.Vector3(0, 0, -50), seg: null, lost: !to, dropTo: to ? { seg: to, s: Math.min(D, to.len / 2) } : null };
          m.status = "flying"; m.s = e.sp; m.shortcut = true;
          return;
        }
      } else if (e.type === "board" && m.s < e.sp && s1 >= e.sp && !m.passed.has(seg.key + "board")) {
        // onto the peg board: bounce round the pegs in the board's own plane
        const q = pointAt(seg, e.sp, tmpA).clone().applyMatrix4(seg.it.Minv);
        m.board = { it: seg.it, x: q.x, y: q.y, vx: m.v, vy: 0, k: seg.k };
        m.seg = null; m.s = 0;
        return;
      } else if (e.type === "loop" && m.s >= e.sp && m.s <= e.sp1) {
        // upside down too slowly: it falls off the loop
        const q = m.pos.clone().applyMatrix4(seg.it.Minv), dx = e.c[0] - q.x, dz = e.c[1] - q.z, r = Math.hypot(dx, dz) || 1;
        if ((m.v * m.v) / e.R + G * (dz / r) < 0) {
          const d = tangent(m).multiplyScalar(m.v);
          m.air = { p: m.pos.clone(), v: d, seg: null, dropTo: { seg, s: e.spB } };
          m.status = "flying"; m.fellLoop = true;
          return;
        }
      } else if (e.type === "finish" && m.finish == null && m.s < e.sp && s1 >= e.sp) {
        m.finish = state.t; state.order.push(m.i); state.events.push({ type: "finish", i: m.i });
      }
    }
    m.s = s1;
    if (m.s >= seg.len) {
      const nx = nextOf(seg);
      if (nx && nx.wall) { m.s = seg.len - 0.01; m.v = -Math.abs(m.v) * 0.25; }
      else if (nx && nx.seg) { m.trail.push(seg); if (m.trail.length > 8) m.trail.shift(); m.s -= seg.len; m.seg = nx.seg; }
      else {
        // the end of the track: off it goes
        pointAt(seg, seg.len, tmpA); pointAt(seg, seg.len - 2, tmpB);
        const d = tmpA.clone().sub(tmpB).normalize();
        m.air = { p: tmpA.clone(), v: d.multiplyScalar(Math.max(50, m.v)), seg: null, lost: true };
        m.status = "flying";
      }
    } else if (m.s < 0) {
      const prev = m.trail.pop();
      if (prev) { m.seg = prev; m.s += prev.len; }
      else { m.s = 0; m.v = Math.abs(m.v) * 0.25; }
    }
  }
  function stepAir(m, dt) {
    const a = m.air;
    a.v.z -= G * dt;
    a.p.addScaledVector(a.v, dt);
    if (a.dropTo) {
      // falling onto a lane underneath (a shortcut hole, off a loop): steer over it and land on it
      const P = pointAt(a.dropTo.seg, a.dropTo.s, tmpB);
      a.p.x += (P.x - a.p.x) * Math.min(1, dt * 12); a.p.y += (P.y - a.p.y) * Math.min(1, dt * 12);
      if (a.p.z <= P.z) { m.seg = a.dropTo.seg; m.s = a.dropTo.s; m.v = 0; m.air = null; m.status = "rolling"; m.trail = []; return; }
    }
    if (a.seg) {
      // landing back on the same lane (a jump): over the lane and down to it
      const seg = a.seg;
      let best = -1, bd = Infinity;
      for (let i = idxAt(seg, a.from); i < seg.P.length; i++) { const q = seg.P[i], d = Math.hypot(q.x - a.p.x, q.y - a.p.y); if (d < bd) { bd = d; best = i; } if (d > bd + 30) break; }
      if (best >= 0 && bd < D) {
        const s = seg.cum[best];
        pointAt(seg, s, tmpA);
        if (a.p.z <= tmpA.z && s > a.from + 1) {
          const hv = Math.hypot(a.v.x, a.v.y);
          m.seg = seg; m.s = s; m.v = hv * 0.85; m.air = null; m.status = "rolling";
          return;
        }
      }
      if (best === seg.P.length - 1 && bd > D) { a.seg = null; a.lost = true; m.status = "flying"; }
    }
    if (a.p.z <= R) {
      // on the floor: it bounces a little and stops
      a.p.z = R; a.v.z = Math.abs(a.v.z) * 0.25; a.v.x *= 0.6; a.v.y *= 0.6;
      if (Math.hypot(a.v.x, a.v.y, a.v.z) < 30) { a.v.set(0, 0, 0); m.status = "fell off"; a.floor = true; }
    }
  }
  // the peg board: rolling down its slope, bouncing off pegs, the sides and each other
  function stepBoard(m, dt) {
    const b = m.board, bd = b.it.g.board;
    const sl = Math.max(0, (bd.floor(b.x) - bd.floor(b.x + 1)));
    b.vx += ((5 / 7) * G * sl) * dt;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 1e-3) { const dec = Math.min(sp, (m.crr * G + 1e-5 * sp * sp) * dt); b.vx -= (b.vx / sp) * dec; b.vy -= (b.vy / sp) * dec; }
    b.x += b.vx * dt; b.y += b.vy * dt;
    const e = 0.55;
    for (const [px, py] of bd.pegs) {
      const dx = b.x - px, dy = b.y - py, d = Math.hypot(dx, dy), min = bd.rp + R;
      if (d < min && d > 1e-6) {
        const nx = dx / d, ny = dy / d;
        b.x = px + nx * min; b.y = py + ny * min;
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) { b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny; }
        // a little sideways kick, different for each marble, as real pegs give
        b.vy += Math.sin(m.i * 7.31 + px * 0.37 + py * 0.11) * 30;
      }
    }
    const w = bd.inner(b.x) - R, over = Math.abs(b.y) - w;
    if (over > 0) {
      const dw = (bd.inner(b.x + 1) - bd.inner(b.x - 1)) / 2, sg = Math.sign(b.y) || 1;
      let nx = -dw, ny = sg; const l = Math.hypot(nx, ny); nx /= l; ny /= l;
      b.x -= nx * over / l; b.y -= ny * over / l;
      const vn = b.vx * nx + b.vy * ny;
      if (vn > 0) { b.vx -= (1 + 0.4) * vn * nx; b.vy -= (1 + 0.4) * vn * ny; }
    }
    if (b.x < R) { b.x = R; b.vx = Math.abs(b.vx) * 0.3; }
    // wedged somewhere: a nudge (as a real board gets a tap)
    if (b.x > (b.maxX || 0) + 1) { b.maxX = b.x; b.tMax = state.t; }
    else if (state.t - (b.tMax ?? state.t) > 1.2) { b.vy += (Math.sin(m.i * 3.7 + state.t * 13) > 0 ? 1 : -1) * 220; b.vx += 120; b.tMax = state.t; }
    m.pos.set(b.x, b.y, bd.floor(b.x) + R).applyMatrix4(b.it.M);
    if (b.x >= bd.xOut + D * 0.5) {
      // into the nearest lane, and on
      const dm = lay.dm; let k = 0, best = Infinity;
      for (let q = 0; q < dm.N; q++) { const d = Math.abs(dm.laneU(q) - b.y); if (d < best) { best = d; k = q; } }
      const seg = b.it.segs.find((q) => q.k === k);
      m.seg = seg; m.s = seg.len * (b.x / bd.L); m.v = Math.max(30, b.vx); m.board = null;
      m.passed.add(seg.key + "board");
    }
  }
  function collideBoard() {
    const ms = state.marbles.filter((m) => m.board);
    for (let x = 0; x < ms.length; x++) for (let y = x + 1; y < ms.length; y++) {
      const A = ms[x].board, B = ms[y].board; if (A.it !== B.it) continue;
      const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy);
      if (d >= D || d < 1e-6) continue;
      const nx = dx / d, ny = dy / d, o = (D - d) / 2;
      A.x -= nx * o; A.y -= ny * o; B.x += nx * o; B.y += ny * o;
      const rv = (A.vx - B.vx) * nx + (A.vy - B.vy) * ny;
      if (rv > 0) { const j = rv * 0.95; A.vx -= j * nx; A.vy -= j * ny; B.vx += j * nx; B.vy += j * ny; }
    }
  }
  function collide() {
    const ms = state.marbles.filter((m) => (m.seg || m.air) && !m.board);
    for (let x = 0; x < ms.length; x++) for (let y = x + 1; y < ms.length; y++) {
      const A = ms[x], B = ms[y];
      if (A.air || B.air) continue;
      const d = B.pos.clone().sub(A.pos), dist = d.length();
      if (dist >= D * 0.995 || dist < 1e-6) continue;
      d.divideScalar(dist);
      const tA = tangent(A), tB = tangent(B);
      const ca = tA.dot(d), cb = tB.dot(d);
      const ua = A.v * ca, ub = B.v * cb;
      if (ua - ub > 0) {
        const J = (ua - ub) * 0.95;
        if (Math.abs(ca) > 0.2) A.v -= J / ca * 0.5 * (ca * ca);
        if (Math.abs(cb) > 0.2) B.v += J / cb * 0.5 * (cb * cb);
        A.v = A.v; B.v = B.v;
      }
      // push apart along the lane
      const over = D - dist;
      if (A.seg === B.seg) { if (A.s < B.s) { A.s -= over / 2; B.s += over / 2; } else { A.s += over / 2; B.s -= over / 2; } }
      else { if (Math.abs(ca) > 0.3) A.s -= Math.sign(ca) * over / 2; if (Math.abs(cb) > 0.3) B.s += Math.sign(cb) * over / 2; }
    }
  }
  function tangent(m) {
    const seg = m.seg, i = idxAt(seg, m.s);
    return seg.P[i + 1].clone().sub(seg.P[i]).normalize();
  }
  function step(dt) {
    state.t += dt;
    for (const m of state.marbles) { m.segPrev = m.seg; m.sPrev = m.s; }
    for (const m of state.marbles) {
      if (m.status === "nowhere" || (m.air && m.air.floor)) continue;
      if (m.board) { stepBoard(m, dt); m.rest = 0; m.pT = state.t; m.status = "rolling"; continue; }
      if (m.air) stepAir(m, dt); else if (m.seg) stepRoll(m, dt);
      if (m.board) continue;
      place(m);
      if (!m.air && m.seg) {
        if (Math.abs(m.v) < 3) m.rest += dt; else m.rest = 0;
        // progress: a new lane, or further along this one than before
        if (m.seg !== m.pSeg || m.s > m.pMax + D) { m.pSeg = m.seg; m.pMax = m.s; m.pT = state.t; }
        const held = heldByGate(m);
        m.status = m.finish != null ? "finished" : held && (m.rest > 0.3 || !state.running) ? "waiting" : m.rest > 1.2 ? "stopped" : state.running && state.t - m.pT > 5 ? "stuck" : "rolling";
      }
    }
    collide();
    collideBoard();
    // a queue behind a waiting marble is waiting too
    for (let k = 0; k < 6; k++) for (const m of state.marbles) {
      if (m.status === "stuck" || m.status === "stopped") if (state.marbles.some((o) => o !== m && o.status === "waiting" && o.pos.distanceTo(m.pos) < D * 1.2)) m.status = "waiting";
    }
    // nobody gets pushed through a closed gate
    for (const m of state.marbles) {
      if (!m.seg || m.air || m.seg !== m.segPrev) continue;
      for (const e of m.seg.events) if (e.type === "gate" && !state.gates.get(m.seg.it.pc.id)) { const bar = e.sp - R - 0.3; if (m.sPrev <= bar + 0.01 && m.s > bar) { m.s = bar; m.v = Math.min(0, m.v); place(m); } }
    }
    // the spinners slow down
    for (const [id, w] of state.spin) state.spin.set(id, w * Math.exp(-dt * 0.8));
  }
  function heldByGate(m) {
    for (const e of m.seg.events) if (e.type === "gate" && !state.gates.get(m.seg.it.pc.id) && e.sp - m.s < (D + 1) * 7) return true;
    return false;
  }
  function advance(sec) {
    const n = Math.max(1, Math.ceil(sec / (1 / 480)));
    const dt = sec / n;
    for (let k = 0; k < n; k++) step(dt);
    // spinner angles
    for (const [id, w] of state.spin) state.spinA = state.spinA || new Map(), state.spinA.set(id, ((state.spinA.get(id) || 0) + w * sec) % (Math.PI * 2));
    const live = state.marbles.filter((m) => m.status === "rolling" || m.status === "flying" || (m.finish != null && m.rest < 0.5 && !m.air));
    state.done = state.running && state.t > 0.5 && live.length === 0;
  }
  function openStarts() { for (const it of starts) state.gates.set(it.pc.id, true); state.running = true; }
  function toggleGate(id) { state.gates.set(id, !state.gates.get(id)); }
  return { state, advance, openStarts, toggleGate, segs };
}
