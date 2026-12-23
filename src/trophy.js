// Trophy Maker (Makers): build a trophy from a base, a riser and a topper (over 100 ready-made
// designs: sports, school and science, arts, awards and fun), add the words on the front, a light
// (tea light, LED strip or a coin cell and LED) and something that moves (the topper spins, swaps
// or bobbles on a spring), and it goes into the design as shapes you can edit: one body per part
// (base, riser, topper, raised words, light parts) in a group folder, each a group of ordinary
// shapes that Ungroup takes apart.
//
// Sizes in mm. Every design stands on z = 0, centred, front facing -y. Toppers use "M" for the
// metal (Gold / Silver / Bronze or a colour you pick), bases "B" for the base colour.
import * as THREE from "three";
import { el, uid } from "./util.js";
import { store, nextSeq, IDENTITY } from "./store.js";
import { PRIM_DEFAULTS, nextName, nextFolderName } from "./ops.js";
import { PARTS, partMatrix } from "./kits.js";
import { traceImage } from "./trace.js";
import { cleanTrophy } from "./makerguard.js"; // jumpstart-3d

const { C, X, Y, N, box, cyl, ocyl, ball, egg, cone, ocone, hemi, ohemi, tube, torus, wedge, roof, rroof, pyr, prism, caps, ocaps, star, heart, parab, gem, text, hole } = PARTS;
const M = "M", B = "B", A = "A"; // metal, base colour, accent (the other metal)
const t = (str, size, h, c, col, rot = N, font = "sans") => ["text", { text: str, size, h, font }, c, rot, col];
const FX = [90, 0, 0]; // a flat shape stood up to face the front
const rng = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// ------------------------------------------------------------------ toppers (S = height, ~50)
// [id, name, category, (S) => parts]
const TOPPERS = [
  // sports
  ["basketball", "Basketball", "sports", (S) => { const d = S * 0.8, z = S * 0.5; return [ball(d, [0, 0, z], C.orange), torus(d * 1.005, d * 0.035, [0, 0, z], C.black), torus(d * 1.005, d * 0.035, [0, 0, z], C.black, [90, 0, 0]), torus(d * 1.005, d * 0.035, [0, 0, z], C.black, [0, 90, 0]), cyl(d * 0.35, S * 0.12, [0, 0, S * 0.06], M)]; }],
  ["soccer", "Soccer ball", "sports", (S) => { const d = S * 0.8, z = S * 0.5, r = d / 2; const spots = [[0, 0, 1], [0, 0, -1], ...rng(5, (i) => { const a = (i * 72 * Math.PI) / 180; return [0.89 * Math.cos(a), 0.89 * Math.sin(a), 0.45]; }), ...rng(5, (i) => { const a = ((i * 72 + 36) * Math.PI) / 180; return [0.89 * Math.cos(a), 0.89 * Math.sin(a), -0.45]; })]; return [ball(d, [0, 0, z], C.white), ...spots.map((v) => ball(d * 0.27, [v[0] * r * 0.8, v[1] * r * 0.8, z + v[2] * r * 0.8], C.black)), cyl(d * 0.35, S * 0.12, [0, 0, S * 0.06], M)]; }],
  ["football", "Football", "sports", (S) => [egg(S * 0.55, S * 0.55, S * 0.95, [0, 0, S * 0.5], C.brown, [0, 30, 0]), box(S * 0.04, S * 0.3, S * 0.04, [-S * 0.11, -S * 0.25, S * 0.6], C.white, [0, 30, 0]), ...rng(4, (i) => box(S * 0.14, S * 0.04, S * 0.03, [-S * 0.11 + (i - 1.5) * S * 0.06, -S * 0.26, S * 0.6 - (i - 1.5) * S * 0.1], C.white, [0, 30, 90])), cyl(S * 0.3, S * 0.1, [0, 0, S * 0.05], M)]],
  ["baseball", "Baseball", "sports", (S) => { const d = S * 0.75, z = S * 0.5; return [ball(d, [0, 0, z], C.white), torus(d * 1.0, d * 0.04, [-d * 0.18, 0, z], C.red, [0, 90, 0]), torus(d * 1.0, d * 0.04, [d * 0.18, 0, z], C.red, [0, 90, 0]), ...rng(2, (i) => box(S * 0.08, S * 0.65, S * 0.08, [(i ? 1 : -1) * S * 0.3, 0, S * 0.3], M, [0, i ? -20 : 20, 0])), cyl(d * 0.35, S * 0.12, [0, 0, S * 0.06], M)]; }],
  ["softball", "Softball & bat", "sports", (S) => [ball(S * 0.45, [S * 0.15, 0, S * 0.24], C.yellow), torus(S * 0.45, S * 0.025, [S * 0.15, 0, S * 0.24], C.red, [0, 90, 0]), ocone(S * 0.12, S * 0.12, S * 0.9, [-S * 0.12, 0, S * 0.5], M, [0, -12, 0], 0.4)]],
  ["tennis", "Tennis racket & ball", "sports", (S) => [ocyl(S * 0.55, S * 0.06, S * 0.7, [0, 0, S * 0.62], M, FX), ocyl(S * 0.47, S * 0.08, S * 0.62, [0, 0, S * 0.62], M, FX).slice(0, 5).concat([true]), ...rng(5, (i) => box(S * 0.01 + 0.6, S * 0.04, S * 0.6, [(i - 2) * S * 0.09, 0, S * 0.62], C.white)), ...rng(5, (i) => box(S * 0.45, S * 0.04, S * 0.01 + 0.6, [0, 0, S * 0.62 + (i - 2) * S * 0.11], C.white)), box(S * 0.06, S * 0.06, S * 0.3, [0, 0, S * 0.15], M), ball(S * 0.22, [S * 0.33, -S * 0.05, S * 0.11], C.lime)]],
  ["volleyball", "Volleyball", "sports", (S) => { const d = S * 0.8, z = S * 0.5; return [ball(d, [0, 0, z], C.white), torus(d * 1.005, d * 0.03, [0, 0, z], C.blue, [0, 90, 0]), torus(d * 0.78, d * 0.03, [0, 0, z + d * 0.3], C.yellow), torus(d * 0.78, d * 0.03, [0, 0, z - d * 0.3], C.yellow), cyl(d * 0.35, S * 0.12, [0, 0, S * 0.06], M)]; }],
  ["golf", "Golf ball on tee", "sports", (S) => [cone(S * 0.2, S * 0.5, [0, 0, S * 0.25], C.white, [180, 0, 0], 0.15), cyl(S * 0.24, S * 0.04, [0, 0, S * 0.5], C.white), ball(S * 0.45, [0, 0, S * 0.74], C.white), ...rng(8, (i) => { const a = (i * 45 * Math.PI) / 180; return hole(ball(S * 0.07, [Math.cos(a) * S * 0.22, Math.sin(a) * S * 0.22, S * 0.74], C.white)); })]],
  ["hockey", "Hockey stick & puck", "sports", (S) => [box(S * 0.07, S * 0.07, S * 0.85, [-S * 0.08, 0, S * 0.5], M, [0, 18, 0]), box(S * 0.35, S * 0.08, S * 0.09, [S * 0.08, 0, S * 0.05], M, [0, -8, 0]), cyl(S * 0.3, S * 0.1, [S * 0.25, -S * 0.2, S * 0.05], C.black)]],
  ["bowling-pin", "Bowling pin", "sports", (S) => [egg(S * 0.38, S * 0.38, S * 0.55, [0, 0, S * 0.3], C.white), cyl(S * 0.16, S * 0.2, [0, 0, S * 0.65], C.white), ball(S * 0.24, [0, 0, S * 0.82], C.white), torus(S * 0.19, S * 0.035, [0, 0, S * 0.62], C.red), torus(S * 0.18, S * 0.035, [0, 0, S * 0.69], C.red), cyl(S * 0.25, S * 0.06, [0, 0, S * 0.03], C.white)]],
  ["bowling-ball", "Bowling ball", "sports", (S) => [ball(S * 0.8, [0, 0, S * 0.5], C.purple), hole(cyl(S * 0.08, S * 0.3, [-S * 0.07, -S * 0.32, S * 0.65], C.purple, [80, 0, 0])), hole(cyl(S * 0.08, S * 0.3, [S * 0.07, -S * 0.32, S * 0.65], C.purple, [80, 0, 0])), hole(cyl(S * 0.09, S * 0.3, [0, -S * 0.34, S * 0.48], C.purple, [80, 0, 0])), cyl(S * 0.3, S * 0.12, [0, 0, S * 0.06], M)]],
  ["swim", "Swimming wave", "sports", (S) => [...rng(3, (i) => ocyl(S * 0.36, S * 0.36, S * 0.2, [(i - 1) * S * 0.3, 0, S * (0.4 + (i % 2) * 0.15)], C.sky, FX)), ...rng(3, (i) => hole(ocyl(S * 0.24, S * 0.24, S * 0.25, [(i - 1) * S * 0.3 + S * 0.05, 0, S * (0.33 + (i % 2) * 0.15)], C.sky, FX))), box(S * 0.95, S * 0.2, S * 0.25, [0, 0, S * 0.13], C.blue)]],
  ["shoe", "Running shoe", "sports", (S) => [box(S * 0.9, S * 0.32, S * 0.1, [0, 0, S * 0.05], C.white, N, 2), ocaps(S * 0.8, S * 0.3, S * 0.25, [S * 0.02, 0, S * 0.2], M), box(S * 0.3, S * 0.3, S * 0.32, [-S * 0.28, 0, S * 0.25], M, N, 3), ...rng(3, (i) => box(S * 0.03, S * 0.31, S * 0.02, [-S * 0.05 + i * S * 0.08, 0, S * 0.33], C.white))]],
  ["flag", "Finish flag", "sports", (S) => [cyl(S * 0.05, S * 0.95, [-S * 0.3, 0, S * 0.48], A), ...rng(12, (i) => box(S * 0.15, S * 0.03, S * 0.13, [-S * 0.2 + (i % 4) * S * 0.15, 0, S * 0.88 - Math.floor(i / 4) * S * 0.13], (i + Math.floor(i / 4)) % 2 ? C.black : C.white)), cyl(S * 0.25, S * 0.05, [-S * 0.3, 0, S * 0.025], A)]],
  ["bike", "Bike wheel", "sports", (S) => [torus(S * 0.8, S * 0.07, [0, 0, S * 0.45], C.black, FX), torus(S * 0.68, S * 0.04, [0, 0, S * 0.45], M, FX), ...rng(6, (i) => box(S * 0.02, S * 0.02, S * 0.66, [0, 0, S * 0.45], M, [0, i * 30, 0])), ocyl(S * 0.12, S * 0.12, S * 0.1, [0, 0, S * 0.45], M, FX), box(S * 0.12, S * 0.12, S * 0.06, [0, 0, S * 0.03], M)]],
  ["belt", "Karate belt", "sports", (S) => [torus(S * 0.6, S * 0.12, [0, 0, S * 0.45], C.black, FX), box(S * 0.2, S * 0.14, S * 0.16, [0, -S * 0.05, S * 0.15], C.black), box(S * 0.08, S * 0.12, S * 0.32, [-S * 0.1, -S * 0.05, S * 0.07], C.black, [0, 15, 0]), box(S * 0.08, S * 0.12, S * 0.32, [S * 0.1, -S * 0.05, S * 0.07], C.black, [0, -15, 0])]],
  ["gymnast", "Gymnastics star", "sports", (S) => [star(S * 0.85, S * 0.12, [0, 0, S * 0.5], M, FX), ball(S * 0.14, [0, -S * 0.08, S * 0.62], C.white), cyl(S * 0.12, S * 0.1, [0, 0, S * 0.05], M)]],
  ["megaphone", "Cheer megaphone", "sports", (S) => [cone(S * 0.5, S * 0.8, [0, 0, S * 0.45], M, [0, -60, 0], 0.25), hole(cone(S * 0.42, S * 0.82, [S * 0.02, 0, S * 0.46], M, [0, -60, 0], 0.2)), torus(S * 0.5, S * 0.05, [-S * 0.34, 0, S * 0.25], C.red, [0, -60, 0])]],
  ["skateboard", "Skateboard", "sports", (S) => { const th = 20 * Math.PI / 180, zc = S * 0.6, at = (x, z) => [x * Math.cos(th) - z * Math.sin(th), 0, zc + x * Math.sin(th) + z * Math.cos(th)]; return [box(S * 0.9, S * 0.26, S * 0.05, [0, 0, zc], M, [0, -20, 0], 2), ...[-1, 1].map((k) => box(S * 0.08, S * 0.2, S * 0.05, at(k * S * 0.3, -S * 0.045), C.silver, [0, -20, 0])), ...[-1, 1].flatMap((k) => [-1, 1].map((j) => ocyl(S * 0.11, S * 0.11, S * 0.07, [at(k * S * 0.3, -S * 0.1)[0], j * S * 0.11, at(k * S * 0.3, -S * 0.1)[2]], C.red, [90, 0, 0]))), box(S * 0.1, S * 0.1, zc - S * 0.02, [0, 0, (zc - S * 0.02) / 2], M)]; }],
  ["target", "Archery target", "sports", (S) => [ocyl(S * 0.8, S * 0.8, S * 0.08, [0, 0, S * 0.5], C.white, FX), ocyl(S * 0.6, S * 0.6, S * 0.1, [0, 0, S * 0.5], C.red, FX), ocyl(S * 0.4, S * 0.4, S * 0.12, [0, 0, S * 0.5], C.blue, FX), ocyl(S * 0.2, S * 0.2, S * 0.14, [0, 0, S * 0.5], C.yellow, FX), cyl(S * 0.03, S * 0.6, [S * 0.15, -S * 0.2, S * 0.6], M, [60, 0, 30]), box(S * 0.2, S * 0.12, S * 0.12, [0, 0, S * 0.06], M)]],
  ["pingpong", "Table tennis paddle", "sports", (S) => [ocyl(S * 0.55, S * 0.55, S * 0.05, [0, 0, S * 0.62], C.red, FX), box(S * 0.1, S * 0.06, S * 0.35, [0, 0, S * 0.2], M), ball(S * 0.14, [S * 0.25, -S * 0.08, S * 0.35], C.white)]],
  ["shuttle", "Badminton shuttlecock", "sports", (S) => [hemi(S * 0.25, S * 0.12, [0, 0, S * 0.06], C.white, [180, 0, 0]), cone(S * 0.6, S * 0.7, [0, 0, S * 0.47], M, [180, 0, 0], 0.35), hole(cone(S * 0.52, S * 0.72, [0, 0, S * 0.5], M, [180, 0, 0], 0.3))]],
  ["controller", "Game controller", "sports", (S) => [ocaps(S * 0.85, S * 0.45, S * 0.16, [0, 0, S * 0.5], C.black, FX), ...[-1, 1].map((k) => ball(S * 0.3, [k * S * 0.3, 0, S * 0.4], C.black)), box(S * 0.15, S * 0.2, S * 0.04, [-S * 0.22, -S * 0.1, S * 0.52], M), box(S * 0.04, S * 0.2, S * 0.15, [-S * 0.22, -S * 0.1, S * 0.52], M), ...rng(4, (i) => ball(S * 0.06, [S * 0.22 + [0, 0.07, 0, -0.07][i] * S, -S * 0.1, S * 0.52 + [0.07, 0, -0.07, 0][i] * S], [C.red, C.blue, C.green, C.yellow][i])), box(S * 0.15, S * 0.15, S * 0.3, [0, 0, S * 0.15], M)]],
  ["dumbbell", "Dumbbell", "sports", (S) => [cyl(S * 0.08, S * 0.7, [0, 0, S * 0.45], M, [0, 90, 0]), ...[-1, 1].map((k) => ocyl(S * 0.36, S * 0.36, S * 0.14, [k * S * 0.32, 0, S * 0.45], C.black, [0, 90, 0])), box(S * 0.15, S * 0.15, S * 0.28, [0, 0, S * 0.14], M)]],
  ["hoop", "Basketball hoop", "sports", (S) => [box(S * 0.7, S * 0.05, S * 0.45, [0, S * 0.12, S * 0.75], C.white), box(S * 0.3, S * 0.06, S * 0.2, [0, S * 0.1, S * 0.7], C.red), torus(S * 0.35, S * 0.03, [0, -S * 0.08, S * 0.6], C.orange), tube(S * 0.33, S * 0.22, 1, [0, -S * 0.08, S * 0.48], C.white), box(S * 0.06, S * 0.06, S * 0.55, [0, S * 0.12, S * 0.27], M), ball(S * 0.22, [S * 0.25, -S * 0.15, S * 0.15], C.orange)]],
  ["medal-sport", "Sports medal", "sports", (S) => [ocyl(S * 0.55, S * 0.55, S * 0.08, [0, 0, S * 0.35], M, FX), t("1", S * 0.3, S * 0.03, [0, -S * 0.055, S * 0.35], C.white, FX), box(S * 0.12, S * 0.04, S * 0.4, [-S * 0.1, S * 0.02, S * 0.75], C.red, [0, 20, 0]), box(S * 0.12, S * 0.04, S * 0.4, [S * 0.1, S * 0.02, S * 0.75], C.blue, [0, -20, 0])]],
  // school, maths and science
  ["pi", "Pi (maths)", "school", (S) => [box(S * 0.75, S * 0.12, S * 0.12, [0, 0, S * 0.85], M), box(S * 0.12, S * 0.12, S * 0.8, [-S * 0.18, 0, S * 0.42], M, [0, -6, 0]), box(S * 0.12, S * 0.12, S * 0.8, [S * 0.18, 0, S * 0.42], M, [0, 6, 0]), cyl(S * 0.12, S * 0.12, [S * 0.28, 0, S * 0.05], M)]],
  // (made of bars and dots: the font has no minus, times or divide sign)
  ["math-signs", "Maths signs", "school", (S) => { const w = S * 0.4, b = S * 0.1, d = S * 0.12, L = [-S * 0.2, 0, S * 0.75], Rr = [S * 0.2, 0, S * 0.75], Lb = [-S * 0.2, 0, S * 0.3], Rb = [S * 0.2, 0, S * 0.3]; return [box(w, d, b, L, M), box(b, d, w, L, M), box(w, d, b, Rr, M), box(w * 1.05, d, b, Lb, M, [0, 45, 0]), box(w * 1.05, d, b, Lb, M, [0, -45, 0]), box(w, d, b * 0.9, Rb, M), cyl(b * 1.1, d, [Rb[0], 0, Rb[2] + S * 0.13], M, FX), cyl(b * 1.1, d, [Rb[0], 0, Rb[2] - S * 0.13], M, FX), box(S * 0.8, S * 0.12, S * 0.06, [0, 0, S * 0.03], M)]; }],
  ["abacus", "Abacus", "school", (S) => [box(S * 0.85, S * 0.12, S * 0.08, [0, 0, S * 0.04], C.brown), box(S * 0.85, S * 0.12, S * 0.08, [0, 0, S * 0.86], C.brown), box(S * 0.08, S * 0.12, S * 0.9, [-S * 0.39, 0, S * 0.45], C.brown), box(S * 0.08, S * 0.12, S * 0.9, [S * 0.39, 0, S * 0.45], C.brown), ...rng(4, (r) => cyl(S * 0.025, S * 0.72, [0, 0, S * (0.2 + r * 0.17)], M, [0, 90, 0])), ...rng(16, (i) => ball(S * 0.11, [S * (-0.27 + (i % 4) * 0.08 + (Math.floor(i / 4) % 2) * 0.15), 0, S * (0.2 + Math.floor(i / 4) * 0.17)], [C.red, C.yellow, C.blue, C.green][Math.floor(i / 4)]))]],
  ["calculator", "Calculator", "school", (S) => [box(S * 0.55, S * 0.12, S * 0.85, [0, 0, S * 0.43], C.navy, N, 2), box(S * 0.42, S * 0.04, S * 0.18, [0, -S * 0.06, S * 0.7], C.lime), ...rng(12, (i) => box(S * 0.09, S * 0.04, S * 0.08, [S * (-0.15 + (i % 3) * 0.15), -S * 0.06, S * (0.48 - Math.floor(i / 3) * 0.12)], i % 3 === 2 ? C.orange : C.white))]],
  ["protractor", "Protractor & ruler", "school", (S) => [ocyl(S * 0.8, S * 0.8, S * 0.06, [0, 0, S * 0.2], M, FX), hole(box(S * 0.9, S * 0.1, S * 0.42, [0, 0, S * -0.01], M)), hole(ocyl(S * 0.4, S * 0.4, S * 0.1, [0, 0, S * 0.2], M, FX)), box(S * 0.9, S * 0.08, S * 0.12, [0, -S * 0.08, S * 0.06], C.yellow), ...rng(9, (i) => box(S * 0.01 + 0.5, S * 0.09, S * 0.05, [S * (-0.4 + i * 0.1), -S * 0.08, S * 0.1], C.black))]],
  ["geo-shapes", "Geometry shapes", "school", (S) => [box(S * 0.35, S * 0.35, S * 0.35, [-S * 0.22, 0, S * 0.175], C.blue), ball(S * 0.32, [S * 0.22, 0, S * 0.16], C.red), cone(S * 0.3, S * 0.45, [0, 0, S * 0.575], C.yellow), pyr(S * 0.3, S * 0.3, S * 0.3, [S * 0.2, -S * 0.05, S * 0.47], C.green)]],
  ["compass", "Drawing compass", "school", (S) => [ball(S * 0.12, [0, 0, S * 0.9], M), box(S * 0.06, S * 0.06, S * 0.85, [-S * 0.13, 0, S * 0.45], M, [0, -16, 0]), box(S * 0.06, S * 0.06, S * 0.85, [S * 0.13, 0, S * 0.45], M, [0, 16, 0]), cone(S * 0.06, S * 0.1, [S * 0.25, 0, S * 0.04], C.black, [180, 0, 0])]],
  ["number1", "Number 1", "awards", (S) => [t("1", S * 1.0, S * 0.18, [0, 0, S * 0.5], M, FX), box(S * 0.5, S * 0.18, S * 0.06, [0, 0, S * 0.03], M)]],
  ["aplus", "A+ grade", "school", (S) => [t("A+", S * 0.8, S * 0.16, [0, 0, S * 0.45], M, FX), box(S * 0.75, S * 0.16, S * 0.06, [0, 0, S * 0.03], M)]],
  ["hundred", "100 %", "school", (S) => [t("100%", S * 0.45, S * 0.14, [0, 0, S * 0.35], M, FX), box(S * 0.9, S * 0.14, S * 0.06, [0, 0, S * 0.03], M)]],
  ["book", "Open book", "school", (S) => [wedge(S * 0.45, S * 0.5, S * 0.12, [-S * 0.22, 0, S * 0.15], C.white, [0, 0, 180]), wedge(S * 0.45, S * 0.5, S * 0.12, [S * 0.22, 0, S * 0.15], C.white), box(S * 0.95, S * 0.55, S * 0.06, [0, 0, S * 0.06], C.red), ...rng(3, (i) => box(S * 0.3, S * 0.02, S * 0.01 + 0.6, [-S * 0.22, -S * 0.1 + i * S * 0.12, S * 0.23 - i * 0.0], C.gray)), box(S * 0.2, S * 0.2, S * 0.03, [0, 0, S * 0.015], M)]],
  ["books", "Stack of books", "school", (S) => [box(S * 0.8, S * 0.5, S * 0.18, [0, 0, S * 0.09], C.red, N, 1), box(S * 0.72, S * 0.46, S * 0.18, [S * 0.03, 0, S * 0.27], C.blue, [0, 0, 6], 1), box(S * 0.66, S * 0.44, S * 0.16, [-S * 0.02, 0, S * 0.44], C.green, [0, 0, -5], 1), ball(S * 0.3, [0, 0, S * 0.66], C.red), cyl(S * 0.04, S * 0.08, [0, 0, S * 0.83], C.brown)]],
  ["gradcap", "Graduation cap", "school", (S) => [box(S * 0.8, S * 0.8, S * 0.06, [0, 0, S * 0.6], C.black, [0, 0, 45]), ocyl(S * 0.45, S * 0.45, S * 0.3, [0, 0, S * 0.42], C.black), ball(S * 0.07, [0, 0, S * 0.65], M), box(S * 0.03, S * 0.03, S * 0.3, [S * 0.3, 0, S * 0.5], M), cone(S * 0.08, S * 0.12, [S * 0.3, 0, S * 0.32], M), cyl(S * 0.3, S * 0.27, [0, 0, S * 0.135], M)]],
  ["pencil", "Pencil", "school", (S) => [prism(S * 0.2, S * 0.2, S * 0.7, 6, [0, 0, S * 0.5], C.yellow), cone(S * 0.2, S * 0.18, [0, 0, S * 0.94], C.tan), cone(S * 0.07, S * 0.06, [0, 0, S * 1.0], C.black), cyl(S * 0.2, S * 0.08, [0, 0, S * 0.11], M), cyl(S * 0.2, S * 0.08, [0, 0, S * 0.04], C.pink)]],
  ["globe", "Globe", "school", (S) => [ball(S * 0.62, [0, 0, S * 0.55], C.blue), ...rng(4, (i) => egg(S * 0.22, S * 0.15, S * 0.2, [Math.cos(i * 1.7) * S * 0.24, Math.sin(i * 1.7) * S * 0.24 - S * 0.05, S * (0.45 + (i % 2) * 0.2)], C.green)), torus(S * 0.72, S * 0.04, [0, 0, S * 0.55], M, [0, 23, 90]), cyl(S * 0.06, S * 0.2, [0, 0, S * 0.1], M), cyl(S * 0.35, S * 0.05, [0, 0, S * 0.025], M)]],
  ["abc", "ABC blocks", "school", (S) => [box(S * 0.36, S * 0.36, S * 0.36, [-S * 0.2, 0, S * 0.18], C.red, N, 1.5), box(S * 0.36, S * 0.36, S * 0.36, [S * 0.2, 0, S * 0.18], C.blue, N, 1.5), box(S * 0.36, S * 0.36, S * 0.36, [0, 0, S * 0.54], C.green, [0, 0, 10], 1.5), t("A", S * 0.24, S * 0.03, [-S * 0.2, -S * 0.195, S * 0.18], C.white, FX), t("B", S * 0.24, S * 0.03, [S * 0.2, -S * 0.195, S * 0.18], C.white, FX), t("C", S * 0.24, S * 0.03, [0, -S * 0.195, S * 0.54], C.white, [90, 0, 10])]],
  ["bee", "Spelling bee", "school", (S) => [egg(S * 0.45, S * 0.4, S * 0.4, [0, 0, S * 0.5], C.yellow, [0, 90, 0]), ...[-0.08, 0.06].map((x) => torus(S * 0.36, S * 0.06, [x * S, 0, S * 0.5], C.black, [0, 90, 0])), ball(S * 0.26, [-S * 0.3, 0, S * 0.55], C.black), ...[-1, 1].map((k) => egg(S * 0.25, S * 0.08, S * 0.35, [0, k * S * 0.12, S * 0.75], C.sky, [k * 20, 0, 0])), cone(S * 0.08, S * 0.1, [S * 0.27, 0, S * 0.5], C.black, [0, 90, 0]), box(S * 0.08, S * 0.08, S * 0.3, [0, 0, S * 0.15], M)]],
  ["atom", "Atom (science)", "science", (S) => [ball(S * 0.2, [0, 0, S * 0.5], C.red), torus(S * 0.85, S * 0.04, [0, 0, S * 0.5], M, [70, 0, 0]), torus(S * 0.7735, S * 0.04, [0, 0, S * 0.5], M, [70, 0, 60]), torus(S * 0.697, S * 0.04, [0, 0, S * 0.5], M, [70, 0, 120]), ...rng(3, (i) => ball(S * 0.09, [Math.cos(i * 2.1) * S * 0.41, Math.sin(i * 2.1) * S * 0.15, S * 0.5 + Math.sin(i * 2.1) * S * 0.38], C.sky)), cyl(S * 0.1, S * 0.12, [0, 0, S * 0.06], M)]], // jumpstart-3d: three ring sizes, so the rings cross cleanly and the topper is one solid
  ["beaker", "Beaker", "science", (S) => [tube(S * 0.5, S * 0.75, S * 0.04, [0, 0, S * 0.4], C.sky), cyl(S * 0.5, S * 0.04, [0, 0, S * 0.02], C.sky), cyl(S * 0.44, S * 0.35, [0, 0, S * 0.22], C.lime), torus(S * 0.52, S * 0.03, [0, 0, S * 0.77], C.sky), ...rng(3, (i) => ball(S * 0.07, [(i - 1) * S * 0.1, 0, S * (0.45 + i * 0.05)], C.lime))]],
  ["flask", "Science flask", "science", (S) => [cone(S * 0.75, S * 0.55, [0, 0, S * 0.275], C.sky, N, 0.3), cone(S * 0.65, S * 0.4, [0, 0, S * 0.22], C.purple, N, 0.42), cyl(S * 0.22, S * 0.3, [0, 0, S * 0.7], C.sky), torus(S * 0.25, S * 0.04, [0, 0, S * 0.84], C.sky), ball(S * 0.1, [0.1 * S, 0, S * 0.95], C.purple), ball(S * 0.07, [-0.05 * S, 0, S * 1.05], C.purple)]],
  ["testtubes", "Test tubes", "science", (S) => [box(S * 0.85, S * 0.3, S * 0.08, [0, 0, S * 0.04], C.brown), box(S * 0.85, S * 0.3, S * 0.06, [0, 0, S * 0.45], C.brown), hole(box(S * 0.85, S * 0.2, S * 0.08, [0, 0, S * 0.45], C.brown)), ...[-1, 1].map((k) => box(S * 0.06, S * 0.3, S * 0.45, [k * S * 0.4, 0, S * 0.25], C.brown)), ...rng(4, (i) => caps(S * 0.75, S * 0.12, [(i - 1.5) * S * 0.18, 0, S * 0.42], [C.red, C.lime, C.sky, C.yellow][i], [0, 90, 0]))]],
  ["microscope", "Microscope", "science", (S) => [box(S * 0.5, S * 0.4, S * 0.08, [0, 0, S * 0.04], C.black), box(S * 0.1, S * 0.1, S * 0.6, [S * 0.15, 0, S * 0.35], M, [0, -10, 0]), box(S * 0.35, S * 0.3, S * 0.04, [-S * 0.05, 0, S * 0.32], C.black), cyl(S * 0.16, S * 0.55, [-S * 0.05, 0, S * 0.65], M, [0, 25, 0]), cyl(S * 0.1, S * 0.12, [-S * 0.18, 0, S * 0.94], C.black, [0, 25, 0]), cyl(S * 0.08, S * 0.12, [S * 0.06, 0, S * 0.4], C.black, [0, 25, 0])]],
  ["dna", "DNA helix", "science", (S) => [["spring", { w: S * 0.5, d: S * 0.5, h: S * 0.9, turns: 2, wire: S * 0.06 }, [0, 0, S * 0.5], N, M], ["spring", { w: S * 0.5, d: S * 0.5, h: S * 0.9, turns: 2, wire: S * 0.06 }, [0, 0, S * 0.5], [0, 0, 180], C.sky], ...rng(8, (i) => box(S * 0.48, S * 0.03, S * 0.03, [0, 0, S * (0.1 + i * 0.105)], [C.red, C.yellow, C.green, C.purple][i % 4], [0, 0, i * 45 + 90])), cyl(S * 0.3, S * 0.05, [0, 0, S * 0.025], M)]],
  ["rocket", "Rocket", "science", (S) => [cyl(S * 0.26, S * 0.55, [0, 0, S * 0.42], C.white), cone(S * 0.26, S * 0.28, [0, 0, S * 0.83], C.red), ocyl(S * 0.12, S * 0.12, S * 0.03, [0, -S * 0.13, S * 0.55], C.sky, FX), ...rng(3, (i) => { const a = i * 120; return wedge(S * 0.15, S * 0.04, S * 0.2, [Math.cos((a * Math.PI) / 180) * S * 0.16, Math.sin((a * Math.PI) / 180) * S * 0.16, S * 0.24], C.red, [0, 0, a]); }), cone(S * 0.18, S * 0.15, [0, 0, S * 0.08], C.orange, [180, 0, 0], 0.5)]],
  ["planet", "Planet with ring", "science", (S) => [ball(S * 0.55, [0, 0, S * 0.55], C.orange), torus(S * 0.9, S * 0.05, [0, 0, S * 0.55], M, [20, 0, 0]), ball(S * 0.12, [S * 0.3, -S * 0.3, S * 0.85], C.white), cyl(S * 0.08, S * 0.28, [0, 0, S * 0.14], M)]],
  ["magnet", "Magnet", "science", (S) => [tube(S * 0.7, S * 0.2, S * 0.2, [0, 0, S * 0.65], C.red, FX), hole(box(S * 0.8, S * 0.25, S * 0.4, [0, 0, S * 0.45], C.red)), box(S * 0.2, S * 0.2, S * 0.3, [-S * 0.25, 0, S * 0.32], C.red), box(S * 0.2, S * 0.2, S * 0.3, [S * 0.25, 0, S * 0.32], C.red), box(S * 0.2, S * 0.2, S * 0.12, [-S * 0.25, 0, S * 0.11], C.silver), box(S * 0.2, S * 0.2, S * 0.12, [S * 0.25, 0, S * 0.11], C.silver)]],
  ["bulb", "Light bulb", "science", (S) => [ball(S * 0.55, [0, 0, S * 0.66], C.yellow), cone(S * 0.4, S * 0.25, [0, 0, S * 0.36], C.yellow, [180, 0, 0], 0.6), ...rng(3, (i) => cyl(S * 0.26, S * 0.05, [0, 0, S * (0.08 + i * 0.07)], M)), cyl(S * 0.16, S * 0.05, [0, 0, S * 0.025], C.black)]],
  ["gear", "Robotics gear", "science", (S) => [star(S * 0.8, S * 0.14, [0, 0, S * 0.5], M, FX, 12, 0.82), hole(ocyl(S * 0.25, S * 0.25, S * 0.2, [0, 0, S * 0.5], M, FX)), box(S * 0.15, S * 0.14, S * 0.15, [0, 0, S * 0.075], M)]],
  ["robot", "Robot head", "science", (S) => [box(S * 0.6, S * 0.5, S * 0.5, [0, 0, S * 0.45], C.silver, N, 4), ...[-1, 1].map((k) => ocyl(S * 0.14, S * 0.14, S * 0.04, [k * S * 0.14, -S * 0.25, S * 0.52], C.sky, FX)), box(S * 0.3, S * 0.04, S * 0.06, [0, -S * 0.25, S * 0.33], C.black), cyl(S * 0.03, S * 0.15, [0, 0, S * 0.77], C.black), ball(S * 0.08, [0, 0, S * 0.86], C.red), ...[-1, 1].map((k) => cyl(S * 0.12, S * 0.08, [k * S * 0.34, 0, S * 0.45], C.gray, [0, 90, 0])), box(S * 0.25, S * 0.25, S * 0.2, [0, 0, S * 0.1], M)]],
  ["telescope", "Telescope", "science", (S) => [cyl(S * 0.18, S * 0.7, [0, 0, S * 0.6], C.navy, [0, 55, 0]), cyl(S * 0.22, S * 0.12, [S * 0.27, 0, S * 0.79], M, [0, 55, 0]), ...[-1, 0, 1].map((k) => box(S * 0.04, S * 0.04, S * 0.55, [k * S * 0.12, k === 0 ? S * 0.1 : -S * 0.06, S * 0.27], M, [k === 0 ? -12 : 8, k * 12, 0]))]],
  ["lightning", "Lightning bolt", "awards", (S) => [box(S * 0.18, S * 0.14, S * 0.5, [-S * 0.05, 0, S * 0.7], M, [0, -25, 0]), box(S * 0.45, S * 0.14, S * 0.12, [S * 0.02, 0, S * 0.48], M), box(S * 0.18, S * 0.14, S * 0.5, [S * 0.08, 0, S * 0.25], M, [0, -25, 0])]],
  // arts and music
  ["note", "Music note", "arts", (S) => [egg(S * 0.32, S * 0.14, S * 0.24, [-S * 0.12, 0, S * 0.15], M, [0, -20, 0]), box(S * 0.06, S * 0.14, S * 0.8, [S * 0.02, 0, S * 0.52], M), wedge(S * 0.25, S * 0.14, S * 0.3, [S * 0.15, 0, S * 0.8], M, [0, 0, 0])]],
  ["notes2", "Two music notes", "arts", (S) => [egg(S * 0.26, S * 0.12, S * 0.2, [-S * 0.25, 0, S * 0.12], M, [0, -20, 0]), egg(S * 0.26, S * 0.12, S * 0.2, [S * 0.2, 0, S * 0.22], M, [0, -20, 0]), box(S * 0.05, S * 0.12, S * 0.7, [-S * 0.13, 0, S * 0.45], M), box(S * 0.05, S * 0.12, S * 0.6, [S * 0.31, 0, S * 0.55], M), box(S * 0.5, S * 0.12, S * 0.08, [S * 0.09, 0, S * 0.83], M, [0, -13, 0])]],
  ["guitar", "Guitar", "arts", (S) => [ocyl(S * 0.45, S * 0.45, S * 0.12, [0, 0, S * 0.25], C.brown, FX), ocyl(S * 0.36, S * 0.36, S * 0.12, [0, 0, S * 0.52], C.brown, FX), hole(ocyl(S * 0.12, S * 0.12, S * 0.2, [0, 0, S * 0.4], C.brown, FX)), box(S * 0.08, S * 0.08, S * 0.45, [0, 0, S * 0.85], C.dkbrown), box(S * 0.12, S * 0.1, S * 0.12, [0, 0, S * 1.1], C.dkbrown)]],
  ["palette", "Paint palette", "arts", (S) => [ocyl(S * 0.85, S * 0.65, S * 0.06, [0, 0, S * 0.45], C.tan, FX), hole(ocyl(S * 0.14, S * 0.14, S * 0.1, [S * 0.22, 0, S * 0.32], C.tan, FX)), ...rng(5, (i) => ball(S * 0.12, [S * (-0.25 + i * 0.12), -S * 0.04, S * (0.55 + Math.sin(i) * 0.08)], [C.red, C.yellow, C.blue, C.green, C.purple][i])), box(S * 0.05, S * 0.05, S * 0.55, [-S * 0.05, -S * 0.08, S * 0.3], C.brown, [0, 30, 0]), box(S * 0.25, S * 0.12, S * 0.1, [0, 0, S * 0.05], M)]],
  ["drum", "Drum", "arts", (S) => [cyl(S * 0.6, S * 0.4, [0, 0, S * 0.3], C.red), torus(S * 0.62, S * 0.05, [0, 0, S * 0.12], M), torus(S * 0.62, S * 0.05, [0, 0, S * 0.48], M), cyl(S * 0.58, S * 0.02, [0, 0, S * 0.5], C.white), ...[-1, 1].map((k) => cyl(S * 0.04, S * 0.55, [k * S * 0.12, 0, S * 0.7], C.tan, [0, k * 30, 0])), cyl(S * 0.3, S * 0.1, [0, 0, S * 0.05], M)]],
  ["mic", "Microphone", "arts", (S) => [ball(S * 0.3, [0, 0, S * 0.82], C.gray), cone(S * 0.14, S * 0.55, [0, 0, S * 0.45], M, [180, 0, 0], 0.6), torus(S * 0.3, S * 0.03, [0, 0, S * 0.75], M), cyl(S * 0.3, S * 0.06, [0, 0, S * 0.03], M)]],
  ["brush", "Paint brush", "arts", (S) => [cyl(S * 0.08, S * 0.55, [0, 0, S * 0.35], C.red, [0, 15, 0]), cyl(S * 0.1, S * 0.12, [S * 0.08, 0, S * 0.68], M, [0, 15, 0]), cone(S * 0.12, S * 0.25, [S * 0.13, 0, S * 0.86], C.black, [0, 15, 0], 0.2), cyl(S * 0.22, S * 0.08, [0, 0, S * 0.04], M)]],
  ["camera", "Movie camera", "arts", (S) => [box(S * 0.55, S * 0.3, S * 0.35, [0, 0, S * 0.4], C.black, N, 2), ...[-1, 1].map((k) => ocyl(S * 0.3, S * 0.3, S * 0.08, [k * S * 0.15, 0, S * 0.75], C.black, FX)), cone(S * 0.25, S * 0.2, [S * 0.35, 0, S * 0.4], C.gray, [0, 90, 0], 0.6), box(S * 0.15, S * 0.15, S * 0.22, [0, 0, S * 0.11], M)]],
  ["mask", "Theatre masks", "arts", (S) => [...[-1, 1].map((k) => ohemi(S * 0.45, S * 0.55, S * 0.12, [k * S * 0.18, -S * 0.02, S * 0.55], k < 0 ? M : A, [90, 0, k * 10])), ...[-1, 1].map((k) => [0, 1].map((e) => hole(ball(S * 0.08, [k * S * 0.18 + (e - 0.5) * S * 0.16, -S * 0.1, S * 0.62], C.white)))).flat(), box(S * 0.2, S * 0.12, S * 0.25, [0, 0, S * 0.12], M)]],
  ["dance", "Dance shoes", "arts", (S) => [box(S * 0.6, S * 0.22, S * 0.08, [0, 0, S * 0.3], C.pink, [0, -20, 0], 2), ocaps(S * 0.4, S * 0.22, S * 0.15, [S * 0.1, 0, S * 0.4], C.pink, [0, -20, 0]), box(S * 0.05, S * 0.05, S * 0.25, [-S * 0.2, 0, S * 0.14], C.pink), torus(S * 0.35, S * 0.025, [0, 0, S * 0.5], C.white, [90, 0, 0])]],
  // awards and symbols
  ["star", "Star", "awards", (S) => [star(S * 0.9, S * 0.16, [0, 0, S * 0.5], M, FX), box(S * 0.15, S * 0.16, S * 0.12, [0, 0, S * 0.06], M)]],
  ["shooting-star", "Shooting star", "awards", (S) => [star(S * 0.55, S * 0.14, [S * 0.12, 0, S * 0.7], M, FX), ...rng(3, (i) => box(S * 0.4, S * 0.1, S * 0.06, [-S * 0.2, 0, S * (0.55 + i * 0.1)], [C.red, C.yellow, C.blue][i], [0, 35, 0])), cyl(S * 0.05, S * 0.45, [S * 0.12, 0, S * 0.24], M)]],
  ["cup", "Classic cup", "awards", (S) => [parab(S * 0.6, S * 0.45, [0, 0, S * 0.75], M, [180, 0, 0]), cyl(S * 0.62, S * 0.06, [0, 0, S * 0.95], M), hole(cyl(S * 0.52, S * 0.4, [0, 0, S * 0.79], M)), ...[-1, 1].map((k) => torus(S * 0.3, S * 0.05, [k * S * 0.3, 0, S * 0.75], M, [90, 0, 0])), cyl(S * 0.08, S * 0.3, [0, 0, S * 0.3], M), cone(S * 0.35, S * 0.15, [0, 0, S * 0.075], M, N, 0.3)]],
  ["crown", "Crown", "awards", (S) => [tube(S * 0.7, S * 0.35, S * 0.06, [0, 0, S * 0.25], M), ...rng(5, (i) => { const a = (i * 72 * Math.PI) / 180; return cone(S * 0.18, S * 0.3, [Math.cos(a) * S * 0.32, Math.sin(a) * S * 0.32, S * 0.57], M); }), ...rng(5, (i) => { const a = (i * 72 * Math.PI) / 180; return ball(S * 0.08, [Math.cos(a) * S * 0.32, Math.sin(a) * S * 0.32, S * 0.74], [C.red, C.blue, C.green, C.purple, C.red][i]); }), torus(S * 0.7, S * 0.04, [0, 0, S * 0.1], C.red)]],
  ["heart", "Heart", "awards", (S) => [heart(S * 0.8, S * 0.72, S * 0.18, [0, 0, S * 0.45], C.red, FX), box(S * 0.2, S * 0.18, S * 0.12, [0, 0, S * 0.06], M)]],
  ["medal", "Medal & ribbon", "awards", (S) => [ocyl(S * 0.5, S * 0.5, S * 0.08, [0, 0, S * 0.3], M, FX), star(S * 0.3, S * 0.03, [0, -S * 0.05, S * 0.3], A, FX), box(S * 0.14, S * 0.04, S * 0.5, [-S * 0.1, S * 0.02, S * 0.72], C.blue, [0, 20, 0]), box(S * 0.14, S * 0.04, S * 0.5, [S * 0.1, S * 0.02, S * 0.72], C.red, [0, -20, 0])]],
  ["rosette", "Ribbon rosette", "awards", (S) => [star(S * 0.65, S * 0.06, [0, 0, S * 0.62], C.blue, FX, 16, 0.8), ocyl(S * 0.4, S * 0.4, S * 0.08, [0, -S * 0.03, S * 0.62], M, FX), t("1", S * 0.25, S * 0.02, [0, -S * 0.08, S * 0.62], C.white, FX), box(S * 0.14, S * 0.04, S * 0.35, [-S * 0.1, S * 0.02, S * 0.2], C.blue, [0, -15, 0]), box(S * 0.14, S * 0.04, S * 0.35, [S * 0.1, S * 0.02, S * 0.2], C.blue, [0, 15, 0])]],
  ["torch", "Torch & flame", "awards", (S) => [cone(S * 0.3, S * 0.55, [0, 0, S * 0.28], M, [180, 0, 0], 0.4), cyl(S * 0.33, S * 0.06, [0, 0, S * 0.58], M), egg(S * 0.28, S * 0.28, S * 0.4, [0, 0, S * 0.78], C.orange), egg(S * 0.16, S * 0.16, S * 0.25, [0, -S * 0.03, S * 0.75], C.yellow)]],
  ["shield", "Shield", "awards", (S) => [box(S * 0.6, S * 0.1, S * 0.45, [0, 0, S * 0.68], M), ocyl(S * 0.6, S * 0.6, S * 0.1, [0, 0, S * 0.45], M, FX), hole(box(S * 0.7, S * 0.2, S * 0.2, [0, 0, S * 0.05], M)), star(S * 0.3, S * 0.03, [0, -S * 0.06, S * 0.6], A, FX)]],
  ["diamond", "Diamond", "awards", (S) => [gem(S * 0.7, S * 0.7, S * 0.75, [0, 0, S * 0.5], C.sky), cyl(S * 0.25, S * 0.1, [0, 0, S * 0.05], M)]],
  ["laurel", "Laurel wreath", "awards", (S) => [...rng(14, (i) => { const a = ((-80 + i * 12.5) * Math.PI) / 180, k = i < 7 ? -1 : 1, aa = i < 7 ? a : Math.PI - a + (i - 7) * 0; return egg(S * 0.16, S * 0.06, S * 0.08, [k * Math.abs(Math.cos(a)) * S * 0.35, 0, S * 0.45 + Math.sin(a) * S * 0.35], M, [0, k * (90 - (a * 180) / Math.PI), 0]); }), t("1", S * 0.35, S * 0.08, [0, 0, S * 0.45], A, FX), cyl(S * 0.12, S * 0.12, [0, 0, S * 0.06], M)]],
  ["champion", "Champion figure", "awards", (S) => [ball(S * 0.18, [0, 0, S * 0.9], M), caps(S * 0.42, S * 0.2, [0, 0, S * 0.6], M, [0, 90, 0]), ...[-1, 1].map((k) => caps(S * 0.38, S * 0.07, [k * S * 0.14, 0, S * 0.88], M, [0, k * 25, 0])), ...[-1, 1].map((k) => caps(S * 0.42, S * 0.09, [k * S * 0.06, 0, S * 0.22], M, [0, k * -6, 0])), star(S * 0.22, S * 0.04, [S * 0.24, 0, S * 1.08], A, FX)]],
  ["thumbs", "Thumbs up", "awards", (S) => [box(S * 0.4, S * 0.3, S * 0.45, [0, 0, S * 0.4], M, N, 5), caps(S * 0.4, S * 0.14, [-S * 0.1, 0, S * 0.75], M, [0, 90, 0]), ...rng(3, (i) => box(S * 0.42, S * 0.32, S * 0.01 + 0.6, [0, 0, S * (0.28 + i * 0.12)], A)), box(S * 0.3, S * 0.24, S * 0.18, [S * 0.02, 0, S * 0.09], A)]],
  ["hashone", "#1", "awards", (S) => [t("#1", S * 0.85, S * 0.16, [0, 0, S * 0.45], M, FX), box(S * 0.7, S * 0.16, S * 0.06, [0, 0, S * 0.03], M)]],
  ["mvp", "MVP letters", "awards", (S) => [t("MVP", S * 0.5, S * 0.14, [0, 0, S * 0.3], M, FX), box(S * 0.95, S * 0.14, S * 0.06, [0, 0, S * 0.03], M), star(S * 0.3, S * 0.06, [0, 0, S * 0.78], A, FX)]],
  ["ribbon-1", "First place ribbon", "awards", (S) => [ocyl(S * 0.5, S * 0.5, S * 0.06, [0, 0, S * 0.66], C.blue, FX), t("1st", S * 0.18, S * 0.02, [0, -S * 0.04, S * 0.66], C.white, FX), ...[-1, 1].map((k) => box(S * 0.15, S * 0.05, S * 0.45, [k * S * 0.1, S * 0.02, S * 0.22], C.blue, [0, k * 12, 0]))]],
  ["podium", "Winners podium", "awards", (S) => [box(S * 0.3, S * 0.3, S * 0.45, [0, 0, S * 0.225], M), box(S * 0.3, S * 0.3, S * 0.3, [-S * 0.3, 0, S * 0.15], A), box(S * 0.3, S * 0.3, S * 0.2, [S * 0.3, 0, S * 0.1], C.orange), t("1", S * 0.2, S * 0.03, [0, -S * 0.165, S * 0.25], C.white, FX), t("2", S * 0.16, S * 0.03, [-S * 0.3, -S * 0.165, S * 0.15], C.white, FX), t("3", S * 0.14, S * 0.03, [S * 0.3, -S * 0.165, S * 0.1], C.white, FX)]],
  // fun and nature
  ["tree", "Tree", "fun", (S) => [cyl(S * 0.14, S * 0.35, [0, 0, S * 0.175], C.brown), ball(S * 0.55, [0, 0, S * 0.6], C.green), ball(S * 0.38, [-S * 0.2, 0, S * 0.5], C.dkgreen), ball(S * 0.38, [S * 0.2, 0, S * 0.55], C.lime)]],
  ["leaf", "Green leaf", "fun", (S) => [egg(S * 0.45, S * 0.1, S * 0.8, [0, 0, S * 0.5], C.green, [0, 20, 0]), box(S * 0.03, S * 0.12, S * 0.7, [0, -S * 0.01, S * 0.5], C.dkgreen, [0, 20, 0]), cyl(S * 0.05, S * 0.15, [-S * 0.12, 0, S * 0.07], C.brown)]],
  ["paw", "Paw print", "fun", (S) => [ocyl(S * 0.45, S * 0.38, S * 0.12, [0, 0, S * 0.4], M, FX), ...rng(4, (i) => ocyl(S * 0.17, S * 0.2, S * 0.12, [S * (-0.27 + i * 0.18), 0, S * (0.72 + (i === 1 || i === 2 ? 0.08 : 0))], M, FX)), box(S * 0.15, S * 0.12, S * 0.2, [0, 0, S * 0.1], M)]],
  ["apple", "Apple", "fun", (S) => [ball(S * 0.6, [0, 0, S * 0.38], C.red), cyl(S * 0.04, S * 0.15, [0, 0, S * 0.73], C.brown), egg(S * 0.18, S * 0.06, S * 0.1, [S * 0.1, 0, S * 0.74], C.green, [0, -30, 0])]],
  ["clock", "Clock (attendance)", "fun", (S) => [ocyl(S * 0.7, S * 0.7, S * 0.12, [0, 0, S * 0.45], M, FX), ocyl(S * 0.6, S * 0.6, S * 0.02, [0, -S * 0.065, S * 0.45], C.white, FX), box(S * 0.03, S * 0.02, S * 0.22, [0, -S * 0.08, S * 0.55], C.black), box(S * 0.17, S * 0.02, S * 0.03, [S * 0.08, -S * 0.08, S * 0.45], C.black), box(S * 0.2, S * 0.12, S * 0.12, [0, 0, S * 0.06], M)]],
  ["chess-king", "Chess king", "fun", (S) => [cone(S * 0.4, S * 0.15, [0, 0, S * 0.075], C.black, N, 0.6), cone(S * 0.26, S * 0.5, [0, 0, S * 0.4], C.black, N, 0.55), ball(S * 0.22, [0, 0, S * 0.7], C.black), box(S * 0.05, S * 0.05, S * 0.2, [0, 0, S * 0.88], M), box(S * 0.15, S * 0.05, S * 0.05, [0, 0, S * 0.9], M), torus(S * 0.3, S * 0.04, [0, 0, S * 0.62], M)]],
  ["chess-knight", "Chess knight", "fun", (S) => [cone(S * 0.4, S * 0.15, [0, 0, S * 0.075], C.white, N, 0.6), box(S * 0.2, S * 0.22, S * 0.5, [-S * 0.03, 0, S * 0.4], C.white, [0, 10, 0], 3), box(S * 0.3, S * 0.2, S * 0.16, [S * 0.08, 0, S * 0.62], C.white, [0, -25, 0], 3), cone(S * 0.06, S * 0.1, [-S * 0.04, 0, S * 0.8], C.white), box(S * 0.04, S * 0.24, S * 0.3, [-S * 0.13, 0, S * 0.55], M)]],
  ["dino", "Dinosaur", "fun", (S) => [egg(S * 0.55, S * 0.3, S * 0.35, [0, 0, S * 0.35], C.green), egg(S * 0.22, S * 0.18, S * 0.2, [S * 0.35, 0, S * 0.65], C.green), cyl(S * 0.13, S * 0.3, [S * 0.25, 0, S * 0.5], C.green, [0, 30, 0]), cone(S * 0.16, S * 0.4, [-S * 0.38, 0, S * 0.32], C.green, [0, -75, 0]), ...[-1, 1].map((k) => cyl(S * 0.1, S * 0.22, [k * S * 0.12, 0, S * 0.11], C.green)), ...rng(4, (i) => cone(S * 0.08, S * 0.1, [-S * 0.15 + i * S * 0.1, 0, S * 0.53], C.orange))]],
  ["unicorn", "Unicorn horn", "fun", (S) => [cone(S * 0.3, S * 0.9, [0, 0, S * 0.45], C.white), ...rng(4, (i) => torus(S * (0.27 - i * 0.055), S * 0.03, [0, 0, S * (0.15 + i * 0.18)], [C.pink, C.purple, C.sky, C.yellow][i]))]],
  ["cupcake", "Cupcake", "fun", (S) => [cone(S * 0.45, S * 0.35, [0, 0, S * 0.175], C.pink, [180, 0, 0], 0.75), ...rng(3, (i) => ohemi(S * (0.55 - i * 0.12), S * (0.55 - i * 0.12), S * 0.15, [0, 0, S * (0.35 + i * 0.12)], C.cream)), ball(S * 0.14, [0, 0, S * 0.8], C.red)]],
  ["pizza", "Pizza slice", "fun", (S) => [pyr(S * 0.7, S * 0.08, S * 0.8, [0, 0, S * 0.4], C.yellow, N, 3), ...rng(4, (i) => ocyl(S * 0.1, S * 0.1, S * 0.03, [S * (-0.1 + (i % 2) * 0.15), -S * 0.03, S * (0.2 + Math.floor(i / 2) * 0.2)], C.red, FX)), ocaps(S * 0.72, S * 0.12, S * 0.1, [0, 0, S * 0.05], C.tan)]],
  ["rainbow", "Rainbow", "fun", (S) => [...rng(5, (i) => tube(S * (0.95 - i * 0.12), S * 0.12, S * 0.06, [0, 0, S * 0.06], [C.red, C.orange, C.yellow, C.green, C.blue][i], FX)), hole(box(S * 1.1, S * 0.3, S * 0.5, [0, 0, -S * 0.25], C.red)), ...[-1, 1].map((k) => ball(S * 0.22, [k * S * 0.38, 0, S * 0.08], C.white))]],
  ["sun", "Sun", "fun", (S) => [star(S * 0.85, S * 0.1, [0, 0, S * 0.5], C.orange, FX, 12, 0.72), ocyl(S * 0.5, S * 0.5, S * 0.14, [0, 0, S * 0.5], C.yellow, FX), box(S * 0.15, S * 0.12, S * 0.1, [0, 0, S * 0.05], M)]],
  ["moon", "Moon & star", "fun", (S) => [ocyl(S * 0.7, S * 0.7, S * 0.12, [0, 0, S * 0.5], M, FX), hole(ocyl(S * 0.6, S * 0.6, S * 0.2, [S * 0.2, 0, S * 0.56], M, FX)), star(S * 0.25, S * 0.08, [S * 0.2, 0, S * 0.5], A, FX), box(S * 0.15, S * 0.12, S * 0.18, [-S * 0.1, 0, S * 0.09], M)]],
  ["dog", "Puppy", "fun", (S) => [egg(S * 0.55, S * 0.3, S * 0.3, [0, 0, S * 0.35], C.tan), ball(S * 0.3, [S * 0.28, 0, S * 0.6], C.tan), ...[-1, 1].map((k) => egg(S * 0.1, S * 0.06, S * 0.2, [S * 0.28, k * S * 0.14, S * 0.6], C.brown)), ball(S * 0.07, [S * 0.43, 0, S * 0.58], C.black), ...[-1, 1].map((k) => [-1, 1].map((j) => cyl(S * 0.09, S * 0.2, [j * S * 0.16, k * S * 0.08, S * 0.1], C.tan))).flat(), cyl(S * 0.05, S * 0.2, [-S * 0.3, 0, S * 0.5], C.tan, [0, -40, 0])]],
  ["cat", "Cat", "fun", (S) => [egg(S * 0.4, S * 0.35, S * 0.45, [0, 0, S * 0.25], C.gray), ball(S * 0.32, [0, 0, S * 0.6], C.gray), ...[-1, 1].map((k) => cone(S * 0.12, S * 0.14, [k * S * 0.09, 0, S * 0.78], C.gray)), ...[-1, 1].map((k) => ball(S * 0.07, [k * S * 0.07, -S * 0.14, S * 0.63], C.lime)), torus(S * 0.3, S * 0.05, [S * 0.18, 0, S * 0.12], C.gray, [90, 0, 0])]],
  ["owl", "Wise owl", "fun", (S) => [egg(S * 0.5, S * 0.42, S * 0.65, [0, 0, S * 0.35], C.brown), ...[-1, 1].map((k) => ocyl(S * 0.18, S * 0.18, S * 0.04, [k * S * 0.1, -S * 0.2, S * 0.5], C.white, FX)), ...[-1, 1].map((k) => ball(S * 0.08, [k * S * 0.1, -S * 0.22, S * 0.5], C.black)), cone(S * 0.07, S * 0.1, [0, -S * 0.21, S * 0.4], C.orange, [100, 0, 0]), ...[-1, 1].map((k) => cone(S * 0.1, S * 0.12, [k * S * 0.14, 0, S * 0.7], C.brown)), gradcapMini(S)]],
  ["trophy-mini", "Mini trophy", "awards", (S) => [cone(S * 0.6, S * 0.5, [0, 0, S * 0.7], M, [180, 0, 0], 0.4), hole(cone(S * 0.5, S * 0.45, [0, 0, S * 0.76], M, [180, 0, 0], 0.35)), ...[-1, 1].map((k) => torus(S * 0.25, S * 0.05, [k * S * 0.3, 0, S * 0.72], M, [90, 0, 0])), cyl(S * 0.08, S * 0.25, [0, 0, S * 0.32], M), cyl(S * 0.3, S * 0.2, [0, 0, S * 0.1], M), star(S * 0.2, S * 0.03, [0, -S * 0.16, S * 0.1], A, FX)]],
];
function gradcapMini(S) { return box(S * 0.3, S * 0.3, S * 0.04, [0, 0, S * 0.72], C.black, [0, 0, 45]); }

