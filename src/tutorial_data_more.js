// Version 2.1.1: ten more Beginner and ten more Advanced tutorials, from Easy to Expert:
// games, fidgets and useful things, each teaching particular skills.
import { nameStep, saveStep, exportStep, FIELDS, TABS } from "./tutorial_data.js";

// small helpers for the checks
const bx = (t, b) => t.box(b.id);
const sz = (t, b) => (t.box(b.id) || {}).size || { x: 0, y: 0, z: 0 };
const groupWith = (t, fn) => t.groups().some(fn);
const deepGroups = (t) => t.groups().filter((g) => (g.node.children || []).some((c) => c.node.t === "group"));
const sketchRegular = (t, n, r) => t.sketches().some((s) => {
  const P = new Map(s.pts.map((q) => [q.id, q]));
  const ls = s.ents.filter((e) => e.t === "line" && !e.proj && !e.construction);
  if (ls.length < n) return false;
  const pts = new Set(); for (const e of ls) { pts.add(e.a); pts.add(e.b); }
  const q = [...pts].map((id) => P.get(id)).filter(Boolean);
  const cx = q.reduce((a, p) => a + p.x, 0) / q.length, cy = q.reduce((a, p) => a + p.y, 0) / q.length;
  return q.length === n && q.every((p) => Math.abs(Math.hypot(p.x - cx, p.y - cy) - r) < 0.6);
});
const PAT = (how) => ["Keep it selected and click <b>Pattern</b>.", TABS, how, "Click <b>OK</b>."];

