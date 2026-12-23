// Sketch shapes: ready-made outlines to drop into a sketch (Sketch > Shapes): hearts, stars,
// lightning bolts, arrows, animals' paws, gears and more, so a design starts faster. Each is
// drawn with lines (straight sides, sharp corners) and smooth curves (splines) between them, so
// it extrudes cleanly and can be edited like anything drawn by hand.
//
// A shape is a list of closed loops; a loop is a list of points [x, y, k]: k = 0 a sharp corner,
// k = 1 a point a smooth curve passes through. Between two corners with no smooth points there is
// a straight line; with smooth points, a curve through them. A loop with no corners is one closed
// curve. Loops inside others become holes when extruded. Coordinates: y up, any size (they are
// scaled to the size you pick).

import { MORE_SHAPES } from "./sketchshapes_more.js";
import { trace } from "./shapekit.js";
import { SHAPE_DATA } from "./sketchshapes_data.js";

const PI = Math.PI;
const C = (x, y) => [x, y, 0];
const S = (x, y) => [x, y, 1];
const poly = (pts) => pts.map(([x, y]) => C(x, y));
const rot = (p, a) => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a), p[2]];
// points along a circle's arc from a0 to a1 (radians), ends excluded, smooth
const arc = (cx, cy, r, a0, a1, n = 8, rx = r) => { const out = []; for (let i = 1; i < n; i++) { const t = a0 + ((a1 - a0) * i) / n; out.push(S(cx + rx * Math.cos(t), cy + r * Math.sin(t))); } return out; };
// an arc with its ends as corners
const arcC = (cx, cy, r, a0, a1, n = 8, rx = r) => [C(cx + rx * Math.cos(a0), cy + r * Math.sin(a0)), ...arc(cx, cy, r, a0, a1, n, rx), C(cx + rx * Math.cos(a1), cy + r * Math.sin(a1))];
// a smooth closed curve from a polar radius
const polar = (rf, n = 40) => Array.from({ length: n }, (_, i) => { const t = (2 * PI * i) / n; const r = rf(t); return S(r * Math.cos(t), r * Math.sin(t)); });
const ellipse = (cx, cy, rx, ry, n = 16) => Array.from({ length: n }, (_, i) => { const t = (2 * PI * i) / n; return S(cx + rx * Math.cos(t), cy + ry * Math.sin(t)); });
const star = (n, inner, a0 = PI / 2) => Array.from({ length: 2 * n }, (_, i) => { const r = i % 2 ? inner : 1, t = a0 + (PI * i) / n; return C(r * Math.cos(t), r * Math.sin(t)); });
const ngon = (n, a0 = PI / 2) => Array.from({ length: n }, (_, i) => { const t = a0 + (2 * PI * i) / n; return C(Math.cos(t), Math.sin(t)); });
const mirrorX = (half) => { const back = half.slice().reverse().map(([x, y, k]) => [-x, y, k]); return [...half, ...back.filter((p, i) => !(i === 0 && Math.abs(p[0]) < 1e-9) && !(i === back.length - 1 && Math.abs(p[0]) < 1e-9))]; };
// a round-cornered rectangle: corners where straight meets round are smooth joins, so it's one curve
const rrect = (w, h, r, n = 4) => { const out = []; for (const [cx, cy, a] of [[w / 2 - r, -h / 2 + r, -PI / 2], [w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, PI / 2], [-w / 2 + r, -h / 2 + r, PI]]) { out.push(C(cx + r * Math.cos(a), cy + r * Math.sin(a))); out.push(...arc(cx, cy, r, a, a + PI / 2, n)); out.push(C(cx + r * Math.cos(a + PI / 2), cy + r * Math.sin(a + PI / 2))); } return out; };

// the outline of a shape given by an inside test, traced round from a middle point (every
// direction from there meets the outline once), as a smooth closed curve
function traced(inside, c, n = 96, reach = 1.5) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = (2 * PI * i) / n, dx = Math.cos(t), dy = Math.sin(t);
    let last = 0;
    for (let s = 0; s <= reach; s += 0.004) if (inside(c[0] + s * dx, c[1] + s * dy)) last = s;
    let lo = last, hi = last + 0.004;
    for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (inside(c[0] + m * dx, c[1] + m * dy)) lo = m; else hi = m; }
    out.push(S(c[0] + lo * dx, c[1] + lo * dy));
  }
  return out;
}

// the shapes: [id, name, group, loops]
const SHAPES = [];
// (dense: a shape whose curves need all their points, like many small petals: not thinned)
const add = (id, name, group, loops, dense = false) => SHAPES.push([id, name, group, loops, dense]);

