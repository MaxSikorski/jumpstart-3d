// jumpstart-3d: Class Quest's hidden convert frame (src/convertmode.js, the JumpStart original 3.0.8.4) never opens the AI-agent link
// (src/bridge.js). On file:// the frame is not an "embed" frame, so before this guard a remembered "Connect to AI agent: on" (or any
// call to setAgent / JS3D.connect) opened ws://127.0.0.1:8822 from a frame nobody sees, and an agent could drive the frame that
// converts students' designs. Runs src/bridge.js in Node (test/bridgenode.mjs) as a convert frame on file:// inside a parent page.
import { test } from "node:test";
import assert from "node:assert/strict";

let sockets = 0;
globalThis.WebSocket = class { constructor() { sockets++; } close() {} send() {} };
globalThis.window = globalThis;
globalThis.parent = { postMessage() {} };
globalThis.location = { href: "file:///jumpstart-3d.html#js3d-convert", origin: "null", protocol: "file:", search: "", hash: "#js3d-convert" };
globalThis.addEventListener = () => {};

const { bridge } = await import("./bridgenode.mjs");
const { CONVERT } = await import("../src/convertmode.js");

test("the convert frame never connects to an AI agent", () => {
  assert.equal(CONVERT, true);
  localStorage.setItem("jumpstart.agent", "on"); // a remembered "on" (convert mode's private storage; the guard must not depend on it)
  const { api, app } = bridge();
  assert.equal(sockets, 0, "starting the app opens no link");
  app.setAgent(true);
  app.setAgent(null, true);
  assert.equal(sockets, 0, "setAgent opens no link");
  assert.throws(() => api.connect(), /convert frame/);
  assert.throws(() => api.connect("ws://127.0.0.1:9999"), /convert frame/);
  assert.equal(sockets, 0, "JS3D.connect opens no link");
  assert.equal(api.connection().on, false);
});