// ------------------------------------------------------------------ bases (W = width, H = height)
// [id, name, (W, H) => { parts, top, front: { y, z, w, h } }]: front is where the words go
const flatFront = (W, D, H, inset = 0) => ({ y: -D / 2 - inset, z: H * 0.5, w: W * 0.85, h: H * 0.75 });
// a plaque on a round or sloped front (the words go on it)
const plaque = (W, H, y, z, col = A) => box(W, 3, H, [0, y - 1.5, z], col, N, 0.6);
const BASES = [
  ["block", "Square block", (W, H) => ({ parts: [box(W, W * 0.8, H, [0, 0, H / 2], B)], top: H, front: flatFront(W, W * 0.8, H) })],
  ["rounded", "Rounded block", (W, H) => ({ parts: [box(W, W * 0.8, H, [0, 0, H / 2], B, N, Math.min(6, H * 0.3))], top: H, front: flatFront(W * 0.9, W * 0.8, H) })],
  ["bevel", "Bevelled block", (W, H) => ({ parts: [["box", { w: W, d: W * 0.8, h: H, r: 0, c: Math.min(4, H * 0.25) }, [0, 0, H / 2], N, B]], top: H, front: flatFront(W * 0.85, W * 0.8, H) })],
  ["wide", "Wide plinth", (W, H) => ({ parts: [box(W * 1.3, W * 0.6, H, [0, 0, H / 2], B)], top: H, front: flatFront(W * 1.2, W * 0.6, H) })],
  ["tall", "Tall block", (W, H) => ({ parts: [box(W * 0.75, W * 0.75, H * 1.8, [0, 0, H * 0.9], B)], top: H * 1.8, front: { y: -W * 0.375, z: H * 0.9, w: W * 0.65, h: H * 1.5 } })],
  ["cube", "Cube", (W, H) => ({ parts: [box(W * 0.75, W * 0.75, W * 0.75, [0, 0, W * 0.375], B)], top: W * 0.75, front: { y: -W * 0.375, z: W * 0.375, w: W * 0.65, h: W * 0.6 } })],
  ["round", "Round disc", (W, H) => ({ parts: [cyl(W, H, [0, 0, H / 2], B), plaque(W * 0.6, H * 0.7, -W * 0.48, H / 2)], top: H, front: { y: -W * 0.48 - 3, z: H / 2, w: W * 0.55, h: H * 0.6 } })],
  ["round-tall", "Tall round", (W, H) => ({ parts: [cyl(W * 0.8, H * 1.6, [0, 0, H * 0.8], B), plaque(W * 0.5, H * 1.1, -W * 0.38, H * 0.8)], top: H * 1.6, front: { y: -W * 0.38 - 3, z: H * 0.8, w: W * 0.45, h: H * 1.0 } })],
  ["puck", "Puck", (W, H) => ({ parts: [cyl(W, H * 0.6, [0, 0, H * 0.3], B), torus(W * 0.98, H * 0.15, [0, 0, H * 0.6], A)], top: H * 0.6, front: { y: -W * 0.5 - 0.6, z: H * 0.3, w: W * 0.5, h: H * 0.4 } })],
  ["hex", "Hexagon", (W, H) => ({ parts: [prism(W * 1.05, W * 1.05, H, 6, [0, 0, H / 2], B, [0, 0, 90])], top: H, front: { y: -W * 0.455, z: H / 2, w: W * 0.45, h: H * 0.75 } })],
  ["oct", "Octagon", (W, H) => ({ parts: [prism(W * 1.05, W * 1.05, H, 8, [0, 0, H / 2], B, [0, 0, 22.5])], top: H, front: { y: -W * 0.485, z: H / 2, w: W * 0.36, h: H * 0.75 } })],
  ["pent", "Pentagon", (W, H) => ({ parts: [prism(W * 1.1, W * 1.1, H, 5, [0, 0, H / 2], B, [0, 0, 180])], top: H, front: { y: -W * 0.445, z: H / 2, w: W * 0.5, h: H * 0.75 } })],
  ["tri", "Triangle", (W, H) => ({ parts: [prism(W * 1.3, W * 1.3, H, 3, [0, W * 0.1, H / 2], B, [0, 0, 180])], top: H, front: { y: -W * 0.225, z: H / 2, w: W * 0.8, h: H * 0.75 } })],
  ["step2", "Two steps", (W, H) => ({ parts: [box(W, W * 0.8, H * 0.55, [0, 0, H * 0.275], B), box(W * 0.75, W * 0.6, H * 0.55, [0, 0, H * 0.825], B)], top: H * 1.1, front: { y: -W * 0.4, z: H * 0.275, w: W * 0.85, h: H * 0.42 } })],
  ["step3", "Three steps", (W, H) => ({ parts: [box(W * 1.1, W * 0.85, H * 0.45, [0, 0, H * 0.225], B), box(W * 0.85, W * 0.66, H * 0.45, [0, 0, H * 0.675], B), box(W * 0.6, W * 0.48, H * 0.45, [0, 0, H * 1.125], B)], top: H * 1.35, front: { y: -W * 0.425, z: H * 0.225, w: W * 0.95, h: H * 0.36 } })],
  ["round2", "Round two steps", (W, H) => ({ parts: [cyl(W, H * 0.55, [0, 0, H * 0.275], B), cyl(W * 0.72, H * 0.55, [0, 0, H * 0.825], B), plaque(W * 0.55, H * 0.4, -W * 0.48, H * 0.275)], top: H * 1.1, front: { y: -W * 0.48 - 3, z: H * 0.275, w: W * 0.5, h: H * 0.34 } })],
  ["round3", "Round three steps", (W, H) => ({ parts: [cyl(W * 1.1, H * 0.45, [0, 0, H * 0.225], B), cyl(W * 0.82, H * 0.45, [0, 0, H * 0.675], B), cyl(W * 0.56, H * 0.45, [0, 0, H * 1.125], B), plaque(W * 0.6, H * 0.34, -W * 0.53, H * 0.225)], top: H * 1.35, front: { y: -W * 0.53 - 3, z: H * 0.225, w: W * 0.55, h: H * 0.3 } })],
  ["hex2", "Hexagon two steps", (W, H) => ({ parts: [prism(W * 1.1, W * 1.1, H * 0.55, 6, [0, 0, H * 0.275], B, [0, 0, 90]), prism(W * 0.8, W * 0.8, H * 0.55, 6, [0, 0, H * 0.825], B, [0, 0, 90])], top: H * 1.1, front: { y: -W * 0.476, z: H * 0.275, w: W * 0.48, h: H * 0.42 } })],
  ["frustum", "Round taper", (W, H) => ({ parts: [cone(W, H * 1.2, [0, 0, H * 0.6], B, N, 0.7), plaque(W * 0.45, H * 0.6, -W * 0.44, H * 0.55)], top: H * 1.2, front: { y: -W * 0.44 - 3, z: H * 0.55, w: W * 0.4, h: H * 0.5 } })],
  ["pyramid", "Square taper", (W, H) => ({ parts: [["pyramid", { w: W * 1.2, d: W * 1.2, h: H * 3, sides: 4 }, [0, 0, H * 1.5], [0, 0, 45], B], hole(box(W * 2, W * 2, H * 3, [0, 0, H * 2.7], B))], top: H * 1.2, front: { y: -W * 0.38, z: H * 0.6, w: W * 0.5, h: H * 0.6 } })],
  ["slope", "Sloped plaque", (W, H) => ({ parts: [box(W, W * 0.8, H, [0, 0, H / 2], B), wedge(W, W * 0.25, H * 0.8, [0, -W * 0.525, H * 0.4], B, [0, 0, 180])], top: H, front: { y: -W * 0.55, z: H * 0.4, w: W * 0.85, h: H * 0.6, tilt: 45 } })],
  ["star", "Star", (W, H) => ({ parts: [star(W * 1.3, H, [0, 0, H / 2], B), cyl(W * 0.4, H, [0, 0, H / 2], B)], top: H, front: { y: -W * 0.27, z: H / 2, w: W * 0.25, h: H * 0.6 } })],
  ["heart", "Heart", (W, H) => ({ parts: [heart(W * 1.2, W * 1.05, H, [0, W * 0.05, H / 2], B)], top: H, front: { y: -W * 0.42, z: H / 2, w: W * 0.2, h: H * 0.5 } })],
  ["shield", "Shield", (W, H) => ({ parts: [box(W, W * 0.5, H, [0, W * 0.1, H / 2], B), ocyl(W, W * 0.8, H, [0, -W * 0.1, H / 2], B)], top: H, front: { y: -W * 0.5, z: H / 2, w: W * 0.35, h: H * 0.6 } })],
  ["books", "Book stack", (W, H) => ({ parts: [box(W * 1.1, W * 0.75, H * 0.5, [0, 0, H * 0.25], C.red, N, 1), box(W, W * 0.7, H * 0.5, [W * 0.03, 0, H * 0.75], C.blue, [0, 0, 3], 1), box(W * 0.95, W * 0.68, H * 0.5, [-W * 0.02, 0, H * 1.25], C.green, [0, 0, -2], 1)], top: H * 1.5, front: { y: -W * 0.375, z: H * 0.25, w: W * 0.9, h: H * 0.36 } })],
  ["podium", "1-2-3 podium", (W, H) => ({ parts: [box(W * 0.45, W * 0.6, H * 1.6, [0, 0, H * 0.8], B), box(W * 0.45, W * 0.6, H * 1.1, [-W * 0.45, 0, H * 0.55], B), box(W * 0.45, W * 0.6, H * 0.7, [W * 0.45, 0, H * 0.35], B), t("2", H * 0.6, 1.2, [-W * 0.45, -W * 0.3 - 0.6, H * 0.55], A, FX), t("3", H * 0.5, 1.2, [W * 0.45, -W * 0.3 - 0.6, H * 0.35], A, FX)], top: H * 1.6, front: { y: -W * 0.3, z: H * 0.8, w: W * 0.4, h: H * 1.2 } })],
  ["columns", "Two pillars", (W, H) => ({ parts: [box(W * 1.1, W * 0.7, H * 0.35, [0, 0, H * 0.175], B), ...[-1, 1].map((k) => cyl(W * 0.18, H * 1.2, [k * W * 0.35, 0, H * 0.95], A)), box(W * 1.1, W * 0.7, H * 0.35, [0, 0, H * 1.725], B)], top: H * 1.9, front: { y: -W * 0.35, z: H * 1.725, w: W * 0.95, h: H * 0.28 } })],
  ["arch", "Arch", (W, H) => ({ parts: [box(W, W * 0.6, H * 0.5, [0, 0, H * 0.25], B), rroof(W, W * 0.6, H * 0.8, [0, 0, H * 0.9], B, [0, 0, 90])], top: H * 1.3, front: { y: -W * 0.3, z: H * 0.25, w: W * 0.85, h: H * 0.4 } })],
  ["stadium", "Oval", (W, H) => ({ parts: [ocyl(W * 1.3, W * 0.75, H, [0, 0, H / 2], B), plaque(W * 0.5, H * 0.65, -W * 0.37, H / 2)], top: H, front: { y: -W * 0.37 - 3, z: H / 2, w: W * 0.45, h: H * 0.55 } })],
  ["ring", "Ring base", (W, H) => ({ parts: [cyl(W, H * 0.5, [0, 0, H * 0.25], B), torus(W, H * 0.5, [0, 0, H * 0.5], A), cyl(W * 0.8, H * 0.5, [0, 0, H * 0.75], B)], top: H, front: { y: -W * 0.5 - 0.5, z: H * 0.3, w: W * 0.5, h: H * 0.3 } })],
  ["marble", "Marble block (veined)", (W, H) => ({ parts: [box(W, W * 0.8, H, [0, 0, H / 2], B, N, 1), ...rng(4, (i) => box(W * 1.002, 0.8, H * 0.06, [0, -W * 0.4 + i * W * 0.0 - 0.1, H * (0.2 + i * 0.2)], C.ltgray, [0, i % 2 ? 12 : -10, 0]))], top: H, front: flatFront(W * 0.85, W * 0.8, H) })],
  ["gem", "Gem base", (W, H) => ({ parts: [prism(W * 1.1, W * 1.1, H * 0.6, 8, [0, 0, H * 0.3], B, [0, 0, 22.5]), cone(W * 1.1, H * 0.6, [0, 0, H * 0.9], B, N, 0.75)], top: H * 1.2, front: { y: -W * 0.508, z: H * 0.3, w: W * 0.38, h: H * 0.45 } })],
  ["field", "Sports field", (W, H) => ({ parts: [box(W * 1.3, W * 0.85, H * 0.7, [0, 0, H * 0.35], C.green), box(W * 1.2, 1, 0.6, [0, 0, H * 0.7 + 0.3], C.white), box(1, W * 0.75, 0.6, [0, 0, H * 0.7 + 0.3], C.white), tube(W * 0.3, 0.6, 1, [0, 0, H * 0.7 + 0.3], C.white)], top: H * 0.7, front: flatFront(W * 1.2, W * 0.85, H * 0.7) })],
];

