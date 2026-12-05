import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { cleanMarbleRun } from "../src/marbleguard.js";
import { defaultRun } from "../src/marbleconfig.js";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("Chisel Retake cancels replay and starts listening for the next capture", async () => {
  const source = read("tools/chisel_puppet.js");
  const mocap = source.slice(source.indexOf("  const MC ="), source.indexOf("  function retarget("));
  assert.ok(read("src/chisel.html").includes(mocap), "the generated helper contains the tested motion capture code");
  const elements = new Map();
  const drawing = new Proxy({}, { get: () => () => {} });
  const querySelector = (key) => {
    if (!elements.has(key)) elements.set(key, { style: {}, getContext: () => drawing, play: async () => {}, pause() {} });
    return elements.get(key);
  };
  const document = {
    createElement: () => ({ querySelector, addEventListener() {}, getContext: () => drawing }),
    body: { append() {} }, head: { append() {} },
  };
  let id = 0;
  const rafs = new Map();
  const kp = Array.from({ length: 17 }, () => ({ x: 0.5, y: 0.5, s: 1 }));
  const { MC, mcUI, mcFinish } = runInNewContext(mocap + "\n({ MC, mcUI, mcFinish })", {
    document, host: { pose: { detect: async () => kp } },
    requestAnimationFrame(fn) { rafs.set(++id, fn); return id; },
    cancelAnimationFrame(key) { rafs.delete(key); },
    performance: { now: () => 0 },
  });
  mcUI();
  Object.assign(MC.video, { readyState: 2, videoWidth: 192, videoHeight: 192 });
  MC.src = "file";
  MC.frames = [0, 1, 2].map((t) => ({ t, kp }));
  querySelector("#mcBar").style.width = "100%";
  mcFinish();
  const replay = MC.raf;
  querySelector("#mcRetake").onclick();
  assert.equal(MC.state, "live");
  assert.equal(querySelector("#mcBar").style.width, "0%");
  assert.equal(rafs.has(replay), false);
  await querySelector("#mcRec").onclick();
  MC.video.currentTime = 1;
  await rafs.get(MC.raf)();
  assert.equal(MC.frames.length, 1);
});

test("the pipe dialog creates a shareable Cross arm at 0.1 mm", () => {
  const source = read("src/pipecoil.js");
  const shapes = source.slice(source.indexOf("const PIPE_SHAPES"), source.indexOf("export function initPipeCoil"));
  const pipe = source.slice(source.indexOf("  function pipeCmd("), source.indexOf("  // ------------------------------------------------------------ Coil"));
  const controls = new Map();
  const elem = (tag, props) => {
    if (props.id) controls.set(props.id, props);
    if (props["data-sec"]) controls.set(props["data-sec"], props);
    return { append() {} };
  };
  const ex = { op: "new", node: { t: "pipe", edgeSegs: [] } };
  let def, node;
  const pipeCmd = runInNewContext(shapes + pipe + "\npipeCmd", {
    el: elem, existing: () => ex, openCmd: (value) => { def = value; def.render = render; },
    app: { numField: (props) => controls.set(props.id, props) },
    row() {}, pickbox() {}, opRow() {}, clearOv() {}, schedulePreview() {}, deleteFeature() {},
    vp: { request() {} }, THREE: { Box3: class { isEmpty() { return true; } } },
    IDENTITY: [], place: (_, _state, value) => { node = value; },
  });
  function render() { def.build(elem("div", {})); }
  pipeCmd({});
  render();
  controls.get("pp-size").onCommit(0.1);
  controls.get("cross").onclick();
  def.apply({});
  assert.equal(controls.get("pp-arm").value, 0.05);
  assert.equal(node.arm, 0.05);
});

test("opening an invalid saved marble run clears it with one undo entry and a toast", () => {
  const source = read("src/marble.js");
  const openBody = source.slice(source.indexOf("  function open()"), source.indexOf("  const bedOf"));
  const original = { marbleRun: { v: 2, pieces: [] } };
  const history = [], toasts = [];
  const store = {
    doc: original,
    update(fn, label) {
      const next = structuredClone(this.doc);
      fn(next);
      history.push({ doc: this.doc, label });
      this.doc = next;
    },
  };
  let shown;
  const open = runInNewContext(openBody + "\nopen", {
    ui: null, cleanRun: cleanMarbleRun, defaultRun, store, app: { toast: (...args) => toasts.push(args) },
    buildUI: (run) => { shown = run; }, relayout() {},
  });
  open();
  assert.equal(Object.hasOwn(store.doc, "marbleRun"), false);
  assert.equal(history.length, 1);
  assert.equal(history[0].doc, original);
  assert.match(history[0].label, /marble run/i);
  assert.deepEqual(shown, defaultRun());
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0][1], "err");
  open();
  assert.equal(history.length, 1);
});
