// Beginner mode's shape library: the Objects / Holes strip in categories, with more basic
// shapes and lots of ready-made objects (characters, wheels, cars, boats, planes, rockets, trees,
// pets…). Every ready-made object is a multicolor group of ordinary shapes, so it drops in as one
// thing that can be moved and resized, and Ungroup gives back the parts to change.
//
// A part: [kind, params, center [x, y, z], turn [x°, y°, z°] (about its center), color, hole?]
// Objects stand on z = 0 and face the front (-y); vehicles drive along +x.
import * as THREE from "three";
import { PRIM_DEFAULTS, nextName } from "./ops.js";
import { nextSeq, IDENTITY } from "./store.js";
import { uid } from "./util.js";

const C = {
  red: "#e4572e", dkred: "#b3261e", orange: "#f3a712", yellow: "#f6c945", green: "#29a35a", dkgreen: "#1e6b3a", lime: "#8cc63f", teal: "#1aa6a6",
  blue: "#2b7bb9", navy: "#24407a", sky: "#7cc4f5", purple: "#7b4fa8", pink: "#ef7fb0", brown: "#8b5a2b", dkbrown: "#5e3a1a", tan: "#d9b38c",
  white: "#f4f4f0", black: "#2a2a2e", gray: "#8a949e", ltgray: "#c9d1d9", skin: "#f2c6a0", gold: "#e8b830", silver: "#b8c0c8", cream: "#fff1cc",
};
const X = [0, 90, 0], Y = [90, 0, 0], N = [0, 0, 0];
// part makers (sizes in mm; c = the part's center)
const box = (w, d, h, c, col, rot = N, r = 0) => ["box", { w, d, h, r, c: 0 }, c, rot, col];
const cyl = (dia, h, c, col, rot = N) => ["cylinder", { w: dia, d: dia, h, r: 0, c: 0 }, c, rot, col];
const ocyl = (w, d, h, c, col, rot = N) => ["cylinder", { w, d, h, r: 0, c: 0 }, c, rot, col];
const ball = (dia, c, col) => ["sphere", { w: dia, d: dia, h: dia }, c, N, col];
const egg = (w, d, h, c, col, rot = N) => ["sphere", { w, d, h }, c, rot, col];
const cone = (dia, h, c, col, rot = N, top = 0) => ["cone", { w: dia, d: dia, h, top }, c, rot, col];
const ocone = (w, d, h, c, col, rot = N, top = 0) => ["cone", { w, d, h, top }, c, rot, col];
const hemi = (dia, h, c, col, rot = N) => ["hemisphere", { w: dia, d: dia, h }, c, rot, col];
const ohemi = (w, d, h, c, col, rot = N) => ["hemisphere", { w, d, h }, c, rot, col];
const tube = (dia, h, wall, c, col, rot = N) => ["tube", { w: dia, d: dia, h, wall }, c, rot, col];
const torus = (dia, t, c, col, rot = N) => ["torus", { w: dia, d: dia, h: t, tube: t }, c, rot, col];
const wedge = (w, d, h, c, col, rot = N) => ["wedge", { w, d, h, r: 0, c: 0 }, c, rot, col];
const roof = (w, d, h, c, col, rot = N) => ["roof", { w, d, h }, c, rot, col];
const rroof = (w, d, h, c, col, rot = N) => ["roundroof", { w, d, h }, c, rot, col];
const pyr = (w, d, h, c, col, rot = N, sides = 4) => ["pyramid", { w, d, h, sides }, c, rot, col];
const prism = (w, d, h, sides, c, col, rot = N) => ["prism", { w, d, h, sides, r: 0, c: 0 }, c, rot, col];
const caps = (len, dia, c, col, rot = N) => ["capsule", { w: len, d: dia, h: dia }, c, rot, col];
const ocaps = (len, d, h, c, col, rot = N) => ["capsule", { w: len, d, h }, c, rot, col];
const star = (w, h, c, col, rot = N, points = 5, inner = 0.5) => ["star", { w, d: w, h, points, inner }, c, rot, col];
const heart = (w, d, h, c, col, rot = N) => ["heart", { w, d, h }, c, rot, col];
const parab = (dia, h, c, col, rot = N) => ["paraboloid", { w: dia, d: dia, h }, c, rot, col];
const gem = (w, d, h, c, col, rot = N) => ["gem", { w, d, h }, c, rot, col];
const text = (str, size, h, c, col, rot = N) => ["text", { text: str, size, h, font: "sans" }, c, rot, col];
const hole = (part) => [...part.slice(0, 5), true];
// two eyes (white with black pupils) looking out of a face whose front is at y
const eyes = (x, y, z, gap, size = 5, white = C.white) => [
  ball(size, [x - gap / 2, y, z], white), ball(size, [x + gap / 2, y, z], white),
  ball(size * 0.5, [x - gap / 2, y - size * 0.32, z], C.black), ball(size * 0.5, [x + gap / 2, y - size * 0.32, z], C.black),
];
// a wheel standing up, turning about the y axis: tire and hub
const wheel = (dia, w, x, y, z, tire = C.black, hub = C.silver) => [cyl(dia, w, [x, y, z], tire, Y), cyl(dia * 0.5, w + 1, [x, y, z], hub, Y)];
const wheels4 = (dia, w, x1, x2, y, z) => [...wheel(dia, w, x1, -y, z), ...wheel(dia, w, x2, -y, z), ...wheel(dia, w, x1, y, z), ...wheel(dia, w, x2, y, z)];

// ------------------------------------------------------------------ more basic shapes (presets)
// [id, name, kind, params, color]
export const MORE_SHAPES = [
  ["tri-prism", "Triangle", "prism", { w: 20, d: 20, h: 20, sides: 3 }, "#e4572e"],
  ["pentagon", "Pentagon", "prism", { w: 20, d: 20, h: 12, sides: 5 }, "#f3a712"],
  ["hexagon", "Hexagon", "prism", { w: 20, d: 20, h: 10, sides: 6 }, "#2b7bb9"],
  ["octagon", "Octagon", "prism", { w: 20, d: 20, h: 10, sides: 8 }, "#d14d8b"],
  ["rbox", "Rounded box", "box", { w: 20, d: 20, h: 20, r: 3 }, "#29a35a"],
  ["bevel-box", "Bevel cube", "box", { w: 20, d: 20, h: 20, c: 2 }, "#1aa6a6"],
  ["bar", "Bar", "box", { w: 40, d: 8, h: 8 }, "#7b4fa8"],
  ["plate", "Plate", "box", { w: 40, d: 30, h: 2 }, "#5a6b7c"],
  ["coin", "Coin", "cylinder", { w: 20, d: 20, h: 3 }, "#e8b830"],
  ["pillar", "Pillar", "cylinder", { w: 10, d: 10, h: 40 }, "#c9d1d9"],
  ["oval", "Oval", "cylinder", { w: 30, d: 18, h: 6 }, "#ef7fb0"],
  ["ring", "Ring", "tube", { w: 24, d: 24, h: 4, wall: 3 }, "#e8b830"],
  ["pipe", "Pipe", "tube", { w: 14, d: 14, h: 40, wall: 2 }, "#8a949e"],
  ["egg", "Egg", "sphere", { w: 20, d: 20, h: 27 }, "#fff1cc"],
  ["ellipsoid", "Ellipsoid", "sphere", { w: 34, d: 20, h: 14 }, "#2b7bb9"],
  ["dome", "Dome", "hemisphere", { w: 30, d: 30, h: 12 }, "#7cc4f5"],
  ["frustum", "Cone top", "cone", { w: 20, d: 20, h: 16, top: 0.5 }, "#29a35a"],
  ["spike", "Spike", "cone", { w: 10, d: 10, h: 40 }, "#e4572e"],
  ["tri-pyramid", "Tetra", "pyramid", { w: 22, d: 22, h: 18, sides: 3 }, "#d9a400"],
  ["hex-pyramid", "Hex pyramid", "pyramid", { w: 22, d: 22, h: 18, sides: 6 }, "#8e5bd0"],
  ["star6", "Star 6", "star", { w: 22, d: 22, h: 5, points: 6, inner: 0.55 }, "#f2b705"],
  ["burst", "Starburst", "star", { w: 24, d: 24, h: 4, points: 12, inner: 0.72 }, "#ef7d22"],
  ["gear", "Gear shape", "star", { w: 26, d: 26, h: 6, points: 16, inner: 0.84 }, "#8a949e"],
  ["donut", "Donut", "torus", { w: 26, d: 26, h: 9, tube: 9 }, "#d9b38c"],
  ["pill", "Long pill", "capsule", { w: 40, d: 10, h: 10 }, "#2bb673"],
  ["ramp", "Ramp", "wedge", { w: 40, d: 20, h: 10 }, "#1aa6a6"],
  ["diamond", "Diamond", "gem", { w: 16, d: 16, h: 26 }, "#17a2b8"],
  ["coil", "Coil", "spring", { w: 16, d: 16, h: 30, turns: 8, wire: 2 }, "#7d8a96"],
  ["thin-heart", "Flat heart", "heart", { w: 26, d: 24, h: 3 }, "#e0475b"],
  ["long-arrow", "Long arrow", "arrow", { w: 44, d: 16, h: 4 }, "#ef7d22"],
];
// shapes that make good holes on top of the basic ones
export const MORE_HOLES = ["tri-prism", "pentagon", "hexagon", "octagon", "rbox", "bar", "coin", "oval", "ring", "egg", "dome", "frustum", "tri-pyramid", "star6", "burst", "gear", "pill", "ramp", "diamond", "thin-heart", "long-arrow"];