// ------------------------------------------------------------------ risers (H = height, w = width)
const RISERS = [
  ["none", "No riser", () => []],
  ["column", "Column", (H, w) => [cyl(w * 0.45, H, [0, 0, H / 2], M), cyl(w * 0.65, H * 0.08, [0, 0, H * 0.04], M), cyl(w * 0.65, H * 0.08, [0, 0, H * 0.96], M)]],
  ["fluted", "Fluted column", (H, w) => [prism(w * 0.5, w * 0.5, H, 12, [0, 0, H / 2], M), cyl(w * 0.7, H * 0.08, [0, 0, H * 0.04], M), cyl(w * 0.7, H * 0.08, [0, 0, H * 0.96], M)]],
  ["square", "Square post", (H, w) => [box(w * 0.4, w * 0.4, H, [0, 0, H / 2], M), box(w * 0.6, w * 0.6, H * 0.08, [0, 0, H * 0.04], M), box(w * 0.6, w * 0.6, H * 0.08, [0, 0, H * 0.96], M)]],
  ["twin", "Twin columns", (H, w) => [...[-1, 1].map((k) => cyl(w * 0.22, H, [k * w * 0.25, 0, H / 2], M)), box(w * 0.85, w * 0.35, H * 0.07, [0, 0, H * 0.965], M), box(w * 0.85, w * 0.35, H * 0.07, [0, 0, H * 0.035], M)]],
  ["tri", "Three rods", (H, w) => [...rng(3, (i) => { const a = (i * 120 * Math.PI) / 180; return cyl(w * 0.12, H, [Math.cos(a) * w * 0.25, Math.sin(a) * w * 0.25, H / 2], M); }), cyl(w * 0.7, H * 0.06, [0, 0, H * 0.97], M), cyl(w * 0.7, H * 0.06, [0, 0, H * 0.03], M)]],
  ["hex", "Hexagon post", (H, w) => [prism(w * 0.45, w * 0.45, H, 6, [0, 0, H / 2], M), prism(w * 0.65, w * 0.65, H * 0.08, 6, [0, 0, H * 0.96], M)]],
  ["cone", "Cone stand", (H, w) => [cone(w * 0.8, H, [0, 0, H / 2], M, N, 0.35)]],
  ["hourglass", "Hourglass", (H, w) => [cone(w * 0.7, H / 2, [0, 0, H / 4], M, N, 0.4), cone(w * 0.7, H / 2, [0, 0, H * 0.75], M, [180, 0, 0], 0.4)]],
  ["orbs", "Stacked balls", (H, w) => rng(3, (i) => ball(Math.min(w * 0.6, H / 3), [0, 0, H / 6 + (i * H) / 3], M))],
  ["discs", "Stacked discs", (H, w) => [cyl(w * 0.25, H, [0, 0, H / 2], M), ...rng(4, (i) => cyl(w * (0.75 - i * 0.1), H * 0.06, [0, 0, H * (0.12 + i * 0.25)], M))]],
  ["star", "Star post", (H, w) => [star(w * 0.65, H, [0, 0, H / 2], M), cyl(w * 0.7, H * 0.06, [0, 0, H * 0.97], M)]],
  ["twist", "Spiral", (H, w) => [["spring", { w: w * 0.55, d: w * 0.55, h: H, turns: Math.max(2, Math.round(H / 18)), wire: w * 0.12 }, [0, 0, H / 2], N, M], cyl(w * 0.12, H, [0, 0, H / 2], M), cyl(w * 0.7, H * 0.06, [0, 0, H * 0.97], M), cyl(w * 0.7, H * 0.06, [0, 0, H * 0.03], M)]],
  ["cupstem", "Cup stem", (H, w) => [cone(w * 0.7, H * 0.3, [0, 0, H * 0.15], M, N, 0.25), cyl(w * 0.18, H * 0.5, [0, 0, H * 0.55], M), torus(w * 0.32, w * 0.1, [0, 0, H * 0.45], M), cone(w * 0.5, H * 0.2, [0, 0, H * 0.9], M, [180, 0, 0], 0.5)]],
];

