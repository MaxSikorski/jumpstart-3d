// Run settings shared by the studio, geometry, and share-link validator.
export const MARBLES = [
  { d: 12.7, label: '½" (12.7 mm)' }, { d: 14, label: "14 mm" }, { d: 16, label: '⅝" (16 mm)' }, { d: 22, label: '⅞" (22 mm)' }, { d: 25, label: '1" (25 mm)' },
];
export const MARBLE_COLORS = ["#e53935", "#1e88e5", "#43a047", "#fdd835", "#8e24aa", "#fb8c00", "#00acc1", "#ec407a", "#f5f5f5", "#37474f", "#c0ca33", "#6d4c41"];

// ------------------------------------------------------------------ sizes from the marble
export function dims(run) {
  const D = run.marble || 16, N = Math.max(1, Math.min(6, run.lanes || 1));
  const rg = D / 2 + 1.0;                     // lane groove radius (1 mm play round the marble)
  const ridge = Math.max(2.4, D * 0.16);      // between lanes
  const side = 4;                             // side walls
  const W = 2 * side + N * 2 * rg + (N - 1) * ridge;
  const f = 3;                                // floor under the lane
  const gd = Math.min(rg * 0.92, D * 0.5);    // lane depth (ridges between lanes)
  const wallH = D * 0.62 + 2.5;               // side walls above the lane bottom
  const C = Math.max(40, Math.ceil((W + 14) / 10) * 10); // grid cell
  const pitch = 2 * rg + ridge;
  const laneU = (k) => (k - (N - 1) / 2) * pitch;
  return { D, N, rg, ridge, side, W, f, gd, wallH, C, pitch, laneU };
}

export const TRACK_COLORS = ["#2f80d1", "#e8453c", "#f2b134", "#3fae5a", "#8e5bd0", "#f5f5f5", "#37474f", "#ff7ab6"];
export const POLE_COLORS = ["#f2b134", "#f5f5f5", "#37474f", "#e8453c", "#2f80d1", "#3fae5a"];

export const PIECES = {
  start: { cat: "ends", name: "Start gate", tip: "Holds up to 6 marbles behind a lift gate. Press Play (or click the gate) to let them go.", root: true, p: { len: 2 } },
  straight: { cat: "track", name: "Straight", tip: "A straight run, 1 to 8 squares long, level or sloping down.", p: { len: 2, drop: 1 } },
  curveL: { cat: "curve", name: "Curve left", tip: "A quarter turn to the left.", p: { r: 1, drop: 1, bank: 0 } },
  curveR: { cat: "curve", name: "Curve right", tip: "A quarter turn to the right.", p: { r: 1, drop: 1, bank: 0 } },
  uturnL: { cat: "curve", name: "U-turn left", tip: "Turns all the way round, to the left.", p: { drop: 1, bank: 1 } },
  uturnR: { cat: "curve", name: "U-turn right", tip: "Turns all the way round, to the right.", p: { drop: 1, bank: 1 } },
  sbendL: { cat: "curve", name: "S-bend left", tip: "Moves the track one square to the left.", p: { len: 2, drop: 1 } },
  sbendR: { cat: "curve", name: "S-bend right", tip: "Moves the track one square to the right.", p: { len: 2, drop: 1 } },
  zigzag: { cat: "fun", name: "Wiggle", tip: "The track wiggles side to side.", p: { len: 3, drop: 1 } },
  wave: { cat: "fun", name: "Hills", tip: "Roller coaster hills: the marbles need speed to get over them.", p: { len: 3, hills: 2, height: 1, drop: 3 } },
  step: { cat: "fun", name: "Drop step", tip: "The lane drops straight down a step.", p: { height: 2 } },
  jump: { cat: "fun", name: "Jump", tip: "A ramp, a gap and a landing: fast marbles fly across, slow ones fall short.", p: { gap: 1, kick: 1 } },
  spiral: { cat: "drop", name: "Spiral tower", tip: "Marbles spiral down inside a tube, then roll out at the bottom. One lane.", one: true, p: { turns: 2, size: 1 } },
  vortex: { cat: "drop", name: "Spiral funnel", tip: "Marbles spiral round a funnel, faster and faster, and drop through the middle. Four sizes. One lane.", one: true, p: { size: 2 } },
  droptower: { cat: "drop", name: "Drop tower", tip: "A tower of sections that stack and snap together: add sections to drop the track lower wherever you like. One lane.", one: true, p: { segs: 3 } },
  loop: { cat: "fun", name: "Loop", tip: "A loop-the-loop with its own steep run-in, so marbles have the speed to go round upside down. One lane.", one: true, p: { size: 1 } },
  pegs: { cat: "fun", name: "Peg board", tip: "A wide sloping board full of pegs: marbles bounce off them like a pinball game and come out in any lane.", p: { len: 3, drop: 4, rows: 2 } },
  trapdoor: { cat: "fun", name: "Shortcut hole", tip: "A hole in one lane: fast marbles jump over it, slow ones drop through to a track underneath (add pieces at its lower arrow).", p: { side: 1 } },
  gate: { cat: "action", name: "Gate", tip: "A lift gate: closed, it holds the marbles; open it to let them through.", p: { open: 0 } },
  switchY: { cat: "action", name: "Switch", tip: "Splits the track in two. A flipper sends marbles left and right in turn. One lane.", one: true, p: { mode: "alt" } },
  merge: { cat: "action", name: "Merge", tip: "Joins two tracks into one. One lane.", one: true, p: {} },
  paddle: { cat: "action", name: "Paddle wheel", tip: "A wheel the marbles push round as they pass under it.", p: {} },
  pinwheel: { cat: "action", name: "Pinwheel", tip: "A spinner beside the track: marbles hit its blades and spin it.", p: { side: 1 } },
  finish: { cat: "ends", name: "Finish", tip: "Catches the marbles at the end and shows who won the race.", p: {} },
};

export function defaultRun() {
  const P = (id, type, parent, p = {}, port = 0) => ({ id, type, p, parent, port, x: 0, y: 0, h: 0, z: 0 });
  return {
    v: 1, marble: 16, lanes: 2, printer: "a1", maxLen: 0, lift: 0, trackColor: TRACK_COLORS[0], poleColor: POLE_COLORS[0],
    marbles: MARBLE_COLORS.slice(0, 4).map((color) => ({ color })),
    signs: [{ id: "g1", piece: "m1", side: 1, at: 0.5, text: "Marble Race!", size: 2, postH: 70, font: "sans" }],
    decor: [{ id: "d1", kind: "stand", piece: "m6", side: -1, at: 0.5, rows: 2, seats: 5, crowd: 2 }, { id: "d2", kind: "podium", piece: "m7", side: 1, at: 0.5 }],
    pieces: [P("m1", "start", null), P("m2", "straight", "m1", { len: 2, drop: 2 }), P("m3", "curveR", "m2", { r: 1, drop: 2 }), P("m4", "wave", "m3"), P("m5", "uturnR", "m4", { drop: 1, bank: 1 }), P("m6", "straight", "m5", { len: 3, drop: 2 }), P("m7", "finish", "m6")],
  };
}

// jumpstart-3d: a tutorial starts from the example run or an empty one. Here, not in marble.js,
// so starting a Marble Run tutorial does not load the studio before it is opened.
export function starterRun(kind) {
  const run = defaultRun();
  return kind === "example" ? run : { ...run, lanes: 1, pieces: [], signs: [], decor: [] };
}