// ------------------------------------------------------------------ ready-made objects
// [id, name, parts]
const characters = [
  ["robot", "Robot", [
    box(20, 12, 22, [0, 0, 19], C.silver, N, 2), box(16, 12, 14, [0, 0, 38], C.silver, N, 2),
    ball(5, [-4, -6, 40], C.sky), ball(5, [4, -6, 40], C.sky), box(8, 1.5, 1.5, [0, -6.2, 35], C.black),
    cyl(2, 6, [0, 0, 47], C.gray), ball(4, [0, 0, 51], C.red),
    box(6, 8, 8, [-5, 0, 4], C.gray), box(6, 8, 8, [5, 0, 4], C.gray),
    box(5, 6, 16, [-13, 0, 20], C.gray), box(5, 6, 16, [13, 0, 20], C.gray),
    box(10, 1, 8, [0, -6.2, 21], C.blue), ball(3, [-2.5, -6.6, 22], C.yellow), ball(3, [2.5, -6.6, 22], C.green),
  ]],
  ["snowman", "Snowman", [
    ball(30, [0, 0, 15], C.white), ball(22, [0, 0, 36], C.white), ball(16, [0, 0, 52], C.white),
    ball(2.6, [-3, -7.2, 54], C.black), ball(2.6, [3, -7.2, 54], C.black), cone(3, 9, [0, -10, 51], C.orange, [90, 0, 0]),
    ball(3, [0, -10.5, 38], C.black), ball(3, [0, -10.8, 33], C.black),
    cyl(18, 2, [0, 0, 59], C.black), cyl(12, 10, [0, 0, 64], C.black), cyl(12.4, 2.5, [0, 0, 61], C.red),
    torus(18, 4, [0, 0, 45], C.red),
  ]],
  ["alien", "Alien", [
    egg(18, 16, 24, [0, 0, 12], C.lime), egg(26, 22, 22, [0, 0, 33], C.lime),
    egg(8, 3, 10, [-6, -9.6, 35], C.black, [0, 0, -20]), egg(8, 3, 10, [6, -9.6, 35], C.black, [0, 0, 20]),
    cyl(1.6, 12, [-6, 0, 48], C.lime, [0, -20, 0]), cyl(1.6, 12, [6, 0, 48], C.lime, [0, 20, 0]),
    ball(4, [-8, 0, 54], C.pink), ball(4, [8, 0, 54], C.pink),
    box(5, 1, 1.2, [0, -10.4, 27], C.dkgreen),
  ]],
  ["penguin", "Penguin", [
    egg(26, 22, 36, [0, 0, 18], C.black), egg(18, 10, 26, [0, -7, 15], C.white),
    ...eyes(0, -9.5, 28, 7, 5), cone(5, 6, [0, -12, 24], C.orange, [90, 0, 0]),
    ocyl(8, 12, 2, [-6, -6, 1], C.orange), ocyl(8, 12, 2, [6, -6, 1], C.orange),
    egg(5, 12, 18, [-13, 0, 18], C.black, [0, -20, 0]), egg(5, 12, 18, [13, 0, 18], C.black, [0, 20, 0]),
  ]],
  ["ghost", "Ghost", [
    cyl(24, 18, [0, 0, 9], C.white), ball(24, [0, 0, 18], C.white),
    ...[-8, 0, 8].map((x) => cone(8, 4, [x, -8, 2], C.white, [180, 0, 0])),
    egg(4, 2, 6, [-4, -11.4, 21], C.black), egg(4, 2, 6, [4, -11.4, 21], C.black), egg(5, 2, 4, [0, -11.6, 14], C.black),
  ]],
  ["monster", "Monster", [
    box(28, 22, 26, [0, 0, 16], C.purple, N, 5), ball(14, [0, -8, 24], C.white), ball(7, [0, -14, 24], C.green), ball(3.4, [0, -17.3, 24], C.black),
    cone(5, 9, [-10, 0, 32], C.yellow), cone(5, 9, [10, 0, 32], C.yellow),
    box(14, 2, 3, [0, -11.2, 12], C.black), wedge(3, 2, 3, [-3, -11.5, 10], C.white, [0, 180, 0]), wedge(3, 2, 3, [3, -11.5, 10], C.white),
    box(7, 9, 4, [-7, -2, 2], C.purple, N, 1.5), box(7, 9, 4, [7, -2, 2], C.purple, N, 1.5),
  ]],
  ["astronaut", "Astronaut", [
    box(18, 12, 20, [0, 0, 22], C.white, N, 4), box(14, 6, 16, [0, 8, 22], C.ltgray, N, 2),
    ball(20, [0, 0, 41], C.white), egg(14, 6, 10, [0, -7.5, 42], C.navy), egg(5, 2, 3, [-3, -10.5, 44], C.sky),
    box(7, 9, 12, [-5, 0, 6], C.white, N, 2), box(7, 9, 12, [5, 0, 6], C.white, N, 2),
    caps(16, 6, [-12, 0, 24], C.white, [0, 70, 0]), caps(16, 6, [12, 0, 24], C.white, [0, -70, 0]),
    box(8, 1, 5, [0, -6.2, 25], C.red), box(4, 1.2, 2, [-2, -6.6, 25], C.blue),
  ]],
  ["gingerbread", "Ginger friend", [
    cyl(18, 5, [0, 0, 39], C.brown, [90, 0, 0]), ocyl(20, 5, 22, [0, 0, 22], C.brown, [90, 0, 0]),
    caps(16, 7, [-12, 0, 27], C.brown, [0, 25, 0]), caps(16, 7, [12, 0, 27], C.brown, [0, -25, 0]),
    caps(18, 8, [-6, 0, 8], C.brown, [0, 70, 0]), caps(18, 8, [6, 0, 8], C.brown, [0, -70, 0]),
    ball(3, [-3.5, -2.6, 41], C.white), ball(3, [3.5, -2.6, 41], C.white), box(6, 1, 1.4, [0, -2.7, 36], C.white, N, 0.5),
    ...[28, 22, 16].map((z) => ball(3.4, [0, -2.6, z], [C.red, C.green, C.red][(z - 16) / 6])),
    ...[-1, 1].map((sx) => box(5, 1, 1.2, [sx * 13, -2.8, 27 + 0], C.white, [0, sx * -25, 0])),
  ]],
  ["owl", "Owl", [
    egg(26, 22, 32, [0, 0, 16], C.brown), egg(16, 8, 18, [0, -7, 13], C.tan),
    ball(10, [-5, -8, 24], C.white), ball(10, [5, -8, 24], C.white), ball(4.5, [-5, -12.5, 24], C.black), ball(4.5, [5, -12.5, 24], C.black),
    cone(4, 6, [0, -11, 20], C.orange, [100, 0, 0]),
    pyr(6, 5, 7, [-8, 0, 32], C.brown, [0, -15, 0], 3), pyr(6, 5, 7, [8, 0, 32], C.brown, [0, 15, 0], 3),
    ocyl(6, 8, 2, [-5, -6, 1], C.orange), ocyl(6, 8, 2, [5, -6, 1], C.orange),
  ]],
  ["king", "King", [
    cone(28, 30, [0, 0, 15], C.purple, N, 0.45), torus(28, 4, [0, 0, 2], C.white),
    ball(18, [0, 0, 36], C.skin), ...eyes(0, -8.2, 38, 6, 3.6), egg(5, 2, 2.5, [0, -8.5, 32], C.red),
    tube(16, 6, 1.5, [0, 0, 46], C.gold), ...[0, 72, 144, 216, 288].map((a) => cone(3, 5, [Math.cos(a * Math.PI / 180) * 7.3, Math.sin(a * Math.PI / 180) * 7.3, 51], C.gold)),
    ball(3, [0, -8, 47], C.red),
  ]],
  ["hero", "Super hero", [
    box(16, 10, 18, [0, 0, 22], C.blue, N, 3), box(16, 2, 26, [0, 6, 18], C.red, [-8, 0, 0], 1),
    ball(16, [0, 0, 39], C.skin), egg(17, 16, 9, [0, 0, 43], C.black), box(14, 2, 4, [0, -7.6, 40], C.black, N, 1),
    star(9, 1.5, [0, -5.4, 25], C.yellow, [90, 0, 0]),
    box(6, 8, 13, [-4.5, 0, 6.5], C.blue, N, 2), box(6, 8, 13, [4.5, 0, 6.5], C.blue, N, 2),
    caps(15, 5, [-11, 0, 24], C.blue, [0, 75, 0]), caps(15, 5, [11, 0, 24], C.blue, [0, -75, 0]),
    box(7, 9, 3, [-4.5, -1, 1.5], C.red, N, 1), box(7, 9, 3, [4.5, -1, 1.5], C.red, N, 1),
  ]],
  ["bear", "Teddy bear", [
    egg(24, 20, 26, [0, 0, 14], C.brown), egg(14, 6, 16, [0, -8, 13], C.tan), ball(20, [0, 0, 34], C.brown),
    ball(8, [-8, 0, 43], C.brown), ball(8, [8, 0, 43], C.brown), ball(4, [-8, -2, 43], C.tan), ball(4, [8, -2, 43], C.tan),
    egg(9, 6, 7, [0, -8.5, 31], C.tan), ball(3.2, [0, -11.3, 33], C.black), ball(3, [-4, -8.5, 37], C.black), ball(3, [4, -8.5, 37], C.black),
    ball(9, [-11, -2, 18], C.brown), ball(9, [11, -2, 18], C.brown), ball(9, [-6, -8, 4], C.brown), ball(9, [6, -8, 4], C.brown),
  ]],
];

