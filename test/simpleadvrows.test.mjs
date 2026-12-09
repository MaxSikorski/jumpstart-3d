// jumpstart-3d: the Simple face's Advanced More panel (src/simpleadvanced.js) lists the tools that sit inside ribbon drop-downs;
// a drop-down item without a row there cannot be found or searched in the Simple face (its "Other" section takes top-level
// ribbon buttons only). Session 73: the JumpStart original 3.0.8.5-3.0.8.62's Bender and Scan Studio, read from the source.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ICON } from "../src/icons.js";

const read = (f) => readFileSync(new URL("../src/" + f, import.meta.url), "utf8");
const simple = read("simpleadvanced.js"), advanced = read("advanced.js");
const groups = simple.slice(simple.indexOf("const groups"), simple.indexOf("const back ="));
// rows of the More panel: [id, label, via (the drop-down it sits in), icon, title]
const rows = new Map([...groups.matchAll(/^\s*\["([\w-]+)","([^"]*)",(null|"[\w-]+"),(null|"\w+"),"([^"]*)"\]/gm)].map((m) => [m[1], { label: m[2], via: JSON.parse(m[3]), icon: JSON.parse(m[4]), title: m[5] }]));

test("Bender and Scan Studio have a row in the Simple face's Advanced More panel, in the drop-down they live in", () => {
  for (const [id, via, icon, label] of [
    ["ad-bender", "ad-advmod", "bender", "Bender"],
    ["ad-scan", "ad-more-makers", "scan", "Scan Studio"],
    ["sim-scan", "sim-more-makers", "scan", "Scan Studio"],
    ["ad-marble", "ad-more-makers", "marble", "Marble Run Maker"], // the pattern they follow
    ["sim-marble", "sim-more-makers", "marble", "Marble Run Maker"],
  ]) {
    const row = rows.get(id);
    assert.ok(row, `no More row for ${id}`);
    assert.deepEqual([row.via, row.icon, row.label], [via, icon, label], id);
    assert.ok(ICON[icon], `icon ${icon}`);
    assert.ok(row.title.startsWith(label), `${id}'s title names the tool`);
  }
});

test("the drop-downs and items those rows point at exist in src/advanced.js", () => {
  assert.match(advanced, /id: "ad-advmod",[^\n]*dropdown: \[\s*\{ id: "ad-bender"/, "Bender is the first item of Advanced Modify");
  const more = advanced.slice(advanced.indexOf('id: where + "-more-makers"'));
  assert.match(more.slice(0, 2000), /\{ id: where \+ "-scan", label: "Scan Studio"/, "Scan Studio is in More (ad-more-makers on Design, sim-more-makers on Simulate)");
  assert.match(advanced, /moreMakersItem\("ad"\)/);
  assert.match(advanced, /moreMakersItem\("sim"\)/);
});
