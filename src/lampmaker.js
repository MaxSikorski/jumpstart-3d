// Lamp Maker: lamps and lights made of printable parts that screw together. Desk, table, small
// (night light), floor, hanging (pendant), ceiling and clamp lamps, each built from the same
// kinds of parts:
//
//   base (or a clamp, or a ceiling canopy) → stem pieces → elbows and an arm (optional)
//   → socket holder (E26/E27, E12/E14, GU10, an LED puck or LED strip) → shade
//
// Every joint is a screw thread (or a push fit): a threaded spigot on the bottom of each part
// screws into a threaded socket in the top of the part below, with a hole up the middle for the
// cable. The shade screws onto a thread round the top of the socket holder. The print offset moves
// every thread face and fit into the material a little, so printed parts go together without
// filing. The base can be hollow (wiring, a switch, a weight), closed with a bottom plate held by
// screws (self-tapping, heat-set inserts or wood screws), with a cable groove or hole, felt-pad
// recesses, and words on top.
//
// Parts are plain engine parts (cylinders, boxes, revolved outlines, extruded outlines and the
// Thread feature), in groups, so each one is an ordinary editable body: fillets, chamfers, emboss,
// patterns and the sketch tools all work on them. Our own tool.

const r6 = (x) => Math.round(x * 1e6) / 1e6;
const D2R = Math.PI / 180;

// ------------------------------------------------------------------ 4x4 matrices (column-major)
export const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export const T = (x = 0, y = 0, z = 0) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const Rx = (deg) => { const c = Math.cos(deg * D2R), s = Math.sin(deg * D2R); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
const Ry = (deg) => { const c = Math.cos(deg * D2R), s = Math.sin(deg * D2R); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
const Rz = (deg) => { const c = Math.cos(deg * D2R), s = Math.sin(deg * D2R); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
export function mul(...ms) {
  let a = ms[0];
  for (let k = 1; k < ms.length; k++) {
    const b = ms[k], o = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    a = o;
  }
  return a;
}
export const apply = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
const dirOf = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]];
const clean = (m) => m.map((v) => (Math.abs(v) < 1e-12 ? 0 : r6(v)));

// ------------------------------------------------------------------ engine parts
const prim = (kind, p) => ({ t: "prim", kind, p: Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "number" ? r6(v) : v])), mods: [] });
const kid = (node, m = T(), hole = false) => ({ node, m: clean(m), hole });
const compound = (kids) => ({ t: "group", op: "compound", children: kids, mods: [] });
const cyl = (d, h) => prim("cylinder", { w: d, d, h });
// a cylinder from z0 to z1 on the local z axis of frame m
const cylAt = (d, z0, z1, m = T(), hole = false) => kid(cyl(d, Math.max(0.01, z1 - z0)), mul(m, T(0, 0, z0)), hole);
const threadMod = (c, r, pitch, clear) => ({ id: "th" + Math.random().toString(36).slice(2, 8), seq: 0, t: "thread", face: { c: c.map(r6), t: "CYLINDRE", r: r6(r) }, pitch: r6(pitch), length: 0, flip: false, left: false, clear: r6(clear || 0) });
const XZ = { o: [0, 0, 0], x: [1, 0, 0], n: [0, -1, 0] };
// a closed outline (r, z points) spun round the z axis
function revolveNode(pts) {
  const P = pts.map(([r, z]) => [r6(Math.max(0, r)), r6(z)]);
  const outer = P.map((a, i) => ({ t: "line", a, b: P[(i + 1) % P.length] })).filter((s) => Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1]) > 1e-4);
  return { t: "revolve", regions: [{ outer, holes: [] }], plane: XZ, axisWorld: { o: [0, 0, 0], d: [0, 0, 1] }, angle: 360, mods: [] };
}
// a closed outline (x, z points) on the XZ plane, extruded w along y (centred)
function sideExtrude(pts, w) {
  const P = pts.map(([x, z]) => [r6(x), r6(z)]);
  const outer = P.map((a, i) => ({ t: "line", a, b: P[(i + 1) % P.length] }));
  return { t: "extrude", regions: [{ outer, holes: [] }], plane: { o: [0, r6(w / 2), 0], x: [1, 0, 0], n: [0, -1, 0] }, dist: r6(w), mode: "one", mods: [] };
}
// a tool along the local z axis turned to point out along +x (radial holes, side holes)
const OUT = Ry(90);

// ------------------------------------------------------------------ sockets and bulbs
// sd/sh: the socket body (or the bulb that sits in the cup); nip: the threaded lamp pipe the socket
// screws onto (1/8 IPS in the US, M10x1 in Europe); bulb: diameter and how far it sticks out;
// light: how it shines in the preview
export const SOCKETS = {
  e26: { label: "E26 (US standard bulb)", sd: 40, sh: 56, depth: 34, nip: "ips", bulbD: 60, bulbL: 88, light: "bulb" },
  e27: { label: "E27 (European standard bulb)", sd: 40, sh: 56, depth: 34, nip: "m10", bulbD: 60, bulbL: 85, light: "bulb" },
  e12: { label: "E12 (US candelabra)", sd: 26, sh: 42, depth: 26, nip: "ips", bulbD: 35, bulbL: 80, light: "bulb" },
  e14: { label: "E14 (European small)", sd: 28, sh: 42, depth: 26, nip: "m10", bulbD: 35, bulbL: 80, light: "bulb" },
  gu10: { label: "GU10 spot", sd: 50.5, sh: 58, depth: 58, nip: null, bulbD: 50, bulbL: 0, light: "spot" },
  puck: { label: "LED puck light", sd: 56, sh: 10, depth: 10, nip: null, bulbD: 56, bulbL: 0, light: "flood" },
  strip: { label: "LED strip column", sd: 0, sh: 0, depth: 0, nip: null, bulbD: 30, bulbL: 0, light: "strip" },
};
export const NIPPLES = { ips: { d: 10.29, p: 25.4 / 27, label: "1/8 IPS" }, m10: { d: 10, p: 1, label: "M10×1" } };
// screws that hold the bottom plate on: the hole in the base (pilot), the hole in the plate
// (clearance) and the countersink
export const PLATE_SCREWS = {
  tap: { label: "M3 self-tapping", pilot: 2.5, d: 3, head: 6 },
  insert: { label: "M3 + heat-set inserts", pilot: 4.0, d: 3, head: 6 },
  wood: { label: "#4 wood screws", pilot: 2.2, d: 2.85, head: 5.6 },
};