const wheelsCat = [
  ["car-wheel", "Car wheel", [cyl(30, 12, [0, 0, 15], C.black, Y), cyl(19, 13, [0, 0, 15], C.silver, Y), cyl(6, 14, [0, 0, 15], C.gray, Y), ...[0, 72, 144, 216, 288].map((a) => cyl(3, 14, [Math.cos(a * Math.PI / 180) * 5.5, 0, 15 + Math.sin(a * Math.PI / 180) * 5.5], C.gray, Y))]],
  ["spoke-wheel", "Spoked wheel", [torus(34, 5, [0, 0, 17], C.black, Y), cyl(6, 8, [0, 0, 17], C.gray, Y), ...[0, 30, 60, 90, 120, 150].map((a) => box(30, 2, 2, [0, 0, 17], C.silver, [0, a, 0]))]],
  ["monster-tire", "Big tire", [cyl(36, 22, [0, 0, 18], C.black, Y), ...Array.from({ length: 12 }, (_, i) => i * 30).map((a) => box(4, 23, 3, [Math.cos(a * Math.PI / 180) * 17.6, 0, 18 + Math.sin(a * Math.PI / 180) * 17.6], C.black, [0, -a + 90, 0])), cyl(20, 23, [0, 0, 18], C.yellow, Y), cyl(8, 24, [0, 0, 18], C.gray, Y)]],
  ["train-wheel", "Train wheel", [cyl(30, 2, [0, 3.5, 15], C.dkred, Y), cyl(26, 6, [0, 0, 15], C.red, Y), cyl(9, 8, [0, -1, 15], C.black, Y), ...[45, 135, 225, 315].map((a) => hole(cyl(5, 10, [Math.cos(a * Math.PI / 180) * 8, 0, 15 + Math.sin(a * Math.PI / 180) * 8], C.gray, Y))), box(16, 4, 3, [6, -3, 19], C.gold, [0, -30, 0], 1)]],
  ["bike-wheel", "Bike wheel", [torus(40, 3, [0, 0, 20], C.black, Y), torus(35, 1.5, [0, 0, 20], C.silver, Y), cyl(5, 6, [0, 0, 20], C.gray, Y), ...Array.from({ length: 8 }, (_, i) => i * 22.5).map((a) => box(35, 1, 1, [0, 0, 20], C.silver, [0, a, 0]))]],
  ["steering", "Steering wheel", [torus(36, 4, [0, 0, 2], C.black), cyl(10, 5, [0, 0, 2.5], C.gray), box(30, 3, 3, [0, 0, 2], C.gray), box(3, 16, 3, [0, -8, 2], C.gray)]],
  ["gear-wheel", "Gear", [star(34, 6, [0, 0, 3], C.orange, N, 18, 0.85), cyl(26, 6.2, [0, 0, 3.1], C.orange), hole(cyl(6, 8, [0, 0, 3], C.gray)), ...[0, 90, 180, 270].map((a) => hole(cyl(6, 8, [Math.cos(a * Math.PI / 180) * 8.5, Math.sin(a * Math.PI / 180) * 8.5, 3], C.gray)))]],
  ["axle-pair", "Wheels + axle", [...wheel(20, 6, 0, -20, 10), ...wheel(20, 6, 0, 20, 10), cyl(4, 46, [0, 0, 10], C.gray, Y)]],
  ["pulley", "Pulley", [cyl(30, 3, [0, 0, 1.5], C.blue), cyl(26, 6, [0, 0, 6], C.blue), cyl(30, 3, [0, 0, 10.5], C.blue), hole(cyl(6, 14, [0, 0, 6], C.gray))]],
];

const car = (col, top = col) => [
  box(46, 22, 10, [0, 0, 11], col, N, 3), box(24, 20, 9, [-3, 0, 20], top, N, 3),
  box(10, 20.4, 6, [-3, 0, 20.5], C.sky), box(22, 20.6, 5, [-3, 0, 20.5], C.sky),
  ball(4, [23, -7, 12], C.yellow), ball(4, [23, 7, 12], C.yellow), box(1.5, 6, 3, [-23, -7, 12], C.red), box(1.5, 6, 3, [-23, 7, 12], C.red),
  ...wheels4(13, 5, -14, 14, 10.5, 6.5),
];
const vehicles = [
  ["race-car", "Race car", [
    box(50, 18, 7, [0, 0, 8], C.red, N, 2), wedge(18, 18, 6, [17, 0, 14.5], C.red, [0, 0, 180]), hemi(12, 7, [-2, 0, 11], C.sky),
    box(8, 26, 2, [-24, 0, 18], C.black), box(2, 2, 6, [-24, -8, 14], C.black), box(2, 2, 6, [-24, 8, 14], C.black),
    text("7", 8, 1, [4, -9.3, 8], C.white, [90, 0, 0]), box(3, 26, 2, [26, 0, 5], C.black),
    ...wheel(14, 6, -16, -12, 7), ...wheel(14, 6, -16, 12, 7), ...wheel(12, 5, 17, -11.5, 6), ...wheel(12, 5, 17, 11.5, 6),
  ]],
  ["car", "Car", car(C.blue)],
  ["taxi", "Taxi", [...car(C.yellow), box(8, 4, 4, [-3, 0, 26], C.black), text("TAXI", 2.6, 0.6, [-3, -2.2, 26], C.yellow, [90, 0, 0])]],
  ["pickup", "Pickup truck", [
    box(54, 24, 10, [0, 0, 12], C.dkred, N, 2.5), box(18, 22, 11, [8, 0, 22], C.dkred, N, 2.5), box(18.4, 22.4, 5, [8, 0, 23], C.sky),
    box(24, 24, 6, [-14, 0, 20], C.dkred), hole(box(22, 20, 6, [-14, 0, 21.5], C.gray)),
    ...wheels4(15, 6, -16, 17, 12, 7.5), box(2, 20, 3, [27.5, 0, 11], C.silver),
  ]],
  ["bus", "School bus", [
    box(62, 24, 24, [0, 0, 17], C.yellow, N, 3), box(12, 24, 12, [34, 0, 11], C.yellow, N, 3),
    ...[-22, -11, 0, 11].map((x) => box(8, 24.6, 7, [x, 0, 22], C.sky)), box(2, 20, 8, [28.2, 0, 22], C.sky),
    box(62, 24.8, 2, [0, 0, 15], C.black), ...wheels4(14, 5, -18, 26, 12.4, 7),
    ball(3.5, [40, -7, 12], C.white), ball(3.5, [40, 7, 12], C.white),
  ]],
  ["jeep", "Jeep", [
    box(44, 24, 12, [0, 0, 13], C.dkgreen, N, 2), box(3, 22, 10, [2, 0, 24], C.sky), box(24, 2, 2, [-10, -11, 29], C.black), box(24, 2, 2, [-10, 11, 29], C.black),
    box(2, 2, 10, [-21, -11, 24], C.black), box(2, 2, 10, [-21, 11, 24], C.black), box(2, 2, 10, [2, -11, 24], C.black), box(2, 2, 10, [2, 11, 24], C.black),
    ...wheels4(16, 6, -13, 14, 13, 8), ...wheel(14, 5, -24, 0, 15), ball(4, [22, -8, 15], C.yellow), ball(4, [22, 8, 15], C.yellow),
  ]],
  ["fire-truck", "Fire truck", [
    box(60, 24, 16, [0, 0, 14], C.red, N, 2), box(16, 24, 12, [28, 0, 25], C.red, N, 2), box(16.4, 24.4, 6, [29, 0, 26], C.sky),
    box(40, 6, 3, [-6, 0, 24], C.silver), ...[-24, -16, -8, 0, 8].map((x) => box(1.5, 8, 1.5, [x, 0, 26], C.silver)),
    ball(5, [26, 0, 32], C.blue), box(60, 24.6, 2, [0, 0, 12], C.white), ...wheels4(15, 6, -18, 22, 12.2, 7.5),
  ]],
  ["tractor", "Tractor", [
    box(30, 16, 12, [6, 0, 16], C.green, N, 2), box(14, 18, 18, [-8, 0, 25], C.green, N, 2), box(14.4, 18.4, 8, [-8, 0, 28], C.sky),
    box(16, 20, 2, [-8, 0, 35], C.green), cyl(3, 10, [16, -4, 25], C.black),
    ...wheel(30, 8, -10, -13, 15, C.black, C.yellow), ...wheel(30, 8, -10, 13, 15, C.black, C.yellow), ...wheel(16, 6, 16, -11, 8, C.black, C.yellow), ...wheel(16, 6, 16, 11, 8, C.black, C.yellow),
  ]],
  ["train", "Train engine", [
    cyl(18, 34, [8, 0, 20], C.navy, X), box(18, 20, 24, [-15, 0, 24], C.navy, N, 2), box(22, 22, 3, [-15, 0, 37], C.black), box(10, 20.4, 8, [-15, 0, 26], C.sky),
    cyl(6, 10, [18, 0, 32], C.black), cone(12, 4, [18, 0, 38], C.black, [180, 0, 0]), box(50, 20, 6, [0, 0, 8], C.black),
    ...[-16, -2, 12].map((x) => [...wheel(12, 4, x, -11, 7, C.red, C.gold), ...wheel(12, 4, x, 11, 7, C.red, C.gold)]).flat(),
    wedge(8, 18, 8, [28, 0, 7], C.red, [0, 0, 180]),
  ]],
  ["monster-truck", "Monster truck", [
    box(42, 22, 10, [0, 0, 30], C.purple, N, 3), box(20, 20, 9, [-2, 0, 39], C.purple, N, 3), box(20.4, 20.4, 5, [-2, 0, 40], C.sky),
    box(30, 6, 6, [0, 0, 22], C.gray), ...[-13, 13].map((x) => [...wheel(26, 12, x, -16, 13), ...wheel(26, 12, x, 16, 13)]).flat(),
  ]],
  ["dump-truck", "Dump truck", [
    box(58, 22, 8, [0, 0, 10], C.gray, N, 1), box(16, 22, 16, [22, 0, 22], C.orange, N, 2), box(16.4, 22.4, 6, [23, 0, 24], C.sky),
    box(36, 24, 14, [-9, 0, 21], C.orange, [0, -8, 0], 1), hole(box(32, 20, 14, [-9, 0, 24], C.orange, [0, -8, 0])),
    ...wheels4(15, 6, -18, 20, 12, 7.5),
  ]],
];

