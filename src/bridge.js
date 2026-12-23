// jumpstart-3d: scripting bridge. Puts the API below on window.JS3D so a script, the browser console or a
// tool server can build and read designs. Nothing here runs until a call is made. BRIDGE.md has the full
// reference with examples; this block is the short form.
//
// Units: lengths in mm, angles in degrees, positions [x, y, z], matrices 16 numbers column-major (a body's `m`;
// its position is m[12..14]). `ids` takes one id or an array. A call that names a missing body throws
// Error("no body <id>"). Every edit is one undo step with a readable label, and leaves the selection alone.
//
//   Reading    version, apiVersion, appVersion, supports(), describe(), kinds(), list(), get(id), params(), doc(), save(), mode(), selection(), internals
//   Generators boxMaker({style, w, d, h, units, across, cols, rows, ...}) -> {id, parts, cell, info}
//              gearSet({type, module, teeth, teeth2, ...}) -> {id, parts, info}
//              hardware({part, size, length, threads, clear, left, at, name}) -> id
//              textures() -> [{key, name, category, size}], texture(id, {texture, faces, size, depth, ...}) -> {body, texture, faces}
//              drawing({ids, views, scale, units, dims}) -> Uint8Array (DXF)
//   Inspecting inspect(ids, {material, density}), measure(a, b), printCheck({ids, printer, angle}), collisions({ids, gap}), section(plane, {ids, points, picture, width}), checkSpec(spec, {body})   (bridgeinspect.js, bridgespec.js)
//   Waiting    ready(timeoutMs=90000)   resolves when every shape has been built (or has an error)
//   Shapes     add(kind, {size, at, hole, color, name}) -> id
//              fastener({type, size, length, clear, left, at, name}) -> id   a bolt, nut, threaded rod or tap cutter
//              gear({kind, module, teeth, width, angle, hand, mate, base, bore, keyway, clear, at, name}) -> id   a spur, helical (angle 5-30, hand right/left, 12-30 teeth), bevel gear or rack
//              namePlate({text, font, size, style, depth, thickness, margin, shape, holes, holeDia, color, textColor, at, name}) -> {plate, textBody, size}   a plate sized to one line of text, raised or cut in
//              codeCad({code, bindings, name, bodyId}) -> id   build one solid from replicad code in a temporary worker; a STEP body that keeps its code (bodyId: update that body)
//              knurl({diameter, length, grooves, depth, bore, boreSize, at, name}) -> id   a knurled knob: a cylinder with straight V grooves and an optional round, hex or D bore
//              spring({wire, outside, freeLength, turns, hand, ends, color, at, name}) -> id   a compression spring of round wire, open ends or ends cut flat
//              holePattern({body, face, layout, hole}) -> {id, holes, dropped, sketch?}   round, square, hex or slot holes in a grid or circle on a flat face
//              remove(ids) (alias delete) -> count, duplicate(ids, offset) -> new ids
//              move(ids, [dx,dy,dz]), moveTo(id, [x,y,z]), rotate(ids, axis, degrees, {about})
//              resize(id, {w,d,h,...}) plain shapes only, scale(ids, k, {about}) any shape
//              setHole(ids, bool), setColor(ids, "#rrggbb"), rename(id, name), setHidden(ids, bool)
//              group(ids, {name, op}) -> id (Promise<id> for full-detail inputs), ungroup(id) -> new ids
//   Parameters setParam(name, expr, {unit}) -> value, removeParam(name) -> count, bind(id, key, expr|null)
//   History    undo(), redo() -> label or null
//   View       select(ids), fit(), setMode("beginner"|"advanced"|"arch"), screenshot({fit, width}), screenshotDataURL({fit, width})
//   Advanced   sketch(...), extrude(...), revolve(...), fillet(id, edges, r), chamfer(id, edges, d), shell(id, {th, open, dir}), hole(id, {...}), pattern(id, {...}), faces(id, sel), edges(id, sel)
//   Files      export("stl"|"obj"|"3mf"|"glb"|"step"|"json", {ids}) -> Uint8Array, load(json, {keepId}), newDesign(mode)
//   Scripts    run(text) -> the value the script returns
//   Agent      connect(url), disconnect(), connection(), invoke(call, args): the link to a tool server (mcp/), off unless asked
const checkDesign = (id) => { if (store.doc.id !== id) throw new Error("the design changed while this call was waiting, so nothing was changed. Run the call again on the design you want."); };
import { API_VERSION, API_COMPAT, CALLS, describe } from "./apicontract.js";
import * as THREE from "three";
import { show } from "./teach.js";
import { withKernelHint, kernelHint } from "./kernelhints.js";
import { initBridgeGen } from "./bridgegen.js"; // jumpstart-3d: generator calls
import { specCalls } from "./bridgespec.js"; // jumpstart-3d: part spec checks
import { inspectCalls } from "./bridgeinspect.js"; // 9.2 inspect calls
import { VERSION } from "./version.js";
import { store, findBody, nextSeq, primName, resolveNode } from "./store.js";
import { makePrimBody, PRIM_DEFAULTS, groupBodiesChecked, ungroupBody, deleteBodies, duplicateBodies, transformBodies, setBodyProps, M4, arr } from "./ops.js";
import { fullMeshAssets } from "./fullmesh.js";
import { paramNameOk, removeParam, setExpr, evalExpr, exprScope, applyParams } from "./params.js";
import { historyCalls } from "./bridgehistory.js";
import { cloneDoc, uid } from "./util.js"; // jumpstart-3d: checkpoint snapshots
import { initBridgeCad } from "./bridgecad.js"; // jumpstart-3d: advanced CAD calls
import { embedActive } from "./embedmode.js";
import { startEmbed } from "./embed.js";
import { CONVERT } from "./convertmode.js"; // jumpstart-3d: no AI agent link in convert mode

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const MIN_SIZE_KEYS = new Set(["w", "d", "h", "size"]); // 0.01 mm is the smallest the app allows; other numbers (corner radius...) may be 0
const INTEGER_KEYS = new Set(["sides", "points"]);
const COLOR = /^#[0-9a-f]{6}$/i;
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const AGENT_KEY = "jumpstart.agent", AGENT_URL = "ws://127.0.0.1:8822", AGENT_RETRY_MS = 3000, AGENT_HINT_MS = 5000;
const base64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };

export function initBridge(app) {
  const need = (id) => {
    const b = typeof id === "string" && findBody(store.doc, id);
    if (!b) throw new Error(`no body ${show(id)} in this design. Call JS3D.list() to see the body ids.`);
    return b;
  };
  const idList = (ids, allowEmpty) => {
    const list = [...new Set(Array.isArray(ids) ? ids : [ids])];
    if (!list.length && !allowEmpty) throw new Error(`no body ids given, got ids ${show(ids)}. Call JS3D.list() to see the body ids.`);
    list.forEach(need);
    return list;
  };
  const vec3 = (v, what) => {
    if (!Array.isArray(v) || v.length !== 3 || !v.every((x) => typeof x === "number" && isFinite(x))) throw new Error(`${what} must be [x, y, z] in mm, got ${show(v)}. Use three finite numbers.`);
    return v;
  };
  // every call that changes the design starts here. Chisel and CosForge keep their own copy (the shapes, the costume) and write it back into whatever
  // design is open when you leave, so nothing may be edited or loaded under them.
  const edit = () => {
    if (app.mode === "chisel") throw new Error('leave Chisel mode first: edits do not work while it is open. Call JS3D.setMode("beginner"), then try again.');
    if (app.cosforge && app.cosforge.isOpen) throw new Error("close CosForge first: edits do not work while it is open. Close it and retry."); // jumpstart-3d: CosForge
    if (app.carve && app.carve.active) throw new Error("close Chip Carving first: edits do not work while it is open. Close it and retry."); // jumpstart-3d: Chip Carving (same reason as CosForge)
    if (app.command) app.command.cancel();
  };
  const bool = (v, what) => {
    if (typeof v !== "boolean") throw new Error(`${what} must be true or false, got ${show(v)}. Try true.`);
    return v;
  };
  const isPlain = (b) => b.node.t === "prim" && !(b.node.mods && b.node.mods.length);
  // the design as data. The scene writes a cache, _key, onto each body in the live document; it is not part of the design.
  const snapshot = ({ shareAssets = false } = {}) => {
    const d = shareAssets ? cloneDoc(store.doc) : structuredClone(store.doc); // jumpstart-3d: only internal checkpoints share entries
    d.bodies.forEach((b) => delete b._key);
    return d;
  };
  const translation = (v) => new THREE.Matrix4().makeTranslation(...v);

  // size values for a shape kind, checked. base: the sizes the shape has now (a torus keeps its depth equal to its width)
  function sizePatch(kind, size, base = PRIM_DEFAULTS[kind]) {
    if (size === undefined) return {};
    if (Array.isArray(size)) {
      if (size.length !== 3 || !("w" in base)) throw new Error(`${kind} size must be {${Object.keys(base).join(", ")}}, got ${show(size)}. Call JS3D.kinds() to see defaults.`);
      size = { w: size[0], d: size[1], h: size[2] };
    }
    if (typeof size !== "object" || size === null) throw new Error(`size must be {w, d, h} or [w, d, h], got ${show(size)}. Call JS3D.kinds() to see size keys.`);
    const p = {};
    for (const [k, v] of Object.entries(size)) {
      if (!(k in base)) throw new Error(`${kind} has no size ${show(k)}, got ${show(v)}; it has: ${Object.keys(base).join(", ")}. Call JS3D.kinds() to see defaults.`);
      if (typeof base[k] === "string") {
        if (typeof v !== "string" || !v) throw new Error(`${k} must be a non-empty string, got ${show(v)}. Try "text".`);
      } else if (INTEGER_KEYS.has(k)) {
        if (!Number.isInteger(v) || v < 3) throw new Error(`${k} must be a whole number of at least 3, got ${show(v)}. Try 3.`);
      } else {
        const min = MIN_SIZE_KEYS.has(k) ? 0.01 : 0;
        if (typeof v !== "number" || !isFinite(v) || v < min) throw new Error(`${k} must be a number of at least ${min}, got ${show(v)}. Try ${min || 1}.`);
      }
      p[k] = v;
    }
    if (kind === "torus" && Object.keys(p).length) p.d = p.w ?? base.w;
    return p;
  }

  // ------------------------------------------------------------- reading
  // a body's world box and volume, only while its shape is built and current (a view keeps its old mesh while a rebuild runs)
  function built(id) {
    const v = app.scene.views.get(id);
    return v && v.data && !v.pending && !app.scene.errors.has(id) ? v : null;
  }
  function entry(b) {
    const v = built(b.id), box = v ? app.scene.bodyTightBox(b.id) : null;
    const n = b.node;
    const e = {
      id: b.id, name: b.name, kind: n.t === "prim" ? n.kind : n.t, hole: !!b.hole, hidden: !!b.hidden, locked: !!b.locked, color: b.color,
      position: [b.m[12], b.m[13], b.m[14]],
      bbox: box ? { min: box.min.toArray().map(r4), max: box.max.toArray().map(r4) } : null,
      volume: v && v.data.volume != null ? Math.round(v.data.volume * 1e3) / 1e3 : null,
      error: withKernelHint(app.scene.errors.get(b.id)) || null,
    };
    if (n.t === "group") e.children = (n.children || []).length;
    return e;
  }
  // where to turn or scale when no point is given: the middle of the bodies' world box. A body that is not built has no box,
  // and guessing would make the result depend on timing.
  function centreOf(ids) {
    const boxes = ids.map((id) => {
      if (!built(id)) throw new Error(`${show(need(id).name)} is still being built or has a build error. Wait with await JS3D.ready() and check JS3D.list(), or pass opts.about.`);
      return app.scene.bodyTightBox(id);
    });
    return boxes.reduce((a, b) => a.union(b)).getCenter(new THREE.Vector3()).toArray();
  }

  // ------------------------------------------------------------- waiting
  // the visible shapes still being built, as a list of names; null when everything is done (the logic of test/helpers.mjs waitIdle)
  function waiting() {
    const k = app.kernel, s = app.scene, names = [];
    for (const b of store.view.bodies) {
      if (s.errors.has(b.id) && !b._key) continue; // its definition could not be read, so it is never sent to the kernel
      const v = s.views.get(b.id);
      if (!v || v.pending || (!b.hidden && !v.data && !s.errors.has(b.id))) names.push(b.name);
    }
    const building = k.building ? k.building() : k.inflight; // jumpstart-3d: any engine (3.0.8.90 runs several); a stand-in kernel in a test may have only inflight
    return !k.ready || building || k.queue.size || s.holdBusy > 0 || names.length ? names : null; // jumpstart-3d: holdBusy = Combine/Group still staging
  }
  async function ready(timeoutMs = 90000) {
    const t0 = Date.now();
    for (;;) {
      const w = waiting();
      if (!w) return;
      if (Date.now() - t0 > timeoutMs) throw new Error(`JS3D.ready timed out after ${timeoutMs} ms; still building: ${w.length ? w.slice(0, 10).map(show).join(", ") + (w.length > 10 ? `, and ${w.length - 10} more` : "") : "(the geometry engine is busy)"}. Wait longer or check JS3D.list() for build errors.`);
      await sleep(50);
    }
  }

  // ------------------------------------------------------------- history
  function history(dir) {
    edit();
    if (app.simLock) throw new Error("undo is off in the 3D Print Sim. Close the 3D Print Sim and retry.");
    return store[dir]();
  }

  // ------------------------------------------------------------- the pieces of export and screenshot
  async function screenshotDataURL(opts = {}) {
    if (opts.width !== undefined && !(typeof opts.width === "number" && opts.width >= 1 && opts.width <= 8192)) throw new Error(`width must be a number of pixels between 1 and 8192, got ${show(opts.width)}. Try 800.`);
    await ready();
    if (opts.fit) {
      const box = app.mode === "arch" ? app.arch.box() : app.scene.allBox(); // Architect hides the bodies: frame the building
      app.vp.fit(box.isEmpty() ? null : box);
      for (let i = 0; app.vp.anim && i < 60; i++) await sleep(50);
      if (app.vp.anim) app.vp.stepAnim(app.vp.anim.t0 + app.vp.anim.ms); // a hidden tab runs no animation frames: jump to the end
    }
    // the canvas does not keep its picture: draw and read in the same task
    app.vp.render();
    const src = app.vp.canvas;
    let url;
    if (opts.width !== undefined && src.width > 0) {
      // a smaller picture: the same frame drawn onto a 2D canvas, the aspect kept
      const w = Math.round(opts.width), c = document.createElement("canvas");
      c.width = w;
      c.height = Math.max(1, Math.round((src.height * w) / src.width));
      const g = c.getContext("2d");
      g.imageSmoothingQuality = "high";
      g.drawImage(src, 0, 0, c.width, c.height);
      url = c.toDataURL("image/png");
    } else url = src.toDataURL("image/png");
    if (url.length < 100) throw new Error("the 3D view has no size to draw. Open the tab and retry.");
    return url;
  }
  const FILES = { stl: "stlBytes", obj: "objBytes", "3mf": "threeMFBytes", glb: "glbBytes", step: "stepBytes" };

  const api = {
    version: API_COMPAT,
    apiVersion: API_VERSION,
    appVersion: VERSION,
    internals: { app, store },

    kinds: () => Object.entries(PRIM_DEFAULTS).map(([kind, defaults]) => ({ kind, defaults: { ...defaults } })),
    list: () => store.doc.bodies.map(entry),
    get(id) { const b = need(id); return { ...entry(b), node: structuredClone(b.node), m: b.m.slice() }; },
    doc: () => snapshot(), // jumpstart-3d: callers receive an independent document
    save: () => ({ app: "jumpstart-3d", version: 1, doc: snapshot() }),
    ready,
    supports: (name) => typeof name === "string" && Object.hasOwn(api, name) && typeof api[name] === "function" && CALLS.some((call) => call.name === name),
    describe: () => describe(VERSION),

    // ----------------------------------------------------------- shapes
    add(kind, opts = {}) {
      edit();
      if (!PRIM_DEFAULTS[kind]) throw new Error(`unknown kind ${show(kind)}; valid kinds: ${Object.keys(PRIM_DEFAULTS).join(", ")}. Call JS3D.kinds() for their sizes.`);
      const p = sizePatch(kind, opts.size);
      const at = vec3(opts.at ?? [0, 0, 0], "at");
      if (opts.color !== undefined && !COLOR.test(opts.color)) throw new Error(`color must look like "#rrggbb", got ${show(opts.color)}. Try "#ff0000".`);
      let id;
      store.update((doc) => {
        const b = makePrimBody(doc, kind, arr(translation(at)), { p, hole: !!opts.hole, color: opts.color });
        if (opts.name) b.name = String(opts.name);
        doc.bodies.push(b);
        id = b.id;
      }, "Add " + primName(kind).toLowerCase());
      return id;
    },
    fastener(opts = {}) { edit(); return app.advanced.addFastener(opts); }, // jumpstart-3d: fasteners
    async holePattern(opts) { const design = store.doc.id; edit(); need((opts ?? {}).body); await ready(); checkDesign(design); return app.advanced.addHolePattern(opts); }, // jumpstart-3d: hole pattern
    gear(opts = {}) { edit(); return app.advanced.addGear(opts); }, // jumpstart-3d: gears
    namePlate(opts = {}) { edit(); return app.advanced.addNamePlate(opts); }, // jumpstart-3d: name plates
    async codeCad(opts = {}) { const design = store.doc.id; edit(); const id = await app.codeCad.build(opts); checkDesign(design); await ready(); checkDesign(design); return id; }, // jumpstart-3d: Code CAD
    knurl(opts = {}) { edit(); return app.advanced.addKnurl(opts); }, // jumpstart-3d: knurl
    spring(opts = {}) { edit(); return app.advanced.addSpring(opts); }, // jumpstart-3d: spring
    remove(ids) {
      edit();
      ids = idList(ids);
      deleteBodies(ids, "Delete");
      return ids.length;
    },
    duplicate(ids, offset = [0, 0, 0]) {
      edit();
      return duplicateBodies(idList(ids), vec3(offset, "offset"));
    },
    move(ids, delta) {
      edit();
      transformBodies(idList(ids), translation(vec3(delta, "delta")), "Move");
    },
    moveTo(id, pos) {
      edit();
      need(id);
      const [x, y, z] = vec3(pos, "pos");
      store.update((doc) => { const m = findBody(doc, id).m.slice(); m[12] = x; m[13] = y; m[14] = z; findBody(doc, id).m = m; }, "Move");
    },
    rotate(ids, axis, degrees, opts = {}) {
      edit();
      ids = idList(ids);
      const a = new THREE.Vector3(...(typeof axis === "string" ? (Object.hasOwn(AXES, axis.toLowerCase()) ? AXES[axis.toLowerCase()] : [0, 0, 0]) : Array.isArray(axis) ? vec3(axis, "axis") : [0, 0, 0]));
      if (!a.lengthSq()) throw new Error(`axis must be "x", "y", "z" or a nonzero [x, y, z], got ${show(axis)}. Example: JS3D.rotate(id, "z", 45).`);
      if (typeof degrees !== "number" || !isFinite(degrees)) throw new Error(`degrees must be a number, got ${show(degrees)}. Example: JS3D.rotate(id, "z", 45).`);
      const c = vec3(opts.about ?? centreOf(ids), "opts.about");
      const R = translation(c).multiply(new THREE.Matrix4().makeRotationAxis(a.normalize(), (degrees * Math.PI) / 180)).multiply(translation(c.map((x) => -x)));
      transformBodies(ids, R, "Rotate");
    },
    resize(id, size) {
      edit();
      const b = need(id);
      if (!isPlain(b)) throw new Error(`resize works on plain shapes; id ${show(id)} has features or is a group. Use JS3D.scale(id, 2).`);
      const p = sizePatch(b.node.kind, size, b.node.p);
      store.update((doc) => {
        const n = findBody(doc, id).node;
        Object.assign(n.p, p);
        for (const k of Object.keys(p)) setExpr(n, k, null); // a typed size stops following its parameter
      }, "Resize");
    },
    // k: one number, or [kx, ky, kz] along the body's own axes. The shape gets a Scale feature (x' = k*x + o in its own frame,
    // o chosen so the `about` point stays where it is), the way the Beginner size boxes do it.
    scale(ids, k, opts = {}) {
      edit();
      ids = idList(ids);
      const kk = typeof k === "number" ? [k, k, k] : k;
      if (!Array.isArray(kk) || kk.length !== 3 || !kk.every((x) => typeof x === "number" && isFinite(x) && x > 0)) throw new Error(`k must be a positive number or [kx, ky, kz], got ${show(k)}. Try 2.`);
      const about = new THREE.Vector3(...vec3(opts.about ?? centreOf(ids), "opts.about"));
      store.update((doc) => {
        for (const id of ids) {
          const b = findBody(doc, id);
          const a = about.clone().applyMatrix4(M4(b.m).invert()); // the point in the body's own frame
          const o = a.toArray().map((x, i) => x * (1 - kk[i]));
          const mods = (b.node.mods = b.node.mods || []);
          const last = mods[mods.length - 1];
          if (last && last.t === "scale") {
            last.k = last.k.map((v, i) => +(v * kk[i]).toPrecision(10));
            last.o = last.o.map((v, i) => +(v * kk[i] + o[i]).toPrecision(10));
            if (last.k.every((v) => Math.abs(v - 1) < 1e-9) && last.o.every((v) => Math.abs(v) < 1e-6)) mods.pop();
          } else mods.push({ id: uid("f"), seq: nextSeq(doc), t: "scale", k: kk.map((v) => +v.toPrecision(10)), o: o.map((v) => +v.toPrecision(10)) });
        }
      }, "Scale");
    },
    setHole(ids, hole) {
      edit();
      setBodyProps(idList(ids), { hole: bool(hole, "hole") }, hole ? "Make hole" : "Make solid");
    },
    setColor(ids, color) {
      edit();
      if (!COLOR.test(color)) throw new Error(`color must look like "#rrggbb", got ${show(color)}. Try "#ff0000".`);
      setBodyProps(idList(ids), { color }, "Color");
    },
    rename(id, name) {
      edit();
      need(id);
      if (typeof name !== "string" || !name.trim()) throw new Error(`name must be a non-empty string, got ${show(name)}. Try "Part".`);
      setBodyProps([id], { name: name.trim() }, "Rename");
    },
    setHidden(ids, hidden) {
      edit();
      setBodyProps(idList(ids), { hidden: bool(hidden, "hidden") }, hidden ? "Hide" : "Show");
    },
    group(ids, opts = {}) {
      edit();
      ids = idList(ids);
      if (ids.length < 2) throw new Error(`group needs at least two bodies, got ids ${show(ids)}. Call JS3D.list() to see the body ids.`);
      if (opts.op !== undefined && opts.op !== "intersect" && opts.op !== "cut") throw new Error(`op must be "intersect" or "cut" (leave it out to join), got ${show(opts.op)}. Remove op to join.`);
      const groupOpts = { name: opts.name, op: opts.op, target: opts.op === "cut" ? ids[0] : undefined };
      const id = groupBodiesChecked(app, ids, groupOpts);
      if (!id) throw new Error(`could not group those bodies: fewer than two ids in ${show(ids)} were found in the design. Call JS3D.list() and retry with two existing ids.`);
      return id;
    },
    ungroup(id) {
      edit();
      const b = need(id);
      if (b.node.t !== "group") throw new Error(`body ${show(id)} is not a group. Call JS3D.list() to see body kinds.`);
      // ungroupBody would drop features other than a resize without a word
      const mods = b.node.mods || [];
      if (mods.length && !(mods.length === 1 && mods[0].t === "scale")) throw new Error("this group has features (fillets, holes...) and cannot be ungrouped. Remove all its features with JS3D.undo() or delete them in the Advanced tree first.");
      const out = ungroupBody(id);
      if (!out.length) throw new Error("this group was stretched at an angle, so it cannot be split back into shapes. Delete the Scale feature in the Advanced tree, or use JS3D.undo() if the scale is in this session’s history.");
      return out;
    },

    // ----------------------------------------------------------- parameters
    params: () => store.doc.params.map((p) => ({ name: p.name, expr: p.expr, value: isFinite(p.value) ? p.value : null, unit: p.unit || "mm" })),
    setParam(name, expr, opts = {}) {
      edit();
      if (typeof name !== "string") throw new Error(`name must be a string, got ${show(name)}. Try "width".`);
      expr = String(expr).trim();
      if (!expr) throw new Error(`expression is empty, got expr ${show(expr)}. Try "10".`);
      if (opts.unit !== undefined && opts.unit !== "in" && opts.unit !== "mm") throw new Error(`unit must be "mm" or "in", got ${show(opts.unit)}. Try "mm".`);
      const old = store.doc.params.find((p) => p.name.toLowerCase() === name.toLowerCase());
      if (!old) { const why = paramNameOk(name, store.doc.params); if (why) throw new Error(`${why.replace(`"${name}"`, show(name))} Got name ${show(name)}. Try "width".`); }
      let value, bad = false;
      store.update((doc) => {
        let p = old && doc.params.find((q) => q.id === old.id);
        if (!p) doc.params.push((p = { id: uid("q"), name, expr, value: NaN }));
        p.expr = expr;
        if (opts.unit === "in") p.unit = "in"; else delete p.unit; // like the sidebar, every edit sets the unit afresh
        applyParams(doc);
        if (!isFinite(p.value)) { bad = true; return false; } // leaves the design and the history untouched
        value = p.value;
      }, old ? "Edit parameter" : "Add parameter");
      if (bad) throw new Error(`expression did not evaluate, got expr ${show(expr)}. Call JS3D.params() to check parameter names.`);
      return value;
    },
    removeParam(name) {
      edit();
      const p = store.doc.params.find((q) => typeof name === "string" && q.name.toLowerCase() === name.toLowerCase());
      if (!p) throw new Error(`no parameter ${show(name)}. Call JS3D.params() to see parameter names.`);
      let n = 0;
      store.update((doc) => { n = removeParam(doc, p.id); }, "Delete parameter");
      return n;
    },
    // tie a plain shape's size (key "w", "d", "h"...) to an expression, or free it with null. Returns the size now.
    bind(id, key, expr) {
      edit();
      const b = need(id);
      if (!isPlain(b)) throw new Error(`bind works on plain shapes; id ${show(id)} has features or is a group. Pick a plain shape from JS3D.list().`);
      if (typeof b.node.p[key] !== "number") throw new Error(`${b.node.kind} has no size ${show(key)}. Call JS3D.kinds() to see size keys.`);
      if (expr !== null) {
        expr = String(expr);
        if (!(evalExpr(expr, exprScope(store.doc)) >= 0.01)) throw new Error(`${show(expr)} did not evaluate to a usable size; expr must be at least 0.01 mm. Try "10".`);
      }
      store.update((doc) => {
        const n = findBody(doc, id).node;
        setExpr(n, key, expr);
        if (n.exprUnits) { delete n.exprUnits[key]; if (!Object.keys(n.exprUnits).length) delete n.exprUnits; } // the script's numbers are mm whatever unit the page shows
      }, expr === null ? "Free size" : "Bind size");
      return findBody(store.doc, id).node.p[key];
    },

    // ----------------------------------------------------------- history, selection, view
    undo: () => history("undo"),
    redo: () => history("redo"),
    select: (ids) => app.select(idList(ids ?? [], true)),
    selection: () => app.sel.slice(),
    fit: () => app.fit(),
    mode: () => app.mode,
    setMode(mode) {
      if (mode !== "beginner" && mode !== "advanced" && mode !== "arch") throw new Error(`mode must be "beginner", "advanced" or "arch" (Architect), got ${show(mode)}. Try "beginner".`);
      if (app.mode === mode) return;
      app.setMode(mode);
      if (store.doc.mode !== mode) { store.doc.mode = mode; app.projects.changed(); }
    },
    screenshotDataURL,
    async screenshot(opts = {}) {
      const bin = atob((await screenshotDataURL(opts)).split(",")[1]);
      return Uint8Array.from(bin, (c) => c.charCodeAt(0));
    },

    // ----------------------------------------------------------- files
    async export(kind, opts = {}) {
      if (kind === "json") return new TextEncoder().encode(JSON.stringify(api.save(), null, 1));
      if (!FILES[kind]) throw new Error(`kind must be "stl", "obj", "3mf", "glb", "step" or "json", got ${show(kind)}. Try "stl".`);
      await ready();
      // like the Export menu with nothing selected: every shown solid (named bodies too: holes and hidden ones are left out)
      const bodies = (opts.ids ? idList(opts.ids).map(need) : store.doc.bodies).filter((b) => !b.hole && !b.hidden);
      if (kind === "step" && bodies.some(b => fullMeshAssets(resolveNode(b.node, store.doc)).size)) {
        throw new Error("STEP export cannot include bodies containing full-detail meshes. Create CAD copies or pass only CAD body ids in opts.ids.");
      }
      const failed = bodies.find((b) => app.scene.errors.has(b.id));
      if (failed) throw new Error(`${show(failed.name)} has a build error (${show(app.scene.errors.get(failed.id))}). ${kernelHint(app.scene.errors.get(failed.id))} Check JS3D.list() for it, then fix it or leave it out with opts.ids and export again.`);
      const items = bodies.length && (kind === "stl" || kind === "3mf") ? await app.projects.exportItems(bodies) : bodies;
      const bytes = bodies.length ? await app.projects[FILES[kind]](items) : null;
      if (!bytes) throw new Error("nothing to export: holes and hidden shapes are left out. Show a solid body and retry.");
      // jumpstart-3d: STEP is built again from the recipes, so a body can fail there although the view has its mesh: never a file that silently lacks it
      if (bytes.failed?.length) throw new Error(`${bodies.filter((b) => bytes.failed.includes(b.id)).map((b) => show(b.name)).join(", ")} could not be built for the STEP file. Change it, or leave it out with opts.ids, and export again.`);
      return bytes;
    },
    async load(json, opts = {}) {
      edit();
      let j = json;
      if (typeof j === "string") { try { j = JSON.parse(j); } catch (e) { j = null; } }
      const doc = j && (j.doc || j);
      if (!doc || !Array.isArray(doc.bodies) || !Array.isArray(doc.sketches)) throw new Error(`not a JumpStart 3D project: json ${show(json)} needs bodies and sketches arrays. Use a project from JS3D.save().`);
      // a body without these would break the 3D view for good, so refuse before touching anything
      const bad = doc.bodies.findIndex((b) => !b || typeof b.id !== "string" || !b.node || typeof b.node.t !== "string" || !Array.isArray(b.m) || b.m.length !== 16 || !b.m.every((x) => typeof x === "number" && isFinite(x)));
      if (bad >= 0) throw new Error(`not a JumpStart 3D project: body ${bad} needs an id, a node and a matrix m of 16 numbers, got ${show(doc.bodies[bad])}. Use a project from JS3D.save().`);
      const d = structuredClone(doc);
      if (!opts.keepId) d.id = uid("d");
      // the same steps as opening a project file
      app.select([]);
      if (app.command) app.command.cancel();
      app.exitSketch();
      store.load(d);
      app.projects.saveNow();
      const box = app.scene.allBox(); app.vp.setView("home", box.isEmpty() ? null : box); // jumpstart-3d: frame shapes already built
      return ready();
    },
    newDesign(mode = "beginner") {
      edit();
      if (mode !== "beginner" && mode !== "advanced") throw new Error(`mode must be "beginner" or "advanced", got ${show(mode)}. Try "beginner".`);
      app.projects.newDesign(mode);
      return ready();
    },

    // ----------------------------------------------------------- scripts
    // Two shapes of script are accepted. A plain script (like tools/bridge-demo.js, whose last statement is an
    // async IIFE) is run with eval so the value of its last statement comes back and its promise is awaited.
    // A script with top-level await or a trailing return does not parse as a plain script; it is run as the body
    // of an async function instead. The eval lives in a string so the bundler never sees a direct eval.
    async run(text) {
      if (typeof text !== "string") throw new Error(`run needs the script as text, got ${show(text)}. Try "return JS3D.list()".`);
      let began = false;
      const asScript = new AsyncFunction("JS3D", "app", "__src", "__began", "return eval('__began();\\n' + __src)");
      try {
        return await asScript(api, app, text, () => { began = true; });
      } catch (e) {
        if (began || !(e instanceof SyntaxError)) throw e; // the script itself failed
      }
      return await new AsyncFunction("JS3D", "app", text)(api, app);
    },

    // ----------------------------------------------------------- the link to a tool server
    // The one way a call arrives from outside: the tool server's WebSocket client and its headless page both use
    // this, so they cannot drift apart. A Uint8Array result becomes {"$bytes": base64}, because JSON has no bytes.
    async invoke(call, args = []) {
      if (call === "invoke" || !Object.hasOwn(api, call) || typeof api[call] !== "function") throw new Error(`unknown call ${show(call)}. Use JS3D.supports(name) to check a call or JS3D.describe() to list calls; invoke cannot call itself.`);
      if (!Array.isArray(args)) throw new Error(`args must be an array, got ${show(args)}. Pass an array such as [].`);
      const r = await api[call](...args);
      return r instanceof Uint8Array ? { $bytes: base64(r) } : r;
    },
    connect(url = AGENT_URL) {
      if (CONVERT) throw new Error("The AI agent link is off in Class Quest's hidden convert frame."); // jumpstart-3d: an agent must never drive the frame that converts students' files
      let ok = false;
      try { ok = /^wss?:$/.test(new URL(url).protocol); } catch (e) {}
      if (!ok) throw new Error(`url must be a ws:// or wss:// address, got ${show(url)}. Try "ws://127.0.0.1:8822".`);
      link.on = true;
      link.url = url;
      link.warned = false;
      openLink();
    },
    disconnect() {
      link.on = false;
      link.state = "off";
      closeLink();
      linkChanged();
    },
    connection: () => ({ on: link.on, url: link.url, state: link.state }),
  };
  Object.assign(api, historyCalls({ store, snapshot, edit, app }));
  api.delete = api.remove;
  Object.assign(api, initBridgeCad(app, { edit, need, ready })); // jumpstart-3d: advanced CAD calls

  // jumpstart-3d: agent link. connect() opens a WebSocket to a tool server (mcp/server.mjs) on this computer and answers
  // its calls one at a time; it retries every few seconds while on. The "Connect to AI agent" menu row is the user's switch,
  // remembered in this browser; with it off (the default) no connection is ever made and no socket exists.
  const link = { on: false, url: AGENT_URL, state: "off", warned: false };
  let sock = null, retry = 0, queue = Promise.resolve(), waitHint = 0;
  function closeLink() {
    clearTimeout(retry);
    const s = sock;
    sock = null; // so its onclose does nothing
    if (s) s.close();
  }
  function linkChanged() {
    const b = document.querySelector("#menu-theme button[data-agent]");
    if (!b) return;
    b.setAttribute("aria-checked", link.on);
    b.querySelector("small").textContent = link.on ? "· " + link.state : "";
    // Chrome's local-network question is easy to miss: after 5 s of "waiting" the note's sentence about it lights up.
    // Retries set "waiting" again every few seconds; the 5 s count from the first one.
    const hint = document.getElementById("agent-lna");
    if (link.on && link.state === "waiting") {
      if (!waitHint) waitHint = setTimeout(() => { if (link.on && link.state === "waiting") hint?.classList.add("hot"); }, AGENT_HINT_MS);
    } else {
      clearTimeout(waitHint);
      waitHint = 0;
      hint?.classList.remove("hot");
    }
  }
  function openLink() {
    closeLink();
    link.state = "waiting";
    linkChanged();
    let s;
    try { s = new WebSocket(link.url); } catch (e) { // Safari refuses ws:// from an https page: say so once, keep trying
      if (!link.warned) { link.warned = true; app.toast("This browser will not let the page reach the AI agent: " + ((e && e.message) || e), "err"); }
      retry = setTimeout(openLink, AGENT_RETRY_MS);
      return;
    }
    sock = s;
    s.onopen = () => {
      link.state = "connected";
      linkChanged();
      s.send(JSON.stringify({ hello: "jumpstart-3d", version: api.version, apiVersion: api.apiVersion, app: VERSION, url: location.href.split("#")[0] })); // jumpstart-3d: share link. a design link's fragment is never sent; the person has not decided about it yet
      setTimeout(() => { if (sock === s) app.toast("Connected to an AI agent."); }, 500); // the server may refuse right away (another tab has the link)
    };
    s.onmessage = (ev) => { queue = queue.then(() => answer(s, ev.data)); };
    s.onclose = (ev) => {
      if (sock !== s) return;
      sock = null;
      if (ev.code === 4001) { // another tab already has the link: stop trying (the setting stays on, so a reload connects later)
        link.on = false;
        link.state = "off";
        linkChanged();
        app.toast("Another tab already has the AI agent link.");
        return;
      }
      const lost = link.state === "connected";
      link.state = "waiting";
      linkChanged();
      if (lost) app.toast("Lost the connection to the AI agent. Trying again every few seconds.", "err");
      retry = setTimeout(openLink, AGENT_RETRY_MS);
    };
  }
  async function answer(s, data) {
    if (s !== sock) return; // asked on a link that has closed since
    let msg, reply;
    try { msg = JSON.parse(data); } catch (e) { return; }
    if (!msg || msg.id === undefined) return;
    try { reply = JSON.stringify({ id: msg.id, result: await api.invoke(msg.call, msg.args) }); }
    catch (e) { reply = JSON.stringify({ id: msg.id, error: (e && e.message) || String(e) }); }
    if (s.readyState === WebSocket.OPEN) s.send(reply);
  }
  // the setting: on = true/false, or null to read the remembered one. quiet: apply without saving or telling.
  app.setAgent = function (on, quiet) {
    if (embedActive()) { app.toast("Open the full app to connect an AI agent."); return; }
    if (CONVERT) return; // jumpstart-3d: Class Quest's hidden convert frame never connects (nobody sees it; a remembered "on" must not wake it)
    if (on == null) { try { on = localStorage.getItem(AGENT_KEY) === "on"; } catch (e) { on = false; } }
    if (on) api.connect(); else if (link.on) api.disconnect();
    if (quiet) return;
    try { localStorage.setItem(AGENT_KEY, on ? "on" : "off"); } catch (e) {}
    app.toast(on ? "Connect to AI agent: on. Looking for a program on this computer; if the browser asks about local network access, allow it." : "Connect to AI agent: off.");
  };
  const row = document.querySelector("#menu-theme button[data-agent]");
  if (row) row.addEventListener("click", () => { if (!embedActive()) app.setAgent(!link.on); });
  if (location.protocol === "file:") document.getElementById("agent-lna")?.remove(); // the single file is never asked about the local network

  Object.assign(api, inspectCalls(app, { need, idList, built, ready, shot: screenshotDataURL }));
  Object.assign(api, specCalls(app, { need, built, ready })); // jumpstart-3d: part spec checks
  Object.assign(api, initBridgeGen(app, { edit, need, idList, ready, api })); // jumpstart-3d: generator calls
  window.JS3D = api;
  if (embedActive()) {
    if (app.projects) startEmbed(app, api);
  }
  else if (!CONVERT) app.setAgent(null, true); // the app has read its other settings by now (loadPrefs); this one needs window.JS3D. jumpstart-3d: never in convert mode
}