export const LAMP_STYLES = [
  ["desk", "Desk lamp"], ["table", "Table lamp (large)"], ["small", "Small / night light"], ["floor", "Floor (standing) lamp"],
  ["pendant", "Hanging (pendant)"], ["ceiling", "Ceiling (flush mount)"], ["clamp", "Clamp lamp"],
];
export const SHADES = [["drum", "Drum"], ["cone", "Cone"], ["bell", "Bell"], ["dome", "Dome"], ["globe", "Globe"], ["lantern", "Lantern"], ["none", "No shade"]];
export const PATTERNS = [["none", "None"], ["dots", "Dots"], ["stars", "Stars"], ["hearts", "Hearts"], ["slots", "Slots"]];

export const LAMP_DEFAULTS = {
  style: "desk", mount: "stand",
  // base
  baseShape: "round", baseD: 140, baseH: 24, baseWall: 8, hollow: true, plate: true, plateScrew: "tap", feet: true,
  exit: "groove", exitAngle: 180, switchKind: "none", switchD: 12, switchAngle: 180,
  baseText: "", textMode: "engrave", textFont: "sans", textSize: 9, textDepth: 0.8,
  // stem and arm
  stemH: 220, stemPieces: 2, stemD: 26, stemShape: "round",
  arm: true, armAngle: 35, armL: 180, armPieces: 1, headAngle: 115, setScrews: true,
  // joints
  joint: "thread", jointD: 16, jointP: 2, jointL: 12, bore: 8, offset: 0.15,
  // clamp
  clampGap: 50, clampReach: 60, clampW: 34, tableT: 25,
  // hanging and ceiling
  drop: 400, canopyD: 120, canopyH: 26, mountSpacing: 60, cableD: 6,
  // socket
  socket: "e26", nipple: "thread", puckD: 56, puckH: 10, stripN: 4, stripH: 120, stripCore: 30,
  // shade
  shade: "dome", fitting: "cap", shadeTop: 70, shadeBot: 200, shadeH: 120, shadeWall: 1.6, shadeP: 3, vents: true,
  pattern: "none", patternRows: 3, patternN: 14, holeD: 10, lanternSides: 6,
  // shown
  show: "built",
};
// what each style sets (everything else is kept)
export const STYLE_PRESETS = {
  desk: { mount: "stand", baseShape: "round", baseD: 140, baseH: 24, stemH: 220, stemPieces: 2, stemD: 26, arm: true, armAngle: 35, armL: 180, armPieces: 1, headAngle: 115, socket: "e26", shade: "dome", fitting: "cap", shadeTop: 70, shadeBot: 170, shadeH: 110 },
  table: { mount: "stand", baseShape: "round", baseD: 160, baseH: 30, stemH: 320, stemPieces: 2, stemD: 28, arm: false, socket: "e26", shade: "drum", fitting: "spokes", shadeTop: 260, shadeBot: 280, shadeH: 200 },
  small: { mount: "stand", baseShape: "round", baseD: 90, baseH: 20, stemH: 60, stemPieces: 1, stemD: 24, arm: false, socket: "e12", shade: "globe", fitting: "cap", shadeTop: 60, shadeBot: 130, shadeH: 120 },
  floor: { mount: "stand", baseShape: "round", baseD: 260, baseH: 32, stemH: 1300, stemPieces: 5, stemD: 30, arm: false, socket: "e26", shade: "cone", fitting: "spokes", shadeTop: 220, shadeBot: 380, shadeH: 260 },
  pendant: { mount: "hang", drop: 400, socket: "e26", shade: "dome", fitting: "cap", shadeTop: 70, shadeBot: 280, shadeH: 170 },
  ceiling: { mount: "ceiling", canopyD: 130, socket: "e26", shade: "dome", fitting: "cap", shadeTop: 140, shadeBot: 320, shadeH: 120 },
  clamp: { mount: "clamp", stemH: 140, stemPieces: 1, stemD: 26, arm: true, armAngle: 30, armL: 160, armPieces: 1, headAngle: 110, socket: "e26", shade: "cone", fitting: "cap", shadeTop: 70, shadeBot: 160, shadeH: 120 },
};

const COLORS = { base: "#3f4d63", stem: "#c9a227", holder: "#2d2d2d", shade: "#f2e6cf", plate: "#5b5f66", clamp: "#3f4d63", grip: "#2d2d2d" };

// ------------------------------------------------------------------ shade outlines
// The shade's outer outline as (r, z) points from the end at the holder (z = 0 for a cap shade)
// to the open end, and the wall: the outline moved in along its own normal.
function polyOffset(P, d) {
  // P runs from one end to the other; the material is on the left going along (inside the shade)
  const n = P.length, out = [];
  const nrm = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l]; };
  for (let i = 0; i < n; i++) {
    const n0 = i > 0 ? nrm(P[i - 1], P[i]) : null, n1 = i < n - 1 ? nrm(P[i], P[i + 1]) : null;
    let m = n0 && n1 ? [n0[0] + n1[0], n0[1] + n1[1]] : n0 || n1;
    const ml = Math.hypot(m[0], m[1]) || 1; m = [m[0] / ml, m[1] / ml];
    const cos = n0 && n1 ? Math.max(0.35, m[0] * n1[0] + m[1] * n1[1]) : 1;
    out.push([P[i][0] + (m[0] * d) / cos, P[i][1] + (m[1] * d) / cos]);
  }
  return out;
}
// r at height z along an outline whose z goes one way (linear between points)
function rAtZ(P, z) {
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1], lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1]);
    if (z >= lo - 1e-9 && z <= hi + 1e-9 && hi - lo > 1e-9) return a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]);
  }
  return null;
}
// outline of a cap shade (starts at the collar, on z = 0, and goes out to the mouth)
function capOutline(o, rco) {
  const Rt = Math.max(rco + 4, o.shadeTop / 2), Rb = Math.max(rco + 6, o.shadeBot / 2), h = Math.max(20, o.shadeH), N = 18;
  const P = [[rco, 0]];
  if (o.shade === "drum") P.push([Rb, 0], [Rb, h]);
  else if (o.shade === "cone") P.push([Rt, 0], [Rb, h]);
  else if (o.shade === "bell") { P.push([Rt, 0]); for (let i = 1; i <= N; i++) { const u = i / N; P.push([Rt + (Rb - Rt) * Math.pow(u, 2.2), h * u]); } }
  else if (o.shade === "dome") { for (let i = 1; i <= N; i++) { const f = (i / N) * Math.PI / 2; P.push([rco + (Rb - rco) * Math.sin(f), h * (1 - Math.cos(f))]); } }
  else if (o.shade === "globe") {
    // a ball: the collar end opens to the collar, the far end to the top size
    const Rg = Math.max(rco + 10, Rb), rm = Math.min(Rg - 2, Math.max(8, o.shadeTop / 2)), f0 = Math.asin(Math.min(0.98, rco / Rg)), f1 = Math.PI - Math.asin(Math.min(0.98, rm / Rg)), zc = Rg * Math.cos(f0);
    for (let i = 1; i <= N * 2; i++) { const f = f0 + ((f1 - f0) * i) / (N * 2); P.push([Rg * Math.sin(f), zc - Rg * Math.cos(f)]); }
  }
  return P;
}
// outline of a shade round the bulb (held by spokes): bottom to top
function aroundOutline(o, zt) {
  const Rt = o.shadeTop / 2, Rb = o.shadeBot / 2, h = Math.max(30, o.shadeH), zb = zt - h, N = 18, P = [];
  if (o.shade === "drum") P.push([Rb, zb], [Rb, zt]);
  else if (o.shade === "cone" || o.shade === "lantern") P.push([Rb, zb], [Rt, zt]);
  else if (o.shade === "bell") for (let i = 0; i <= N; i++) { const u = i / N; P.push([Rt + (Rb - Rt) * Math.pow(1 - u, 2.2), zb + h * u]); }
  else if (o.shade === "dome") for (let i = 0; i <= N; i++) { const f = (i / N) * Math.PI / 2; P.push([Math.max(Rt, 12) + (Rb - Math.max(Rt, 12)) * Math.cos(f), zb + h * Math.sin(f)]); }
  else if (o.shade === "globe") {
    const Rg = Math.max(Rb, 40), rm = Math.min(Rg - 2, Math.max(10, Rt)), f0 = Math.asin(Math.min(0.98, rm / Rg)), f1 = Math.PI - f0, zc = zb + Rg * Math.cos(f0);
    for (let i = 0; i <= N * 2; i++) { const f = f0 + ((f1 - f0) * i) / (N * 2); P.push([Rg * Math.sin(f), zc - Rg * Math.cos(f)]); }
  }
  return P;
}