const boats = [
  ["sailboat", "Sailboat", [
    ocaps(50, 18, 12, [0, 0, 6], C.white), box(44, 16, 4, [0, 0, 10], C.navy, N, 2), cyl(2.5, 44, [2, 0, 32], C.brown),
    wedge(26, 1.5, 36, [-11, 0, 32], C.white, [0, 0, 0]), wedge(14, 1.5, 26, [10, 0, 27], C.red, [0, 0, 180]),
    box(8, 1, 5, [6, 0, 52], C.red),
  ]],
  ["tugboat", "Tugboat", [
    box(40, 22, 10, [-4, 0, 5], C.red, N, 4), prism(22, 22, 10, 3, [17, 0, 5], C.red, [0, 0, -90]), box(46, 22.6, 2, [0, 0, 9], C.black), box(18, 16, 12, [2, 0, 16], C.white, N, 2),
    box(18.4, 16.4, 4, [2, 0, 17], C.sky), cyl(6, 12, [-12, 0, 18], C.yellow), cyl(6.4, 3, [-12, 0, 23], C.black),
    torus(10, 2.4, [-16, -11.5, 6], C.orange, [90, 0, 0]),
  ]],
  ["canoe", "Canoe", [ocaps(56, 16, 12, [0, 0, 6], C.orange), hole(caps(48, 11, [0, 0, 10.5], C.orange)), box(2, 12, 2, [-10, 0, 7], C.brown), box(2, 12, 2, [10, 0, 7], C.brown), box(3, 10, 1, [0, -2, 12], C.brown, [0, 0, 30])]],
  ["pirate-ship", "Pirate ship", [
    ocaps(60, 22, 16, [0, 0, 8], C.brown), box(56, 20, 6, [0, 0, 14], C.dkbrown, N, 2), box(14, 20, 8, [-22, 0, 20], C.dkbrown, N, 1),
    cyl(3, 46, [0, 0, 36], C.dkbrown), cyl(2.4, 34, [-14, 0, 30], C.dkbrown),
    rroof(24, 2, 20, [0, 0, 34], C.white, [0, 0, 90]), rroof(16, 2, 14, [-14, 0, 30], C.white, [0, 0, 90]),
    box(8, 1, 6, [4, 0, 57], C.black), ...[-12, 0, 12].map((x) => cyl(3, 6, [x, -11, 12], C.black, [90, 0, 0])),
  ]],
  ["submarine", "Submarine", [
    caps(56, 20, [0, 0, 10], C.yellow), box(16, 9, 12, [4, 0, 22], C.yellow, N, 3), cyl(2.4, 8, [6, 0, 31], C.gray), box(5, 2.4, 2.4, [8, 0, 34], C.gray),
    ...[-10, 2, 14].map((x) => cyl(6, 2, [x, -9.6, 11], C.sky, [90, 0, 0])), box(4, 22, 2, [-26, 0, 10], C.yellow), box(4, 2, 16, [-26, 0, 10], C.yellow),
  ]],
  ["speedboat", "Speedboat", [
    wedge(16, 18, 9, [20, 0, 4.5], C.white, [0, 0, 180]), box(36, 18, 9, [-6, 0, 4.5], C.white, N, 2), box(52, 18.4, 3, [0, 0, 7], C.blue),
    box(4, 16, 8, [6, 0, 12], C.sky, [0, -25, 0]), box(14, 14, 3, [-10, 0, 10], C.red, N, 1), box(4, 4, 8, [-25, 0, 6], C.black),
  ]],
];

const flyers = [
  ["jet", "Jet plane", [
    caps(60, 10, [0, 0, 8], C.white), cone(10, 10, [34, 0, 8], C.white, [0, 90, 0]),
    box(18, 56, 2, [2, 0, 7], C.ltgray), box(10, 22, 2, [-24, 0, 9], C.ltgray), box(10, 2, 12, [-25, 0, 15], C.red),
    ...[-10, -2, 6, 14].map((x) => cyl(2.6, 1, [x, -5, 10], C.sky, [90, 0, 0])), cyl(5, 10, [0, -14, 4], C.gray, X), cyl(5, 10, [0, 14, 4], C.gray, X),
  ]],
  ["prop-plane", "Propeller plane", [
    caps(40, 10, [0, 0, 12], C.red), cone(10, 6, [22, 0, 12], C.silver, [0, 90, 0]), box(1.5, 3, 26, [25.5, 0, 12], C.black),
    box(12, 50, 2, [3, 0, 11], C.yellow), box(8, 18, 2, [-17, 0, 13], C.yellow), box(7, 2, 9, [-18, 0, 18], C.red),
    hemi(8, 5, [4, 0, 16], C.sky), cyl(2, 8, [6, -6, 4], C.black), cyl(2, 8, [6, 6, 4], C.black), ...wheel(6, 2, 6, -6, 3), ...wheel(6, 2, 6, 6, 3),
  ]],
  ["helicopter", "Helicopter", [
    egg(30, 18, 18, [0, 0, 13], C.blue), egg(16, 14, 12, [7, 0, 15], C.sky), caps(28, 5, [-24, 0, 16], C.blue), box(3, 2, 10, [-36, 0, 18], C.blue),
    cyl(3, 6, [0, 0, 24], C.gray), box(56, 3, 1, [0, 0, 27.5], C.black), box(3, 56, 1, [0, 0, 27.5], C.black),
    box(30, 2, 2, [0, -8, 2], C.black), box(30, 2, 2, [0, 8, 2], C.black), box(2, 2, 6, [-6, -8, 4.5], C.black), box(2, 2, 6, [6, 8, 4.5], C.black), box(2, 2, 6, [6, -8, 4.5], C.black), box(2, 2, 6, [-6, 8, 4.5], C.black),
  ]],
  ["balloon", "Hot air balloon", [
    egg(36, 36, 40, [0, 0, 42], C.red), torus(37, 4, [0, 0, 42], C.yellow), torus(31, 3.6, [0, 0, 52], C.yellow), torus(29, 3.6, [0, 0, 32], C.yellow), ball(8, [0, 0, 61], C.yellow),
    cone(16, 8, [0, 0, 22], C.red, [180, 0, 0], 0.5), box(12, 12, 10, [0, 0, 5], C.brown, N, 1.5),
    ...[[-5, -5], [5, -5], [-5, 5], [5, 5]].map(([x, y]) => cyl(1, 12, [x * 1.1, y * 1.1, 15], C.tan)),
  ]],
  ["blimp", "Blimp", [caps(60, 22, [0, 0, 22], C.silver), box(4, 2, 12, [-26, 0, 30], C.red), box(4, 22, 2, [-26, 0, 22], C.red), box(16, 8, 8, [2, 0, 9], C.white, N, 2), text("FLY", 8, 1, [0, -11, 22], C.red, [90, 0, 0])]],
  ["drone", "Drone", [
    box(14, 14, 6, [0, 0, 8], C.black, N, 3), ...[45, 135].map((a) => box(44, 3, 3, [0, 0, 9], C.gray, [0, 0, a])),
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => [cyl(4, 6, [x * 15.5, y * 15.5, 11], C.gray), cyl(16, 1, [x * 15.5, y * 15.5, 14.5], C.red)]).flat(),
    cyl(4, 2, [0, -7.5, 8], C.sky, [90, 0, 0]), box(3, 3, 5, [-5, 0, 3], C.gray), box(3, 3, 5, [5, 0, 3], C.gray),
  ]],
  ["glider", "Paper plane", [wedge(40, 2, 8, [0, -5, 8], C.white, [0, 0, 180]), wedge(40, 2, 8, [0, 5, 8], C.white, [0, 0, 180]), wedge(40, 20, 1.5, [0, 0, 4], C.white, [0, 0, 180]), wedge(40, 1, 6, [0, 0, 5], C.sky, [0, 0, 180])]],
];