const TOP_CATS = [["all", "All"], ["sports", "Sports"], ["school", "School & maths"], ["science", "Science & tech"], ["arts", "Arts & music"], ["awards", "Awards & symbols"], ["fun", "Fun & nature"]];
const FINISH = { gold: ["#e8b830", "#b8c0c8"], silver: ["#c4ccd4", "#e8b830"], bronze: ["#c27a3a", "#e8b830"], color: [null, "#e8b830"] };
const BASE_COLORS = [["#2a2a2e", "Black"], ["#f4f4f0", "White"], ["#8b5a2b", "Wood"], ["#9aa4ae", "Stone"], ["#24407a", "Navy"], ["#b3261e", "Red"], ["#1e6b3a", "Green"], ["#7b4fa8", "Purple"]];
export const TROPHY_COUNTS = { toppers: TOPPERS.length, bases: BASES.length, risers: RISERS.length - 1 };
export const TROPHY_IDS = { toppers: TOPPERS.map((x) => x[0]), bases: BASES.map((x) => x[0]), risers: RISERS.map((x) => x[0]) };

const D2R = Math.PI / 180;
const centerOf = (kind, p) => [0, 0, kind === "torus" ? (p.tube ?? p.h ?? 4) / 2 : (p.h ?? 10) / 2];
// a part (kits style: [kind, params, centre, turn, colour, hole?]) as a child of a group, moved by T
function child(part, T, colors, name) {
  const [kind, p0, c, rot = N, col, isHole] = part;
  const p = { ...(PRIM_DEFAULTS[kind] || {}), ...p0 };
  const m = new THREE.Matrix4().copy(T).multiply(partMatrix(kind, p, c, rot || N));
  return { node: { t: "prim", kind, p, mods: [] }, m: m.toArray().map((v) => Math.round(v * 1e6) / 1e6), hole: !!isHole, name, color: col === M ? colors.metal : col === A ? colors.accent : col === B ? colors.base : col };
}