// ------------------------------------------------------------------ the lamp
// o: the settings (LAMP_DEFAULTS and changes). Returns the parts (each with its engine node, its
// place in the lamp and its place on the print plate), where the light is, notes and warnings.
export function lampParts(o0) {
  const o = { ...LAMP_DEFAULTS, ...(o0 || {}) };
  const warn = [];
  const off = Math.max(0, Math.min(0.6, +o.offset || 0));
  const threaded = o.joint !== "push";
  const J = Math.max(6, +o.jointL || 12), Dj = Math.max(8, +o.jointD || 16), pj = Math.max(0.8, Math.min(Dj / 4, +o.jointP || 2));
  const thDepth = 0.6134 * pj + 2 * Math.min(off, 0.3 * pj);
  // the cable hole fits inside a threaded spigot with 1.2 mm to spare
  const boreMax = Dj - 2 * thDepth - 2.4;
  let Db = Math.max(3, +o.bore || 8);
  if (Db > boreMax) { Db = Math.max(3, Math.floor(boreMax * 10) / 10); warn.push(`The cable hole is ${Db} mm so it fits inside the ${Dj} mm screw joints.`); }
  const OD = Math.max(+o.stemD || 26, Dj + 6);
  if (OD > (+o.stemD || 0) + 1e-9) warn.push(`The stem is ${OD} mm across so the ${Dj} mm screw sockets have walls round them.`);
  const parts = [];
  const add = (key, name, color, node, frame, box, printRot = I4()) => { parts.push({ key, name, color, node, frame, box, printRot }); };
  // a male spigot (z -J..0) and a female socket (z0-J-1..z0) on one part, threaded or push fit
  const maleD = threaded ? Dj : Dj - 2 * off, femaleD = threaded ? Dj : Dj + 2 * off;
  const maleMod = (m, c) => (threaded ? threadMod(apply(m, c), Dj / 2, pj, off) : null);
  const femaleMod = (m, c) => (threaded ? threadMod(apply(m, c), Dj / 2, pj, off) : null);
  const mods = (...xs) => xs.filter(Boolean);
  const outerOf = (shape, d, h) => shape === "hex" ? prim("prism", { sides: 6, w: d / Math.cos(Math.PI / 6), d: d / Math.cos(Math.PI / 6), h }) : shape === "square" ? prim("box", { w: d, d, h, rv: d * 0.12 }) : cyl(d, h);

  // ---- a stem piece: length L, spigot below, socket on top (local z = 0 at the shoulder)
  const stemPiece = (L) => {
    const kids = [kid(outerOf(o.stemShape, OD, L)), cylAt(maleD, -J, 0.01),
      cylAt(Db, -J - 1, L - J - 0.5, T(), true), cylAt(femaleD, L - J - 1, L + 1, T(), true)];
    return { t: "group", children: kids, mods: mods(maleMod(T(), [0, 0, -J / 2]), femaleMod(T(), [0, 0, L - (J + 1) / 2])) };
  };
  // ---- an elbow: a ball with a spigot below and a socket turned th degrees (in the XZ plane)
  const elbow = (th) => {
    const Kr = OD / 2 + 2, C = T(0, 0, Kr), U = mul(C, Ry(th)), Lb = Math.max(Kr + 2, J + 5);
    const kids = [kid(prim("sphere", { w: 2 * Kr, d: 2 * Kr, h: 2 * Kr })), cylAt(OD, 0, Kr), kid(cyl(OD, Lb), U), cylAt(maleD, -J, 0.01),
      cylAt(Db, -J - 1, Kr + Db / 2, T(), true), cylAt(Db, 0, Lb - J - 0.5, U, true), cylAt(femaleD, Lb - J - 1, Lb + 1, U, true)];
    if (o.setScrews) kids.push(kid(cyl(2.5, OD / 2 + 1), mul(U, T(0, 0, Lb - J / 2), Rx(-90)), true));
    return { node: { t: "group", children: kids, mods: mods(maleMod(T(), [0, 0, -J / 2]), femaleMod(U, [0, 0, Lb - (J + 1) / 2])) }, next: mul(U, T(0, 0, Lb)), Kr, Lb };
  };

  // ---- the chain of frames
  let F = I4();       // where the next part's shoulder is (its +z points along the lamp)
  let room = "desk", tableZ = 0, ceilZ = null, clampEdge = 0, cableAt = null;
  const S = SOCKETS[o.socket] || SOCKETS.e26;
  const stemRun = (total, pieces, name, startIdx) => {
    const n = Math.max(1, Math.round(pieces || 1)), L = Math.max(Math.max(40, 3 * J), total / n);
    if (total / n < L - 1e-6) warn.push(`Each ${name.toLowerCase()} piece is at least ${L} mm long (so its joints fit).`);
    for (let i = 0; i < n; i++) {
      add(`${name.toLowerCase()}${startIdx + i}`, n > 1 ? `${name} ${i + 1}` : name, COLORS.stem, stemPiece(L), F, { lo: [-OD / 2, -OD / 2, -J], hi: [OD / 2, OD / 2, L] });
      F = mul(F, T(0, 0, L));
    }
  };

  // ---- what it stands on (or hangs from)
  const mount = o.mount;
  if (mount === "stand") {
    room = o.style === "floor" ? "floor" : "desk";
    const b = basePart(o, { Dj: femaleD, J, Db, threaded, pj, off, warn });
    const lift = b.plate ? b.plate.t : 0;
    add("base", "Base", COLORS.base, b.node, T(0, 0, lift), b.box);
    if (b.plate) add("plate", "Bottom plate", COLORS.plate, b.plate.node, T(), b.plate.box);
    F = T(0, 0, lift + b.top);
  } else if (mount === "clamp") {
    room = "clamp";
    const c = clampPart(o, { Dj: femaleD, J, Db, threaded, pj, off, OD });
    add("clamp", "Clamp", COLORS.clamp, c.node, T(), c.box, Rx(-90));
    add("screw", "Clamp screw", COLORS.grip, c.screw.node, c.screw.frame, c.screw.box);
    tableZ = c.tableZ; clampEdge = c.edge;
    F = T();
  } else {
    // ceiling canopy (local z = 0 against the ceiling, turned over)
    room = "ceiling";
    const c = basePart({ ...o, baseShape: "round", baseD: o.canopyD, baseH: o.canopyH, plate: false, feet: false, exit: "none", switchKind: "none", canopy: true }, { Dj: femaleD, J, Db, threaded, pj, off, warn });
    const top = 0;
    const CF = mul(T(0, 0, top), Rx(180));
    add("canopy", "Ceiling canopy", COLORS.base, c.node, CF, c.box);
    ceilZ = top;
    F = mul(CF, T(0, 0, c.top));
    if (mount === "hang") {
      // a cable grip screws into the canopy; the cable hangs down to the holder, whose spigot gets
      // a grip cap (each with a little set screw that pinches the cable)
      const g = gripParts({ Dj, J, maleD, femaleD, threaded, pj, off, cableD: o.cableD });
      add("grip", "Cable grip", COLORS.grip, g.male.node, F, g.male.box);
      const drop = Math.max(30, +o.drop || 400);
      cableAt = { a: apply(F, [0, 0, 8]), b: apply(F, [0, 0, 8 + drop - J - 6]) };
      F = mul(F, T(0, 0, 8 + drop));
      add("gripcap", "Holder cable cap", COLORS.grip, g.cap.node, F, g.cap.box);
    }
  }
  // ---- stem and arm (not on ceiling lamps)
  if (mount === "stand" || mount === "clamp") {
    stemRun(Math.max(20, +o.stemH || 200), o.stemPieces, "Stem", 1);
    if (o.arm) {
      const e1 = elbow(Math.max(-150, Math.min(150, +o.armAngle || 0)));
      add("elbow1", "Elbow", COLORS.stem, e1.node, F, { lo: [-e1.Lb, -e1.Kr, -J], hi: [e1.Lb, e1.Kr, e1.Kr + e1.Lb] });
      F = mul(F, e1.next);
      stemRun(Math.max(20, +o.armL || 150), o.armPieces, "Arm", 1);
      const e2 = elbow(Math.max(-170, Math.min(170, +o.headAngle || 0)));
      add("elbow2", "Head elbow", COLORS.stem, e2.node, F, { lo: [-e2.Lb, -e2.Kr, -J], hi: [e2.Lb, e2.Kr, e2.Kr + e2.Lb] });
      F = mul(F, e2.next);
    }
  }
  // ---- the socket holder
  const h = holderPart(o, S, { Dj, J, Db, maleD, threaded, pj, off, warn });
  add("holder", "Socket holder", COLORS.holder, h.node, F, h.box);
  const HF = F;
  // ---- the shade
  let shadeInfo = null;
  if (o.shade !== "none") {
    const SF = mul(HF, T(0, 0, h.bandZ));
    const sh = shadePart(o, S, { Ds: h.Ds, Lc: h.Ls, threaded, off, bulbTop: h.mouth + Math.max(S.bulbL, o.socket === "strip" ? o.stripH : 0) - h.bandZ, bulbR: S.bulbD / 2, mouthZ: h.mouth - h.bandZ, warn });
    if (sh) { add("shade", "Shade", COLORS.shade, sh.node, SF, sh.box, sh.printRot); shadeInfo = { frame: SF, outline: sh.outline }; }
  }
  // ---- where the light is (in the holder's frame)
  const lightLocal = o.socket === "strip" ? { a: [0, 0, h.mouth], b: [0, 0, h.mouth + o.stripH] } : { p: [0, 0, h.mouth + Math.max(2, S.bulbL * 0.55)] };
  // ---- the whole lamp sits on z = 0 (a ceiling lamp hangs with its canopy at the top)
  const corners = (b) => { const P = []; for (const x of [b.lo[0], b.hi[0]]) for (const y of [b.lo[1], b.hi[1]]) for (const z of [b.lo[2], b.hi[2]]) P.push([x, y, z]); return P; };
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) for (const q of corners(p.box)) { const w = apply(p.frame, q); for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], w[i]); hi[i] = Math.max(hi[i], w[i]); } }
  const lift = mount === "stand" ? 0 : -lo[2];
  const shift = T(0, 0, lift);
  for (const p of parts) {
    p.m = clean(mul(shift, p.frame));
    // the same settings give the same parts (so built parts are reused while other settings change)
    (p.node.mods || []).forEach((m, i) => { m.id = `lamp-${p.key}-${i}`; });
  }
  // print layout: each part turned to print and set down in a row
  let x = 0, y = 0, rowD = 0;
  const rowMax = 420;
  for (const p of parts) {
    const R0 = p.printRot;
    let a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
    for (const q of corners(p.box)) { const w = apply(R0, q); for (let i = 0; i < 3; i++) { a[i] = Math.min(a[i], w[i]); b[i] = Math.max(b[i], w[i]); } }
    const w = b[0] - a[0], d = b[1] - a[1];
    if (x > 0 && x + w > rowMax) { x = 0; y += rowD + 12; rowD = 0; }
    p.pm = clean(mul(T(x - a[0], y - a[1], -a[2]), R0));
    x += w + 12; rowD = Math.max(rowD, d);
  }
  const HFw = mul(shift, HF);
  const light = lightLocal.p ? { kind: S.light, p: apply(HFw, lightLocal.p), d: dirOf(HFw, [0, 0, 1]), r: S.bulbD / 2 } : { kind: "strip", a: apply(HFw, lightLocal.a), b: apply(HFw, lightLocal.b), d: dirOf(HFw, [0, 0, 1]), r: o.stripCore / 2 };
  const height = r6(hi[2] - lo[2]);
  const threads = parts.reduce((n, p) => n + ((p.node.mods || []).filter((m) => m.t === "thread").length), 0);
  const info = `${parts.length} parts · ${Math.round(height)} mm tall · ${threaded ? `${threads} screw threads (${Dj} mm, pitch ${pj})` : "push-fit joints"} · ${S.label}`;
  return { parts, light, room, tableZ: tableZ + (mount === "clamp" ? lift : 0), ceilZ: ceilZ == null ? null : ceilZ + lift, height, info, warn, shade: shadeInfo, clampEdge, cable: cableAt ? { a: apply(shift, cableAt.a), b: apply(shift, cableAt.b) } : null, o };
}