// ---- fun
add("heart", "Heart", "Fun", [(() => {
  const h = (t) => [16 * Math.sin(t) ** 3, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)];
  const out = [C(...h(0))];
  for (let i = 1; i < 14; i++) out.push(S(...h((PI * i) / 14)));
  out.push(C(...h(PI)));
  for (let i = 1; i < 14; i++) out.push(S(...h(PI + (PI * i) / 14)));
  return out;
})()]);
add("star5", "Star", "Fun", [star(5, 0.4)]);
add("star5fat", "Chubby star", "Fun", [star(5, 0.58)]);
add("star6", "Six-point star", "Fun", [star(6, 0.58)]);
add("star8", "Eight-point star", "Fun", [star(8, 0.5)]);
add("sparkle", "Sparkle", "Fun", [(() => {
  // four points with sides curving in
  const out = [];
  for (let i = 0; i < 4; i++) {
    const a = PI / 2 + (i * PI) / 2;
    out.push(C(Math.cos(a), Math.sin(a)));
    const b = a + PI / 4, m = 0.2;
    out.push(S(0.48 * Math.cos(a + PI / 8), 0.48 * Math.sin(a + PI / 8)), S(m * Math.cos(b), m * Math.sin(b)), S(0.48 * Math.cos(a + (3 * PI) / 8), 0.48 * Math.sin(a + (3 * PI) / 8)));
  }
  return out;
})()]);
add("burst", "Burst", "Fun", [star(16, 0.75)]);
add("bolt", "Lightning bolt", "Fun", [poly([[0.15, 1], [-0.45, -0.05], [-0.02, -0.05], [-0.25, -1], [0.45, 0.2], [0.03, 0.2], [0.35, 1]])]);
add("moon", "Moon", "Fun", [(() => {
  // the outer circle from the upper horn round the left to the lower horn, then back up along a
  // smaller circle shifted right that passes through both horns
  const h = 1.15, hx = Math.cos(h), hy = Math.sin(h);
  const out = [C(hx, hy), ...arc(0, 0, 1, h, 2 * PI - h, 16), C(hx, -hy)];
  const cx = 0.55, r2 = Math.hypot(hx - cx, hy), b0 = 2 * PI + Math.atan2(-hy, hx - cx), b1 = Math.atan2(hy, hx - cx);
  for (let i = 1; i < 12; i++) { const t = b0 - ((b0 - b1) * i) / 12; out.push(S(cx + r2 * Math.cos(t), r2 * Math.sin(t))); }
  return out;
})()]);
add("cloud", "Cloud", "Fun", [traced((x, y) => (y >= -0.3 && y <= 0 && Math.abs(x) <= 0.65) || [[0.62, -0.02, 0.3], [0.25, 0.2, 0.38], [-0.22, 0.22, 0.42], [-0.62, -0.02, 0.3]].some(([cx, cy, r]) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r && y >= -0.3), [0, 0])]);
add("drop", "Raindrop", "Fun", [(() => {
  // a point at the top, straight-ish sides meeting a round bottom where they touch it
  const cy = -0.35, r = 0.6, t = Math.acos(r / (1 - cy)), out = [C(0, 1)];
  for (let i = 0; i <= 16; i++) { const a = PI / 2 + t + ((2 * PI - 2 * t) * i) / 16; out.push(S(r * Math.cos(a), cy + r * Math.sin(a))); }
  return out;
})()]);
add("flame", "Flame", "Fun", [[C(0.05, 1), S(0.45, 0.45), S(0.55, -0.1), S(0.42, -0.55), S(0.1, -0.78), S(-0.3, -0.72), S(-0.55, -0.35), S(-0.5, 0.1), S(-0.28, 0.42), C(-0.18, 0.62), S(-0.05, 0.38), S(0.05, 0.55)]]);
add("ghost", "Ghost", "Fun", [[C(0.6, 0.2), ...arc(0, 0.2, 0.6, 0, PI, 14), C(-0.6, 0.2), C(-0.6, -0.8), S(-0.45, -0.62), C(-0.3, -0.8), S(-0.15, -0.62), C(0, -0.8), S(0.15, -0.62), C(0.3, -0.8), S(0.45, -0.62), C(0.6, -0.8)], ellipse(-0.22, 0.25, 0.09, 0.13, 10), ellipse(0.22, 0.25, 0.09, 0.13, 10)]);
add("crown", "Crown", "Fun", [poly([[-0.8, -0.5], [0.8, -0.5], [0.8, 0.5], [0.4, 0.05], [0, 0.6], [-0.4, 0.05], [-0.8, 0.5]])]);
add("rocket", "Rocket", "Fun", [[C(0, 1), S(0.22, 0.75), S(0.3, 0.4), C(0.3, -0.25), C(0.55, -0.6), C(0.55, -0.85), C(0.2, -0.6), C(-0.2, -0.6), C(-0.55, -0.85), C(-0.55, -0.6), C(-0.3, -0.25), S(-0.3, 0.4), S(-0.22, 0.75)], ellipse(0, 0.25, 0.12, 0.12, 12)]);
add("ribbon", "Award ribbon", "Fun", [ellipse(0, 0.35, 0.45, 0.45, 20), poly([[-0.3, -0.17], [-0.05, -0.17], [-0.15, -0.95], [-0.3, -0.75], [-0.45, -0.85]]), poly([[0.05, -0.17], [0.3, -0.17], [0.45, -0.85], [0.3, -0.75], [0.15, -0.95]])]);
// ---- nature
add("leaf", "Leaf", "Nature", [(() => {
  // two arcs meeting in a point at each end, tipped over a little
  const R = Math.hypot(0.9, 1), a = Math.atan2(1, 0.9);
  return [C(0, 1), ...arc(0.9, 0, R, PI - a, PI + a, 10), C(0, -1), ...arc(-0.9, 0, R, -a, a, 10)].map((p) => rot(p, -PI / 5));
})()]);
add("flower4", "Flower (4 petals)", "Nature", [polar((t) => 0.6 + 0.4 * Math.cos(4 * t), 48)]);
add("flower5", "Flower (5 petals)", "Nature", [polar((t) => 0.62 + 0.38 * Math.cos(5 * t - PI / 2), 60)]);
add("flower8", "Flower (8 petals)", "Nature", [polar((t) => 0.75 + 0.25 * Math.cos(8 * t), 48)], true);
add("daisy", "Daisy (with middle)", "Nature", [polar((t) => 0.8 + 0.2 * Math.cos(12 * t), 72), ellipse(0, 0, 0.3, 0.3, 16)], true);
add("sun", "Sun", "Nature", [ellipse(0, 0, 0.5, 0.5, 20), ...Array.from({ length: 8 }, (_, i) => { const a = (i * PI) / 4; return [rot(C(0.62, -0.1), a), rot(C(1, 0), a), rot(C(0.62, 0.1), a)]; })]);
add("snowflake", "Snowflake", "Nature", [(() => {
  // one arm (its right half), mirrored and turned six times
  const half = [[0.06, 0.06 * Math.tan(PI / 6) + 0.0], [0.06, 0.45], [0.28, 0.62], [0.24, 0.68], [0.06, 0.55], [0.06, 0.75], [0.2, 0.88], [0.16, 0.93], [0.06, 0.84], [0.06, 0.98], [0, 1]];
  const arm = [...half, ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
  const out = [];
  for (let k = 0; k < 6; k++) for (const p of arm.slice(0, -1)) out.push(rot(C(p[0], p[1]), (-k * PI) / 3));
  return out;
})()]);
add("tree", "Pine tree", "Nature", [poly([[0, 1], [0.45, 0.4], [0.25, 0.4], [0.62, -0.2], [0.35, -0.2], [0.75, -0.7], [0.1, -0.7], [0.1, -1], [-0.1, -1], [-0.1, -0.7], [-0.75, -0.7], [-0.35, -0.2], [-0.62, -0.2], [-0.25, 0.4], [-0.45, 0.4]])]);
add("apple", "Apple", "Nature", [[C(0, 0.55), S(0.3, 0.72), S(0.62, 0.55), S(0.72, 0.1), S(0.6, -0.45), S(0.3, -0.75), C(0, -0.68), S(-0.3, -0.75), S(-0.6, -0.45), S(-0.72, 0.1), S(-0.62, 0.55), S(-0.3, 0.72)], poly([[0.02, 0.62], [0.12, 1], [0.2, 0.98], [0.1, 0.62]])]);
add("mushroom", "Mushroom", "Nature", [[C(0.8, 0), ...arc(0, 0, 0.8, 0, PI, 16), C(-0.8, 0), C(-0.2, 0), C(-0.22, -0.75), S(0, -0.82), C(0.22, -0.75), C(0.2, 0)]]);
add("fish", "Fish", "Nature", [[C(0.95, 0), S(0.6, 0.38), S(0.1, 0.45), S(-0.3, 0.25), C(-0.5, 0.05), C(-0.95, 0.42), C(-0.8, 0), C(-0.95, -0.42), C(-0.5, -0.05), S(-0.3, -0.25), S(0.1, -0.45), S(0.6, -0.38)], ellipse(0.55, 0.1, 0.07, 0.07, 10)]);
add("paw", "Paw print", "Nature", [[S(0, 0.1), S(0.32, -0.05), S(0.42, -0.4), S(0.2, -0.62), S(0, -0.55), S(-0.2, -0.62), S(-0.42, -0.4), S(-0.32, -0.05)], ellipse(-0.62, 0.25, 0.16, 0.21, 12), ellipse(-0.25, 0.6, 0.17, 0.22, 12), ellipse(0.25, 0.6, 0.17, 0.22, 12), ellipse(0.62, 0.25, 0.16, 0.21, 12)]);
add("cat", "Cat face", "Nature", [[C(-0.7, 0.95), S(-0.55, 0.62), S(-0.2, 0.7), S(0.2, 0.7), S(0.55, 0.62), C(0.7, 0.95), C(0.82, 0.3), S(0.82, -0.1), S(0.6, -0.55), S(0, -0.75), S(-0.6, -0.55), S(-0.82, -0.1), C(-0.82, 0.3)], ellipse(-0.3, 0.05, 0.1, 0.14, 10), ellipse(0.3, 0.05, 0.1, 0.14, 10)]);
add("bone", "Dog bone", "Nature", [(() => {
  // a bar (half-height h) with a round bulb (radius r) at each corner, centres at (±L, ±cy).
  // Going round clockwise from the top of the bar: the upper-right bulb from where it meets the
  // bar (about 220°) over the top down to its bottom (-90°), straight down the notch, the lower
  // bulb from its top (90°) round to the bar again; the left end is the same turned half round.
  const L = 0.68, cy = 0.24, r = 0.22, h = 0.1, ja = 2 * PI + Math.atan2(h - cy, -Math.sqrt(r * r - (cy - h) ** 2));
  const bulb = (ccy, a0, a1, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const t = a0 + ((a1 - a0) * i) / n; return [L + r * Math.cos(t), ccy + r * Math.sin(t), i === 0 || i === n ? 0 : 1]; });
  const right = [...bulb(cy, ja, -PI / 2), ...bulb(-cy, PI / 2, PI / 2 - (ja + PI / 2))];
  return [...right, ...right.map(([x, y, k]) => [-x, -y, k])];
})()]);