// the whole trophy: bodies (each a group of shapes) in one frame, standing on z = 0
export function buildTrophy(o) {
  const colors = { metal: o.finish === "color" ? o.metalColor : FINISH[o.finish][0], accent: FINISH[o.finish][1], base: o.baseColor };
  const I = new THREE.Matrix4();
  const out = [];
  const bdef = BASES.find((b) => b[0] === o.base) || BASES[0];
  const W = o.baseW, Hb = o.baseH;
  const base = bdef[2](W, Hb);
  const baseKids = base.parts.map((p, i) => child(p, I, colors, `Base part ${i + 1}`));
  const top = base.top;
  // the riser and the topper
  const rdef = RISERS.find((r) => r[0] === o.riser) || RISERS[0];
  const Hr = rdef[0] === "none" ? 0 : o.riserH, rw = Math.min(W * 0.45, 40);
  const riserKids = rdef[2](Hr, rw).map((p, i) => child(p, new THREE.Matrix4().makeTranslation(0, 0, top), colors, `Riser part ${i + 1}`));
  const tdef = TOPPERS.find((x) => x[0] === o.topper) || TOPPERS[0];
  const S = o.topperS;
  const motion = o.motion || "fixed";
  const gap = motion === "spin" || motion === "swap" ? 0.4 : 0;
  const spring = motion === "bobble" ? Math.max(18, S * 0.45) : 0;
  const tz = top + Hr + gap + spring;
  const topKids = tdef[3](S).map((p, i) => child(p, new THREE.Matrix4().makeTranslation(0, 0, tz), colors, `${tdef[1]} part ${i + 1}`));
  // the words on the front: raised (its own body, in its own colour) or cut in. Either way each
  // letter sits on the base's own surface, so on a round, oval or sloped front the words wrap
  // round it instead of floating off its sides.
  const lines = [o.line1, o.line2, o.line3].map((s) => String(s || "").trim()).filter(Boolean);
  const F = base.front;
  const words = [];
  // a picture on the base's front shares it: the picture on the left, the words on the right
  const P0 = o.pic && o.pic.loops && o.pic.loops.length && (o.pic.where || "base") === "base" ? o.pic : null;
  let picW = 0, wordsX = 0, wordsW = F ? F.w : 0;
  if (P0 && F) {
    picW = Math.min(F.w * (lines.length ? 0.45 : 1), Math.max(4, +P0.size || 20) * (P0.W / Math.max(1, P0.H)));
    if (lines.length) { wordsW = F.w - picW - 3; wordsX = (picW + 3) / 2; }
  }
  if (lines.length && F) {
    const tilt = F.tilt || 0;
    // (letters are about 0.7 of their size wide: the longest line fits the width)
    const sizes = lines.map((s, i) => Math.max(2.5, Math.min((F.h / (lines.length + 0.6)) * (i === 0 ? 1.15 : 0.9), wordsW / (Math.max(1, s.length) * 0.72))));
    const total = sizes.reduce((a, b) => a + b * 1.3, 0);
    let z = F.z + total / 2;
    const raised = o.textStyle !== "engraved";
    const nrm = [0, -Math.cos(tilt * D2R), Math.sin(tilt * D2R)];
    lines.forEach((s, i) => {
      const sz = sizes[i]; z -= sz * 0.65;
      const dz = (z - F.z) * Math.cos(tilt * D2R), dy = (z - F.z) * Math.sin(tilt * D2R);
      // the middle of the line, on the front (the engine finds the surface from there)
      words.push({ str: s, size: +sz.toFixed(2), font: o.font || "sans", depth: raised ? 1.2 : 0.9, p: [wordsX, F.y + dy, F.z + dz], n: nrm, x: [1, 0, 0] });
      z -= sz * 0.65;
    });
  }
  const raised = o.textStyle !== "engraved";
  // lights
  const led = o.led || "none";
  const extra = [];
  if (led === "tealight") {
    // a tea light from underneath, shining up through the base and a see-through riser
    baseKids.push(child(hole(cyl(40, Math.min(Hb * 0.7, 18), [0, 0, Math.min(Hb * 0.7, 18) / 2 - 0.5], B)), I, colors, "Tea light pocket"));
    baseKids.push(child(hole(cyl(14, top + 2, [0, 0, top / 2], B)), I, colors, "Light shaft"));
    if (Hr) riserKids.push(child(hole(cyl(Math.min(10, rw * 0.3), Hr + 2, [0, 0, top + Hr / 2], M)), I, colors, "Light shaft"));
  } else if (led === "strip") {
    // an LED strip in a groove round the top of the base, under a see-through ring
    const R = Math.min(W, W * 0.8) * 0.36;
    baseKids.push(child(hole(tube(R * 2 + 6, 6, 5, [0, 0, top - 3 + 0.01], B)), I, colors, "LED strip groove"));
    baseKids.push(child(hole(cyl(5, W, [0, W * 0.2, top - 3], B, [90, 0, 0])), I, colors, "Wire hole (out the back)"));
    extra.push({ name: "Light ring (print in clear or white)", color: "#dff3ff", kids: [child(tube(R * 2 + 5.6, 2.2, 4.6, [0, 0, top - 1.1], "#dff3ff"), I, colors, "Light ring")] });
  } else if (led === "coin") {
    // a CR2032 coin cell and a 5 mm LED: battery pocket under the base, LED hole up into the
    // topper, a slot for a slide switch at the back and a cover for the battery
    baseKids.push(child(hole(cyl(23, 6, [0, 0, 2.99], B)), I, colors, "Battery pocket (CR2032)"));
    baseKids.push(child(hole(cyl(5.4, top + 2, [0, 0, top / 2 + 1], B)), I, colors, "LED and wire hole"));
    baseKids.push(child(hole(box(8, 14, 6, [0, W * 0.25, 3], B)), I, colors, "Wire channel"));
    baseKids.push(child(hole(box(12, 8, 7, [0, W * 0.32, Math.min(Hb * 0.5, 8)], B)), I, colors, "Slide switch slot (back)"));
    if (Hr) riserKids.push(child(hole(cyl(5.4, Hr + 2, [0, 0, top + Hr / 2], M)), I, colors, "LED hole"));
    topKids.push(child(hole(cyl(5.4, 9, [0, 0, tz + 4.5 - 0.5], M)), I, colors, "LED socket"));
    extra.push({ name: "Battery cover", color: colors.base, kids: [child(cyl(26, 1.6, [0, 0, -2.4], B), I, colors, "Cover"), child(tube(22.6, 2, 1.2, [0, 0, -0.6], B), I, colors, "Cover lip")] });
  }
  // moving toppers
  if (motion === "spin" || motion === "swap") {
    // a peg under the topper in a socket a little bigger (0.4 mm all round): it spins, or lifts
    // out to swap for another topper
    const pegD = motion === "spin" ? 6 : 8, socket = pegD + 0.8, depth = 8;
    const sockZ = top + Hr; // the top of the riser (or of the base)
    (Hr ? riserKids : baseKids).push(child(hole(cyl(socket, depth + 0.5, [0, 0, sockZ - depth / 2 + 0.25], M)), I, colors, "Peg socket"));
    topKids.push(child(cyl(pegD, depth - 0.4, [0, 0, tz - (depth - 0.4) / 2], M), I, colors, "Peg"));
    if (motion === "spin") topKids.push(child(cyl(pegD + 4, 0.4, [0, 0, tz - 0.2], M), I, colors, "Spacer"));
  } else if (motion === "bobble") {
    // the topper sits on a spring: it wobbles when touched
    const sw = Math.max(10, Math.min(18, S * 0.35));
    extra.push({ name: "Bobble spring (print in PLA or TPU)", color: colors.metal, kids: [child(["spring", { w: sw, d: sw, h: spring + 4, turns: 4, wire: 2 }, [0, 0, top + Hr - 2 + (spring + 4) / 2], N, M], I, colors, "Spring")] });
    (Hr ? riserKids : baseKids).push(child(hole(cyl(sw + 1, 2.5, [0, 0, top + Hr - 1.25 + 0.01], M)), I, colors, "Spring seat"));
    topKids.push(child(cyl(sw + 4, 2, [0, 0, tz + 1], M), I, colors, "Spring cap"));
    topKids.push(child(hole(cyl(sw + 1, 2.5, [0, 0, tz + 1.25 - 0.01], M)), I, colors, "Spring seat"));
  }
  // printable in one go: a pad under the topper reaching 0.3 mm into the riser (or base), and one
  // under the riser into the base, so the parts overlap instead of just touching; inside each
  // part, the engine bridges any piece that doesn't touch the rest ("connect")
  if (motion !== "bobble") topKids.push(child(cyl(Math.max(6, Math.min(rw * 0.6, S * 0.3)), 3.3, [0, 0, tz + 1.35], M), I, colors, "Stand (joins it to what's below)"));
  if (Hr) riserKids.push(child(cyl(rw * 0.5, 0.6, [0, 0, top], M), I, colors, "Foot (joins it to the base)"));
  // the words (picture outlines go the same way)
  const pics = (o.pic && o.pic.loops && o.pic.loops.length) ? [o.pic] : [];
  const baseNode = { t: "group", multi: true, connect: true, children: baseKids, mods: [] };
  if (!raised) {
    for (const w of words) baseNode.mods.push({ id: uid("f"), seq: 1, t: "emboss", g: 90, kind: "other", mode: "deboss", ...w });
  }
  out.push({ name: "Trophy base", color: colors.base, kids: baseKids, multi: true, connect: true, mods: baseNode.mods });
  if (riserKids.length) out.push({ name: "Riser", color: colors.metal, kids: riserKids, multi: true, connect: true });
  out.push({ name: tdef[1], color: colors.metal, kids: topKids, multi: true, connect: true });
  // (the words find the base's surface on its solid parts: pockets and holes for lights don't
  // matter there, and leaving them out keeps it quick)
  if (raised && words.length) out.push({ name: "Words", color: o.textColor, node: { t: "embossed", src: { t: "group", multi: true, children: baseKids.filter((k) => !k.hole), mods: [] }, items: words, mods: [] } });
  // a traced picture, raised on the front of the base, the riser or the topper (wrapping round a
  // curved one in strips)
  for (const q of pics) {
    const where = q.where === "topper" ? "topper" : q.where === "riser" && riserKids.length ? "riser" : "base";
    const kids = where === "topper" ? topKids : where === "riser" ? riserKids : baseKids;
    const zC = where === "topper" ? tz + S * 0.5 : where === "riser" ? top + Hr / 2 : (F ? F.z : Hb / 2);
    const tilt = where === "base" && F ? F.tilt || 0 : 0;
    let size = Math.max(4, +q.size || 20);
    // on the base, it fits the front (beside the words if there are any)
    let dx = 0;
    if (where === "base" && F) { const asp = q.W / Math.max(1, q.H); size = Math.min(size, F.h * 0.95, picW / asp); if (lines.length) dx = -F.w / 2 + picW / 2; }
    const item = { str: "", pic: { loops: q.loops, W: q.W, H: q.H }, size, depth: 1.2, p: where === "base" && F ? [dx, F.y, zC] : [0, -1000, zC], n: [0, -Math.cos(tilt * D2R), Math.sin(tilt * D2R)], x: [1, 0, 0] };
    out.push({ name: "Picture", color: q.color || o.textColor, node: { t: "embossed", src: { t: "group", multi: true, children: kids.filter((k) => !k.hole), mods: [] }, items: [item], mods: [] } });
  }
  out.push(...extra);
  return { bodies: out, height: tz + S * 1.05, notes: ledNote(led) + motionNote(motion) };
}
function ledNote(led) {
  return led === "tealight" ? "Light: an LED tea light (38 mm) goes in the pocket under the base. Print the riser in clear or white so it glows. " :
    led === "strip" ? "Light: a 5 mm wide LED strip goes in the groove round the top of the base, its wire out of the hole at the back; print the light ring in clear or white and press it in. " :
    led === "coin" ? "Light: a CR2032 coin cell under the base, a 5 mm LED pushed up the hole into the topper, a small slide switch in the slot at the back; the battery cover pushes on. " : "";
}
function motionNote(m) {
  return m === "spin" ? "The topper spins on its peg (print it separately and drop it in). " : m === "swap" ? "The topper lifts off its peg: print more toppers to swap in. " : m === "bobble" ? "The topper bobbles on a spring: print the spring, push it into the seats in the riser and the topper. " : "";
}