// ------------------------------------------------------------------ base and canopy
function basePart(o, k) {
  const { Dj, J, Db, threaded, pj, off, warn } = k;
  const shape = o.baseShape, D = Math.max(40, +o.baseD || 120), H = Math.max(8, +o.baseH || 20), R = D / 2;
  const half = shape === "round" || shape === "dome" ? R : shape === "hex" ? R * Math.cos(Math.PI / 6) : R;
  let wall = Math.max(3, +o.baseWall || 6);
  if (o.plate && wall < 7) wall = 7;
  const kids = [];
  // the body
  if (shape === "round" || shape === "dome") {
    const P = [[0, 0], [R, 0]];
    if (shape === "round") {
      const e = Math.min(H * 0.3, 4);
      P.push([R, H - e]);
      for (let i = 1; i <= 6; i++) { const f = (i / 6) * Math.PI / 2; P.push([R - e + e * Math.cos(f), H - e + e * Math.sin(f)]); }
    } else {
      const rt = Dj / 2 + 8, h0 = H * 0.3;
      P.push([R, h0]);
      for (let i = 1; i <= 12; i++) { const f = (i / 12) * Math.PI / 2; P.push([rt + (R - rt) * Math.cos(f), h0 + (H - h0) * Math.sin(f)]); }
    }
    P.push([0, H]);
    kids.push(kid(revolveNode(P)));
  } else kids.push(kid(shape === "hex" ? prim("prism", { sides: 6, w: D, d: D, h: H }) : prim("box", { w: D, d: D, h: H, rv: D * 0.1 })));
  // the threaded socket for the stem (on a raised boss if the base is thin)
  const zS = Math.max(H, J + 4);
  if (zS > H + 1e-9) kids.push(cylAt(Dj + 10, H - 1, zS));
  kids.push(cylAt(Dj, zS - J - 1, zS + 1, T(), true), cylAt(Db, -1, zS - J - 0.5, T(), true));
  // hollow inside (wiring, switch, a weight): a ring round the middle column, open underneath
  const ri = Dj / 2 + 5;
  let ro = half - wall, ph = H - 3;
  if (shape === "dome") {
    // under a dome the hollow stays low enough to keep the wall round it
    const rt = Dj / 2 + 8, h0 = H * 0.3;
    ph = h0 + (H - h0) * 0.4;
    ro = Math.min(ro, rt + (R - rt) * Math.cos(Math.asin(0.4)) - wall);
  }
  let hollow = !!o.hollow || o.switchKind !== "none";
  if (hollow && (ro - ri < 4 || ph < 4)) { hollow = false; warn.push("The base is too small or thin to be hollow."); }
  if (hollow) kids.push(kid(prim("tube", { w: 2 * ro, d: 2 * ro, h: ph + 1, wall: ro - ri }), T(0, 0, -1), true));
  // the cable's way out
  if (!o.canopy && o.exit === "groove") {
    const L = half + 8, gh = Math.min(H - 4, Db + 1);
    kids.push(kid(prim("box", { w: L, d: Db + 2, h: gh + 1 }), mul(Rz(o.exitAngle || 0), T(L / 2, 0, -1)), true));
  } else if (!o.canopy && o.exit === "hole") {
    const z = Math.min(H / 2, H - Db / 2 - 2);
    kids.push(kid(cyl(Db + 1, half + 10), mul(Rz(o.exitAngle || 0), T(0, 0, z), OUT), true));
    // the middle hole has to reach it
    kids.push(cylAt(Db, -1, z + Db / 2, T(), true));
  }
  // switch through the side wall into the hollow
  if (!o.canopy && o.switchKind !== "none") {
    const zc = H / 2;
    if (o.switchKind === "rocker") {
      const sw = 19.2 + 2 * off, sh = 13 + 2 * off;
      if (H < sh + 5) warn.push("Make the base at least " + Math.ceil(sh + 5) + " mm tall to fit a rocker switch.");
      else kids.push(kid(prim("box", { w: wall + 8, d: sw, h: sh }), mul(Rz(o.switchAngle || 0), T(half - wall / 2, 0, zc - sh / 2)), true));
    } else {
      const sd = Math.max(5, +o.switchD || 12) + 2 * off;
      if (H < sd + 5) warn.push("Make the base at least " + Math.ceil(sd + 5) + " mm tall to fit that switch.");
      else kids.push(kid(cyl(sd, wall + 8), mul(Rz(o.switchAngle || 0), T(half - wall - 4, 0, zc), OUT), true));
    }
  }
  // screws for the bottom plate (pilot holes in the wall)
  const spots = [];
  const sc = PLATE_SCREWS[o.plateScrew] || PLATE_SCREWS.tap;
  if (o.plate && !o.canopy) {
    if (shape === "square") { const s = half - 7; for (const [a, b] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) spots.push([a * s, b * s]); }
    else { const rs = (ro + half) / 2 - (shape === "hex" ? 0.5 : 0); for (let i = 0; i < (shape === "hex" ? 6 : 3); i++) { const a = (90 + (i * 360) / (shape === "hex" ? 6 : 3)) * D2R; spots.push([rs * Math.cos(a), rs * Math.sin(a)]); } }
    const deep = Math.min(10, (shape === "dome" ? H * 0.3 : H) - 2);
    for (const [x, y] of spots) kids.push(kid(cyl(sc.pilot, deep + 1), T(x, y, -1), true));
  }
  // felt pads under a base with no plate
  const feetAt = (rr) => [45, 135, 225, 315].map((a) => [rr * Math.cos(a * D2R), rr * Math.sin(a * D2R)]);
  const padR = hollow ? (ro + half) / 2 : half * 0.7;
  if (!o.plate && o.feet && !o.canopy) for (const [x, y] of feetAt(padR)) kids.push(kid(cyl(10.5, 2.2), T(x, y, -1), true));
  // ceiling canopy: two holes for the ceiling box's screws
  if (o.canopy) for (const s of [-1, 1]) kids.push(kid(cyl(4.5, H + 2), T((s * (+o.mountSpacing || 60)) / 2, 0, -1), true));
  // words on top (flat tops only)
  if (o.baseText && String(o.baseText).trim() && shape !== "dome") {
    const dep = Math.max(0.3, +o.textDepth || 0.8), y = -(half * 0.58), size = Math.max(3, +o.textSize || 9);
    const t = prim("text", { text: String(o.baseText).slice(0, 40), size, h: dep + (o.textMode === "raise" ? 0.01 : 1), font: o.textFont || "sans" });
    kids.push(kid(t, T(0, y, o.textMode === "raise" ? H - 0.01 : H - dep), o.textMode !== "raise"));
  }
  const node = { t: "group", children: kids, mods: threaded ? [threadMod([0, 0, zS - (J + 1) / 2], Dj / 2, pj, off)] : [] };
  const box = { lo: [-R, -R, 0], hi: [R, R, zS + (o.baseText && o.textMode === "raise" ? 1 : 0)] };
  // the bottom plate: countersunk screw holes, felt pads underneath
  let plate = null;
  if (o.plate && !o.canopy) {
    const t = 3, pk = [];
    pk.push(kid(shape === "round" || shape === "dome" ? cyl(D, t) : shape === "hex" ? prim("prism", { sides: 6, w: D, d: D, h: t }) : prim("box", { w: D, d: D, h: t, rv: D * 0.1 })));
    for (const [x, y] of spots) {
      pk.push(kid(cyl(sc.d + 2 * off + 0.2, t + 2), T(x, y, -1), true));
      pk.push(kid(prim("cone", { w: sc.head + 2 * off, d: sc.head + 2 * off, h: (sc.head + 2 * off) / 2, top: 0 }), T(x, y, -0.01), true));
    }
    if (o.feet) for (const [x, y] of feetAt(padR * 0.9)) pk.push(kid(cyl(10.5, 1.2), T(x, y, -1), true));
    plate = { t, node: { t: "group", children: pk, mods: [] }, box: { lo: [-R, -R, 0], hi: [R, R, t] } };
  }
  return { node, top: zS, box, plate };
}