const space = [
  ["rocket", "Rocket", [
    cyl(16, 36, [0, 0, 22], C.white), parab(16, 16, [0, 0, 48], C.red), cyl(7, 2, [0, -7.6, 32], C.sky, [90, 0, 0]),
    ...[0, 120, 240].map((a) => wedge(9, 2, 14, [Math.cos(a * Math.PI / 180) * 10, Math.sin(a * Math.PI / 180) * 10, 11], C.red, [0, 0, a + 180])),
    cone(12, 6, [0, 0, 3], C.gray, N, 0.6), cone(10, 6, [0, 0, -3], C.orange, [180, 0, 0]),
  ]],
  ["shuttle", "Space shuttle", [
    caps(40, 10, [0, 0, 12], C.white), cone(10, 8, [24, 0, 12], C.black, [0, 90, 0]), wedge(30, 36, 3, [-4, 0, 8], C.white, [0, 0, 180]), box(8, 2, 12, [-16, 0, 20], C.white),
    ...[-6, 6].map((y) => cone(5, 5, [-22, y * 0.6, 12], C.gray, [0, -90, 0])), box(6, 8, 2, [14, 0, 16], C.black),
  ]],
  ["satellite", "Satellite", [box(12, 12, 14, [0, 0, 15], C.gold, N, 1), box(28, 14, 1.5, [-21, 0, 15], C.navy), box(28, 14, 1.5, [21, 0, 15], C.navy), cyl(2, 8, [0, 0, 25], C.gray), hemi(12, 4, [0, 0, 29], C.silver, [180, 0, 0]), cyl(6, 8, [0, 0, 4], C.gray)]],
  ["ufo", "UFO", [ohemi(40, 40, 8, [0, 0, 8], C.silver, [180, 0, 0]), ohemi(40, 40, 6, [0, 0, 8], C.silver), hemi(18, 10, [0, 0, 13], C.sky), ...[0, 60, 120, 180, 240, 300].map((a) => ball(4, [Math.cos(a * Math.PI / 180) * 16, Math.sin(a * Math.PI / 180) * 16, 8], C.yellow)), cyl(8, 8, [0, 0, 4], C.gray)]],
  ["lander", "Moon lander", [
    prism(22, 22, 14, 8, [0, 0, 18], C.gold), box(14, 14, 10, [0, 0, 30], C.silver, N, 2), cyl(5, 1, [0, -7.2, 31], C.black, [90, 0, 0]),
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => [cyl(2, 16, [x * 13, y * 13, 9], C.gray, [y * 25, -x * 25, 0]), cyl(7, 1.5, [x * 16, y * 16, 0.75], C.gray)]).flat(),
    cone(6, 4, [0, 0, 9], C.gray, [180, 0, 0], 0.5),
  ]],
  ["saturn", "Ringed planet", [ball(30, [0, 0, 15], C.orange), torus(52, 3, [0, 0, 15], C.tan, [0, 18, 0]), ball(8, [-6, -12, 22], C.yellow), cyl(10, 2, [0, 0, 1], C.gray)]],
  ["rover", "Moon rover", [box(30, 18, 6, [0, 0, 11], C.silver, N, 1), box(12, 14, 6, [-6, 0, 17], C.white, N, 1), cyl(1.5, 10, [8, 0, 19], C.gray), hemi(10, 3, [8, 0, 24], C.silver, [180, 0, 0]), ...[-11, 0, 11].map((x) => [...wheel(9, 5, x, -11, 4.5, C.gray, C.black), ...wheel(9, 5, x, 11, 4.5, C.gray, C.black)]).flat()]],
  ["comet-star", "Shooting star", [star(26, 6, [12, 0, 3], C.yellow), box(30, 4, 3, [-10, -4, 1.5], C.orange, [0, 0, 10], 1.5), box(26, 4, 3, [-10, 4, 1.5], C.red, [0, 0, -10], 1.5)]],
];

const pine = (x, y, s, snow = false) => [cyl(5 * s, 8 * s, [x, y, 4 * s], C.brown), cone(28 * s, 16 * s, [x, y, 14 * s], C.dkgreen), cone(22 * s, 14 * s, [x, y, 23 * s], C.dkgreen), cone(15 * s, 12 * s, [x, y, 31 * s], C.dkgreen), ...(snow ? [cone(8 * s, 6 * s, [x, y, 36 * s], C.white)] : [])];
const nature = [
  ["pine", "Pine tree", pine(0, 0, 1)],
  ["round-tree", "Round tree", [cyl(6, 18, [0, 0, 9], C.brown), ball(26, [0, 0, 28], C.green), ball(16, [-8, -4, 22], C.green), ball(16, [8, 4, 22], C.green)]],
  ["apple-tree", "Apple tree", [cyl(6, 18, [0, 0, 9], C.brown), ball(28, [0, 0, 28], C.green), ...[[-8, -11, 30], [6, -12, 25], [10, -8, 34], [-2, -13, 37], [-11, -6, 22]].map((c) => ball(4.5, c, C.red))]],
  ["palm", "Palm tree", [cone(9, 38, [0, 0, 19], C.tan, N, 0.6), ball(8, [0, 0, 38], C.dkgreen), ...[0, 72, 144, 216, 288].map((a) => egg(24, 8, 3, [Math.cos(a * Math.PI / 180) * 13, Math.sin(a * Math.PI / 180) * 13, 37], C.green, [0, 20, a])), ball(5, [3, -3, 34], C.brown), ball(5, [-3, 2, 34], C.brown), cyl(16, 3, [0, 0, 1.5], C.cream)]],
  ["cactus", "Cactus", [caps(40, 12, [0, 0, 20], C.green, [0, 90, 0]), caps(14, 8, [-9, 0, 20], C.green, [0, 0, 0]), caps(16, 8, [-13, 0, 26], C.green, [0, 90, 0]), caps(12, 8, [8, 0, 16], C.green), caps(12, 8, [12, 0, 21], C.green, [0, 90, 0]), cyl(20, 8, [0, 0, 4], C.orange), ball(5, [0, 0, 41], C.pink)]],
  ["mushroom", "Mushroom", [cyl(10, 16, [0, 0, 8], C.cream), ohemi(30, 30, 14, [0, 0, 14], C.red), ...[[-6, -10, 22], [6, -9, 20], [0, -6, 26], [10, 2, 22], [-10, 3, 21]].map((c) => ball(4.5, c, C.white))]],
  ["tulip", "Tulip", [cyl(2.5, 30, [0, 0, 15], C.green), egg(14, 14, 16, [0, 0, 34], C.pink), ...[0, 120, 240].map((a) => cone(8, 9, [Math.cos(a * Math.PI / 180) * 3.5, Math.sin(a * Math.PI / 180) * 3.5, 42], C.pink)), egg(16, 4, 6, [5, 0, 10], C.green, [0, -45, 0]), cyl(14, 4, [0, 0, 2], C.brown)]],
  ["sunflower", "Sunflower", [cyl(3, 34, [0, 0, 17], C.green), cyl(26, 3, [0, 0, 40], C.yellow, [90, 0, 0]), star(30, 2.5, [0, -0.5, 40], C.yellow, [90, 0, 0], 14, 0.65), cyl(14, 4, [0, -1.5, 40], C.brown, [90, 0, 0]), egg(14, 4, 5, [5, 0, 14], C.green, [0, -40, 0]), cyl(14, 4, [0, 0, 2], C.brown)]],
  ["bush", "Bush", [ball(20, [0, 0, 10], C.green), ball(16, [-11, 2, 8], C.green), ball(16, [11, -1, 8], C.green), ball(14, [3, 6, 14], C.green), ball(4, [-4, -9, 14], C.pink), ball(4, [6, -8, 9], C.pink)]],
  ["rock", "Rock", [gem(30, 22, 16, [0, 0, 8], C.gray, [0, 0, 20]), gem(16, 14, 10, [12, 6, 5], C.gray, [0, 0, 60])]],
  ["snowy-pine", "Snowy pine", pine(0, 0, 1, true)],
  ["cloud", "Cloud", [ball(20, [0, 0, 14], C.white), ball(15, [-12, 0, 10], C.white), ball(15, [12, 0, 10], C.white), ball(12, [-6, 0, 21], C.white), box(36, 12, 6, [0, 0, 6], C.white, N, 3)]],
];

