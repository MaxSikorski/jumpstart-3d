// jumpstart-3d: test/tutorial-gaps.json checked without a browser (session 73, the JumpStart original 3.0.8.62 port).
// tutorials.spec.mjs's button-coverage test compares the app's buttons with this list, but it is quarantined, so the list went stale
// unseen: a group named twice (JSON keeps only the last, so the first group's ids were silently not allowed) and ids that a
// tutorial step already points at. These checks need only the tutorial data, so they run in the Node suite.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TUTORIALS } from "../src/tutorial_data.js";
import { MORE } from "../src/tutorial_data_more.js";
import { PRO_TUTORIALS } from "../src/tutorial_pro.js";
import { ARCH_TUTORIALS } from "../src/tutorial_arch.js";
import { CHISEL_TUTORIALS } from "../src/tutorial_chisel.js";
import { LAMP_TUTORIALS } from "../src/tutorial_lamps.js";
import { PROJECT_TUTORIALS } from "../src/tutorial_projects.js";
import { TOOL_TUTORIALS } from "../src/tutorial_tools.js";
import { MARBLE_TUTORIALS } from "../src/tutorial_marble.js";
import { COMMUNITY_TUTORIALS } from "../src/tutorial_data_community.js";

const raw = readFileSync(new URL("./tutorial-gaps.json", import.meta.url), "utf8");
const gaps = JSON.parse(raw).gaps;
const all = [...TUTORIALS, ...MORE, ...PRO_TUTORIALS, ...LAMP_TUTORIALS, ...PROJECT_TUTORIALS, ...ARCH_TUTORIALS, ...CHISEL_TUTORIALS, ...TOOL_TUTORIALS, ...MARBLE_TUTORIALS, ...COMMUNITY_TUTORIALS]; // the same list src/tutorials.js shows

// the ids a tutorial step points at: the same rule as referenced() in tutorials.spec.mjs
function referenced() {
  const ids = new Set();
  for (const t of all) for (const s of t.steps) {
    if (!s.show) continue;
    if (s.show.tile) ids.add((s.show.hole ? "hole-tile:" : "tile:") + s.show.tile);
    if (s.show.sel === "#btn-export") ids.add("export:stl");
    for (const part of (s.show.sel || "").split(",").map((x) => x.trim())) { const m = /^#([\w-]+)$/.exec(part); if (m) ids.add(m[1]); }
    const v = /^#([\w-]+)$/.exec(s.show.via || ""); if (v) ids.add(v[1]);
  }
  return ids;
}

test("tutorial-gaps.json names each group once (a repeated name hides the first group's ids)", () => {
  const names = [...raw.slice(raw.indexOf('"gaps"')).matchAll(/^ {4}"([^"]+)": \[/gm)].map((m) => m[1]);
  assert.deepEqual(names, Object.keys(gaps));
});

test("tutorial-gaps.json lists each button once, sorted within its group", () => {
  const ids = Object.values(gaps).flat();
  assert.equal(new Set(ids).size, ids.length);
  for (const [group, list] of Object.entries(gaps)) assert.deepEqual(list, [...list].sort(), group);
});

test("no button in tutorial-gaps.json is one a tutorial step already points at", () => {
  const used = referenced();
  assert.deepEqual(Object.values(gaps).flat().filter((id) => used.has(id)), []);
});

test("the JumpStart original 3.0.8.22-3.0.8.62's toolbar and menu buttons without a lesson are listed", () => {
  const listed = new Set(Object.values(gaps).flat());
  for (const id of ["bb-bender", "bb-ruler", "bb-scan", "ad-bender", "ad-scan", "sim-scan", "exp-beam"]) assert.ok(listed.has(id), id);
  // the Tutorials panel is not scanned by the coverage test, so its buttons must not be listed (the test would call them gone)
  for (const id of ["tut-academy", "tut-acheck", "ac-send"]) assert.ok(!listed.has(id), id);
});