// ------------------------------------------------------------------ clamp
function clampPart(o, k) {
  const { Dj, J, Db, threaded, pj, off, OD } = k;
  const G = Math.max(15, +o.clampGap || 50), reach = Math.max(30, +o.clampReach || 60), W = Math.max(Dj + 10, +o.clampW || 34);
  const Tj = J + 6, Tb = 14, Ws = Math.max(OD + 6, Dj + 12), x0 = -Ws / 2;
  const zb = -(Tj + G + Tb);
  // the C, seen from the side: spine at x0..x0+Ws, jaws out to reach
  const P = [[x0, zb], [reach, zb], [reach, zb + Tb], [x0 + Ws, zb + Tb], [x0 + Ws, -Tj], [reach, -Tj], [reach, 0], [x0, 0]];
  const kids = [kid(sideExtrude(P, W))];
  // stem socket on top over the spine, the cable out of the back
  kids.push(cylAt(Dj, -J - 1, 1, T(), true));
  const zc = -J - 1 - Db / 2;
  kids.push(cylAt(Db, zc - Db / 2, -J - 0.5, T(), true));
  kids.push(kid(cyl(Db, Ws), mul(T(0, 0, zc), Ry(-90)), true));
  // the screw that pinches the table, through the bottom jaw
  const Dsc = 12, psc = 2, xs = Math.min(reach - Dsc / 2 - 5, x0 + Ws + Dsc / 2 + 8 + (reach - x0 - Ws) / 3);
  kids.push(kid(cyl(Dsc + (threaded ? 0 : 2 * off), Tb + 2), T(xs, 0, zb - 1), true));
  const mods = threaded ? [threadMod([0, 0, -(J + 1) / 2], Dj / 2, pj, off), threadMod([xs, 0, zb + Tb / 2], Dsc / 2, psc, off)] : [];
  // the clamp screw: a knurled knob and a threaded rod (or a plain rod with a nut-free push fit)
  const tableT = Math.max(5, Math.min(G - 2, +o.tableT || 25)), Lr = Tb + G - 5, Hk = 12, Dk = 32;
  const sk = [cylAt(Dsc - (threaded ? 0 : 2 * off), -0.01, Lr), cylAt(Dk, -Hk, 0)];
  const notches = [];
  for (let i = 0; i < 12; i++) { const a = i * 30; notches.push(kid(cyl(5, Hk + 2), mul(Rz(a), T(Dk / 2 + 0.8, 0, -Hk - 1)))); }
  sk.push(kid(compound(notches), T(), true));
  const screw = { node: { t: "group", children: sk, mods: threaded ? [threadMod([0, 0, Lr / 2], Dsc / 2, psc, off)] : [] }, frame: T(xs, 0, -Tj - tableT - Lr), box: { lo: [-Dk / 2, -Dk / 2, -Hk], hi: [Dk / 2, Dk / 2, Lr] } };
  return { node: { t: "group", children: kids, mods }, box: { lo: [x0, -W / 2, zb], hi: [reach, W / 2, 0] }, screw, tableZ: -Tj, edge: x0 + Ws };
}