// ---- arrows & signs
add("arrow", "Arrow", "Arrows & signs", [poly([[-1, -0.22], [0.25, -0.22], [0.25, -0.55], [1, 0], [0.25, 0.55], [0.25, 0.22], [-1, 0.22]])]);
add("arrow2", "Double arrow", "Arrows & signs", [poly([[-1, 0], [-0.45, 0.5], [-0.45, 0.2], [0.45, 0.2], [0.45, 0.5], [1, 0], [0.45, -0.5], [0.45, -0.2], [-0.45, -0.2], [-0.45, -0.5]])]);
add("chevron", "Chevron", "Arrows & signs", [poly([[-0.6, 1], [-0.1, 1], [0.6, 0], [-0.1, -1], [-0.6, -1], [0.1, 0]])]);
add("curvearrow", "Curved arrow", "Arrows & signs", [(() => {
  const out = [], R1 = 0.75, R2 = 0.45, a0 = PI, a1 = PI / 6;
  out.push(C(R1 * Math.cos(a0), R1 * Math.sin(a0) - 0.3));
  for (let i = 1; i < 12; i++) { const t = a0 + ((a1 - a0) * i) / 12; out.push(S(R1 * Math.cos(t), R1 * Math.sin(t) - 0.3)); }
  const e1 = [R1 * Math.cos(a1), R1 * Math.sin(a1) - 0.3], e2 = [R2 * Math.cos(a1), R2 * Math.sin(a1) - 0.3], d = [Math.cos(a1 - PI / 2), Math.sin(a1 - PI / 2)], m = [(e1[0] + e2[0]) / 2, (e1[1] + e2[1]) / 2], w = [e1[0] - e2[0], e1[1] - e2[1]];
  out.push(C(...e1), C(e1[0] + w[0] * 0.5, e1[1] + w[1] * 0.5), C(m[0] + d[0] * 0.45, m[1] + d[1] * 0.45), C(e2[0] - w[0] * 0.5, e2[1] - w[1] * 0.5), C(...e2));
  for (let i = 1; i < 12; i++) { const t = a1 + ((a0 - a1) * i) / 12; out.push(S(R2 * Math.cos(t), R2 * Math.sin(t) - 0.3)); }
  out.push(C(R2 * Math.cos(a0), R2 * Math.sin(a0) - 0.3));
  return out;
})()]);
add("plus", "Plus", "Arrows & signs", [poly([[-0.3, 1], [0.3, 1], [0.3, 0.3], [1, 0.3], [1, -0.3], [0.3, -0.3], [0.3, -1], [-0.3, -1], [-0.3, -0.3], [-1, -0.3], [-1, 0.3], [-0.3, 0.3]])]);
add("cross", "X mark", "Arrows & signs", [poly([[-0.3, 1], [0.3, 1], [0.3, 0.3], [1, 0.3], [1, -0.3], [0.3, -0.3], [0.3, -1], [-0.3, -1], [-0.3, -0.3], [-1, -0.3], [-1, 0.3], [-0.3, 0.3]]).map((p) => rot(p, PI / 4))]);
add("check", "Check mark", "Arrows & signs", [poly([[-1, 0.05], [-0.7, 0.35], [-0.3, -0.05], [0.7, 0.95], [1, 0.65], [-0.3, -0.65]])]);
add("pin", "Map pin", "Arrows & signs", [(() => {
  const cy = 0.35, r = 0.6, t = Math.acos(r / (1 + cy)), out = [C(0, -1)];
  for (let i = 0; i <= 18; i++) { const a = -PI / 2 + t + ((2 * PI - 2 * t) * i) / 18; out.push(S(r * Math.cos(a), cy + r * Math.sin(a))); }
  return out;
})(), ellipse(0, 0.35, 0.24, 0.24, 14)]);
add("bubble", "Speech bubble", "Arrows & signs", [(() => {
  // a round-cornered box with a tail at the bottom left
  const w = 1, h = 0.65, r = 0.28, yc = 0.2, out = [];
  out.push(C(-0.45, yc - h), C(-0.7, yc - h - 0.45), C(-0.15, yc - h));
  out.push(C(w - r, yc - h), ...arc(w - r, yc - h + r, r, -PI / 2, 0, 4), C(w, yc - h + r));
  out.push(C(w, yc + h - r), ...arc(w - r, yc + h - r, r, 0, PI / 2, 4), C(w - r, yc + h));
  out.push(C(-w + r, yc + h), ...arc(-w + r, yc + h - r, r, PI / 2, PI, 4), C(-w, yc + h - r));
  out.push(C(-w, yc - h + r), ...arc(-w + r, yc - h + r, r, PI, (3 * PI) / 2, 4), C(-w + r, yc - h));
  return out;
})()]);
add("tag", "Tag", "Arrows & signs", [poly([[-1, 0], [-0.55, 0.5], [1, 0.5], [1, -0.5], [-0.55, -0.5]]), ellipse(-0.5, 0, 0.12, 0.12, 12)]);
add("bookmark", "Ribbon banner", "Arrows & signs", [poly([[-0.5, 1], [0.5, 1], [0.5, -1], [0, -0.55], [-0.5, -1]])]);
add("stop", "Octagon (stop)", "Arrows & signs", [ngon(8, PI / 8)]);
add("shield", "Shield", "Arrows & signs", [[C(-0.8, 0.9), S(-0.4, 1), C(0, 0.85), S(0.4, 1), C(0.8, 0.9), S(0.78, 0.2), S(0.55, -0.45), S(0.25, -0.8), C(0, -1), S(-0.25, -0.8), S(-0.55, -0.45), S(-0.78, 0.2)]]);