// ------------------------------------------------------------------ the dialog
const KEY = "jumpstart3d.trophy";
export function initTrophy(app, X) {
  const { vp, openCmd, closeCmd, commit, schedulePreview, row, seg, textFontSelect } = X;
  function trophyCmd() {
    let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) {}
    // jumpstart-3d: what this browser kept is checked first (a wrong finish made the dialog fail every time it opened)
    const st = { ...cleanTrophy(saved, TROPHY_IDS), pic: null, tab: "topper", cat: "all" };
    // placed beside what's in the design already
    let at = [0, 0];
    {
      let mx = -Infinity;
      for (const b of store.doc.bodies) { const bb = app.scene.bodyTightBox && app.scene.bodyTightBox(b.id); if (bb) mx = Math.max(mx, bb.max.x); }
      if (isFinite(mx)) at = [mx + st.baseW * 0.8 + 20, 0];
      else { const t = vp.view.target; at = [Math.round(t.x), Math.round(t.y)]; }
    }
    let ids = [];
    const bids = [], fid = uid("fd"); // jumpstart-3d: the same body ids for every preview, so the view keeps its shapes instead of making them anew
    const def = {
      title: "Trophy Maker",
      wide: true,
      valid: () => true,
      canOk: () => true,
      okLabel: "Add trophy",
      apply(doc) {
        const T = buildTrophy(st);
        ids = [];
        doc.folders = doc.folders || [];
        if (!app.previewing) doc.folders.push({ id: fid, name: nextFolderName(doc, "Trophy").replace(/ 1$/, ""), open: true, group: true });
        const seq = nextSeq(doc);
        for (const [i, b] of T.bodies.entries()) {
          const id = (bids[i] ??= uid("b")); ids.push(id); // jumpstart-3d
          doc.bodies.push({ id, name: nextName(doc, b.name), seq, color: b.color, hole: false, hidden: false, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, at[0], at[1], 0, 1], node: b.node ? JSON.parse(JSON.stringify(b.node)) : { t: "group", ...(b.multi ? { multi: true } : {}), ...(b.connect ? { connect: true } : {}), children: b.kids, mods: (b.mods || []).map((m) => ({ ...m, seq })) }, ...(app.previewing ? {} : { folder: fid }) });
        }
      },
      ok() {
        try { const { tab, cat, pic, ...keep } = st; localStorage.setItem(KEY, JSON.stringify(keep)); } catch (e) {}
        const T = buildTrophy(st);
        commit(def, "Trophy");
        app.select && app.select(ids);
        app.toast(`Trophy added: ${T.bodies.length} parts (base, ${st.riser === "none" ? "" : "riser, "}topper${T.bodies.some((b) => b.name === "Words") ? ", words" : ""}…), each a group of shapes you can edit or Ungroup. ${T.notes}`);
      },
      hint: () => "Pick a topper, a base and a riser, write the words, add a light or a moving topper, then Add trophy.",
      build(body) {
        const T = buildTrophy(st);
        body.append(el("div", { class: "tr-sum", id: "tr-sum" }, `${(TOPPERS.find((x) => x[0] === st.topper) || [])[1]} on ${(BASES.find((x) => x[0] === st.base) || [])[1].toLowerCase()}`, el("span", {}, ` · about ${Math.round(T.height)} mm tall`)));
        const tabs = [["topper", "Topper"], ["base", "Base"], ["riser", "Riser"], ["words", "Words"], ["picture", "Picture"], ["extras", "Light & motion"]];
        body.append(seg(tabs, st.tab, (v) => { st.tab = v; def.render(); }, "tr-tab"));
        const grid = (items, cur, pick, id) => el("div", { class: "tr-grid", id }, ...items.map(([k, name]) => el("button", { class: "tr-item", "data-id": k, "aria-pressed": String(cur === k), onclick: () => { pick(k); refresh(); } }, name)));
        if (st.tab === "topper") {
          body.append(el("div", { class: "tr-cats", id: "tr-cats" }, ...TOP_CATS.map(([k, l]) => el("button", { "aria-pressed": String(st.cat === k), onclick: () => { st.cat = k; def.render(); } }, l))));
          body.append(grid(TOPPERS.filter((x) => st.cat === "all" || x[2] === st.cat).map((x) => [x[0], x[1]]), st.topper, (k) => { st.topper = k; }, "tr-toppers"));
          body.append(row("Topper size", app.numField({ value: st.topperS, id: "tr-ts", len: true, min: 15, max: 400, step: 5, onCommit: (v) => { st.topperS = v; refresh(); } }), "tr-ts"));
          body.append(row("Finish", seg([["gold", "Gold"], ["silver", "Silver"], ["bronze", "Bronze"], ["color", "Colour"]], st.finish, (v) => { st.finish = v; refresh(); }, "tr-finish")));
          if (st.finish === "color") body.append(row("Colour", el("input", { type: "color", id: "tr-mcol", value: st.metalColor, oninput: (e) => { st.metalColor = e.target.value; refresh(false); } }), "tr-mcol"));
        } else if (st.tab === "base") {
          body.append(grid(BASES.map((x) => [x[0], x[1]]), st.base, (k) => { st.base = k; }, "tr-bases"));
          body.append(row("Width", app.numField({ value: st.baseW, id: "tr-bw", len: true, min: 30, max: 400, step: 5, onCommit: (v) => { st.baseW = v; refresh(); } }), "tr-bw"));
          body.append(row("Height", app.numField({ value: st.baseH, id: "tr-bh", len: true, min: 6, max: 200, step: 2, onCommit: (v) => { st.baseH = v; refresh(); } }), "tr-bh"));
          body.append(el("div", { class: "tr-swatches", id: "tr-bcol" }, ...BASE_COLORS.map(([c, n]) => el("button", { title: n, "aria-label": n, "aria-pressed": String(st.baseColor === c), style: { background: c }, onclick: () => { st.baseColor = c; refresh(); } }))));
        } else if (st.tab === "riser") {
          body.append(grid(RISERS.map((x) => [x[0], x[1]]), st.riser, (k) => { st.riser = k; }, "tr-risers"));
          if (st.riser !== "none") body.append(row("Height", app.numField({ value: st.riserH, id: "tr-rh", len: true, min: 5, max: 400, step: 5, onCommit: (v) => { st.riserH = v; refresh(); } }), "tr-rh"));
        } else if (st.tab === "words") {
          const line = (k, label, ph) => row(label, el("input", { type: "text", id: "tr-" + k, value: st[k], placeholder: ph, maxlength: 40, oninput: (e) => { st[k] = e.target.value; refresh(false); } }), "tr-" + k);
          body.append(line("line1", "Title", "CHAMPION"), line("line2", "Name", "Your name"), line("line3", "Line 3", "2026, team, event…"));
          body.append(row("Font", textFontSelect(st.font, (v) => { st.font = v; refresh(false); }, "tr-font"), "tr-font"));
          body.append(row("Style", seg([["raised", "Raised"], ["engraved", "Cut in"]], st.textStyle, (v) => { st.textStyle = v; refresh(); }, "tr-tstyle")));
          if (st.textStyle === "raised") body.append(row("Colour", el("input", { type: "color", id: "tr-tcol", value: st.textColor, oninput: (e) => { st.textColor = e.target.value; refresh(false); } }), "tr-tcol"));
          body.append(el("div", { class: "hint", style: { padding: "2px 0" } }, "The words go on the front of the base, sized to fit. Leave a line empty to skip it."));
        } else if (st.tab === "picture") {
          const P = st.pic;
          body.append(el("div", { class: "hint", style: { padding: "0 0 6px" } }, "Load a picture (a logo, a drawing, a team badge): it is traced into outlines and raised on the front of the base, the riser or the topper, wrapping round a curved one. Simple pictures with clear dark shapes on a light background trace best."));
          body.append(el("div", { class: "row" }, el("button", { class: "btn", id: "tr-pic-load", onclick: () => loadPicture() }, P ? "Load another picture…" : "Load a picture…"), P ? el("button", { class: "btn", id: "tr-pic-clear", onclick: () => { st.pic = null; refresh(); } }, "Remove") : null));
          if (P) {
            body.append(el("div", { class: "tr-pic" }, picThumb(P)));
            body.append(row("Trace", seg([["dark", "Dark parts"], ["light", "Light parts"]], P.part || "dark", (v) => { P.part = v; retrace(); }, "tr-pic-part")));
            body.append(row("Put it on", seg([["base", "Base front"], ...(st.riser !== "none" ? [["riser", "Riser"]] : []), ["topper", "Topper"]], P.where || "base", (v) => { P.where = v; refresh(); }, "tr-pic-where")));
            body.append(row("Height", app.numField({ value: P.size || 20, id: "tr-pic-size", len: true, min: 4, max: 300, step: 1, onCommit: (v) => { P.size = v; refresh(); } }), "tr-pic-size"));
            body.append(row("Colour", el("input", { type: "color", id: "tr-pic-col", value: P.color || st.textColor, oninput: (e) => { P.color = e.target.value; refresh(false); } }), "tr-pic-col"));
            body.append(el("div", { class: "hint", id: "tr-pic-info", style: { padding: "2px 0" } }, `${P.loops.length} outline${P.loops.length === 1 ? "" : "s"} traced.`));
          }
        } else {
          body.append(row("Light", seg([["none", "None"], ["tealight", "Tea light"], ["strip", "LED strip"], ["coin", "Coin cell + LED"]], st.led, (v) => { st.led = v; refresh(); }, "tr-led")));
          if (st.led !== "none") body.append(el("div", { class: "hint", id: "tr-led-note", style: { padding: "2px 0 6px" } }, ledNote(st.led)));
          body.append(row("Topper", seg([["fixed", "Fixed"], ["spin", "Spins"], ["swap", "Swaps"], ["bobble", "Bobbles"]], st.motion, (v) => { st.motion = v; refresh(); }, "tr-motion")));
          if (st.motion !== "fixed") body.append(el("div", { class: "hint", id: "tr-motion-note", style: { padding: "2px 0" } }, motionNote(st.motion)));
        }
      },
    };
    // a picture: drawn small, traced into outlines (kept in pixels, y down)
    let picImg = null;
    function loadPicture() {
      const inp = el("input", { type: "file", accept: "image/*" });
      inp.onchange = () => {
        const f = inp.files && inp.files[0]; if (!f) return;
        const url = URL.createObjectURL(f), im = new Image();
        im.onload = () => {
          const k = Math.min(1, 360 / Math.max(im.width, im.height));
          const W = Math.max(8, Math.round(im.width * k)), H = Math.max(8, Math.round(im.height * k));
          const cv = el("canvas", { width: W, height: H }), cx = cv.getContext("2d");
          cx.fillStyle = "#fff"; cx.fillRect(0, 0, W, H); cx.drawImage(im, 0, 0, W, H);
          picImg = cx.getImageData(0, 0, W, H);
          URL.revokeObjectURL(url);
          st.pic = { loops: [], W, H, where: (st.pic && st.pic.where) || "base", size: (st.pic && st.pic.size) || Math.round(Math.min(st.baseH * 0.7, 30)), part: "dark" };
          retrace();
        };
        im.onerror = () => { URL.revokeObjectURL(url); app.toast("That picture couldn't be opened. Try a PNG or JPG.", "err"); };
        im.src = url;
      };
      inp.click();
    }
    function retrace() {
      if (!picImg || !st.pic) { refresh(); return; }
      let res;
      try { res = traceImage(picImg, { part: st.pic.part || "dark", tol: 0.8, minArea: 0.003, maxRings: 60 }); } catch (e) { res = { rings: [] }; }
      st.pic.loops = res.rings.map((r) => r.map((q) => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]));
      if (!st.pic.loops.length) app.toast("Nothing to trace in that picture: try Light parts, or a picture with clearer shapes.");
      refresh();
    }
    function picThumb(P) {
      const s = 120 / Math.max(P.W, P.H), cv = el("canvas", { width: Math.round(P.W * s), height: Math.round(P.H * s), id: "tr-pic-thumb", style: { border: "1px solid var(--line)", borderRadius: "6px", background: "#fff" } });
      const cx = cv.getContext("2d");
      cx.fillStyle = "#333"; cx.beginPath();
      for (const r of P.loops) { r.forEach((q, i) => (i ? cx.lineTo(q[0] * s, q[1] * s) : cx.moveTo(q[0] * s, q[1] * s))); cx.closePath(); }
      cx.fill("evenodd");
      return cv;
    }
    function refresh(rerender = true) { if (rerender) def.render(); else { const s = document.getElementById("tr-sum"); if (s) { const T = buildTrophy(st); s.lastChild.textContent = ` · about ${Math.round(T.height)} mm tall`; } } schedulePreview(def); }
    openCmd(def);
    schedulePreview(def);
    // jumpstart-3d: showwhole.js (makersload.js) shows the whole trophy when it does not fit
  }
  return { trophyCmd };
}
