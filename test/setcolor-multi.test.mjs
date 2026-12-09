// jumpstart-3d: a colour set on a multicolour group (Beginner's ready-made kits, or Multicolor ticked; the JumpStart original 3.0.8.5)
// turns Multicolor off, as Beginner's own colour buttons do (beginner.js paint), so the new colour shows: through the page API and MCP
// set_color (ops.js setBodyProps). Advanced's Properties colour (advanced.js) does the same; that one is a browser test (see the notes).
import { test } from "node:test";
import assert from "node:assert/strict";
import { bridge } from "./bridgenode.mjs";

const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const box = { t: "prim", kind: "box", p: { w: 10, d: 10, h: 10 }, mods: [] };
const addKit = (store, id, multi) => store.update((doc) => {
  doc.bodies.push({ id, name: "Kit " + id, color: "#9fb1c4", m: I4, node: { t: "group", multi, mods: [], children: [{ node: box, m: null, hole: false }, { node: box, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 20, 0, 0, 1], hole: false }] } });
  doc.bodies.push({ id: id + "-box", name: "Box " + id, color: "#9fb1c4", m: I4, node: { ...box } });
}, "Add");
const body = (store, id) => store.doc.bodies.find((b) => b.id === id);

test("set_color on a multicolour group turns Multicolor off, so the colour shows", () => {
  const { api, store } = bridge();
  addKit(store, "k1", true);
  api.setColor("k1", "#ff0000");
  assert.equal(body(store, "k1").color, "#ff0000");
  assert.equal(body(store, "k1").node.multi, false, "Multicolor is off");
});

test("set_color on several bodies: each multicolour group turns Multicolor off, other bodies only change colour", () => {
  const { api, store } = bridge();
  addKit(store, "k2", true); addKit(store, "k3", false);
  api.setColor(["k2", "k3", "k2-box"], "#00ff00");
  assert.equal(body(store, "k2").node.multi, false);
  assert.equal(body(store, "k3").node.multi, false, "was off, stays off");
  assert.equal(body(store, "k2-box").node.multi, undefined, "a plain box gets no multi field");
  for (const id of ["k2", "k3", "k2-box"]) assert.equal(body(store, id).color, "#00ff00");
});

test("other property changes leave Multicolor alone", () => {
  const { api, store } = bridge();
  addKit(store, "k4", true);
  api.rename("k4", "Robot");
  api.setHidden("k4", true);
  assert.equal(body(store, "k4").node.multi, true, "renaming or hiding keeps the part colours");
});
