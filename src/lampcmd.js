// jumpstart-3d: Lamp Maker's dialog (from the JumpStart original 3.0.8.90, where it sits in advanced.js), in its own
// file so it loads on first use (makersload.js). Lines changed on our behalf are marked.
import * as THREE from "three";
import { store, findBody, nextSeq } from "./store.js";
import { el, uid, round } from "./util.js";
import { M4, arr, nextName, deleteBodies, pruneGroups } from "./ops.js";
import { fontSelect } from "./fonts.js";
import { translateMeshMatrix } from "./fullmeshview.js";
import { lampParts, lampSettings, applyStyle, LAMP_STYLES, SOCKETS, NIPPLES, SHADES, PATTERNS, PLATE_SCREWS } from "./lampmaker.js";
import { openLampSim } from "./lampsim.js";
import { ownParts } from "./makersload.js";
import { cleanLamp } from "./makerguard.js";

export function initLamp(app, { vp, scene, panel, openCmd, closeCmd, commit, schedulePreview, row, seg }) {
  // ------------------------------------------------------------------ Lamp Maker
  // Lamps and lights made of parts that screw together (see lampmaker.js); "Light it up" shows
  // the lamp switched on in a room (lampsim.js). Each part is an ordinary body: features added to
  // one (fillets, emboss, patterns…) are kept when the lamp is changed here again.
  return function lampCmd(editingId = null) {
    const existing = editingId ? findBody(store.doc, editingId) : null;
    let pref = {}; try { pref = JSON.parse(localStorage.getItem("jumpstart3d.lamp") || "{}") || {}; } catch (e) {}
    const l0 = existing ? existing.lamp : null;
    const { ids: ids0, M: M0, ...o0 } = cleanLamp(l0 || pref); // jumpstart-3d: checked settings
    const st = { o: lampSettings(o0), id: existing ? existing.id : uid("b"), ids: ownParts(ids0, editingId, "lampPart"), M: (l0 && M0) || null }; // jumpstart-3d: only its own parts
    const own = new Set(Object.values(st.ids)); // jumpstart-3d: the parts it came with: the only other bodies Edit may take out, and Delete deletes

    if (!st.M) { const c = vp.view.target; st.M = arr(new THREE.Matrix4().makeTranslation(round(c.x, 1), round(c.y, 1), 0)); }
    let last = null;
    // jumpstart-3d: worked out once per change (the preview, the panel and its info line all ask)
    let memo = null;
    const make = () => {
      const key = JSON.stringify(st.o);
      if (!memo || memo.key !== key) { memo = { key, r: null, err: "" }; try { memo.r = lampParts(st.o); } catch (err) { memo.err = err.message; } }
      st.err = memo.err; return memo.r;
    };
    // jumpstart-3d: moved or turned since: it stays where it is now (the first part shows where)
    if (existing) {
      const r = make(), q = r && r.parts[0];
      if (q) { const now = M4(existing.m).multiply(M4(st.o.show === "print" ? q.pm : q.m).invert()), was = st.M; if (!was || now.elements.some((v, i) => Math.abs(v - was[i]) > 1e-6)) st.M = arr(now); }
    }
    const def = {
      title: existing ? "Edit lamp" : "Lamp Maker",
      wide: true,
      canOk: () => !!last,
      apply(doc) {
        const r = make();
        last = r;
        if (!r) return;
        const M = M4(st.M), keep = new Set(), now = {};
        const mainKey = r.parts[0].key;
        let mainName = null;
        for (const q of r.parts) {
          const isMain = q.key === mainKey;
          const id = isMain ? st.id : (now[q.key] = st.ids[q.key] = st.ids[q.key] || uid("b"));
          keep.add(id);
          let b = findBody(doc, id);
          const mat = arr(M.clone().multiply(M4(st.o.show === "print" ? q.pm : q.m)));
          const node = JSON.parse(JSON.stringify(q.node));
          if (!b) {
            b = { id, name: isMain ? nextName(doc, "Lamp") : (mainName || "Lamp") + " · " + q.name.toLowerCase(), seq: nextSeq(doc), color: q.color, hole: false, hidden: false, m: mat, node };
            doc.bodies.push(b);
          } else {
            // features the user added to this part stay on it
            const extra = ((b.node && b.node.mods) || []).slice(b.lampGen || 0);
            node.mods = [...(node.mods || []), ...extra];
          }
          b.node = node; b.m = mat; b.lampGen = (q.node.mods || []).length;
          if (isMain) mainName = b.name; else b.lampPart = st.id;
        }
        // jumpstart-3d: parts no longer made go, by what they belong to: a part dropped two changes ago was left lying in the design
        doc.bodies = doc.bodies.filter((b) => !own.has(b.id) || keep.has(b.id));
        pruneGroups(doc);
        const main = findBody(doc, st.id);
        main.lamp = { ...st.o, ids: now, M: st.M.slice() };
      },
      ok() {
        try { localStorage.setItem("jumpstart3d.lamp", JSON.stringify(st.o)); } catch (e) {}
        commit(def, existing ? "Edit lamp" : "Lamp");
      },
      onDelete: existing ? () => { closeCmd(false); deleteBodies([existing.id, ...own].filter((id) => findBody(store.doc, id))); } : null, // jumpstart-3d: every part it owns
      hint: () => "Pick a style, then change any part. Light it up to see it switched on in a room. OK adds the parts to your design.",
      build(body) {
        const o = st.o;
        const upd = (rerender) => { schedulePreview(def); if (rerender) def.render(); else { const n = panel.querySelector("#lm-info"); if (n) n.replaceWith(infoBox()); } };
        const num = (label, k, opt = {}) => el("label", {}, label, app.numField({ value: o[k], id: "lm-" + k, len: opt.len !== false, angle: !!opt.angle, unit: opt.angle ? "°" : opt.len === false ? "" : "mm", min: opt.min ?? 0, max: opt.max ?? 1e5, step: opt.step ?? 1, live: true, onCommit: (v) => { o[k] = opt.int ? Math.max(opt.min || 1, Math.round(v)) : v; upd(!!opt.rerender); } }));
        const r3 = (...kids) => el("div", { class: "row3" }, ...kids);
        const check = (id, on, label, fn, title = "") => el("label", { class: "check", title }, el("input", { type: "checkbox", id, checked: !!on, onchange: (e) => fn(e.target.checked) }), label);
        const pick = (id, list, val, fn) => { const s = el("select", { class: "num", id }, ...list.map(([v, l]) => el("option", { value: v, selected: v === val }, l))); s.onchange = () => fn(s.value); return s; };
        const sub = (t) => el("div", { class: "subhead" }, t);
        body.append(row("Style", pick("lm-style", LAMP_STYLES, o.style, (v) => { st.o = { ...applyStyle(o, v) }; upd(true); }), "lm-style"));
        body.append(el("div", { class: "row", style: { display: "flex", gap: "6px", flexWrap: "wrap" } },
          el("button", { class: "btn primary", type: "button", id: "lm-sim", onclick: () => lightItUp() }, "💡 Light it up"),
          el("button", { class: "btn", type: "button", id: "lm-3mf", title: "Add the parts to your design and export them, in their colours, as one 3MF", onclick: () => exportLamp("3mf") }, "Add & export 3MF"),
          el("button", { class: "btn", type: "button", id: "lm-stl", onclick: () => exportLamp("stl") }, "Add & export STL")));
        body.append(row("Show", seg([["built", "Put together"], ["print", "Laid out to print"]], o.show, (v) => { o.show = v; upd(true); }, "lm-show")));
        // ---- what it stands on
        body.append(row("Mount", seg([["stand", "Stands"], ["clamp", "Clamp"], ["hang", "Hangs"], ["ceiling", "Ceiling"]], o.mount, (v) => { o.mount = v; upd(true); }, "lm-mount")));
        if (o.mount === "stand") {
          body.append(sub("Base"));
          body.append(row("Shape", seg([["round", "Round"], ["square", "Square"], ["hex", "Hexagon"], ["dome", "Dome"]], o.baseShape, (v) => { o.baseShape = v; upd(true); }, "lm-baseShape")));
          body.append(r3(num("Size", "baseD", { min: 40 }), num("Height", "baseH", { min: 8 }), num("Wall", "baseWall", { min: 3 })));
          body.append(check("lm-hollow", o.hollow, "Hollow inside (wiring, a switch, a weight)", (v) => { o.hollow = v; upd(true); }));
          body.append(check("lm-plate", o.plate, "Bottom plate held on with screws", (v) => { o.plate = v; upd(true); }));
          if (o.plate) body.append(row("Plate screws", pick("lm-plateScrew", Object.entries(PLATE_SCREWS).map(([k, s]) => [k, s.label]), o.plateScrew, (v) => { o.plateScrew = v; upd(false); }), "lm-plateScrew"));
          body.append(check("lm-feet", o.feet, "Recesses for felt pads underneath", (v) => { o.feet = v; upd(false); }));
          body.append(row("Cable out", seg([["groove", "Groove underneath"], ["hole", "Hole in the side"]], o.exit, (v) => { o.exit = v; upd(true); }, "lm-exit")));
          body.append(r3(num("Cable out at", "exitAngle", { angle: true, min: -360, max: 360, len: false }), num("Cable hole", "bore", { min: 3, step: 0.5 }), el("span")));
          body.append(row("Switch", seg([["none", "None"], ["rocker", "Rocker"], ["round", "Round"]], o.switchKind, (v) => { o.switchKind = v; upd(true); }, "lm-switch")));
          if (o.switchKind !== "none") body.append(r3(o.switchKind === "round" ? num("Switch hole", "switchD", { min: 5, step: 0.5 }) : el("span", { class: "hint" }, "19.2 × 13 mm"), num("Switch at", "switchAngle", { angle: true, min: -360, max: 360, len: false }), el("span")));
          if (o.baseShape !== "dome") {
            const more = el("div", { hidden: !o.baseText }); // jumpstart-3d: the text's settings appear as soon as there are words
            const ti = el("input", { type: "text", class: "num", id: "lm-text", value: o.baseText || "", maxlength: 40, placeholder: "Words on the base (optional)", style: { width: "100%" } });
            ti.oninput = () => { o.baseText = ti.value; more.hidden = !ti.value; clearTimeout(st.typing); st.typing = setTimeout(() => upd(false), 450); };
            body.append(row("Words", ti, "lm-text"));
            {
              const fs = fontSelect("lm-font", o.textFont || "sans"); fs.onchange = () => { o.textFont = fs.value; upd(false); };
              body.append(more); more.append(row("Font", fs, "lm-font"), r3(num("Text size", "textSize", { min: 3 }), el("label", {}, "Made", seg([["engrave", "Engraved"], ["raise", "Raised"]], o.textMode, (v) => { o.textMode = v; upd(true); }, "lm-textMode")), num("Depth", "textDepth", { min: 0.3, step: 0.1 })));
            }
          }
        } else if (o.mount === "clamp") {
          body.append(sub("Clamp"));
          body.append(r3(num("Opening", "clampGap", { min: 15 }), num("Reach", "clampReach", { min: 30 }), num("Width", "clampW", { min: 20 })));
          body.append(row("Table thickness", app.numField({ value: o.tableT, id: "lm-tableT", len: true, min: 5, live: true, onCommit: (v) => { o.tableT = v; upd(false); } }), "lm-tableT"));
        } else {
          body.append(sub("Ceiling canopy"));
          body.append(r3(num("Size", "canopyD", { min: 50 }), num("Height", "canopyH", { min: 14 }), num("Screw spacing", "mountSpacing", { min: 20 })));
          if (o.mount === "hang") body.append(r3(num("Cable drop", "drop", { min: 30, step: 10 }), num("Cable size", "cableD", { min: 3, step: 0.5 }), el("span")));
        }
        // ---- stem and arm
        if (o.mount === "stand" || o.mount === "clamp") {
          body.append(sub("Stem and arm"));
          body.append(r3(num("Stem height", "stemH", { min: 20, step: 5 }), num("Pieces", "stemPieces", { len: false, int: true, min: 1, max: 12 }), num("Thickness", "stemD", { min: 12 })));
          body.append(row("Stem", seg([["round", "Round"], ["hex", "Hexagon"], ["square", "Square"]], o.stemShape, (v) => { o.stemShape = v; upd(true); }, "lm-stemShape")));
          body.append(check("lm-arm", o.arm, "An arm with elbows (to point the light)", (v) => { o.arm = v; upd(true); }));
          if (o.arm) {
            body.append(r3(num("Arm leans", "armAngle", { angle: true, min: -150, max: 150, len: false }), num("Arm length", "armL", { min: 20, step: 5 }), num("Head turns", "headAngle", { angle: true, min: -170, max: 170, len: false })));
            body.append(check("lm-set", o.setScrews, "Set-screw holes to lock the elbows (M3)", (v) => { o.setScrews = v; upd(false); }, "Screw an elbow on, turn it the way it should face, then tighten an M3 set screw"));
          }
        }
        // ---- the light
        body.append(sub("Light"));
        body.append(row("Socket", pick("lm-socket", Object.entries(SOCKETS).map(([k, s]) => [k, s.label]), o.socket, (v) => { o.socket = v; upd(true); }), "lm-socket"));
        const S = SOCKETS[o.socket];
        if (S && S.nip) body.append(row("Lamp pipe", seg([["thread", `Threaded hole (${NIPPLES[S.nip].label})`], ["plain", "Plain hole + nut"]], o.nipple, (v) => { o.nipple = v; upd(true); }, "lm-nipple")));
        if (o.socket === "puck") body.append(r3(num("Puck size", "puckD", { min: 20 }), num("Puck height", "puckH", { min: 4 }), el("span")));
        if (o.socket === "strip") body.append(r3(num("Strips", "stripN", { len: false, int: true, min: 2, max: 12 }), num("Column height", "stripH", { min: 30 }), num("Column size", "stripCore", { min: 16 })));
        // ---- the shade
        body.append(sub("Shade"));
        body.append(row("Shape", pick("lm-shade", SHADES, o.shade, (v) => { o.shade = v; upd(true); }), "lm-shade"));
        if (o.shade !== "none") {
          body.append(row("Held by", seg([["cap", "Screw-on top"], ["spokes", "Spokes (round the bulb)"]], o.fitting, (v) => { o.fitting = v; upd(true); }, "lm-fitting")));
          body.append(r3(num(o.shade === "globe" ? "Opening" : "Top size", "shadeTop", { min: 10 }), num(o.shade === "globe" ? "Ball size" : "Bottom size", "shadeBot", { min: 20 }), num("Height", "shadeH", { min: 20 })));
          body.append(r3(num("Wall", "shadeWall", { min: 0.8, step: 0.2 }), o.shade === "lantern" ? num("Sides", "lanternSides", { len: false, int: true, min: 4, max: 12 }) : el("span"), el("span")));
          if (o.fitting !== "spokes") body.append(check("lm-vents", o.vents, "Vent holes round the top (lets heat out)", (v) => { o.vents = v; upd(false); }));
          if (o.shade !== "lantern") {
            body.append(row("Pattern", seg(PATTERNS, o.pattern, (v) => { o.pattern = v; upd(true); }, "lm-pattern")));
            if (o.pattern !== "none") body.append(r3(num("Rows", "patternRows", { len: false, int: true, min: 1, max: 12 }), num("Per row", "patternN", { len: false, int: true, min: 3, max: 48 }), num("Hole size", "holeD", { min: 3 })));
          }
        }
        // ---- joints
        body.append(sub("Joints and fit"));
        body.append(row("Joints", seg([["thread", "Screw threads"], ["push", "Push fit (glue)"]], o.joint, (v) => { o.joint = v; upd(true); }, "lm-joint")));
        body.append(r3(num("Joint size", "jointD", { min: 8 }), o.joint === "thread" ? num("Pitch", "jointP", { min: 0.8, step: 0.25 }) : el("span"), num("Joint length", "jointL", { min: 6 })));
        body.append(r3(num("Print offset", "offset", { min: 0, max: 0.6, step: 0.05 }), o.joint === "thread" ? num("Shade thread pitch", "shadeP", { min: 1.5, step: 0.5 }) : el("span"), el("span")));
        body.append(el("div", { class: "hint", style: { padding: "0 0 4px" } }, "The print offset moves every thread and fit a little into the part, so printed parts screw together without filing. 0.1 to 0.25 suits most printers; more if threads are tight."));
        body.append(infoBox());
        body.append(el("div", { class: "hint", style: { padding: "2px 0 4px" } }, "Lamps use mains power: have an adult wire it, with a ready-made socket and cord set (or use a plug-in LED or a battery LED puck). Use LED bulbs: printed plastic softens near hot bulbs. Every part is an ordinary object: fillet, chamfer, emboss, decorate or sketch on it after OK."));
      },
      start() { schedulePreview(def); },
    };
    const infoBox = () => {
      const r = make();
      return el("div", { class: "hint", id: "lm-info", style: { padding: "4px 0" } }, st.err ? "Can't make it: " + st.err : r ? el("span", {}, el("b", {}, r.info), ...r.warn.map((w) => el("div", { style: { color: "var(--warn,#a2591b)" } }, "• " + w))) : "");
    };
    // the lamp switched on, in a room
    const lightItUp = () => {
      const r = last || make();
      if (!r) return;
      const M = M4(st.M), parts = [];
      let missing = 0;
      for (const q of r.parts) {
        const id = q.key === r.parts[0].key ? st.id : st.ids[q.key];
        const v = id && scene.views.get(id);
        if (!v || !v.data || !v.data.vertices || !v.data.triangles) { missing++; continue; }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(v.data.vertices), 3));
        g.setIndex(new THREE.BufferAttribute(Uint32Array.from(v.data.triangles), 1));
        g.applyMatrix4(translateMeshMatrix(M.clone().multiply(M4(q.m)), v.data.origin)); // jumpstart-3d: meshes can have their own origin
        g.computeVertexNormals();
        const b = findBody(store.view || store.doc, id) || {};
        parts.push({ geometry: g, color: b.color || q.color, glow: q.key === "shade", metal: q.key.startsWith("stem") || q.key.startsWith("arm") || q.key.startsWith("elbow") });
      }
      if (missing) { app.toast("The lamp is still being built: try again in a moment."); for (const p of parts) p.geometry.dispose(); return; }
      app.lampSim = openLampSim(parts, r, M);
    };
    const exportLamp = (fmt) => {
      if (!last) return;
      const ids = [st.id, ...Object.values(st.ids)];
      def.ok();
      setTimeout(() => { app.select(ids.filter((id) => findBody(store.doc, id))); app.exportSelected && app.exportSelected(fmt); }, 0);
    };
    openCmd(def);
  };
}