// ------------------------------------------------------------------ cable grips (hanging lamps)
function gripParts(k) {
  const { Dj, J, maleD, femaleD, threaded, pj, off, cableD } = k;
  const ch = Math.max(3, +cableD || 6) + 2 * off + 0.2, head = Dj + 10;
  // screws into the canopy: spigot up (local -z), a hex head below
  const mk = [cylAt(maleD, -J, 0.01), kid(prim("prism", { sides: 6, w: head, d: head, h: 8 })), cylAt(ch, -J - 1, 9, T(), true), kid(cyl(2.5, head / 2 + 1), mul(T(0, 0, 4), OUT), true)];
  const male = { node: { t: "group", children: mk, mods: threaded ? [threadMod([0, 0, -J / 2], Dj / 2, pj, off)] : [] }, box: { lo: [-head / 2, -head / 2, -J], hi: [head / 2, head / 2, 8] } };
  // caps the holder's spigot: open end at z = 0, closed end with the cable hole further on
  const cd = Dj + 8, ck = [cylAt(cd, -J - 6, 0), cylAt(femaleD, -J - 1, 1, T(), true), cylAt(ch, -J - 7, -J, T(), true), kid(cyl(2.5, cd / 2 + 1), mul(T(0, 0, -J - 3.5), OUT), true)];
  const cap = { node: { t: "group", children: ck, mods: threaded ? [threadMod([0, 0, -(J + 1) / 2], Dj / 2, pj, off)] : [] }, box: { lo: [-cd / 2, -cd / 2, -J - 6], hi: [cd / 2, cd / 2, 0] } };
  return { male, cap };
}