export const MORE = [
  // ============================================================== BEGINNER (10 more)
  {
    id: "b-bookmark", mode: "beginner", level: "Easy", minutes: "6-8", item: "Bookmark",
    title: "Bookmark with your name",
    blurb: "A thin bookmark with raised letters and a hole for a tassel or ribbon. A first project: sizes, positions, text and a hole.",
    learn: ["Box", "Radius", "Text", "Position (Z)", "Cylinder hole", "Group"],
    steps: [
      nameStep("Bookmark", "Lopez, Maria, Bookmark"),
      {
        title: "The bookmark", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Click the <b>Box</b> tile.", FIELDS, "Size: <b>Width 150</b>, <b>Depth 40</b>, <b>Height 2</b>. Set <b>Radius 1</b> to round the corners."],
        when: "2 mm is thin enough to sit between pages but strong enough not to snap.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 150, 1) && t.near(b.node.p.d, 40, 1) && t.near(b.node.p.h, 2, 0.3)),
      },
      {
        title: "Your name on top", tool: "Text", icon: "text", show: { tile: "text" }, anim: "tile",
        how: ["Click the <b>Text</b> tile. Type your first name in the <b>Text</b> box and press <b>Enter</b>.", "Set <b>Letter size 10</b> and <b>Height 1</b>.", "Position: <b>X 10</b>, <b>Y 0</b>, <b>Z (bottom) 2</b> so the letters sit on top of the 2 mm bookmark."],
        when: "Raised letters 1 mm tall are easy to feel and print cleanly.",
        check: (t) => t.prim("text").some((b) => (b.node.p.text || "").trim() && b.node.p.text !== "TEXT" && t.near(b.node.p.size, 10, 1.5) && bx(t, b) && t.near(bx(t, b).min.z, 2, 0.4)),
      },
      {
        title: "A hole for a tassel", tool: "Holes → Cylinder", icon: "holeToggle", show: { tile: "cylinder", hole: true },
        how: ["Click <b>Holes</b>, then the <b>Cylinder</b> hole tile.", "Size: <b>Width 6</b>, <b>Depth 6</b>, <b>Height 10</b>.", "Position: <b>X -65</b>, <b>Y 0</b>, <b>Z (bottom) -2</b>. It pokes through the left end."],
        when: "A hole taller than the part (and starting below it) always cuts all the way through.",
        check: (t) => t.prim("cylinder", true).some((b) => t.near(b.node.p.w, 6, 0.6)),
      },
      {
        title: "Group it", tool: "Group", icon: "group", show: { sel: "#bb-group" },
        how: ["Press <b>Ctrl+A</b> to select everything, then click <b>Group</b>."],
        when: "Group joins the letters to the bookmark and cuts the hole.",
        check: (t) => groupWith(t, (g) => t.cuts(g) && t.childKinds(g).includes("text")), // jumpstart-3d: require removed material when its volume is known
        strict: "The cutter does not cut the block yet: move it so it overlaps, then group again.", // jumpstart-3d: keep Next on an uncut hole step
      },
      { title: "Pick a color", tool: "Color", icon: "appearance", show: { sel: "#inspector .colors" }, how: ["Click a color in the panel on the right."], when: "Tip: pause the print at the 2 mm layer and swap filament for two-color letters." },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "b-marker", mode: "beginner", level: "Easy", minutes: "6-8", item: "Plant Marker",
    title: "Garden plant marker",
    blurb: "A sign on a stake that pushes into the soil, with the plant's name raised on it. Practice placing shapes so they overlap and join.",
    learn: ["Box", "Position X / Y", "Overlap", "Text", "Group"],
    steps: [
      nameStep("Plant Marker", "Lopez, Maria, Plant Marker"),
      {
        title: "The sign", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Click the <b>Box</b> tile.", FIELDS, "Size: <b>Width 70</b>, <b>Depth 28</b>, <b>Height 3</b>, <b>Radius 2</b>.", "Position: <b>X 0</b>, <b>Y 35</b>, <b>Z (bottom) 0</b>."],
        when: "The marker prints lying flat, so the sign and the stake are side by side on the workplane.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 70, 1) && t.near(b.node.p.d, 28, 1) && bx(t, b) && t.near(bx(t, b).center.y, 35, 1)),
      },
      {
        title: "The stake", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Add another <b>Box</b>: <b>Width 12</b>, <b>Depth 90</b>, <b>Height 3</b>.", "Position: <b>X 0</b>, <b>Y -22</b>, <b>Z (bottom) 0</b>. Its top end overlaps the sign by 2 millimetres."],
        when: "Shapes must overlap (not just touch) to join into one strong part.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 12, 1) && t.near(b.node.p.d, 90, 1)),
      },
      {
        title: "The plant's name", tool: "Text", icon: "text", show: { tile: "text" }, anim: "tile",
        how: ["Click the <b>Text</b> tile and type the plant, for example <b>BASIL</b>. Press <b>Enter</b>.", "<b>Letter size 10</b>, <b>Height 1</b>.", "Position: <b>X 0</b>, <b>Y 35</b>, <b>Z (bottom) 3</b>."],
        when: "Short names in capitals read best from a distance.",
        check: (t) => t.prim("text").some((b) => (b.node.p.text || "").trim() && b.node.p.text !== "TEXT" && bx(t, b) && t.near(bx(t, b).min.z, 3, 0.4)),
      },
      {
        title: "Group it", tool: "Group", icon: "group", show: { sel: "#bb-group" },
        how: ["Press <b>Ctrl+A</b>, then click <b>Group</b>."],
        when: "One part: sign, stake and letters.",
        check: (t) => groupWith(t, (g) => t.childKinds(g).filter((k) => k === "box").length >= 2 && t.childKinds(g).includes("text")),
      },
      { title: "Pick a color", tool: "Color", icon: "appearance", show: { sel: "#inspector .colors" }, how: ["Click a color in the panel on the right."], when: "Green or white stands out in the garden. Print in PETG if it will live outside." },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "b-cutter", mode: "beginner", level: "Easy", minutes: "8-10", item: "Cookie Cutter",
    title: "Star cookie cutter",
    blurb: "A star-shaped cutter with a thin cutting wall and a wide rim to press on. Learn how one hole can cut two shapes at once.",
    learn: ["Star", "Star hole", "Align", "Thin walls", "Group"],
    steps: [
      nameStep("Cookie Cutter", "Lopez, Maria, Cookie Cutter"),
      {
        title: "The cutting wall", tool: "Star", icon: "box", show: { tile: "star" }, anim: "tile",
        how: ["Click the <b>Star</b> tile (use the arrows on the strip if you can't see it).", FIELDS, "Size: <b>Width 70</b>, <b>Depth 70</b>, <b>Height 15</b>."],
        when: "15 mm is deep enough for rolled-out dough.",
        check: (t) => t.prim("star").some((b) => t.near(b.node.p.w, 70, 1) && t.near(b.node.p.h, 15, 1)),
      },
      {
        title: "The rim to press on", tool: "Star", icon: "box", show: { tile: "star" }, anim: "tile",
        how: ["Add another <b>Star</b>: <b>Width 80</b>, <b>Depth 80</b>, <b>Height 3</b>.", "Position: <b>Z (bottom) 0</b>."],
        when: "The wide, flat rim spreads the push from your hand and keeps the cutter stiff.",
        check: (t) => t.prim("star").some((b) => t.near(b.node.p.w, 80, 1) && t.near(b.node.p.h, 3, 0.5)),
      },
      {
        title: "Hollow it out", tool: "Holes → Star", icon: "holeToggle", show: { tile: "star", hole: true },
        how: ["Click <b>Holes</b>, then the <b>Star</b> hole tile.", "Size: <b>Width 64</b>, <b>Depth 64</b>, <b>Height 17</b>.", "Position: <b>Z (bottom) -1</b>."],
        when: "One hole cuts through both stars: the tall wall becomes a thin outline and the rim becomes a frame.",
        check: (t) => t.prim("star", true).some((b) => t.near(b.node.p.w, 64, 1)),
      },
      {
        title: "Line them up", tool: "Align", icon: "align", show: { sel: "#bb-align" },
        how: ["Press <b>Ctrl+A</b> to select all three stars.", "Click <b>Align</b>. X axis: <b>Center</b>. Y axis: <b>Center</b>. Leave Z at <b>—</b>. Click <b>OK</b>."],
        when: "The hole must be exactly in the middle, or one side of the wall would be thinner.",
        check: (t) => { const s = t.prim("star").concat(t.prim("star", true)).map((b) => bx(t, b)).filter(Boolean); return s.length >= 3 && s.every((q) => t.near(q.center.x, s[0].center.x, 0.3) && t.near(q.center.y, s[0].center.y, 0.3)); },
      },
      {
        title: "Group it", tool: "Group", icon: "group", show: { sel: "#bb-group" },
        how: ["With all three selected, click <b>Group</b>. Orbit the view: a thin star wall on a flat frame."],
        when: "The wall is about 3 mm: thin enough to cut, thick enough to print.",
        check: (t) => groupWith(t, (g) => t.cuts(g) && t.childKinds(g).filter((k) => k === "star").length >= 3), // jumpstart-3d: overlapping solids keep the hole check if no joined volume is available
        strict: "The cutter does not cut the block yet: move it so it overlaps, then group again.", // jumpstart-3d: keep Next on an uncut hole step
      },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "b-tictac", mode: "beginner", level: "Proficient", minutes: "12-15", item: "Tic Tac Toe",
    title: "Tic-tac-toe game",
    blurb: "A game board with grooves for the grid, plus ten playing pieces: five rings and five crosses. Patterns make the copies for you.",
    learn: ["Box hole grooves", "Pattern", "Tube", "Group two shapes", "Game pieces"],
    steps: [
      nameStep("Tic Tac Toe", "Lopez, Maria, Tic Tac Toe"),
      {
        title: "The board", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Click the <b>Box</b> tile.", FIELDS, "Size: <b>Width 96</b>, <b>Depth 96</b>, <b>Height 4</b>, <b>Radius 2</b>.", "Position: <b>X 0</b>, <b>Y 0</b>, <b>Z (bottom) 0</b>."],
        when: "96 mm makes three 32 mm squares: room for 24 mm pieces.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 96, 1) && t.near(b.node.p.d, 96, 1) && t.near(b.node.p.h, 4, 0.5)),
      },
      {
        title: "First groove", tool: "Holes → Box", icon: "holeToggle", show: { tile: "box", hole: true }, anim: "holeBox",
        how: ["Click <b>Holes</b>, then the <b>Box</b> hole tile: <b>Width 92</b>, <b>Depth 2</b>, <b>Height 3</b>.", "Position: <b>X 0</b>, <b>Y -16</b>, <b>Z (bottom) 2</b>. The groove is 2 mm deep."],
        when: "Grooves (not raised lines) keep the pieces from sliding and look sharp.",
        check: (t) => t.prim("box", true).some((b) => t.near(b.node.p.w, 92, 1) && t.near(b.node.p.d, 2, 0.4)),
      },
      {
        title: "Second groove with Pattern", tool: "Pattern", icon: "pattern", show: { sel: "#bb-pattern" },
        how: PAT("Type <b>Rectangular</b>. Direction 1: <b>Along Y</b>, <b>Count 2</b>, <b>Spacing 32</b>. Leave <b>Both sides</b> off."),
        when: "A copy 32 mm away: two grooves across the board.",
        check: (t) => t.prim("box", true).filter((b) => t.near(b.node.p.w, 92, 1)).length >= 2,
      },
      {
        title: "The other two grooves", tool: "Holes → Box + Pattern", icon: "pattern", show: { tile: "box", hole: true },
        how: ["Add a <b>Box</b> hole: <b>Width 2</b>, <b>Depth 92</b>, <b>Height 3</b>, Position <b>X -16</b>, <b>Y 0</b>, <b>Z 2</b>.", "<b>Pattern</b> it: Rectangular, <b>Along X</b>, <b>Count 2</b>, <b>Spacing 32</b>. <b>OK</b>."],
        when: "Four grooves make the 3 × 3 grid.",
        check: (t) => t.prim("box", true).filter((b) => t.near(b.node.p.d, 92, 1)).length >= 2,
      },
      {
        title: "Group the board", tool: "Group", icon: "group", show: { sel: "#bb-group" },
        how: ["Press <b>Ctrl+A</b>, then <b>Group</b>. The four grooves are cut."],
        when: "Group the board now, before adding the pieces, so the pieces stay separate parts.",
        check: (t) => groupWith(t, (g) => t.countHoles(g) >= 4),
      },
      {
        title: "Five rings", tool: "Tube + Pattern", icon: "pattern", show: { tile: "tube" },
        how: ["Click the <b>Tube</b> tile: <b>Width 24</b>, <b>Depth 24</b>, <b>Height 4</b>, <b>Wall 4</b>.", "Position: <b>X -56</b>, <b>Y -80</b>, <b>Z 0</b>.", "<b>Pattern</b>: Rectangular, <b>Along X</b>, <b>Count 5</b>, <b>Spacing 28</b>. <b>OK</b>."],
        when: "The O pieces. Spacing 28 leaves a 4 mm gap between them on the print bed.",
        check: (t) => t.prim("tube").length >= 5,
      },
      {
        title: "One cross", tool: "Box + Group", icon: "group", show: { tile: "box" },
        how: ["Add a <b>Box</b>: <b>Width 24</b>, <b>Depth 6</b>, <b>Height 4</b> at <b>X -56</b>, <b>Y -112</b>.", "Add another <b>Box</b>: <b>Width 6</b>, <b>Depth 24</b>, <b>Height 4</b> at the same position.", "Select both (click one, Shift+click the other) and click <b>Group</b>."],
        when: "Two bars make a cross. Grouping them first lets you pattern the cross as one piece.",
        check: (t) => groupWith(t, (g) => !t.hasHole(g) && t.childKinds(g).filter((k) => k === "box").length === 2),
      },
      {
        title: "Five crosses", tool: "Pattern", icon: "pattern", show: { sel: "#bb-pattern" },
        how: PAT("Rectangular, <b>Along X</b>, <b>Count 5</b>, <b>Spacing 28</b>."),
        when: "Now there are 5 rings and 5 crosses: enough for a full game.",
        check: (t) => t.groups().filter((g) => !t.hasHole(g) && t.childKinds(g).filter((k) => k === "box").length === 2).length >= 5,
      },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "b-tray", mode: "beginner", level: "Proficient", minutes: "10-12", item: "Trinket Tray",
    title: "Trinket tray with dividers",
    blurb: "A tray for rings, coins or SD cards, split into three compartments. Learn why you group a hole before adding parts inside it.",
    learn: ["Box", "Radius", "Box hole (pocket)", "Group in stages", "Dividers"],
    steps: [
      nameStep("Trinket Tray", "Lopez, Maria, Trinket Tray"),
      {
        title: "The tray", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Click the <b>Box</b> tile.", FIELDS, "Size: <b>Width 100</b>, <b>Depth 70</b>, <b>Height 20</b>, <b>Radius 4</b>.", "Position: <b>X 0</b>, <b>Y 0</b>, <b>Z 0</b>."],
        when: "A rounded outside feels nicer and prints without sharp corners lifting.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 100, 1) && t.near(b.node.p.d, 70, 1) && t.near(b.node.p.h, 20, 1)),
      },
      {
        title: "Hollow it", tool: "Holes → Box", icon: "holeToggle", show: { tile: "box", hole: true }, anim: "holeBox",
        how: ["Add a <b>Box</b> hole: <b>Width 94</b>, <b>Depth 64</b>, <b>Height 20</b>, <b>Radius 2</b>.", "Position: <b>X 0</b>, <b>Y 0</b>, <b>Z (bottom) 3</b>. Walls and floor are 3 mm."],
        when: "A hole that starts 3 mm up leaves a floor.",
        check: (t) => t.prim("box", true).some((b) => t.near(b.node.p.w, 94, 1) && bx(t, b) && t.near(bx(t, b).min.z, 3, 0.4)),
      },
      {
        title: "Group the tray first", tool: "Group", icon: "group", show: { sel: "#bb-group" },
        how: ["Press <b>Ctrl+A</b>, then <b>Group</b>."],
        when: "A hole cuts every solid in its group. Grouping now means the dividers you add next won't be cut away.",
        check: (t) => groupWith(t, (g) => t.cuts(g)), // jumpstart-3d: require removed material when its volume is known
        strict: "The cutter does not cut the block yet: move it so it overlaps, then group again.", // jumpstart-3d: keep Next on an uncut hole step
      },
      {
        title: "A long divider", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Add a <b>Box</b>: <b>Width 2</b>, <b>Depth 64</b>, <b>Height 14</b>.", "Position: <b>X 15</b>, <b>Y 0</b>, <b>Z (bottom) 3</b>. It stands on the floor."],
        when: "Lower than the rim (14 instead of 17) so fingers can reach in.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 2, 0.4) && t.near(b.node.p.d, 64, 1)),
      },
      {
        title: "A short divider", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Add a <b>Box</b>: <b>Width 64</b>, <b>Depth 2</b>, <b>Height 14</b>.", "Position: <b>X -16</b>, <b>Y 0</b>, <b>Z (bottom) 3</b>. It runs from the left wall to the long divider."],
        when: "Two dividers make three compartments: one big, two small.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 64, 1) && t.near(b.node.p.d, 2, 0.4)),
      },
      {
        title: "Group everything", tool: "Group", icon: "group", show: { sel: "#bb-group" },
        how: ["Press <b>Ctrl+A</b>, then <b>Group</b>. Orbit around: the dividers stand inside the tray."],
        when: "A group inside a group: the tray (with its hole) joins the dividers.",
        check: (t) => deepGroups(t).length > 0,
      },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "b-hanoi", mode: "beginner", level: "Proficient", minutes: "12-15", item: "Tower of Hanoi",
    title: "Tower of Hanoi puzzle",
    blurb: "A classic puzzle game: three pegs on a base and four discs of different sizes. Move the tower to another peg, one disc at a time, never a big disc on a small one.",
    learn: ["Cylinder", "Pattern", "Tube", "Clearance", "Group"],
    steps: [
      nameStep("Tower of Hanoi", "Lopez, Maria, Tower of Hanoi"),
      {
        title: "The base", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Click the <b>Box</b> tile.", FIELDS, "Size: <b>Width 160</b>, <b>Depth 50</b>, <b>Height 6</b>, <b>Radius 3</b>.", "Position: <b>X 0</b>, <b>Y 0</b>, <b>Z 0</b>."],
        when: "Long enough for three pegs 50 mm apart.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 160, 1) && t.near(b.node.p.d, 50, 1)),
      },
      {
        title: "One peg", tool: "Cylinder", icon: "cylinder", show: { tile: "cylinder" },
        how: ["Click the <b>Cylinder</b> tile: <b>Width 8</b>, <b>Depth 8</b>, <b>Height 60</b>.", "Position: <b>X -50</b>, <b>Y 0</b>, <b>Z (bottom) 5</b>. It sinks 1 mm into the base so they join firmly."],
        when: "An 8 mm peg goes through the discs' 10 mm holes with 1 mm to spare all round.",
        check: (t) => t.prim("cylinder").some((b) => t.near(b.node.p.w, 8, 0.6) && t.near(b.node.p.h, 60, 1)),
      },
      {
        title: "Three pegs", tool: "Pattern", icon: "pattern", show: { sel: "#bb-pattern" },
        how: PAT("Rectangular, <b>Along X</b>, <b>Count 3</b>, <b>Spacing 50</b>."),
        when: "Pegs at -50, 0 and 50.",
        check: (t) => t.prim("cylinder").filter((b) => t.near(b.node.p.w, 8, 0.6)).length >= 3,
      },
      {
        title: "Group the stand", tool: "Group", icon: "group", show: { sel: "#bb-group" },
        how: ["Press <b>Ctrl+A</b>, then <b>Group</b>."],
        when: "The base and pegs print as one part.",
        check: (t) => groupWith(t, (g) => t.childKinds(g).filter((k) => k === "cylinder").length >= 3),
      },
      {
        title: "The two big discs", tool: "Tube", icon: "cylinder", show: { tile: "tube" },
        how: ["Click the <b>Tube</b> tile: <b>Width 46</b>, <b>Depth 46</b>, <b>Height 8</b>, <b>Wall 18</b>. Position <b>X -55</b>, <b>Y -60</b>.", "Another <b>Tube</b>: <b>Width 38</b>, <b>Depth 38</b>, <b>Height 8</b>, <b>Wall 14</b>. Position <b>X -5</b>, <b>Y -60</b>."],
        when: "Width minus twice the wall is the hole: 46 - 36 = 10 mm, and 38 - 28 = 10 mm.",
        check: (t) => t.prim("tube").filter((b) => t.near(b.node.p.w - 2 * b.node.p.wall, 10, 0.6)).length >= 2,
      },
      {
        title: "The two small discs", tool: "Tube", icon: "cylinder", show: { tile: "tube" },
        how: ["<b>Tube</b>: <b>Width 30</b>, <b>Depth 30</b>, <b>Height 8</b>, <b>Wall 10</b>, at <b>X 35</b>, <b>Y -60</b>.", "<b>Tube</b>: <b>Width 22</b>, <b>Depth 22</b>, <b>Height 8</b>, <b>Wall 6</b>, at <b>X 65</b>, <b>Y -60</b>."],
        when: "Each disc is 8 mm smaller than the one below it. The four discs print flat beside the stand.",
        check: (t) => t.prim("tube").filter((b) => t.near(b.node.p.w - 2 * b.node.p.wall, 10, 0.6)).length >= 4,
      },
      {
        title: "Color the discs", tool: "Color", icon: "appearance", show: { sel: "#inspector .colors" },
        how: ["Click each disc and give it its own color."],
        when: "With 4 discs the puzzle takes 15 moves. Can you do it?",
      },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "b-amp", mode: "beginner", level: "Advanced", minutes: "12-15", item: "Phone Amplifier",
    title: "Phone speaker amplifier",
    blurb: "A block with a slot for your phone and two horns that carry the sound out of each end. No power needed. Learn to turn shapes on their side and copy them.",
    learn: ["Box", "Box hole slot", "Rotate 90°", "Cylinder hole on its side", "Duplicate (Ctrl+D)", "Group"],
    steps: [
      nameStep("Phone Amplifier", "Lopez, Maria, Phone Amplifier"),
      {
        title: "The block", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Click the <b>Box</b> tile.", FIELDS, "Size: <b>Width 140</b>, <b>Depth 50</b>, <b>Height 55</b>, <b>Radius 3</b>.", "Position: <b>X 0</b>, <b>Y 0</b>, <b>Z 0</b>."],
        when: "A big solid block: heavier is better, it won't tip with the phone in it.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 140, 1) && t.near(b.node.p.h, 55, 1)),
      },
      {
        title: "The phone slot", tool: "Holes → Box", icon: "holeToggle", show: { tile: "box", hole: true }, anim: "holeBox",
        how: ["Add a <b>Box</b> hole: <b>Width 80</b>, <b>Depth 13</b>, <b>Height 50</b>.", "Position: <b>X 0</b>, <b>Y 0</b>, <b>Z (bottom) 12</b>."],
        when: "13 mm fits most phones in a case. The phone's speaker sits low in the slot.",
        check: (t) => t.prim("box", true).some((b) => t.near(b.node.p.w, 80, 1) && t.near(b.node.p.d, 13, 1)),
      },
      {
        title: "The left horn", tool: "Cylinder hole + Rotate", icon: "move", show: { tile: "cylinder", hole: true }, anim: "rotate",
        how: ["Add a <b>Cylinder</b> hole: <b>Width 30</b>, <b>Depth 30</b>, <b>Height 50</b>.", "Under <b>Rotate 90°</b>, click <b>↻ Y</b> once. It lies on its side, pointing left and right.", "Position: <b>X -46</b>, <b>Y 0</b>, <b>Z (bottom) 15</b>. It runs from the slot out through the left end."],
        when: "Sound from the slot travels along the tube and comes out louder at the open end.",
        check: (t) => t.prim("cylinder", true).some((b) => { const s = sz(t, b); return t.near(s.x, 50, 1.5) && t.near(s.z, 30, 1.5) && bx(t, b).center.x < -30; }),
      },
      {
        title: "The right horn", tool: "Duplicate", icon: "move", show: { tile: "cylinder", hole: true }, anim: "move",
        how: ["With the horn selected, press <b>Ctrl+D</b> (Duplicate).", "Set the copy's Position: <b>X 46</b>. Keep <b>Y 0</b> and <b>Z 15</b>."],
        when: "Duplicate copies a shape with all its settings, even its rotation.",
        check: (t) => t.prim("cylinder", true).some((b) => { const s = sz(t, b); return t.near(s.x, 50, 1.5) && bx(t, b).center.x > 30; }),
      },
      {
        title: "Group it", tool: "Group", icon: "group", show: { sel: "#bb-group" },
        how: ["Press <b>Ctrl+A</b>, then <b>Group</b>. Look in from the ends: tunnels lead to the slot."],
        when: "Put your phone in the slot (speaker down) and play some music.",
        check: (t) => groupWith(t, (g) => t.countHoles(g) >= 3),
      },
      {
        title: "Check it in the 3D Print Sim", tool: "3D Print Sim", icon: "eye", show: { sel: "#bb-printsim" }, anim: "printsim",
        how: ["Click <b>3D Print Sim</b>, then <b>▶ Play</b>. The tops of the round tunnels need a little support.", "Click <b>OK</b> to go back."],
        when: "Round tunnels lying on their side are steep at the top: most printers manage 30 mm with supports on.",
      },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "b-maze", mode: "beginner", level: "Advanced", minutes: "15-18", item: "Marble Maze",
    title: "Marble maze game",
    blurb: "Tilt the tray to roll a marble past the walls and into the goal. Build a frame, then walls inside it, and learn to copy and place them exactly.",
    learn: ["Box hole (frame)", "Group in stages", "Duplicate (Ctrl+D)", "Exact positions", "Pocket hole"],
    steps: [
      nameStep("Marble Maze", "Lopez, Maria, Marble Maze"),
      {
        title: "The tray", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Click the <b>Box</b> tile.", FIELDS, "Size: <b>Width 110</b>, <b>Depth 110</b>, <b>Height 14</b>, <b>Radius 4</b>.", "Position: <b>X 0</b>, <b>Y 0</b>, <b>Z 0</b>."],
        when: "The outside of the maze.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 110, 1) && t.near(b.node.p.h, 14, 1)),
      },
      {
        title: "Hollow it out", tool: "Holes → Box", icon: "holeToggle", show: { tile: "box", hole: true }, anim: "holeBox",
        how: ["Add a <b>Box</b> hole: <b>Width 102</b>, <b>Depth 102</b>, <b>Height 14</b>.", "Position: <b>X 0</b>, <b>Y 0</b>, <b>Z (bottom) 3</b>."],
        when: "4 mm walls all round and a 3 mm floor.",
        check: (t) => t.prim("box", true).some((b) => t.near(b.node.p.w, 102, 1)),
      },
      {
        title: "Group the tray", tool: "Group", icon: "group", show: { sel: "#bb-group" },
        how: ["Press <b>Ctrl+A</b>, then <b>Group</b>."],
        when: "Group now, so the hole won't cut away the walls you add next.",
        check: (t) => groupWith(t, (g) => t.cuts(g)), // jumpstart-3d: require removed material when its volume is known
        strict: "The cutter does not cut the block yet: move it so it overlaps, then group again.", // jumpstart-3d: keep Next on an uncut hole step
      },
      {
        title: "The first wall", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Add a <b>Box</b>: <b>Width 70</b>, <b>Depth 3</b>, <b>Height 11</b>.", "Position: <b>X -16</b>, <b>Y -26</b>, <b>Z (bottom) 3</b>. It touches the left wall and leaves a gap on the right."],
        when: "Gaps of 30 mm or more let a 12-16 mm marble roll through.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 70, 1) && t.near(b.node.p.d, 3, 0.4)),
      },
      {
        title: "Two more walls", tool: "Duplicate", icon: "move", show: { tile: "box" }, anim: "move",
        how: ["With the wall selected, press <b>Ctrl+D</b> and set the copy to <b>X 16</b>, <b>Y 0</b>.", "<b>Ctrl+D</b> again and set that copy to <b>X -16</b>, <b>Y 26</b>."],
        when: "The walls take turns touching the left and right side: the marble zig-zags.",
        check: (t) => t.prim("box").filter((b) => t.near(b.node.p.w, 70, 1) && t.near(b.node.p.d, 3, 0.4)).length >= 3,
      },
      {
        title: "The goal", tool: "Holes → Cylinder", icon: "holeToggle", show: { tile: "cylinder", hole: true },
        how: ["Add a <b>Cylinder</b> hole: <b>Width 16</b>, <b>Depth 16</b>, <b>Height 3</b>.", "Position: <b>X 38</b>, <b>Y 40</b>, <b>Z (bottom) 1.5</b>. A shallow cup in the floor, top right."],
        when: "The marble stops when it drops into the 1.5 mm deep pocket.",
        check: (t) => t.prim("cylinder", true).some((b) => t.near(b.node.p.w, 16, 1)),
      },
      {
        title: "Group everything", tool: "Group", icon: "group", show: { sel: "#bb-group" },
        how: ["Press <b>Ctrl+A</b>, then <b>Group</b>."],
        when: "Start the marble bottom left and tilt it to the goal. Make your own levels by moving the walls.",
        check: (t) => deepGroups(t).some((g) => t.childKinds(g).filter((k) => k === "box").length >= 4),
      },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "b-lidbox", mode: "beginner", level: "Expert", minutes: "15-20", item: "Box With Lid",
    title: "Box with a lid that fits",
    blurb: "A box and a lid with a lip that slips inside. Learn clearance: the small gap that makes printed parts fit together.",
    learn: ["Box hole (hollow box)", "Clearance", "Lip ring", "Group in stages", "Two-part prints"],
    steps: [
      nameStep("Box With Lid", "Lopez, Maria, Box With Lid"),
      {
        title: "The box", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Click the <b>Box</b> tile.", FIELDS, "Size: <b>Width 80</b>, <b>Depth 60</b>, <b>Height 40</b>.", "Position: <b>X 0</b>, <b>Y 0</b>, <b>Z 0</b>."],
        when: "Square corners make the lid easy to fit.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 80, 1) && t.near(b.node.p.d, 60, 1) && t.near(b.node.p.h, 40, 1)),
      },
      {
        title: "Hollow the box", tool: "Holes → Box", icon: "holeToggle", show: { tile: "box", hole: true }, anim: "holeBox",
        how: ["Add a <b>Box</b> hole: <b>Width 74</b>, <b>Depth 54</b>, <b>Height 40</b>, at <b>Z (bottom) 3</b>.", "Select both and <b>Group</b>."],
        when: "Walls 3 mm. The opening is 74 × 54: remember that number.",
        check: (t) => groupWith(t, (g) => t.prim("box", true).length >= 0 && t.cuts(g) && (() => { const s = sz(t, g); return t.near(s.x, 80, 1) && t.near(s.z, 40, 1); })()), // jumpstart-3d: require removed material when its volume is known
        strict: "The cutter does not cut the block yet: move it so it overlaps, then group again.", // jumpstart-3d: keep Next on an uncut hole step
      },
      {
        title: "The lid", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Add a <b>Box</b>: <b>Width 80</b>, <b>Depth 60</b>, <b>Height 3</b>.", "Position: <b>X 100</b>, <b>Y 0</b>, <b>Z 0</b> (beside the box)."],
        when: "The lid prints upside down: flat top on the bed, lip pointing up.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 80, 1) && t.near(b.node.p.h, 3, 0.4)),
      },
      {
        title: "The lip", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Add a <b>Box</b>: <b>Width 73.2</b>, <b>Depth 53.2</b>, <b>Height 6</b>.", "Position: <b>X 100</b>, <b>Y 0</b>, <b>Z (bottom) 3</b>, on top of the lid."],
        when: "The opening is 74 × 54. The lip is 0.8 mm smaller: a 0.4 mm gap on each side so it slides in without forcing.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 73.2, 0.3) && t.near(b.node.p.d, 53.2, 0.3)),
      },
      {
        title: "Make the lip a ring", tool: "Holes → Box + Group", icon: "holeToggle", show: { tile: "box", hole: true }, anim: "holeBox",
        how: ["Add a <b>Box</b> hole: <b>Width 69.2</b>, <b>Depth 49.2</b>, <b>Height 6</b>, at <b>X 100</b>, <b>Y 0</b>, <b>Z (bottom) 3</b>.", "Select the lip and this hole (click one, Shift+click the other) and <b>Group</b>."],
        when: "A 2 mm ring is lighter than a solid block and flexes a little for a snug fit.",
        check: (t) => groupWith(t, (g) => t.cuts(g) && (() => { const s = sz(t, g); return t.near(s.x, 73.2, 0.6) && t.near(s.z, 6, 0.6); })()), // jumpstart-3d: require removed material when its volume is known
        strict: "The cutter does not cut the block yet: move it so it overlaps, then group again.", // jumpstart-3d: keep Next on an uncut hole step
      },
      {
        title: "Join the lip to the lid", tool: "Group", icon: "group", show: { sel: "#bb-group" },
        how: ["Select the lid plate and the lip ring, then <b>Group</b>."],
        when: "Grouping the ring first means its hole can't cut through the lid plate.",
        check: (t) => deepGroups(t).some((g) => { const s = sz(t, g); return t.near(s.z, 9, 0.6) && t.near(s.x, 80, 1); }),
      },
      {
        title: "Test-print a corner", tool: "Tip", icon: "eye", show: { sel: "#bb-printsim" },
        how: ["Printers differ. If the lid is too tight, make the lip 0.2 mm smaller (73.0 × 53.0); if it's loose, 0.2 mm bigger.", "Click <b>Next</b> when you're happy with the sizes."],
        when: "Professional designers always test fits on a small piece before printing the whole thing.",
      },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "b-pencilbox", mode: "beginner", level: "Expert", minutes: "18-22", item: "Pencil Box",
    title: "Pencil box with a sliding lid",
    blurb: "A long box with grooves in its walls and a lid that slides in from one end. Grooves, clearances and a finger grip: real product design.",
    learn: ["Box hole", "Grooves (slots in walls)", "Clearance", "Shallow pocket", "Two-part prints"],
    steps: [
      nameStep("Pencil Box", "Lopez, Maria, Pencil Box"),
      {
        title: "The box", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Click the <b>Box</b> tile.", FIELDS, "Size: <b>Width 190</b>, <b>Depth 50</b>, <b>Height 26</b>.", "Position: <b>X 0</b>, <b>Y 0</b>, <b>Z 0</b>."],
        when: "190 mm fits a full pencil. Check it fits your printer's bed (most are 220 mm or more).",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 190, 1) && t.near(b.node.p.d, 50, 1) && t.near(b.node.p.h, 26, 1)),
      },
      {
        title: "Hollow it", tool: "Holes → Box", icon: "holeToggle", show: { tile: "box", hole: true }, anim: "holeBox",
        how: ["Add a <b>Box</b> hole: <b>Width 182</b>, <b>Depth 42</b>, <b>Height 26</b>.", "Position: <b>X 0</b>, <b>Y 0</b>, <b>Z (bottom) 3</b>."],
        when: "Walls 4 mm: thick enough to hold a groove.",
        check: (t) => t.prim("box", true).some((b) => t.near(b.node.p.w, 182, 1) && t.near(b.node.p.d, 42, 1)),
      },
      {
        title: "The lid groove", tool: "Holes → Box", icon: "holeToggle", show: { tile: "box", hole: true }, anim: "holeBox",
        how: ["Add a <b>Box</b> hole: <b>Width 188</b>, <b>Depth 46</b>, <b>Height 2.4</b>.", "Position: <b>X 2</b>, <b>Y 0</b>, <b>Z (bottom) 21</b>."],
        when: "It's 2 mm wider than the opening on each side (a slot in each wall) and it runs out through the right-hand end, where the lid slides in.",
        check: (t) => t.prim("box", true).some((b) => t.near(b.node.p.w, 188, 1) && t.near(b.node.p.h, 2.4, 0.3)),
      },
      {
        title: "Group the box", tool: "Group", icon: "group", show: { sel: "#bb-group" },
        how: ["Press <b>Ctrl+A</b>, then <b>Group</b>. Look at the right end: a slot in both walls."],
        when: "Above the groove the walls are 2.6 mm: these lips hold the lid down.",
        check: (t) => groupWith(t, (g) => t.countHoles(g) >= 2),
      },
      {
        title: "The lid", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Add a <b>Box</b>: <b>Width 186</b>, <b>Depth 45.4</b>, <b>Height 2</b>.", "Position: <b>X 0</b>, <b>Y -70</b>, <b>Z 0</b> (in front of the box)."],
        when: "The groove is 46 wide and 2.4 tall; the lid is 45.4 × 2. That 0.3 mm gap on each side lets it slide.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 186, 1) && t.near(b.node.p.d, 45.4, 0.3) && t.near(b.node.p.h, 2, 0.3)),
      },
      {
        title: "A finger grip", tool: "Holes → Cylinder", icon: "holeToggle", show: { tile: "cylinder", hole: true },
        how: ["Add a <b>Cylinder</b> hole: <b>Width 16</b>, <b>Depth 16</b>, <b>Height 3</b>.", "Position: <b>X 80</b>, <b>Y -70</b>, <b>Z (bottom) 1</b>: a 1 mm dip near the end."],
        when: "Your thumb pushes in the dip to slide the lid open.",
        check: (t) => t.prim("cylinder", true).some((b) => t.near(b.node.p.w, 16, 1)),
      },
      {
        title: "Group the lid", tool: "Group", icon: "group", show: { sel: "#bb-group" },
        how: ["Select the lid and the dip (click, Shift+click), then <b>Group</b>."],
        when: "Two parts, printed side by side. Slide the lid in from the open end.",
        check: (t) => t.groups().filter((g) => t.cuts(g)).length >= 2, // jumpstart-3d: require removed material when its volume is known
        strict: "The cutter does not cut the block yet: move it so it overlaps, then group again.", // jumpstart-3d: keep Next on an uncut hole step
      },
      saveStep(), exportStep(),
    ],
  },

  // ============================================================== ADVANCED (10 more)
  {
    id: "a-washers", mode: "advanced", level: "Easy", minutes: "6-8", item: "Washers",
    title: "Washers and spacers",
    blurb: "A set of four washers from one sketch: two circles make a ring. Then chamfer the edge and pattern the whole body.",
    learn: ["Sketch", "Two circles (ring)", "Extrude", "Chamfer", "Pattern bodies"],
    steps: [
      nameStep("Washers", "Lopez, Maria, Washers"),
      {
        title: "Two circles", tool: "Sketch → Circle", icon: "circle", show: { sel: "#ad-sketch" },
        how: ["Click <b>Sketch</b>, then <b>XY · Top</b>.", "Click <b>Circle</b> (or press <b>C</b>), click the origin dot, type <b>20</b>, Enter.", "Circle again: click the origin, type <b>8</b>, Enter."],
        when: "A circle inside a circle makes a ring-shaped profile: the hole is part of the sketch.",
        check: (t) => t.sketchCircle(10) && t.sketchCircle(4),
      },
      {
        title: "Extrude the ring", tool: "Extrude", icon: "extrude", show: { sel: "#sk-extrude, #ad-extrude" },
        how: ["Press <b>E</b>. If both shapes light up, click the ring (between the circles) so only it is picked.", TABS, "Distance <b>3</b>. Click <b>OK</b>."],
        when: "Only the ring becomes solid; the middle stays a hole.",
        check: (t) => t.feat("extrude").some((b) => { const x = t.box(b.id); return x && t.near(x.size.x, 20, 0.6) && t.near(x.size.z, 3, 0.3); }),
      },
      {
        title: "Chamfer the edge", tool: "Chamfer", icon: "fillet", show: { sel: "#ad-chamfer, #ad-edge" },
        how: ["Press <b>Shift+C</b> (Chamfer). Click the outside top edge of the washer.", "Size <b>0.5</b>. <b>OK</b>."],
        when: "A small bevel takes off the sharp edge and helps the first layer stay flat.",
        check: (t) => t.hasMod("chamfer"),
      },
      {
        title: "Four of them", tool: "Pattern", icon: "pattern", show: { sel: "#ad-pattern" },
        how: ["Click the washer to select it, then <b>Pattern</b> (or press <b>P</b>).", TABS, "<b>Rectangular</b>, <b>Along X</b>, <b>Count 4</b>, <b>Spacing 25</b>. Click <b>OK</b>."],
        when: "Patterning a body makes real copies you can print in one go.",
        check: (t) => t.bodies().filter((b) => !b.hole).length >= 4,
      },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "a-tag", mode: "advanced", level: "Easy", minutes: "8-10", item: "Luggage Tag",
    title: "Luggage tag",
    blurb: "A rounded tag with a strap hole and your name raised on it. Uses the new drag-and-snap Emboss text.",
    learn: ["Center rectangle", "Extrude", "Fillet corners", "Hole tool", "Emboss text (drag, Center)"],
    steps: [
      nameStep("Luggage Tag", "Lopez, Maria, Luggage Tag"),
      {
        title: "The tag shape", tool: "Sketch → Rectangle", icon: "rect", show: { sel: "#ad-sketch" },
        how: ["Click <b>Sketch</b> → <b>XY · Top</b>.", "Click <b>Rectangle</b> (R), choose <b>Center</b>, click the origin, type <b>90</b>, Tab, <b>50</b>, Enter."],
        when: "Center rectangles are drawn from the middle out, so the origin stays in the center.",
        check: (t) => t.sketchRect(90, 50),
      },
      {
        title: "Extrude it", tool: "Extrude", icon: "extrude", show: { sel: "#sk-extrude, #ad-extrude" },
        how: ["Press <b>E</b>. Distance <b>3</b>. <b>OK</b>."],
        when: "3 mm is stiff enough for a bag tag.",
        check: (t) => t.feat("extrude").some((b) => { const x = t.box(b.id); return x && t.near(x.size.x, 90, 0.6) && t.near(x.size.z, 3, 0.3); }),
      },
      {
        title: "Round the corners", tool: "Fillet", icon: "fillet", show: { sel: "#ad-edge" },
        how: ["Click <b>Fillet</b> (F). Click the <b>four short upright edges</b> at the corners (zoom in, they're only 3 mm tall).", "Size <b>8</b>. <b>OK</b>."],
        when: "Round corners don't snag or scratch.",
        check: (t) => t.hasMod("fillet"),
      },
      {
        title: "The strap hole", tool: "Hole", icon: "hole", show: { sel: "#ad-hole" }, anim: "holeTool",
        how: ["Click <b>Hole</b>, then the top face.", "Position: <b>X -33</b>, <b>Y 0</b>. Diameter <b>8</b>, <b>Through all</b>. <b>OK</b>."],
        when: "The Hole tool places a hole exactly where you type, no sketch needed.",
        check: (t) => t.hasMod("hole"),
      },
      {
        title: "Your name", tool: "Emboss text", icon: "emboss", show: { sel: "#ad-emboss", via: "#ad-decorate" },
        how: ["Open <b>Decorate ▾</b> → <b>Emboss text</b> and click the top face.", "Type your name. <b>Letter height 10</b>, <b>Height 1</b>.", "Drag the letters, or type <b>Across 8</b>, <b>Up 0</b> to sit right of the hole. <b>OK</b>."],
        when: "Snapping keeps the text level with the face center; Across moves it sideways exactly.",
        check: (t) => t.hasMod("emboss"),
      },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "a-spring", mode: "advanced", level: "Proficient", minutes: "10-12", item: "Spring Toy",
    title: "Spring toy",
    blurb: "A chunky coil spring with a disc on each end. Squash it, bounce it. Learn the Coil tool and how to join bodies.",
    learn: ["Coil", "Primitives (cylinder)", "Combine (Join)", "Print orientation"],
    steps: [
      nameStep("Spring Toy", "Lopez, Maria, Spring Toy"),
      {
        title: "The coil", tool: "Coil", icon: "coil", show: { sel: "#ad-coil", via: "#ad-features" },
        how: ["Open <b>Advanced Create ▾</b> → <b>Coil</b>. Click the workplane at the origin.", TABS, "Diameter <b>40</b>, Turns <b>6</b>, Height <b>60</b>, wire Size <b>4</b>. Click <b>OK</b>."],
        when: "Ten millimetres between turns gives the spring room to squash.",
        check: (t) => t.feat("coil").length > 0,
      },
      {
        title: "Bottom disc", tool: "Primitives → Cylinder", icon: "cylinder", show: { sel: "#ad-cyl", via: "#ad-prims" },
        how: ["Open <b>Primitives ▾</b> → <b>Cylinder</b>, click the workplane.", "Size <b>48</b> × <b>48</b>, Height <b>4</b>. Base position <b>X 0</b>, <b>Y 0</b>, <b>Z -2</b>. <b>OK</b>."],
        when: "The disc overlaps the end of the coil so they join.",
        check: (t) => t.prim("cylinder").some((b) => t.near(b.node.p.w, 48, 1)),
      },
      {
        title: "Top disc", tool: "Primitives → Cylinder", icon: "cylinder", show: { sel: "#ad-cyl", via: "#ad-prims" },
        how: ["Another <b>Cylinder</b>: <b>48</b> × <b>48</b>, Height <b>4</b>, Base position <b>Z 58</b>. <b>OK</b>."],
        when: "Discs make it stand up and bounce straight.",
        check: (t) => t.prim("cylinder").filter((b) => t.near(b.node.p.w, 48, 1)).length >= 2,
      },
      {
        title: "Join them", tool: "Combine (Join)", icon: "combine", show: { sel: "#ad-combine", via: "#ad-advmod" },
        how: ["Open <b>Advanced Modify ▾</b> → <b>Combine</b>.", "Target: click the coil. Tools: click both discs. Operation <b>Join</b>. <b>OK</b>."],
        when: "One body prints as one part.",
        check: (t) => t.hasCombine("join"),
      },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "a-pot", mode: "advanced", level: "Proficient", minutes: "12-15", item: "Plant Pot",
    title: "Revolved plant pot",
    blurb: "Draw half the pot's side view, spin it into a solid, hollow it, add a drain hole and wrap a label around it.",
    learn: ["Sketch on Front plane", "Revolve", "Shell", "Hole tool", "Emboss on a round face"],
    steps: [
      nameStep("Plant Pot", "Lopez, Maria, Plant Pot"),
      {
        title: "Half the outline", tool: "Sketch → Line", icon: "line", show: { sel: "#ad-sketch" },
        how: ["<b>Sketch</b> → <b>XZ · Front</b>. Click <b>Line</b> and click the origin.", "Length Tab Angle Enter: <b>40</b>·0 &nbsp;<b>80</b>·90 &nbsp;<b>4</b>·0 &nbsp;<b>6</b>·90 &nbsp;<b>44</b>·180", "Click the origin dot to close it. <b>Finish sketch</b>."],
        when: "Bottom, side wall, a lip out, up, and back to the middle line.",
        check: (t) => t.sketchLines(6),
      },
      {
        title: "Spin it", tool: "Revolve", icon: "revolve", show: { sel: "#ad-revolve", via: "#ad-features" },
        how: ["<b>Advanced Create ▾</b> → <b>Revolve</b>. Click inside the outline.", "Axis: <b>Z axis</b>. Angle <b>360</b>. <b>OK</b>."],
        when: "A round solid with a rim: 80 mm wide and 86 tall.",
        check: (t) => t.feat("revolve").some((b) => { const x = t.box(b.id); return x && t.near(x.size.z, 86, 1); }),
      },
      {
        title: "Hollow it", tool: "Shell", icon: "shell", show: { sel: "#ad-shell" },
        how: ["Click <b>Shell</b>, click the <b>top face</b>. Thickness <b>3</b>, Inside. <b>OK</b>."],
        when: "Removing the top face leaves an open pot with 3 mm walls.",
        check: (t) => t.hasMod("shell"),
      },
      {
        title: "A drain hole", tool: "Hole", icon: "hole", show: { sel: "#ad-hole" }, anim: "holeTool",
        how: ["Turn the view to see the bottom (drag the view cube up). <b>Hole</b> → click the bottom face.", "Position <b>X 0</b>, <b>Y 0</b>. Diameter <b>8</b>, Through all. <b>OK</b>. Press <b>Home</b>."],
        when: "Plants drown without drainage.",
        check: (t) => t.hasMod("hole"),
      },
      {
        title: "A label around the side", tool: "Emboss text", icon: "emboss", show: { sel: "#ad-emboss", via: "#ad-decorate" },
        how: ["<b>Decorate ▾</b> → <b>Emboss text</b>, click the front of the pot's side.", "Type a plant name, <b>Letter height 10</b>, <b>Height 1</b>. Drag it up or down; the letters wrap around the curve. <b>OK</b>."],
        when: "On round faces each letter turns to follow the surface.",
        check: (t) => t.hasMod("emboss"),
      },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "a-cables", mode: "advanced", level: "Proficient", minutes: "12-15", item: "Cable Organizer",
    title: "Cable organizer (feature pattern)",
    blurb: "A desk block with five snap-in cable slots. Make one hole and one slot, then pattern the features instead of the body.",
    learn: ["Sketch on a face", "Circle position", "Extrude cut", "Pattern features"],
    steps: [
      nameStep("Cable Organizer", "Lopez, Maria, Cable Organizer"),
      {
        title: "The block", tool: "Sketch + Extrude", icon: "extrude", show: { sel: "#ad-sketch" },
        how: ["<b>Sketch</b> → <b>XY · Top</b>. Center rectangle at the origin: <b>120</b>, Tab, <b>30</b>, Enter.", "Press <b>E</b>, Distance <b>25</b>, <b>OK</b>."],
        when: "The block that the cables clip into.",
        check: (t) => t.feat("extrude").some((b) => { const x = t.box(b.id); return x && t.near(x.size.x, 120, 0.6) && t.near(x.size.z, 25, 0.6); }),
      },
      {
        title: "One cable hole", tool: "Sketch on the front face", icon: "circle", show: { sel: "#ad-sketch" },
        how: ["<b>Sketch</b>, then click the <b>front face</b> of the block.", "<b>Circle</b>: click on the face, type <b>10</b>, Enter. Press <b>S</b> (Select), click the circle and set <b>Center X -48</b>, <b>Center Y 15</b> in the panel.", "Press <b>E</b>, Distance <b>-30</b> (through the block). It says Will cut. <b>OK</b>."],
        when: "On the front face, the sketch's Y is the height: the hole's middle is 15 mm up.",
        check: (t) => t.extrudeMod("cut"),
      },
      {
        title: "The slot above it", tool: "Sketch + Extrude cut", icon: "rect", show: { sel: "#ad-sketch" },
        how: ["<b>Sketch</b> on the front face again. <b>Rectangle</b> → <b>Center</b>: click the middle of the hole (it snaps to the center), type <b>5</b>, Tab, <b>20</b>, Enter. It runs from the hole up through the top.", "Press <b>E</b>, Distance <b>-30</b>, <b>OK</b>."],
        when: "The 5 mm slot is narrower than the cable: push the cable in and it clicks into the hole.",
        check: (t) => { let n = 0; for (const b of t.bodies()) for (const m of b.node.mods || []) if (m.t === "bool" && m.op === "cut") n++; return n >= 2; },
      },
      {
        title: "Pattern the features", tool: "Pattern (Features)", icon: "pattern", show: { sel: "#ad-pattern" },
        how: ["Click the block, then <b>Pattern</b>. Objects: <b>Features</b>, tick the two cuts.", TABS, "<b>Rectangular</b>, <b>Along X</b>, <b>Count 5</b>, <b>Spacing 24</b>. <b>OK</b>."],
        when: "Patterning features copies the cuts inside the same body: still one part.",
        check: (t) => { let n = 0; for (const b of t.bodies()) for (const m of b.node.mods || []) if (m.t === "pattern" || (m.t === "bool" && m.op === "cut")) n++; return n >= 3; },
      },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "a-gear", mode: "advanced", level: "Advanced", minutes: "12-15", item: "Gear Spinner",
    title: "Gear fidget spinner",
    blurb: "A gear-shaped spinner with a bearing hole: cut one notch in the rim, then a circular feature pattern makes all sixteen.",
    learn: ["Circle", "Extrude", "Sketch on a face", "Extrude cut", "Circular feature pattern", "Hole tool"],
    steps: [
      nameStep("Gear Spinner", "Lopez, Maria, Gear Spinner"),
      {
        title: "The disc", tool: "Sketch + Extrude", icon: "circle", show: { sel: "#ad-sketch" },
        how: ["<b>Sketch</b> → <b>XY · Top</b>. Circle at the origin, <b>60</b>, Enter.", "Press <b>E</b>, Distance <b>7</b>, <b>OK</b>."],
        when: "7 mm thick matches a standard 608 bearing.",
        check: (t) => t.feat("extrude").some((b) => { const x = t.box(b.id); return x && t.near(x.size.x, 60, 0.6) && t.near(x.size.z, 7, 0.3); }),
      },
      {
        title: "One notch", tool: "Sketch on top + cut", icon: "rect", show: { sel: "#ad-sketch" },
        how: ["<b>Sketch</b>, click the top face. <b>Rectangle</b> → <b>Center</b>: point at the very top of the round edge until the label says <b>quad</b> (it snaps there), click, type <b>6</b>, Tab, <b>12</b>, Enter.", "Press <b>E</b>, Distance <b>-7</b>, <b>OK</b>."],
        when: "Half the rectangle hangs off the disc, so the notch reaches 6 mm into the rim: one gap between two teeth.",
        check: (t) => t.extrudeMod("cut"),
      },
      {
        title: "All the way round", tool: "Pattern (Features, Circular)", icon: "pattern", show: { sel: "#ad-pattern" },
        how: ["Click the disc, then <b>Pattern</b>. Objects: <b>Features</b>, tick the notch.", TABS, "<b>Circular</b>, Around <b>Z</b>, Through <b>Origin</b>, Count <b>16</b>, Total angle <b>360</b>. <b>OK</b>."],
        when: "Sixteen evenly spaced notches turn the disc into a gear.",
        check: (t) => { let n = 0; for (const b of t.bodies()) for (const m of b.node.mods || []) if (m.t === "bool" && m.op === "cut") n++; return n >= 16 || t.countMods("pattern") >= 1; },
      },
      {
        title: "The bearing hole", tool: "Hole", icon: "hole", show: { sel: "#ad-hole" }, anim: "holeTool",
        how: ["<b>Hole</b> → click the top face. Position <b>X 0</b>, <b>Y 0</b>. Diameter <b>22.2</b>, Through all. <b>OK</b>."],
        when: "22.2 mm holds a 22 mm skate bearing snugly. Push it in and spin.",
        check: (t) => t.hasMod("hole"),
      },
      {
        title: "Soften the edges", tool: "Chamfer", icon: "fillet", show: { sel: "#ad-chamfer, #ad-edge" },
        how: ["<b>Shift+C</b> (Chamfer). Click the round edge of the bearing hole on top. Size <b>0.6</b>. <b>OK</b>."],
        when: "A small chamfer makes the bearing easier to press in.",
        check: (t) => t.hasMod("chamfer"),
      },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "a-rook", mode: "advanced", level: "Advanced", minutes: "15-18", item: "Chess Rook",
    title: "Chess rook (revolve and pattern)",
    blurb: "Revolve a profile into a castle-tower chess piece, hollow its top and cut the battlements with one notch and a circular pattern.",
    learn: ["Line profile", "Revolve", "Hole (depth)", "Extrude cut", "Circular feature pattern"],
    steps: [
      nameStep("Chess Rook", "Lopez, Maria, Chess Rook"),
      {
        title: "Half the outline", tool: "Sketch → Line", icon: "line", show: { sel: "#ad-sketch" },
        how: ["<b>Sketch</b> → <b>XZ · Front</b>. <b>Line</b> from the origin:", "<b>20</b>·0 <b>6</b>·90 <b>3</b>·180 <b>4</b>·90 <b>3</b>·180 <b>30</b>·90 <b>4</b>·0 <b>4</b>·90 <b>2</b>·180 <b>12</b>·90 <b>16</b>·180", "Click the origin to close. <b>Finish sketch</b>."],
        when: "Base, step, body, collar and top, each a different radius.",
        check: (t) => t.sketchLines(11),
      },
      {
        title: "Revolve it", tool: "Revolve", icon: "revolve", show: { sel: "#ad-revolve", via: "#ad-features" },
        how: ["<b>Advanced Create ▾</b> → <b>Revolve</b>, click inside the outline, Axis <b>Z axis</b>, <b>360</b>. <b>OK</b>."],
        when: "The rook is 40 mm wide and 56 tall.",
        check: (t) => t.feat("revolve").some((b) => { const x = t.box(b.id); return x && t.near(x.size.z, 56, 1); }),
      },
      {
        title: "Hollow the top", tool: "Hole", icon: "hole", show: { sel: "#ad-hole" }, anim: "holeTool",
        how: ["<b>Hole</b> → click the top face. Position <b>X 0</b>, <b>Y 0</b>, Diameter <b>22</b>, Extent <b>Depth 6</b>. <b>OK</b>."],
        when: "A pocket on top, like a real castle tower.",
        check: (t) => t.hasMod("hole"),
      },
      {
        title: "One pair of notches", tool: "Sketch on top + cut", icon: "rect", show: { sel: "#ad-sketch" },
        how: ["<b>Sketch</b>, click the top face. Center rectangle at the center: <b>40</b>, Tab, <b>6</b>, Enter.", "Press <b>E</b>, Distance <b>-6</b>, <b>OK</b>. It cuts two notches, one on each side."],
        when: "One long bar cuts both sides at once.",
        check: (t) => t.extrudeMod("cut"),
      },
      {
        title: "Four notches", tool: "Pattern (Features, Circular)", icon: "pattern", show: { sel: "#ad-pattern" },
        how: ["Click the rook, <b>Pattern</b>, Objects: <b>Features</b>, tick the notch cut.", TABS, "<b>Circular</b>, Around <b>Z</b>, Through <b>Origin</b>, Count <b>2</b>, Total angle <b>90</b>. <b>OK</b>."],
        when: "A second bar at 90° makes four battlements.",
        check: (t) => { let n = 0; for (const b of t.bodies()) for (const m of b.node.mods || []) if (m.t === "bool" && m.op === "cut") n++; return n >= 2 || t.countMods("pattern") >= 1; },
      },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "a-bangle", mode: "advanced", level: "Advanced", minutes: "12-15", item: "Bangle",
    title: "Bangle bracelet with a message",
    blurb: "A ring from two circles, softened with fillets, with a message wrapped around the outside. Measure your wrist to make it fit.",
    learn: ["Two circles", "Extrude", "Fillet round edges", "Emboss on a round face", "Sizing for a person"],
    steps: [
      nameStep("Bangle", "Lopez, Maria, Bangle"),
      {
        title: "Two circles", tool: "Sketch → Circle", icon: "circle", show: { sel: "#ad-sketch" },
        how: ["<b>Sketch</b> → <b>XY · Top</b>. Circle at the origin <b>72</b>; circle at the origin <b>64</b>."],
        when: "64 mm inside fits most wrists (it has to slip over your hand). Measure yours and add 2 mm.",
        check: (t) => t.sketchCircle(36) && t.sketchCircle(32),
      },
      {
        title: "Extrude the ring", tool: "Extrude", icon: "extrude", show: { sel: "#sk-extrude, #ad-extrude" },
        how: ["Press <b>E</b>, click the ring if both shapes are picked. Distance <b>12</b>. <b>OK</b>."],
        when: "12 mm tall and 4 mm thick: comfortable and strong.",
        check: (t) => t.feat("extrude").some((b) => { const x = t.box(b.id); return x && t.near(x.size.x, 72, 0.6) && t.near(x.size.z, 12, 0.5); }),
      },
      {
        title: "Round all four edges", tool: "Fillet", icon: "fillet", show: { sel: "#ad-edge" },
        how: ["<b>Fillet</b>: click the outer top edge, the inner top edge, then orbit and click the two bottom edges. Size <b>1.5</b>. <b>OK</b>."],
        when: "No sharp edges against your skin.",
        check: (t) => t.hasMod("fillet"),
      },
      {
        title: "Your message", tool: "Emboss text", icon: "emboss", show: { sel: "#ad-emboss", via: "#ad-decorate" },
        how: ["<b>Decorate ▾</b> → <b>Emboss text</b>, click the outside of the ring.", "Type <b>BE KIND</b> (or your own words). Letter height <b>7</b>, Height <b>0.8</b>. Drag it until it's centered. <b>OK</b>."],
        when: "The letters wrap around the curve one by one.",
        check: (t) => t.hasMod("emboss"),
      },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "a-bolt", mode: "advanced", level: "Expert", minutes: "18-22", item: "Bolt and Nut",
    title: "Bolt and nut (threads)",
    blurb: "A hex-head bolt and a matching nut that really screw together. Polygons, joined extrudes, chamfers and outside and inside threads.",
    learn: ["Polygon", "Extrude (Join)", "Chamfer", "Thread (outside)", "Hole", "Thread (inside)"],
    steps: [
      nameStep("Bolt and Nut", "Lopez, Maria, Bolt and Nut"),
      {
        title: "The hex head", tool: "Sketch → Polygon", icon: "sketch", show: { sel: "#ad-sketch" },
        how: ["<b>Sketch</b> → <b>XY · Top</b>. Click <b>Polygon</b> (P), click the origin, type <b>11</b>, Tab, <b>6</b>, Enter (radius 11, six sides).", "Press <b>E</b>, Distance <b>7</b>, <b>OK</b>."],
        when: "A hexagon fits a spanner. Radius 11 is measured to the corners.",
        check: (t) => t.feat("extrude").some((b) => { const x = t.box(b.id); return x && t.near(x.size.z, 7, 0.3) && x.size.x > 18; }),
      },
      {
        title: "The shaft", tool: "Sketch on the head + Extrude", icon: "circle", show: { sel: "#ad-sketch" },
        how: ["<b>Sketch</b>, click the head's top face. Circle at the center, <b>12</b>, Enter.", "Press <b>E</b>, Distance <b>30</b>. It says Will join. <b>OK</b>."],
        when: "12 mm is the size of an M12 bolt.",
        check: (t) => t.extrudeMod("join") || t.feat("extrude").some((b) => { const x = t.box(b.id); return x && t.near(x.size.z, 37, 0.6); }),
      },
      {
        title: "Chamfer the tip", tool: "Chamfer", icon: "fillet", show: { sel: "#ad-chamfer, #ad-edge" },
        how: ["<b>Shift+C</b>, click the round edge at the end of the shaft. Size <b>1</b>. <b>OK</b>."],
        when: "A chamfered end starts into the nut easily.",
        check: (t) => t.hasMod("chamfer"),
      },
      {
        title: "Thread the shaft", tool: "Thread", icon: "thread", show: { sel: "#ad-thread", via: "#ad-features" },
        how: ["<b>Advanced Create ▾</b> → <b>Thread</b>, click the side of the shaft.", "Size: <b>Custom pitch</b>, Pitch <b>2</b>. Print offset <b>-0.2 mm</b>. <b>OK</b>."],
        when: "A 2 mm pitch is coarse and strong when printed.",
        check: (t) => t.countMods("thread") >= 1,
      },
      {
        title: "The nut", tool: "Sketch → Polygon + Extrude", icon: "sketch", show: { sel: "#ad-sketch" },
        how: ["<b>Sketch</b> → <b>XY · Top</b>. Zoom out. <b>Polygon</b>: click at <b>40, 0</b> (watch the label), type <b>11</b>, Tab, <b>6</b>, Enter.", "Press <b>E</b>, Distance <b>10</b>. New body. <b>OK</b>."],
        when: "A nut beside the bolt: a second body.",
        check: (t) => t.feat("extrude").length >= 2 || t.bodies().filter((b) => !b.hole).length >= 2,
      },
      {
        title: "The nut's hole", tool: "Hole", icon: "hole", show: { sel: "#ad-hole" }, anim: "holeTool",
        how: ["<b>Hole</b> → click the nut's top face. Position <b>X 40</b>, <b>Y 0</b>. Diameter <b>9.6</b>, Through all. <b>OK</b>."],
        when: "The hole is the thread's inside size: 12 minus two thread depths.",
        check: (t) => t.hasMod("hole"),
      },
      {
        title: "Thread the nut", tool: "Thread", icon: "thread", show: { sel: "#ad-thread", via: "#ad-features" },
        how: ["<b>Thread</b>, click the inside wall of the nut's hole. <b>Custom pitch</b>, Pitch <b>2</b>, offset <b>-0.2</b>. <b>OK</b>."],
        when: "Same pitch inside and out: print both and screw them together.",
        check: (t) => t.countMods("thread") >= 2,
      },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "a-snapbox", mode: "advanced", level: "Expert", minutes: "18-22", item: "Snap Lid Box",
    title: "Box with a press-fit lid",
    blurb: "A rounded box and a lid with a lip that presses inside it. Fillets, shell and a lip that must match the inside corners: precise fitting work.",
    learn: ["Center rectangle", "Fillet corners", "Shell", "Extrude join", "Extrude cut (ring)", "Clearance"],
    steps: [
      nameStep("Snap Lid Box", "Lopez, Maria, Snap Lid Box"),
      {
        title: "The box", tool: "Sketch + Extrude", icon: "rect", show: { sel: "#ad-sketch" },
        how: ["<b>Sketch</b> → <b>XY · Top</b>. Center rectangle at the origin: <b>70</b>, Tab, <b>50</b>, Enter.", "Press <b>E</b>, Distance <b>35</b>. <b>OK</b>."],
        when: "The box's outside.",
        check: (t) => t.feat("extrude").some((b) => { const x = t.box(b.id); return x && t.near(x.size.x, 70, 0.6) && t.near(x.size.z, 35, 0.6); }),
      },
      {
        title: "Round the corners", tool: "Fillet", icon: "fillet", show: { sel: "#ad-edge" },
        how: ["<b>Fillet</b>: click the 4 upright corner edges. Size <b>6</b>. <b>OK</b>."],
        when: "Rounded outside corners: the inside corners will be rounded too (6 - 2 = 4 mm).",
        check: (t) => t.hasMod("fillet"),
      },
      {
        title: "Hollow the box", tool: "Shell", icon: "shell", show: { sel: "#ad-shell" },
        how: ["<b>Shell</b>, click the top face, Thickness <b>2</b>, Inside. <b>OK</b>."],
        when: "The inside is now 66 × 46 with 4 mm round corners.",
        check: (t) => t.hasMod("shell"),
      },
      {
        title: "The lid plate", tool: "Sketch + Extrude", icon: "rect", show: { sel: "#ad-sketch" },
        how: ["<b>Sketch</b> → <b>XY · Top</b>. Center rectangle at <b>90, 0</b>: <b>70</b>, Tab, <b>50</b>.", "Press <b>E</b>, Distance <b>2</b>, New body. <b>OK</b>. Fillet its 4 short corner edges <b>6</b>."],
        when: "Same size and corners as the box.",
        check: (t) => t.bodies().filter((b) => !b.hole).length >= 2 && t.countMods("fillet") >= 2,
      },
      {
        title: "The lip", tool: "Sketch on the lid + Extrude", icon: "rect", show: { sel: "#ad-sketch" },
        how: ["<b>Sketch</b>, click the lid's top face. Center rectangle at its middle: <b>65.4</b>, Tab, <b>45.4</b>.", "Press <b>E</b>, Distance <b>5</b>. Will join. <b>OK</b>."],
        when: "0.3 mm smaller than the opening on each side.",
        check: (t) => t.extrudeMod("join"),
      },
      {
        title: "Round the lip's corners", tool: "Fillet", icon: "fillet", show: { sel: "#ad-edge" },
        how: ["<b>Fillet</b> the lip's 4 upright corner edges, Size <b>3.7</b>. <b>OK</b>."],
        when: "The box's inside corners are round (4 mm). A square lip corner would jam: round it a little less, 3.7 mm.",
        check: (t) => t.countMods("fillet") >= 3,
      },
      {
        title: "Make the lip a ring", tool: "Sketch + Extrude cut", icon: "rect", show: { sel: "#ad-sketch" },
        how: ["<b>Sketch</b> on the lip's top face. Center rectangle at its middle: <b>61.4</b>, Tab, <b>41.4</b>.", "Press <b>E</b>, Distance <b>-5</b>. Will cut. <b>OK</b>."],
        when: "A 2 mm ring flexes slightly so the lid presses in and holds.",
        check: (t) => t.extrudeMod("cut"),
      },
      saveStep(), exportStep(),
    ],
  },
  // ---------------------------------------------------------------- v2.9.9.9.11: curriculum tutorials
  {
    id: "b-printprep", mode: "beginner", level: "Easy", minutes: "10-12", item: "Mini Shelf",
    title: "Get it ready to print",
    blurb: "Build a small wall shelf, then get it ready to print like a real maker: find the overhang, compare supports with turning the part, choose walls and infill, read the time and filament, and save a 3MF project with every setting.",
    learn: ["Box", "Overlap", "Group", "3D Print Sim", "Overhangs and supports", "Auto orient", "Walls and infill", "Save a 3MF project"],
    steps: [
      nameStep("Mini Shelf", "Lopez, Maria, Mini Shelf"),
      {
        title: "The back", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Click the <b>Box</b> tile.", FIELDS, "Size: <b>Width 60</b>, <b>Depth 6</b>, <b>Height 50</b>.", "Position: <b>X 0</b>, <b>Y 0</b>, <b>Z (bottom) 0</b>."],
        when: "The back stands up like a wall. It is the part that would screw to a real wall.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 60, 1) && t.near(b.node.p.d, 6, 1) && t.near(b.node.p.h, 50, 1)),
      },
      {
        title: "The ledge", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Add another <b>Box</b>: <b>Width 60</b>, <b>Depth 30</b>, <b>Height 5</b>.", "Position: <b>X 0</b>, <b>Y 15</b>, <b>Z (bottom) 40</b>. It sticks out from the back, high up, and overlaps it by 3 millimetres."],
        when: "The ledge hangs out in mid-air. A printer can't print onto nothing: remember that for later.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 60, 1) && t.near(b.node.p.d, 30, 1) && bx(t, b) && t.near(bx(t, b).min.z, 40, 1)),
      },
      {
        title: "Group it", tool: "Group", icon: "group", show: { sel: "#bb-group" },
        how: ["Press <b>Ctrl+A</b>, then click <b>Group</b>."],
        when: "One solid part, ready for the slicer.",
        check: (t) => groupWith(t, (g) => t.childKinds(g).filter((k) => k === "box").length >= 2),
      },
      {
        title: "Open the 3D Print Sim", tool: "3D Print Sim", icon: "printsim", show: { sel: "#bb-printsim" }, anim: "printsim",
        how: ["Click <b>3D Print Sim</b> in the toolbar.", "Find the <b>red</b> area under the ledge. Red means an <b>overhang</b>: a surface that would print in mid-air."],
        when: "A slicer turns your model into layers. Checking it first saves plastic and failed prints.",
        check: (t) => !!t.psim(),
      },
      {
        title: "Try supports", tool: "Support → Tree", icon: "printsim", show: { sel: "#ps-tab-support" },
        how: ["Click the <b>Support</b> tab, then <b>Tree</b>.", "Write down the <b>Print time</b> and <b>Filament</b> shown at the top of the panel."],
        when: "Supports hold up overhangs while they print, then you snap them off. They cost time and plastic and leave marks.",
        check: (t) => { const p = t.psim(); return !!p && p.supports === "tree"; },
      },
      {
        title: "Turn it instead", tool: "Objects → Auto orient", icon: "printsim", show: { sel: "#ps-auto" },
        how: ["On the <b>Support</b> tab click <b>None</b> again.", "Click the <b>Objects</b> tab, then <b>Auto orient</b>. The shelf lies on its back, with the ledge pointing up, and the red is gone."],
        when: "Turning a part is often better than supporting it: no supports to remove, less time, less plastic. Compare the time and filament with the last step.",
        check: (t) => { const p = t.psim(); return !!p && p.supports === "none" && !p.R.elements.every((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) < 1e-9); },
      },
      {
        title: "Make it strong", tool: "Strength → Wall loops", icon: "printsim", show: { sel: "#ps-tab-strength" },
        how: ["Click the <b>Strength</b> tab. Set <b>Wall loops</b> to <b>3</b>.", "Leave <b>Infill density</b> at <b>15 %</b>."],
        when: "Extra walls add more strength for each gram than extra infill does. A shelf that holds things needs it.",
        check: (t) => { const p = t.psim(); return !!p && p.walls === 3; },
      },
      {
        title: "Check the layers", tool: "Quality → Layer height", icon: "printsim", show: { sel: "#ps-tab-quality" },
        how: ["Click the <b>Quality</b> tab. Keep <b>Layer height 0.20</b>, a good everyday choice.", "Write down the new <b>Print time</b> and <b>Filament</b>. Cost = 0.02 × grams + 0.25 × hours."],
        when: "Thinner layers look smoother but print slower. 0.20 mm is the usual balance.",
        check: (t) => { const p = t.psim(); return !!p && t.near(p.layer, 0.2, 0.001); },
      },
      {
        title: "Save the project", tool: "Save project (.3mf)", icon: "save", show: { sel: "#ps-save3mf" },
        how: ["Scroll to the top of the panel. In the <b>Plate</b> section click <b>💾 Save project (.3mf)</b>.", "Click <b>Done</b> to go back to your design. It is still standing up: the turn is only for printing."],
        when: "A 3MF keeps the part as placed plus every setting you chose, so it opens the same here, in Orca Slicer or in Bambu Studio. An STL keeps only the shape.",
        check: (t) => { const p = t.psim(); return !!p && (p.saved3mf || 0) > 0; },
      },
      saveStep(), exportStep(),
    ],
  },
  {
    id: "b-fitgauge", mode: "beginner", level: "Proficient", minutes: "10-12", item: "Clearance Gauge",
    title: "Clearance test gauge",
    blurb: "A plate with five holes from 10.2 to 11.0 millimetres and a 10 mm peg. Print it, try the peg in each hole and measure: you find out exactly how much clearance your printer needs.",
    learn: ["Box", "Radius", "Cylinder holes", "Exact sizes", "Group", "Separate parts", "Clearance"],
    steps: [
      nameStep("Clearance Gauge", "Lopez, Maria, Clearance Gauge"),
      {
        title: "The plate", tool: "Box", icon: "box", show: { tile: "box" },
        how: ["Click the <b>Box</b> tile.", FIELDS, "Size: <b>Width 84</b>, <b>Depth 20</b>, <b>Height 5</b>, <b>Radius 2</b>.", "Position: <b>X 0</b>, <b>Y 0</b>, <b>Z (bottom) 0</b>."],
        when: "A flat plate prints quickly, and holes printed flat come out round.",
        check: (t) => t.prim("box").some((b) => t.near(b.node.p.w, 84, 1) && t.near(b.node.p.d, 20, 1) && t.near(b.node.p.h, 5, 0.5)),
      },
      {
        title: "The tightest hole", tool: "Holes → Cylinder", icon: "holeToggle", show: { tile: "cylinder", hole: true },
        how: ["Click <b>Holes</b>, then the <b>Cylinder</b> hole tile.", "Size: <b>Width 10.2</b>, <b>Depth 10.2</b>, <b>Height 10</b>.", "Position: <b>X -32</b>, <b>Y 0</b>, <b>Z (bottom) -2</b>."],
        when: "Type the decimals exactly. The holes differ by only 0.2 mm, about the thickness of one layer.",
        check: (t) => t.prim("cylinder", true).some((b) => t.near(b.node.p.w, 10.2, 0.04)),
      },
      {
        title: "Four more holes", tool: "Holes → Cylinder", icon: "holeToggle", show: { tile: "cylinder", hole: true },
        how: ["Add four more <b>Cylinder</b> holes, <b>Height 10</b>, <b>Y 0</b>, <b>Z (bottom) -2</b>, with Width and Depth the same:", "<b>10.4</b> at <b>X -16</b> · <b>10.6</b> at <b>X 0</b> · <b>10.8</b> at <b>X 16</b> · <b>11.0</b> at <b>X 32</b>."],
        when: "Each hole is 0.2 mm bigger than the last, so one of them will be just right.",
        check: (t) => [10.4, 10.6, 10.8, 11].every((d) => t.prim("cylinder", true).some((b) => t.near(b.node.p.w, d, 0.04))),
      },
      {
        title: "Mark the tight end", tool: "Holes → Box", icon: "holeToggle", show: { tile: "box", hole: true },
        how: ["Add a <b>Box</b> hole: <b>Width 4</b>, <b>Depth 4</b>, <b>Height 10</b>.", "Position: <b>X -42</b>, <b>Y 10</b>, <b>Z (bottom) -2</b>. It notches the corner next to the 10.2 mm hole."],
        when: "Once printed, the holes look alike. The notch tells you which end is hole 1.",
        check: (t) => t.prim("box", true).some((b) => t.near(b.node.p.w, 4, 0.5)),
      },
      {
        title: "Group the plate", tool: "Group", icon: "group", show: { sel: "#bb-group" },
        how: ["Press <b>Ctrl+A</b>, then click <b>Group</b>."],
        when: "Group cuts all six holes out of the plate.",
        check: (t) => groupWith(t, (g) => t.childKinds(g).includes("box") && t.countHoles(g) >= 6),
      },
      {
        title: "The peg", tool: "Cylinder", icon: "cylinder", show: { tile: "cylinder" },
        how: ["Click the solid <b>Cylinder</b> tile (not a hole).", "Size: <b>Width 10</b>, <b>Depth 10</b>, <b>Height 15</b>.", "Position: <b>X 0</b>, <b>Y 30</b>, <b>Z (bottom) 0</b>. Leave it apart from the plate: it's a separate part."],
        when: "The peg is exactly 10 mm, so each hole's size minus 10 is the clearance you are testing.",
        check: (t) => t.prim("cylinder").some((b) => t.near(b.node.p.w, 10, 0.04) && t.near(b.node.p.h, 15, 0.5)),
      },
      {
        title: "Check it in the 3D Print Sim", tool: "3D Print Sim", icon: "printsim", show: { sel: "#bb-printsim" }, anim: "printsim",
        how: ["Click an empty spot so nothing is selected (the sim prints only what is selected, or everything when nothing is).", "Click <b>3D Print Sim</b>. Both parts sit flat with no red: no supports needed. Read the print time, then click <b>Done</b>."],
        when: "Print the gauge with the same printer, filament and settings you'll use for real fits.",
        check: (t) => !!t.psim(),
      },
      {
        title: "After printing: measure", tool: "Tip", icon: "eye", show: { sel: "#bb-printsim" },
        how: ["Push the peg into each hole: <b>too tight</b>, <b>snug</b> or <b>loose</b>?", "Measure each hole three times with calipers. Holes usually print a little small. The snug hole minus 10, divided by 2, is your clearance per side."],
        when: "Use your clearance for lids, plugs and anything that slides together.",
      },
      saveStep(), exportStep(),
    ],
  },
];