const animals = [
  ["dog", "Dog", [
    caps(32, 16, [0, 0, 14], C.tan), ...[[-10, -5], [10, -5], [-10, 5], [10, 5]].map(([x, y]) => cyl(6, 9, [x, y, 4.5], C.tan)),
    ball(17, [17, 0, 25], C.tan), egg(10, 9, 8, [25, 0, 22], C.cream), ball(3.5, [29.5, 0, 23.5], C.black), ball(3, [20, -6.5, 28], C.black), ball(3, [20, 6.5, 28], C.black),
    egg(5, 4, 12, [14, -8.5, 24], C.brown, [15, 0, 0]), egg(5, 4, 12, [14, 8.5, 24], C.brown, [-15, 0, 0]), caps(12, 4, [-18, 0, 20], C.tan, [0, -45, 0]), box(3, 17, 3, [12, 0, 17], C.red, N, 1),
  ]],
  ["cat", "Cat", [
    egg(20, 18, 24, [0, 0, 12], C.orange), ball(18, [0, 0, 30], C.orange), pyr(7, 5, 8, [-5, 0, 40], C.orange, [0, -10, 0], 3), pyr(7, 5, 8, [5, 0, 40], C.orange, [0, 10, 0], 3),
    egg(4, 3, 5, [-3.5, -8, 32], C.lime), egg(4, 3, 5, [3.5, -8, 32], C.lime), cone(2.6, 2, [0, -8.8, 28.5], C.pink, [-90, 0, 0]),
    box(7, 0.5, 0.5, [-6, -8.5, 28], C.black, [0, 10, 0]), box(7, 0.5, 0.5, [6, -8.5, 28], C.black, [0, -10, 0]),
    caps(24, 4, [10, 6, 14], C.orange, [0, -70, 0]), ball(6, [-4, -8, 3], C.orange), ball(6, [4, -8, 3], C.orange),
  ]],
  ["fish", "Fish", [egg(34, 10, 20, [0, 0, 12], C.orange), prism(18, 18, 3, 3, [21, 0, 13], C.orange, [90, 0, 90]), prism(12, 12, 3, 3, [0, 0, 22], C.orange, [90, 0, 0]), ball(5, [-10, -4.2, 15], C.white), ball(2.5, [-10.5, -5.8, 15], C.black), box(1.5, 10.4, 16, [2, 0, 12], C.white), cyl(12, 2, [0, 0, 1], C.sky)]],
  ["bunny", "Bunny", [egg(22, 20, 24, [0, 0, 12], C.white), ball(18, [0, -2, 30], C.white), egg(5, 3, 18, [-4, 0, 46], C.white, [0, -10, 0]), egg(5, 3, 18, [4, 0, 46], C.white, [0, 10, 0]), egg(2.6, 3.2, 12, [-4, -0.8, 46], C.pink, [0, -10, 0]), egg(2.6, 3.2, 12, [4, -0.8, 46], C.pink, [0, 10, 0]), ball(3, [-3.5, -10, 32], C.black), ball(3, [3.5, -10, 32], C.black), ball(3, [0, -11, 28.5], C.pink), ball(8, [0, 10, 8], C.white), ball(7, [-5, -9, 3], C.white), ball(7, [5, -9, 3], C.white)]],
  ["turtle", "Turtle", [hemi(30, 13, [0, 0, 3], C.green), ...[0, 60, 120, 180, 240, 300].map((a) => prism(7, 7, 1, 6, [Math.cos(a * Math.PI / 180) * 7, Math.sin(a * Math.PI / 180) * 7, 13], C.dkgreen, [0, 0, 0])), prism(7, 7, 1, 6, [0, 0, 15.5], C.dkgreen), egg(12, 10, 9, [-19, 0, 6], C.lime), ball(2.4, [-23, -3.6, 8], C.black), ball(2.4, [-23, 3.6, 8], C.black), ...[[-10, -12], [10, -12], [-10, 12], [10, 12]].map(([x, y]) => egg(8, 8, 5, [x, y, 2.5], C.lime)), cyl(30, 3, [0, 0, 1.5], C.lime)]],
  ["bird", "Bird", [egg(22, 16, 18, [0, 0, 12], C.blue), ball(14, [-9, 0, 22], C.blue), cone(5, 7, [-18, 0, 22], C.orange, [0, -90, 0]), ball(3, [-12, -5.6, 24], C.black), ball(3, [-12, 5.6, 24], C.black), egg(14, 4, 8, [2, -8, 14], C.navy, [0, -15, 0]), egg(14, 4, 8, [2, 8, 14], C.navy, [0, -15, 0]), wedge(10, 8, 6, [13, 0, 15], C.navy, [0, -20, 180]), egg(12, 10, 6, [0, 0, 3], C.cream)]],
  ["mouse", "Mouse", [egg(26, 16, 14, [0, 0, 7], C.gray), cone(13, 12, [-15, 0, 7], C.gray, [0, -90, 0]), ball(3, [-21.5, 0, 7], C.pink), ball(9, [-8, -5, 15], C.gray), ball(9, [-8, 5, 15], C.gray), ball(5, [-8, -5.6, 15.4], C.pink), ball(5, [-8, 5.6, 15.4], C.pink), ball(2.6, [-14, -3.6, 10], C.black), ball(2.6, [-14, 3.6, 10], C.black), caps(22, 2.5, [18, 0, 4], C.pink, [0, 0, 20])]],
  ["pig", "Pig", [caps(30, 20, [0, 0, 14], C.pink), ...[[-8, -5], [8, -5], [-8, 5], [8, 5]].map(([x, y]) => cyl(6, 7, [x, y, 3.5], C.pink)), ball(16, [15, 0, 20], C.pink), cyl(8, 4, [23, 0, 19], C.pink, [0, 90, 0]), ball(1.8, [25, -1.5, 19.5], C.dkred), ball(1.8, [25, 1.5, 19.5], C.dkred), ball(2.6, [19, -5, 24], C.black), ball(2.6, [19, 5, 24], C.black), cone(6, 5, [13, -5, 28], C.pink, [-20, 0, 0]), cone(6, 5, [13, 5, 28], C.pink, [20, 0, 0]), torus(6, 1.6, [-16, 0, 18], C.pink, [0, 90, 0])]],
  ["duck", "Rubber duck", [egg(30, 22, 18, [0, 0, 9], C.yellow), ball(18, [-8, 0, 23], C.yellow), ocone(8, 8, 8, [-19, 0, 21], C.orange, [0, -90, 0], 0.5), ball(3.4, [-13, -5.6, 26], C.black), ball(3.4, [-13, 5.6, 26], C.black), wedge(10, 18, 8, [12, 0, 14], C.yellow, [0, -25, 180])]],
  ["snail", "Snail", [ocaps(42, 11, 7, [0, 0, 3.5], C.lime), egg(10, 9, 16, [-17, 0, 9], C.lime), cyl(28, 11, [4, 0, 18], C.orange, [90, 0, 0]), torus(19, 3.6, [4, -5.8, 18], C.dkred, [90, 0, 0]), cyl(8, 2, [4, -5.8, 18], C.dkred, [90, 0, 0]), cyl(1.4, 9, [-18, -2.5, 19], C.lime, [0, -15, 0]), cyl(1.4, 9, [-18, 2.5, 19], C.lime, [0, -15, 0]), ball(3, [-19.2, -2.5, 23.5], C.black), ball(3, [-19.2, 2.5, 23.5], C.black)]],
  ["frog", "Frog", [egg(26, 22, 14, [0, 0, 7], C.green), egg(22, 18, 12, [0, -4, 14], C.green), ball(9, [-6, -6, 21], C.green), ball(9, [6, -6, 21], C.green), ball(5, [-6, -9.5, 22], C.white), ball(5, [6, -9.5, 22], C.white), ball(2.6, [-6, -11.6, 22], C.black), ball(2.6, [6, -11.6, 22], C.black), box(10, 1, 1.2, [0, -12.6, 13], C.dkgreen), ...[[-12, -6], [12, -6]].map(([x, y]) => egg(10, 8, 3, [x, y, 1.5], C.lime))]],
  ["elephant", "Elephant", [caps(36, 26, [0, 0, 22], C.ltgray), ...[[-10, -7], [10, -7], [-10, 7], [10, 7]].map(([x, y]) => cyl(9, 12, [x, y, 6], C.ltgray)), ball(22, [20, 0, 30], C.ltgray), caps(22, 7, [30, 0, 20], C.ltgray, [0, 75, 0]), egg(4, 18, 16, [16, -12, 32], C.gray, [0, 0, 20]), egg(4, 18, 16, [16, 12, 32], C.gray, [0, 0, -20]), ball(3, [27, -6.6, 35], C.black), ball(3, [27, 6.6, 35], C.black)]],
  ["bee", "Bee", [caps(30, 18, [0, 0, 11], C.yellow), ...[-5, 3].map((x) => tube(19, 5, 1.4, [x, 0, 11], C.black, [0, 90, 0])), ball(14, [-17, 0, 13], C.black), ball(4, [-22, -4.2, 15], C.white), ball(4, [-22, 4.2, 15], C.white), egg(14, 3, 10, [2, -7, 24], C.sky, [20, 0, 0]), egg(14, 3, 10, [2, 7, 24], C.sky, [-20, 0, 0]), cone(4, 6, [18, 0, 11], C.black, [0, 90, 0])]],
];