// ---- geometry
add("triangle", "Triangle", "Geometry", [ngon(3)]);
add("righttri", "Right triangle", "Geometry", [poly([[-1, -1], [1, -1], [-1, 1]])]);
add("diamond", "Diamond", "Geometry", [poly([[0, 1], [0.65, 0], [0, -1], [-0.65, 0]])]);
add("pentagon", "Pentagon", "Geometry", [ngon(5)]);
add("hexagon", "Hexagon", "Geometry", [ngon(6, 0)]);
add("trapezoid", "Trapezoid", "Geometry", [poly([[-1, -0.6], [1, -0.6], [0.55, 0.6], [-0.55, 0.6]])]);
add("parallelogram", "Parallelogram", "Geometry", [poly([[-1, -0.55], [0.55, -0.55], [1, 0.55], [-0.55, 0.55]])]);
add("kite", "Kite", "Geometry", [poly([[0, 1], [0.6, 0.35], [0, -1], [-0.6, 0.35]])]);
add("semicircle", "Semicircle", "Geometry", [arcC(0, -0.5, 1, 0, PI, 16)]);
add("quarter", "Quarter circle", "Geometry", [[C(-0.5, -0.5), ...arcC(-0.5, -0.5, 1, 0, PI / 2, 10)]]);
add("pie", "Pie slice (three quarters)", "Geometry", [[C(0, 0), ...arcC(0, 0, 1, PI / 4, 2 * PI - PI / 4, 24)]]);
add("oval", "Oval", "Geometry", [ellipse(0, 0, 1, 0.62, 24)]);
add("egg", "Egg", "Geometry", [polar((t) => 0.8 / (1 + 0.18 * Math.sin(t)), 32).map(([x, y, k]) => [x * 0.78, y, k])]);
add("ring", "Ring (donut)", "Geometry", [ellipse(0, 0, 1, 1, 28), ellipse(0, 0, 0.55, 0.55, 20)]);
add("squircle", "Rounded square", "Geometry", [rrect(2, 2, 0.45, 4)]);
add("hourglass", "Hourglass", "Geometry", [poly([[-0.65, 1], [0.65, 1], [0.08, 0], [0.65, -1], [-0.65, -1], [-0.08, 0]])]);
add("bowtie", "Bow tie", "Geometry", [poly([[-1, 0.6], [-0.15, 0.15], [0.15, 0.15], [1, 0.6], [1, -0.6], [0.15, -0.15], [-0.15, -0.15], [-1, -0.6]])]);