// ------------------------------------------------------------------ socket holder
function holderPart(o, S, k) {
  const { Dj, J, Db, maleD, threaded, pj, off, warn } = k;
  const strip = o.socket === "strip";
  const pocketD = strip ? 0 : o.socket === "puck" ? Math.max(20, +o.puckD || 56) + 2 * off : S.sd + 2 * off + 0.6;
  const depth = strip ? 0 : o.socket === "puck" ? Math.max(4, +o.puckH || 10) : S.depth;
  const floorT = S.nip ? 10 : 6, wallH = 2.5;
  const Dc = Math.max(pocketD + 2 * wallH, Dj + 8, strip ? (+o.stripCore || 30) + 8 : 0), Ls = 12, Ds = Dc + 3;
  const Hh = Math.max(floorT + depth + (strip ? 4 : 0), Ls + 6), pocketBot = Hh - depth;
  const kids = [cylAt(Dc, 0, Hh - Ls + 0.01), cylAt(Ds, Hh - Ls, Hh), cylAt(maleD, -J, 0.01)];
  // cable: a lead-in at the spigot's tip, then up the middle
  const nip = S.nip ? NIPPLES[S.nip] : null, Ln = nip ? floorT - 2 : 0;
  kids.push(cylAt(Db + 2, -J - 1, -J + 3, T(), true), cylAt(Db, -J + 2.5, nip ? pocketBot - Ln + 0.5 : strip ? Hh - 0.5 : pocketBot + 0.5, T(), true));
  const mods = [];
  if (threaded) mods.push(threadMod([0, 0, -J / 2], Dj / 2, pj, off));
  if (nip) {
    // the lamp pipe (nipple) the socket screws onto goes through the floor
    const threadedNip = o.nipple !== "plain";
    kids.push(cylAt(threadedNip ? nip.d : nip.d + 0.4 + 2 * off, pocketBot - Ln, pocketBot + 0.5, T(), true));
    if (threadedNip) mods.push(threadMod([0, 0, pocketBot - Ln / 2], nip.d / 2, nip.p, Math.min(off, 0.15)));
  }
  if (!strip) kids.push(cylAt(pocketD, pocketBot, Hh + 1, T(), true));
  // shade thread round the top
  if (threaded) mods.push(threadMod([0, 0, Hh - Ls / 2], Ds / 2, Math.max(1.5, +o.shadeP || 3), off));
  let mouth = pocketBot + (o.socket === "puck" ? depth : S.sh);
  let boxTop = Hh;
  if (strip) {
    // a column with channels for strip pieces, wires up the middle and out at the top
    const Dcol = Math.max(16, +o.stripCore || 30), Hs = Math.max(30, +o.stripH || 120), n = Math.max(2, Math.min(12, Math.round(+o.stripN || 4)));
    kids.push(cylAt(Dcol, Hh - 0.01, Hh + Hs), cylAt(Dcol + 6, Hh + Hs, Hh + Hs + 3));
    const ch = [];
    for (let i = 0; i < n; i++) ch.push(kid(prim("box", { w: 5, d: 10.5 + 2 * off, h: Hs - 6 }), mul(Rz((i * 360) / n), T(Dcol / 2 + 0.5, 0, Hh + 3))));
    kids.push(kid(compound(ch), T(), true));
    // the core is hollow for the wires; a hole at the top of each channel
    kids.push(cylAt(Math.min(Db, Dcol - 8), Hh - 1, Hh + Hs - 3, T(), true));
    mouth = Hh;
    boxTop = Hh + Hs + 3;
  }
  if (o.socket === "gu10") warn.push("GU10: the bulb sits in the cup; the GU10 socket's leads go down through the middle hole.");
  const R = Math.max(Ds, Dc) / 2 + (strip ? 3 : 0);
  return { node: { t: "group", children: kids, mods }, box: { lo: [-R, -R, -J], hi: [R, R, boxTop] }, Ds, Ls, bandZ: Hh - Ls, mouth, Hh };
}