const buildings = [
  ["house", "House", [box(36, 28, 22, [0, 0, 11], C.cream), roof(40, 32, 16, [0, 0, 30], C.red, [0, 0, 90]), box(8, 2, 13, [0, -14, 6.5], C.brown), ball(1.6, [2.4, -15, 7], C.gold), ...[-11, 11].map((x) => box(7, 2, 7, [x, -14, 13], C.sky)), box(5, 5, 9, [10, 6, 34], C.dkred)]],
  ["castle", "Castle tower", [cyl(26, 40, [0, 0, 20], C.ltgray), cyl(30, 6, [0, 0, 43], C.ltgray), ...Array.from({ length: 8 }, (_, i) => i * 45).map((a) => box(5, 5, 5, [Math.cos(a * Math.PI / 180) * 12.5, Math.sin(a * Math.PI / 180) * 12.5, 48.5], C.ltgray, [0, 0, a])), cone(18, 18, [0, 0, 55], C.blue), cyl(1.2, 8, [0, 0, 67], C.gray), box(6, 0.8, 4, [3, 0, 69], C.red), rroof(10, 2, 16, [0, -12.6, 8], C.brown, [90, 0, 0]), box(4, 2, 7, [0, -12.6, 28], C.black)]],
  ["barn", "Barn", [box(36, 30, 22, [0, 0, 11], C.dkred), roof(40, 34, 14, [0, 0, 29], C.gray, [0, 0, 90]), box(14, 2, 16, [0, -15, 8], C.white), box(12, 2.4, 14, [0, -15, 7.5], C.dkred), box(17, 2.6, 1.6, [0, -15.2, 8], C.white, [0, 45, 0]), box(17, 2.6, 1.6, [0, -15.2, 8], C.white, [0, -45, 0]), box(6, 2, 6, [0, -15, 25], C.white)]],
  ["lighthouse", "Lighthouse", [cone(22, 40, [0, 0, 20], C.white, N, 0.65), cyl(19.5, 6, [0, 0, 12], C.red), cyl(17.5, 6, [0, 0, 26], C.red), cyl(18, 3, [0, 0, 41.5], C.black), cyl(12, 8, [0, 0, 47], C.yellow), cone(15, 7, [0, 0, 54.5], C.red), box(5, 2, 8, [0, -10.8, 5], C.brown)]],
  ["igloo", "Igloo", [hemi(40, 20, [0, 0, 10], C.white), rroof(14, 14, 12, [0, -18, 6], C.white, [0, 0, 90]), hole(rroof(10, 16, 9, [0, -19, 4.5], C.white, [0, 0, 90])), ...[6, 12].map((z) => torus(40.4 - z * 0.9, 0.8, [0, 0, z], C.sky))]],
  ["tent", "Tent", [roof(36, 30, 22, [0, 0, 11], C.orange), wedge(9, 2, 14, [-4.5, -15.2, 7], C.dkred, [0, 0, 0]), wedge(9, 2, 14, [4.5, -15.2, 7], C.dkred, [0, 0, 180]), cyl(1.2, 26, [0, -15, 13], C.brown)]],
  ["windmill", "Windmill", [cone(22, 36, [0, 0, 18], C.white, N, 0.6), cone(16, 8, [0, 0, 40], C.red), cyl(4, 6, [0, -8, 32], C.gray, [90, 0, 0]), ...[0, 90].map((a) => box(46, 1.5, 6, [0, -11, 32], C.brown, [0, a, 0])), box(5, 2, 8, [0, -10.4, 4], C.brown)]],
  ["doghouse", "Doghouse", [box(26, 26, 18, [0, 0, 9], C.tan), roof(30, 30, 12, [0, 0, 24], C.red, [0, 0, 90]), hole(rroof(10, 6, 12, [0, -12, 6], C.tan, [90, 0, 0])), hole(box(10, 6, 6, [0, -12, 3], C.tan)), text("REX", 5, 1, [0, -13.4, 22], C.white, [90, 0, 0])]],
];

const food = [
  ["cupcake", "Cupcake", [star(24, 14, [0, 0, 7], C.pink, N, 18, 0.9), egg(26, 26, 14, [0, 0, 17], C.cream), egg(18, 18, 12, [0, 0, 24], C.cream), ball(7, [0, 0, 31], C.red)]],
  ["ice-cream", "Ice cream cone", [cone(16, 28, [0, 0, 14], C.tan, [180, 0, 0]), ball(18, [0, 0, 32], C.pink), ball(15, [0, 0, 44], C.cream), ball(5, [0, 0, 53], C.red)]],
  ["donut", "Donut", [torus(36, 13, [0, 0, 6.5], C.tan), ohemi(34, 34, 6, [0, 0, 7], C.pink), hole(cyl(12, 20, [0, 0, 6], C.pink)), ...[[8, 7, 0], [-9, 6, 40], [3, -10, 80], [-6, -9, 120], [11, -2, 160]].map(([x, y, a]) => caps(4, 1.2, [x, y, 13], [C.yellow, C.sky, C.white, C.lime, C.orange][Math.abs(a / 40) % 5], [0, 0, a]))]],
  ["burger", "Burger", [ohemi(32, 32, 4, [0, 0, 4], C.tan, [180, 0, 0]), cyl(32, 3, [0, 0, 4], C.tan), cyl(33, 4, [0, 0, 7.5], C.dkbrown), box(32, 32, 1.4, [0, 0, 10], C.yellow, [0, 0, 45]), star(36, 1.4, [0, 0, 11.5], C.green, N, 14, 0.85), ohemi(32, 32, 12, [0, 0, 12.5], C.tan), ...[[-6, -4], [5, 3], [0, -9], [8, -6], [-4, 8]].map(([x, y]) => egg(2, 1.2, 1, [x, y, 23.5 - Math.hypot(x, y) * 0.2], C.cream))]],
  ["apple", "Apple", [ball(30, [0, 0, 15], C.red), cyl(2, 8, [0, 0, 32], C.brown), egg(10, 3, 5, [5, 0, 33], C.green, [0, -25, 0])]],
  ["pizza", "Pizza slice", [prism(44, 44, 4, 3, [0, 0, 2], C.yellow, [0, 0, 90]), caps(38, 6, [11, 0, 3], C.tan, [0, 0, 90]), ...[[0, -6], [-6, 2], [4, 6], [5, -1]].map(([x, y]) => cyl(6, 1.2, [x, y, 4.4], C.dkred)), ...[[-2, 3], [3, -7]].map(([x, y]) => box(3, 3, 1.2, [x, y, 4.5], C.green, [0, 0, 30]))]],
  ["cake", "Birthday cake", [cyl(40, 14, [0, 0, 7], C.pink), cyl(40.6, 3, [0, 0, 12], C.white), cyl(28, 10, [0, 0, 19], C.pink), cyl(28.6, 3, [0, 0, 23], C.white), ...[-6, 0, 6].map((x) => [cyl(2, 8, [x, 0, 28], C.sky), egg(2.2, 2.2, 4, [x, 0, 33.5], C.orange)]).flat()]],
  ["popsicle", "Ice pop", [box(18, 10, 34, [0, 0, 27], C.red, N, 4), box(18.2, 10.2, 10, [0, 0, 18], C.orange, N, 3), box(4, 2, 14, [0, 0, 7], C.tan, N, 1)]],
  ["watermelon", "Melon slice", [rroof(40, 8, 20, [0, 0, 10], C.green, [0, 180, 0]), rroof(36, 8.4, 18, [0, 0, 11], C.red, [0, 180, 0]), ...[[-8, 12], [0, 8], [8, 12], [-4, 4], [4, 4]].map(([x, z]) => egg(1.6, 1, 2.6, [x, -4.4, 20 - z], C.black))]],
  ["candy", "Candy", [ball(18, [0, 0, 9], C.red), ...[0, 60, 120].map((a) => box(18.4, 3, 18.4, [0, 0, 9], C.white, [0, 0, a])), cone(12, 10, [-14, 0, 9], C.red, [0, 90, 0]), cone(12, 10, [14, 0, 9], C.red, [0, -90, 0])]],
];