// ---- things
add("house", "House", "Things", [poly([[0, 1], [0.95, 0.15], [0.7, 0.15], [0.7, -0.9], [0.2, -0.9], [0.2, -0.35], [-0.2, -0.35], [-0.2, -0.9], [-0.7, -0.9], [-0.7, 0.15], [-0.95, 0.15]])]);
add("gear", "Gear", "Things", [(() => {
  const n = 12, out = [], ro = 1, ri = 0.8;
  for (let i = 0; i < n; i++) {
    const a = (2 * PI * i) / n, s = (2 * PI) / n;
    for (const [r, f] of [[ri, -0.5], [ro, -0.3], [ro, 0.05], [ri, 0.25]]) out.push(C(r * Math.cos(a + f * s), r * Math.sin(a + f * s)));
  }
  return out;
})(), ellipse(0, 0, 0.32, 0.32, 16)]);
add("puzzle", "Puzzle piece", "Things", [(() => {
  // a square with a round knob on the top and right, and a round dent in the bottom and left
  const s = 0.6, r = 0.22, out = [];
  const bump = (cx, cy, a0, a1) => { for (let i = 1; i < 12; i++) { const t = a0 + ((a1 - a0) * i) / 12; out.push(S(cx + r * Math.cos(t), cy + r * Math.sin(t))); } };
  out.push(C(-s, -s), C(-r, -s)); bump(0, -s, PI, 0); // dent: the arc goes up into the square
  out.push(C(r, -s), C(s, -s), C(s, -r)); bump(s, 0, -PI / 2, PI / 2); // knob out to the right
  out.push(C(s, r), C(s, s), C(r, s)); bump(0, s, 0, PI); // knob up
  out.push(C(-r, s), C(-s, s), C(-s, r)); bump(-s, 0, PI / 2, -PI / 2); // dent in from the left
  out.push(C(-s, -r));
  return out;
})()]);
add("bell", "Bell", "Things", [[C(-0.85, -0.6), C(0.85, -0.6), S(0.6, -0.3), S(0.55, 0.3), S(0.35, 0.72), S(0, 0.82), S(-0.35, 0.72), S(-0.55, 0.3), S(-0.6, -0.3)], ellipse(0, -0.75, 0.16, 0.12, 12)]);
add("note", "Music note", "Things", [(() => {
  // a tilted oval head, a stem up its right side and a flag
  const cx = -0.3, cy = -0.62, rx = 0.32, ry = 0.24, tilt = 0.35;
  const E = (t) => { const x = rx * Math.cos(t), y = ry * Math.sin(t); return [cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)]; };
  const sx = E(0)[0]; // the stem runs up from the head's right side
  const out = [C(sx - 0.12, E(0.9)[1] + 0.02), C(sx - 0.12, 1), C(sx, 1), S(sx + 0.3, 0.72), S(sx + 0.42, 0.35), C(sx + 0.3, 0.05), S(sx + 0.25, 0.4), S(sx + 0.05, 0.58), C(sx, 0.6), C(sx, E(0)[1])];
  for (let i = 1; i < 16; i++) out.push(S(...E(-(2 * PI - 0.9) * i / 16)));
  return out;
})()]);
add("umbrella", "Umbrella", "Things", [[C(1, 0.1), ...arc(0, 0.1, 1, 0, PI, 16), C(-1, 0.1), S(-0.75, 0.2), C(-0.5, 0.1), S(-0.28, 0.2), C(-0.06, 0.1), C(-0.06, -0.68), S(-0.12, -0.74), S(-0.2, -0.7), C(-0.22, -0.62), C(-0.34, -0.62), S(-0.3, -0.8), S(-0.12, -0.9), S(0.04, -0.78), C(0.06, -0.68), C(0.06, 0.1), S(0.28, 0.2), C(0.5, 0.1), S(0.75, 0.2)]]);
add("lock", "Padlock", "Things", [[C(-0.7, -0.9), C(0.7, -0.9), C(0.7, 0.15), C(0.48, 0.15), C(0.48, 0.42), ...arc(0, 0.42, 0.48, 0, PI, 12), C(-0.48, 0.42), C(-0.48, 0.15), C(-0.7, 0.15)], [C(-0.3, 0.15), C(0.3, 0.15), C(0.3, 0.42), ...arc(0, 0.42, 0.3, 0, PI, 10), C(-0.3, 0.42)], ellipse(0, -0.35, 0.12, 0.12, 10)]);
add("key", "Key", "Things", [(() => {
  // a round bow on the left, a shaft to the right with two teeth below
  const cx = -0.55, r = 0.42, a = Math.asin(0.125 / r), out = [C(cx + r * Math.cos(a), 0.125)];
  for (let i = 1; i < 18; i++) { const t = a + ((2 * PI - 2 * a) * i) / 18; out.push(S(cx + r * Math.cos(t), r * Math.sin(t))); }
  out.push(C(cx + r * Math.cos(a), -0.125), C(0.27, -0.125), C(0.27, -0.4), C(0.42, -0.4), C(0.42, -0.26), C(0.55, -0.26), C(0.55, -0.4), C(0.7, -0.4), C(0.7, -0.125), C(1, -0.125), C(1, 0.125));
  return out;
})(), ellipse(-0.55, 0, 0.17, 0.17, 12)]);