// ------------------------------------------------------------------ shade
function shadePart(o, S, k) {
  const { Ds, Lc, threaded, off, bulbTop, bulbR, mouthZ, warn } = k;
  const wall = Math.max(0.8, +o.shadeWall || 1.6);
  const collarD = threaded ? Ds : Ds + 2 * off;
  const rco = Ds / 2 + 3;
  const kids = [], mods = [];
  let outline, box, printRot = I4();
  const holeTools = [];
  const pattern = o.pattern || "none";
  const lantern = o.shade === "lantern";
  const capStyle = o.fitting !== "spokes";
  if (capStyle) {
    // ---- a cap shade: the collar, then the shade grows out from it
    if (lantern) {
      const n = Math.max(4, Math.min(12, Math.round(+o.lanternSides || 6))), Rb = Math.max(rco + 10, o.shadeBot / 2), h = Math.max(30, +o.shadeH || 120);
      const kc = Math.cos(Math.PI / n), Ri = Rb - wall / kc;
      kids.push(kid({ t: "group", children: [kid(prim("prism", { sides: n, w: 2 * Rb, d: 2 * Rb, h })), kid(prim("prism", { sides: n, w: 2 * Ri, d: 2 * Ri, h }), T(0, 0, wall * 1.5), true)], mods: [] }));
      kids.push(cylAt(2 * rco, 0, Lc));
      windows(n, Rb * kc, wall, wall * 1.5 + h * 0.15, h * 0.85, 2 * Rb * Math.sin(Math.PI / n), holeTools);
      outline = [[rco, 0], [Rb, 0], [Rb, h]];
      box = { lo: [-Rb, -Rb, 0], hi: [Rb, Rb, h] };
    } else {
      outline = capOutline(o, rco);
      // the outline goes out from the collar; the wall is on its inside (toward the bulb)
      const innerIn = polyOffset(outline, wall);
      const P = [[collarD / 2 - 0.6, 0], ...outline, ...innerIn.slice().reverse().filter((q) => q[1] >= Math.min(wall, Lc - 1))];
      P.push([rco, Math.max(Lc, wall + 0.5)], [collarD / 2 - 0.6, Math.max(Lc, wall + 0.5)]);
      kids.push(kid(revolveNode(P)));
      const rmax = Math.max(...outline.map((q) => q[0])), zmax = Math.max(...outline.map((q) => q[1]));
      box = { lo: [-rmax, -rmax, 0], hi: [rmax, rmax, zmax] };
    }
    // heat out through vents round the collar
    if (o.vents) {
      const vr = rco + 5.5, n = 8, vt = [];
      for (let i = 0; i < n; i++) { const a = (i * 360) / n + 22.5; vt.push(kid(cyl(5, wall * 6 + 2), T(vr * Math.cos(a * D2R), vr * Math.sin(a * D2R), -1))); }
      holeTools.push(...vt);
    }
  } else {
    // ---- round the bulb: the wall from below the holder to above the bulb, spokes to the collar
    const zt = Math.max(bulbTop + 15, Lc + 20);
    if (lantern) {
      const n = Math.max(4, Math.min(12, Math.round(+o.lanternSides || 6))), Rb = Math.max(rco + 30, o.shadeBot / 2), h = Math.max(40, +o.shadeH || 160);
      const kc = Math.cos(Math.PI / n), Ri = Rb - wall / kc;
      kids.push(kid({ t: "group", children: [kid(prim("prism", { sides: n, w: 2 * Rb, d: 2 * Rb, h: h }), T(0, 0, zt - h)), kid(prim("prism", { sides: n, w: 2 * Ri, d: 2 * Ri, h: h + 2 }), T(0, 0, zt - h - 1), true)], mods: [] }));
      windows(n, Rb * kc, wall, zt - h * 0.85, zt - h * 0.15, 2 * Rb * Math.sin(Math.PI / n), holeTools);
      outline = [[Rb, zt - h], [Rb, zt]];
    } else {
      outline = aroundOutline(o, zt);
      // going up the outside, the inside is on the left going down: offset toward the axis
      const innerIn = polyOffset(outline, wall);
      kids.push(kid(revolveNode([...outline, ...innerIn.slice().reverse()])));
    }
    // the collar (a counterbore above the thread lets the socket through)
    kids.push(cylAt(2 * rco, 0, Lc + 3), cylAt(collarD + 1.5, Lc, Lc + 4, T(), true));
    // three spokes from the collar up to the top rim
    const nS = Math.max(4, Math.round(+o.lanternSides || 6));
    for (let i = 0; i < 3; i++) {
      const sa = i * 120 + 90;
      // a lantern's wall is nearer at the middle of a side than at a corner
      let rTop = outline[outline.length - 1][0] - wall / 2;
      if (lantern) { const step = 360 / nS, rel = (((sa - (90 + 180 / nS)) % step) + step) % step, dd = Math.min(rel, step - rel); rTop = (outline[1][0] * Math.cos(Math.PI / nS) - wall / 2) / Math.cos(dd * D2R); }
      const A = [rco - 1, Lc + 1], B = [rTop, zt - 2.5];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), ang = Math.atan2(B[1] - A[1], B[0] - A[0]) / D2R;
      kids.push(kid(prim("box", { w: L + 3, d: 4, h: 4 }), mul(Rz(sa), T((A[0] + B[0]) / 2, 0, (A[1] + B[1]) / 2), Ry(-ang), T(0, 0, -2))));
    }
    const rmax = Math.max(rco, ...outline.map((q) => q[0])), zmin = Math.min(0, ...outline.map((q) => q[1]));
    box = { lo: [-rmax, -rmax, zmin], hi: [rmax, rmax, zt] };
    printRot = Rx(180);
    // keep the shade off the bulb
    const rb = rAtZ(outline, Math.min(zt - 1, bulbTop - 10));
    if (rb != null && rb - wall < bulbR + 15) warn.push("The shade is close to the bulb: make it wider, or use a small LED bulb.");
  }
  // the threaded hole the holder screws into (above it, a cap shade's collar ends; a spoked one
  // has a wider counterbore)
  kids.push(cylAt(collarD, -1, capStyle ? Math.max(Lc, wall + 0.5) + 1 : Lc + 0.5, T(), true));
  if (threaded) mods.push(threadMod([0, 0, Lc / 2], Ds / 2, Math.max(1.5, +o.shadeP || 3), off));
  // patterns through the wall (revolved shades)
  if (pattern !== "none" && !lantern) {
    const zs = outline.map((q) => q[1]), z0 = Math.min(...zs), z1 = Math.max(...zs), rows = Math.max(1, Math.min(12, Math.round(+o.patternRows || 3))), n = Math.max(3, Math.min(48, Math.round(+o.patternN || 14)));
    const hd = Math.max(3, +o.holeD || 10);
    for (let rI = 0; rI < rows; rI++) {
      const z = z0 + (z1 - z0) * (0.2 + (0.6 * (rI + 0.5)) / rows);
      const rr = rAtZ(outline, z);
      if (rr == null || rr < rco + hd) continue;
      const circ = 2 * Math.PI * rr, nn = Math.min(n, Math.floor(circ / (hd * 1.6)));
      for (let i = 0; i < nn; i++) {
        const a = (i * 360) / nn + (rI % 2 ? 180 / nn : 0), len = wall * 6 + 6;
        const tool = pattern === "dots" ? cyl(hd, len) : pattern === "stars" ? prim("star", { points: 5, inner: 0.45, w: hd * 1.2, d: hd * 1.2, h: len }) : pattern === "hearts" ? prim("heart", { w: hd * 1.1, d: hd, h: len }) : prim("box", { w: Math.min(hd * 2.2, ((z1 - z0) / rows) * 0.8), d: hd * 0.45, h: len });
        holeTools.push(kid(tool, mul(Rz(a), T(rr - len / 2, 0, z), OUT, Rz(pattern === "slots" ? 0 : 90))));
      }
    }
  }
  if (holeTools.length) kids.push(kid(compound(holeTools), T(), true));
  if (mouthZ != null && capStyle && o.socket !== "puck" && o.socket !== "gu10" && o.socket !== "strip") {
    const rb = rAtZ(outline, Math.min(Math.max(...outline.map((q) => q[1])), mouthZ + 20));
    if (rb != null && rb - wall < bulbR + 12) warn.push("The shade is close to the bulb: make it wider near the top, or use a small LED bulb.");
  }
  return { node: { t: "group", children: kids, mods }, box, outline, printRot };
}
// window cut-outs through each side of a lantern
function windows(n, apothem, wall, z0, z1, w, out) {
  for (let i = 0; i < n; i++) {
    const a = 90 + 180 / n + (i * 360) / n;
    out.push(kid(prim("box", { w: wall * 4 + 4, d: w * 0.6, h: Math.max(4, z1 - z0) }), mul(Rz(a), T(apothem, 0, z0))));
  }
}

// ------------------------------------------------------------------ settings tidy-up
export function lampSettings(o0) {
  const o = { ...LAMP_DEFAULTS, ...(o0 || {}) };
  if (!Object.hasOwn(SOCKETS, o.socket)) o.socket = "e26"; // jumpstart-3d: own keys only ("constructor" from a file is no socket)
  if (!Object.hasOwn(PLATE_SCREWS, o.plateScrew)) o.plateScrew = "tap"; // jumpstart-3d
  if (!["stand", "clamp", "hang", "ceiling"].includes(o.mount)) o.mount = "stand";
  return o;
}
export function applyStyle(o, style) {
  return { ...o, ...(STYLE_PRESETS[style] || {}), style };
}