const things = [
  ["trophy", "Trophy", [box(22, 22, 6, [0, 0, 3], C.black), cyl(12, 3, [0, 0, 7.5], C.gold), cyl(4, 10, [0, 0, 14], C.gold), cone(26, 20, [0, 0, 29], C.gold, [180, 0, 0], 0.4), torus(12, 3, [-14, 0, 30], C.gold, [90, 0, 0]), torus(12, 3, [14, 0, 30], C.gold, [90, 0, 0]), star(9, 1.5, [0, -11.6, 3], C.white, [90, 0, 0])]],
  ["crown", "Crown", [tube(30, 12, 2.5, [0, 0, 6], C.gold), ...Array.from({ length: 6 }, (_, i) => i * 60).map((a) => [cone(8, 10, [Math.cos(a * Math.PI / 180) * 13.75, Math.sin(a * Math.PI / 180) * 13.75, 17], C.gold), ball(3.4, [Math.cos(a * Math.PI / 180) * 13.75, Math.sin(a * Math.PI / 180) * 13.75, 22], C.red)]).flat(), ...[0, 120, 240].map((a) => gem(4, 3, 5, [Math.cos((a + 30) * Math.PI / 180) * 15.2, Math.sin((a + 30) * Math.PI / 180) * 15.2, 6], C.blue))]],
  ["pawn", "Chess pawn", [cyl(22, 4, [0, 0, 2], C.black), cone(16, 18, [0, 0, 13], C.black, N, 0.45), torus(14, 3, [0, 0, 21], C.black), ball(12, [0, 0, 27], C.black)]],
  ["chair", "Chair", [box(22, 22, 3, [0, 0, 18.5], C.brown), box(22, 3, 22, [0, 9.5, 31], C.brown), ...[[-9, -9], [9, -9], [-9, 9], [9, 9]].map(([x, y]) => box(3, 3, 17, [x, y, 8.5], C.dkbrown))]],
  ["table", "Table", [box(44, 30, 3, [0, 0, 24.5], C.tan, N, 1), ...[[-19, -12], [19, -12], [-19, 12], [19, 12]].map(([x, y]) => cyl(4, 23, [x, y, 11.5], C.brown))]],
  ["bed", "Bed", [box(30, 50, 8, [0, 0, 8], C.white, N, 2), box(32, 52, 4, [0, 0, 4], C.brown), box(32, 3, 22, [0, 25, 11], C.brown, N, 1), box(30, 32, 2, [0, -8, 13], C.blue), ocaps(22, 10, 5, [0, 17, 14], C.white)]],
  ["lamp", "Lamp", [cyl(18, 3, [0, 0, 1.5], C.gray), cyl(3, 26, [0, 0, 16], C.silver), cone(26, 16, [0, 0, 34], C.yellow, N, 0.55)]],
  ["mug", "Mug", [tube(24, 28, 2.5, [0, 0, 14], C.blue), cyl(24, 2.5, [0, 0, 1.25], C.blue), torus(16, 4, [13, 0, 14], C.blue, [90, 0, 0]), heart(8, 7, 1, [0, -12.2, 15], C.white, [90, 0, 0])]],
  ["chest", "Treasure chest", [box(36, 22, 16, [0, 0, 8], C.brown), rroof(36, 22, 9, [0, 0, 16], C.brown, [0, 0, 90]), ...[-12, 12].map((x) => box(3, 23, 26, [x, 0, 12], C.gold)), box(6, 2, 7, [0, -11.4, 15], C.gold), cyl(2, 2.4, [0, -12.4, 14], C.black, [90, 0, 0])]],
  ["gift", "Gift box", [box(28, 28, 22, [0, 0, 11], C.red), box(30, 30, 5, [0, 0, 23.5], C.red), box(4, 30.4, 27, [0, 0, 13.5], C.gold), box(30.4, 4, 27, [0, 0, 13.5], C.gold), torus(12, 3.4, [-5, 0, 28], C.gold, [90, 0, 25]), torus(12, 3.4, [5, 0, 28], C.gold, [90, 0, -25])]],
  ["pencil", "Pencil", [prism(8, 8, 40, 6, [0, 0, 4], C.yellow, [0, 90, 0]), cone(8, 10, [25, 0, 4], C.tan, [0, 90, 0]), cone(3, 3, [28.5, 0, 4], C.black, [0, 90, 0]), cyl(8, 5, [-22.5, 0, 4], C.silver, [0, 90, 0]), cyl(8, 5, [-27, 0, 4], C.pink, [0, 90, 0])]],
  ["bucket", "Bucket", [cone(30, 26, [0, 0, 13], C.sky, N, 0.78), hole(cone(26, 26, [0, 0, 15], C.sky, N, 0.78)), torus(31, 2, [0, 0, 26], C.blue), torus(32, 1.6, [0, 0, 26], C.gray, [90, 0, 0])]],
  ["soccer", "Ball", [ball(30, [0, 0, 15], C.white), ...[[0, 0, 30, 0, 0], [0, -14.3, 19, 70, 0], [13.6, -4.4, 19, 70, 72], [8.4, 11.6, 19, 70, 144], [-8.4, 11.6, 19, 70, 216], [-13.6, -4.4, 19, 70, 288]].map(([x, y, z, tx, tz]) => prism(8, 8, 2, 5, [x * 0.99, y * 0.99, z], C.black, [tx, 0, tz]))]],
  ["heart-box", "Heart box", [heart(34, 30, 14, [0, 0, 7], C.pink), hole(heart(28, 24, 14, [0, 1, 9], C.pink)), heart(36, 32, 3, [0, 0, 1.5], C.dkred)]],
];

export const KIT_CATS = [
  ["characters", "Characters", characters],
  ["wheels", "Wheels & gears", wheelsCat],
  ["vehicles", "Cars & trucks", vehicles],
  ["boats", "Boats", boats],
  ["flyers", "Planes & flyers", flyers],
  ["space", "Space", space],
  ["nature", "Trees & nature", nature],
  ["animals", "Animals & pets", animals],
  ["buildings", "Buildings", buildings],
  ["food", "Food", food],
  ["things", "Things & toys", things],
];
// the part makers, for other makers (Trophy Maker) that build ready-made objects the same way
export const PARTS = { C, X, Y, N, box, cyl, ocyl, ball, egg, cone, ocone, hemi, ohemi, tube, torus, wedge, roof, rroof, pyr, prism, caps, ocaps, star, heart, parab, gem, text, hole };
export const KITS = new Map();
for (const [cat, , list] of KIT_CATS) for (const [id, name, parts] of list) KITS.set(id, { id, name, cat, parts: parts.filter((p) => !(p[0] === "tube" && p[1].w <= 1)) });
export const MORE = new Map(MORE_SHAPES.map(([id, name, kind, p, color]) => [id, { id, name, kind, p, color }]));

// the center of a shape in its own frame (shapes stand on z = 0)
function centerOf(kind, p) { return [0, 0, kind === "torus" ? (p.tube ?? p.h ?? 4) / 2 : (p.h ?? 10) / 2]; }
const D2R = Math.PI / 180;
export function partMatrix(kind, p, c, rot) {
  const k = centerOf(kind, p);
  return new THREE.Matrix4().makeTranslation(c[0], c[1], c[2])
    .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0] * D2R, rot[1] * D2R, rot[2] * D2R, "XYZ")))
    .multiply(new THREE.Matrix4().makeTranslation(-k[0], -k[1], -k[2]));
}
// a ready-made object as a body: a multicolor group, placed by m (bottom center at its origin)
export function makeKitBody(doc, kit, m, opts = {}) {
  const children = kit.parts.map(([kind, p, c, rot, color, isHole], i) => ({
    node: { t: "prim", kind, p: { ...PRIM_DEFAULTS[kind], ...p }, mods: [] },
    m: partMatrix(kind, { ...PRIM_DEFAULTS[kind], ...p }, c, rot).toArray(),
    hole: !!isHole, name: `${kit.name} part ${i + 1}`, color,
  }));
  const first = kit.parts.find((x) => !x[5]);
  return {
    id: uid("b"), name: nextName(doc, opts.hole ? kit.name + " hole" : kit.name), seq: nextSeq(doc),
    color: opts.color || (first ? first[4] : "#a7b0ba"), hole: !!opts.hole, hidden: false, m: m || IDENTITY.slice(),
    node: { t: "group", multi: !opts.hole, children, mods: [] }, kit: kit.id,
  };
}