// the kinds, in the order the picker lists them (a few first-set shapes move to a better kind)
export const SHAPE_GROUPS = ["Fun", "Holidays", "Animals", "Nature", "Weather", "Food", "Sports", "Music", "Aerospace", "Automotive", "Computer", "Tools", "Buildings", "Signs", "Geometry"];
const KIND = { "Arrows & signs": "Signs", Things: "Fun" };
const MOVE = { bolt: "Weather", moon: "Weather", cloud: "Weather", drop: "Weather", sun: "Weather", snowflake: "Weather", umbrella: "Weather", ghost: "Holidays", bell: "Holidays", rocket: "Aerospace", apple: "Food", fish: "Animals", paw: "Animals", cat: "Animals", bone: "Animals", note: "Music", gear: "Tools", lock: "Tools", key: "Tools", house: "Buildings", flame: "Fun" };
// a shape's loops scaled into a box with its larger side 1, centred
function normalise(loops, dense) {
  loops = loops.filter((l) => Array.isArray(l) && l.length >= 3).map((l) => l.filter((p) => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of loops) for (const [x, y] of l) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const s = 1 / Math.max(x1 - x0, y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  // (repeated points next to each other dropped, and curves thinned to the points they need:
  // fewer points to see and drag, the same smooth shape)
  return loops.map((l) => (dense ? (q) => q : thin)(l.map(([x, y, k]) => [(x - cx) * s, (y - cy) * s, k ? 1 : 0]).filter((p, i, A) => Math.hypot(p[0] - A[(i + A.length - 1) % A.length][0], p[1] - A[(i + A.length - 1) % A.length][1]) > 1e-6)));
}
const unflat = (a) => { const out = []; for (let i = 0; i < a.length; i += 3) out.push([a[i], a[i + 1], a[i + 2]]); return out; };
// a shape: { id, name, group, loops } (the loops of a shape made from parts are traced the
// first time they are wanted)
function entry(id, name, group, make) {
  let loops = null;
  return { id, name, group, get loops() { return loops || (loops = make()); } };
}
export const SKETCH_SHAPES = [
  ...SHAPES.map(([id, name, group, loops, dense]) => entry(id, name, MOVE[id] || KIND[group] || group, () => normalise(loops, dense))),
  // (traced ahead of time by tools/make_sketch_shapes.mjs into sketchshapes_data.js)
  ...MORE_SHAPES.map(([id, name, group, f]) => entry(id, name, group, () => (!globalThis.__SKETCH_SHAPES_NO_DATA__ && SHAPE_DATA[id] ? SHAPE_DATA[id].map(unflat) : normalise(trace(f), false)))),
].sort((a, b) => SHAPE_GROUPS.indexOf(a.group) - SHAPE_GROUPS.indexOf(b.group));
export const shapeById = (id) => SKETCH_SHAPES.find((s) => s.id === id) || SKETCH_SHAPES[0];

// fewer smooth points: along each curve, a point closer than `gap` (10% of the shape's size) to
// the last one kept is left out: fewer points to see and drag, the same even, smooth shape. A
// curve keeps at least 2 points between its corners (16 all round a loop with none).
function thin(loop, gap = 0.1) {
  const n = loop.length, corners = loop.map((p, i) => (p[2] ? -1 : i)).filter((i) => i >= 0);
  // keep every step-th point of a run (its ends always), the step as big as the gap allows
  const sparse = (run, min) => {
    const inner = run.length - 2;
    if (inner <= min) return run;
    let len = 0;
    for (let i = 1; i < run.length; i++) len += Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]);
    const want = Math.max(min, Math.min(inner, Math.round(len / gap) - 1));
    const out = [run[0]];
    for (let k = 1; k <= want; k++) out.push(run[Math.round((k * (run.length - 1)) / (want + 1))]);
    out.push(run[run.length - 1]);
    return out;
  };
  if (!corners.length) return sparse([...loop, loop[0]], 16).slice(0, -1);
  const out = [];
  for (let j = 0; j < corners.length; j++) {
    const a = corners[j], b = corners[(j + 1) % corners.length], run = [loop[a]];
    for (let i = (a + 1) % n; i !== b; i = (i + 1) % n) run.push(loop[i]);
    run.push(loop[b]);
    out.push(...(run.length > 2 ? sparse(run, 2) : run).slice(0, -1));
  }
  return out;
}
// a shape placed: centred at c, its larger side `size`, turned by `angle` (radians), optionally
// mirrored. Returns loops of points in sketch coordinates.
export function placeShape(shape, c, size, angle = 0, flip = false) {
  return shape.loops.map((l) => l.map(([x, y, k]) => {
    if (flip) x = -x;
    const X = x * size, Y = y * size, ca = Math.cos(angle), sa = Math.sin(angle);
    return [c[0] + X * ca - Y * sa, c[1] + X * sa + Y * ca, k];
  }));
}
// a loop as runs: [{ t: "line", pts: [a, b] }, { t: "curve", pts: [a, ..., b] }] or one closed curve
export function loopRuns(loop) {
  const n = loop.length, corners = loop.map((p, i) => (p[2] ? -1 : i)).filter((i) => i >= 0);
  if (!corners.length) return [{ t: "closed", pts: loop.map((p) => [p[0], p[1]]) }];
  const runs = [];
  for (let j = 0; j < corners.length; j++) {
    const a = corners[j], b = corners[(j + 1) % corners.length];
    const pts = [loop[a]];
    for (let i = (a + 1) % n; i !== b; i = (i + 1) % n) pts.push(loop[i]);
    pts.push(loop[b]);
    runs.push({ t: pts.length === 2 ? "line" : "curve", pts: pts.map((p) => [p[0], p[1]]), a, b });
  }
  return runs;
}
// a placed shape's loops as sketch entities: lines between corners, a curve (spline) through the
// smooth points between two corners, or one closed curve for a loop with no corners. addPt makes
// a sketch point and returns its id; newId makes an entity id.
export function shapeEntities(loops, addPt, newId) {
  const ents = [];
  for (const loop of loops) {
    const runs = loopRuns(loop);
    if (runs.length === 1 && runs[0].t === "closed") { ents.push({ id: newId(), t: "spline", pts: runs[0].pts.map(addPt), closed: true }); continue; }
    const ids = new Map();
    const corner = (i) => { if (!ids.has(i)) ids.set(i, addPt([loop[i][0], loop[i][1]])); return ids.get(i); };
    for (const r of runs) {
      const a = corner(r.a), b = corner(r.b);
      if (r.t === "line") ents.push({ id: newId(), t: "line", a, b });
      else ents.push({ id: newId(), t: "spline", pts: [a, ...r.pts.slice(1, -1).map(addPt), b] });
    }
  }
  return ents;
}
// an SVG picture of a shape (for the picker): path data in a 0..100 box
export function shapeSvgPath(shape) {
  let d = "";
  for (const l of shape.loops) {
    const P = l.map(([x, y]) => [50 + x * 88, 50 - y * 88]);
    d += "M" + P.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L") + "Z";
  }
  return d;
}
