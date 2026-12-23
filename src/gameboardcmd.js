// jumpstart-3d: Gameboard Maker's dialog (from the JumpStart original 3.0.8.90, where it sits in advanced.js), in its own
// file so it loads on first use (makersload.js). Lines changed on our behalf are marked.
import * as THREE from "three";
import { store, findBody, nextSeq } from "./store.js";
import { el, uid, round } from "./util.js";
import { M4, arr, nextName, deleteBodies, pruneGroups } from "./ops.js";
import { fontSelect } from "./fonts.js";
import { boardParts, applyTemplate, tileAt, BOARD_DEFAULTS, BOARD_TEMPLATES, ASSETS, PALETTE } from "./gameboard.js";
import { ownParts } from "./makersload.js";
import { cleanGameboard } from "./makerguard.js";

export function initGameboard(app, { vp, scene, panel, openCmd, closeCmd, commit, schedulePreview, row, seg, baseHandler }) {
  // ------------------------------------------------------------------ Gameboard Maker
  // Board games to print (see gameboard.js): a board with coloured tiles, words, levels, peg holes
  // and folding panels, and the pieces to play with. Paint, write on, raise or lower tiles, or
  // give them peg holes by clicking them on the board. Each part is an ordinary body.
  return function gameboardCmd(editingId = null) {
    const existing = editingId ? findBody(store.doc, editingId) : null;
    const g0 = existing ? existing.gameboard : null;
    const { ids: ids0, M: M0, ...o0 } = cleanGameboard(g0); // jumpstart-3d: checked settings
    const st = { o: g0 ? o0 : applyTemplate({ ...BOARD_DEFAULTS }, "property"), id: existing ? existing.id : uid("b"), ids: ownParts(ids0, editingId, "gameboardPart"), M: M0 || null, paint: { on: false, mode: "paint", color: "red", text: "" } };
    const own = new Set(Object.values(st.ids)); // jumpstart-3d: the parts it came with: the only other bodies Edit may take out, and Delete deletes
    if (!st.M) { const c = vp.view.target; st.M = arr(new THREE.Matrix4().makeTranslation(round(c.x, 1), round(c.y, 1), 0)); }
    let last = null;
    // jumpstart-3d: worked out once per change (the preview, the panel and its info line all ask)
    let memo = null;
    const make = () => {
      const key = JSON.stringify(st.o);
      if (!memo || memo.key !== key) { memo = { key, r: null, err: "" }; try { memo.r = boardParts(st.o); } catch (err) { memo.err = err.message; } }
      st.err = memo.err; return memo.r;
    };
    // jumpstart-3d: moved or turned since: it stays where it is now (the first part shows where)
    if (existing) {
      const r = make(), q = r && r.parts[0];
      if (q) { const now = M4(existing.m).multiply(M4(st.o.show === "print" ? q.pm : q.m).invert()), was = st.M; if (!was || now.elements.some((v, i) => Math.abs(v - was[i]) > 1e-6)) st.M = arr(now); }
    }
    const def = {
      title: existing ? "Edit gameboard" : "Gameboard Maker",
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
            b = { id, name: isMain ? nextName(doc, "Gameboard") : (mainName || "Gameboard") + " · " + q.name.replace(/^Board( · )?/, "").replace(/^./, (c) => c.toLowerCase()), seq: nextSeq(doc), color: q.color, hole: false, hidden: false, m: mat, node };
            doc.bodies.push(b);
          } else {
            // features the user added to this part stay on it; the tile colours follow the board
            const extra = ((b.node && b.node.mods) || []).slice(b.gbGen || 0);
            node.mods = [...(node.mods || []), ...extra];
            if (q.key.startsWith("tiles") || q.key.startsWith("words")) b.color = q.color;
          }
          b.node = node; b.m = mat; b.gbGen = (q.node.mods || []).length;
          if (isMain) mainName = b.name; else b.gameboardPart = st.id;
        }
        doc.bodies = doc.bodies.filter((b) => !own.has(b.id) || keep.has(b.id));
        pruneGroups(doc); // jumpstart-3d
        const main = findBody(doc, st.id);
        main.gameboard = { ...st.o, ids: now, M: st.M.slice() };
      },
      ok() { stopPaint(); commit(def, existing ? "Edit gameboard" : "Gameboard"); },
      cleanup() { st.paint.on = false; },
      onDelete: existing ? () => { stopPaint(); closeCmd(false); deleteBodies([existing.id, ...own].filter((id) => findBody(store.doc, id))); } : null, // jumpstart-3d: every part it owns
      hint: () => st.paint.on ? "Click tiles on the board to " + ({ paint: "paint them", write: "write on them", up: "raise them a level", down: "lower them", peg: "add or take away a peg hole" })[st.paint.mode] + ". Drag empty space to turn the view." : "Pick a template, then change the board, paint and write on tiles, and choose the pieces. OK adds every part to your design.",
      build(body) {
        const o = st.o;
        const upd = (rerender) => { schedulePreview(def); if (rerender) def.render(); else { const n = panel.querySelector("#gb-info"); if (n) n.replaceWith(infoBox()); } };
        const num = (label, k, opt = {}) => el("label", {}, label, app.numField({ value: o[k], id: "gb-" + k, len: opt.len !== false, unit: opt.len === false ? "" : "mm", min: opt.min ?? 0, max: opt.max ?? 1e5, step: opt.step ?? 1, live: true, onCommit: (v) => { o[k] = opt.int ? Math.max(opt.min || 0, Math.round(v)) : v; upd(!!opt.rerender); } }));
        const r3 = (...kids) => el("div", { class: "row3" }, ...kids);
        const check = (id, on, label, fn) => el("label", { class: "check" }, el("input", { type: "checkbox", id, checked: !!on, onchange: (e) => fn(e.target.checked) }), label);
        const sub = (t) => el("div", { class: "subhead" }, t);
        const tsel = el("select", { class: "num", id: "gb-template" }, ...BOARD_TEMPLATES.map(([v, l]) => el("option", { value: v, selected: v === o.template }, l)));
        tsel.onchange = () => { st.o = applyTemplate({ ...o, show: o.show }, tsel.value); upd(true); };
        body.append(row("Template", tsel, "gb-template"));
        body.append(el("div", { class: "row", style: { display: "flex", gap: "6px", flexWrap: "wrap" } },
          el("button", { class: "btn" + (st.paint.on ? " primary" : ""), type: "button", id: "gb-paint", "aria-pressed": String(st.paint.on), onclick: () => { st.paint.on ? stopPaint() : startPaint(); def.render(); } }, st.paint.on ? "🖌 Editing tiles: on" : "🖌 Paint & edit tiles"),
          el("button", { class: "btn", type: "button", id: "gb-3mf", title: "Add the parts to your design and export them in their colours as one 3MF", onclick: () => exportBoard("3mf") }, "Add & export 3MF"),
          el("button", { class: "btn", type: "button", id: "gb-stl", title: "Add the parts and export them as plain STL", onclick: () => exportBoard("stl") }, "Add & export STL"),
          el("button", { class: "btn", type: "button", id: "gb-sketch", title: "Add the board, then sketch (or trace a picture) right on its top", onclick: () => sketchOnBoard() }, "Sketch on the board")));
        if (st.paint.on) {
          body.append(row("Click a tile to", seg([["paint", "Paint"], ["write", "Write"], ["up", "Raise"], ["down", "Lower"], ["peg", "Peg hole"]], st.paint.mode, (v) => { st.paint.mode = v; def.render(); }, "gb-pmode")));
          if (st.paint.mode === "paint") body.append(el("div", { class: "row", id: "gb-swatches", style: { display: "flex", flexWrap: "wrap", gap: "4px" } }, ...PALETTE.map(([k, hex]) => el("button", { type: "button", title: k, "data-color": k, "aria-pressed": String(st.paint.color === k), style: { width: "26px", height: "26px", borderRadius: "6px", background: hex, border: st.paint.color === k ? "3px solid var(--accent,#1f5fd1)" : "1px solid #9aa3ad" }, onclick: () => { st.paint.color = k; def.render(); } }))));
          if (st.paint.mode === "write") { const ti = el("input", { type: "text", class: "num", id: "gb-ptext", value: st.paint.text, maxlength: 24, placeholder: "Words for the tile (empty clears it)", style: { width: "100%" } }); ti.oninput = () => { st.paint.text = ti.value; }; body.append(row("Words", ti, "gb-ptext")); }
          body.append(el("button", { class: "btn small", type: "button", id: "gb-unpaint", onclick: () => { o.colors = {}; o.texts = {}; o.levels = {}; o.pegs = {}; upd(true); } }, "Undo all tile changes"));
        }
        body.append(row("Show", seg([["built", "On the table"], ["print", "Laid out to print"]], o.show, (v) => { o.show = v; if (v === "print") stopPaint(); upd(true); }, "gb-show")));
        if (o.template !== "four" && o.template !== "faces") {
          body.append(sub("Board"));
          body.append(r3(num("Width", "size", { min: 80, max: 2000, step: 5 }), num("Depth", "size2", { min: 80, max: 2000, step: 5 }), num("Thickness", "thick", { min: 3, step: 0.5 })));
          if (o.template === "grid") body.append(r3(num("Columns", "cols", { len: false, int: true, min: 1, max: 30 }), num("Rows", "rows", { len: false, int: true, min: 1, max: 30 }), el("span")));
          body.append(r3(num("Tile height", "tileH", { min: 0.4, step: 0.2 }), num("Gap between", "gap", { min: 0, step: 0.2 }), num("Level height", "levelH", { min: 1, step: 0.5 })));
          body.append(check("gb-frame", o.frame, "A raised frame round the edge", (v) => { o.frame = v; upd(true); }));
          if (o.frame) body.append(r3(num("Frame width", "frameW", { min: 2 }), num("Frame height", "frameH", { min: 0.5, step: 0.5 }), num("Corners", "corner", { min: 0 })));
          body.append(check("gb-pegholes", o.pegHoles, "Peg holes in every square", (v) => { o.pegHoles = v; o.pegs = {}; upd(false); }));
          body.append(sub("Words"));
          body.append(check("gb-labels", o.labels, "Letters and numbers round grids", (v) => { o.labels = v; upd(false); }));
          const ti = el("input", { type: "text", class: "num", id: "gb-title", value: o.title || "", maxlength: 24, placeholder: "Title in the middle (optional)", style: { width: "100%" } });
          ti.oninput = () => { o.title = ti.value; clearTimeout(st.typing); st.typing = setTimeout(() => upd(false), 450); };
          body.append(row("Title", ti, "gb-title"));
          const fs = fontSelect("gb-font", o.font || "sans"); fs.onchange = () => { o.font = fs.value; upd(false); };
          body.append(row("Font", fs, "gb-font")); // jumpstart-3d: the JumpStart original 3.0.8.90 made this picker but never showed it
          body.append(row("Words", seg([["raise", "Raised (own colour)"], ["engrave", "Engraved"]], o.textMode, (v) => { o.textMode = v; upd(false); }, "gb-textMode")));
          body.append(sub("Fold for storage"));
          body.append(row("Panels", seg([["none", "One piece"], ["two", "Folds in half"], ["four", "Folds in four"]], o.fold, (v) => { o.fold = v; if (v !== "none" && o.thick < 8) o.thick = 8; upd(true); }, "gb-fold")));
          if (o.fold !== "none") {
            body.append(check("gb-magnets", o.magnets, "Magnets along the fold (and pins to line it up)", (v) => { o.magnets = v; upd(true); }));
            if (o.magnets) body.append(r3(num("Magnet size", "magnetD", { min: 2, step: 0.5 }), num("Magnet height", "magnetH", { min: 1, step: 0.5 }), el("span")));
          }
        }
        body.append(sub("Pieces"));
        const grid = el("div", { class: "row3", style: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "4px 8px" } });
        for (const [k, label] of ASSETS) grid.append(el("label", {}, label, app.numField({ value: +o.assets[k] || 0, id: "gb-a-" + k, len: false, unit: "", min: 0, max: 120, step: 1, live: true, onCommit: (v) => { o.assets = { ...o.assets, [k]: Math.max(0, Math.round(v)) }; upd(false); } })));
        body.append(grid);
        body.append(r3(num("Players", "players", { len: false, int: true, min: 1, max: 6 }), num("Peg size", "pegD", { min: 1.5, step: 0.1 }), num("Print offset", "offset", { min: 0, max: 0.5, step: 0.05 })));
        body.append(el("div", { class: "hint", style: { padding: "0 0 4px" } }, "The print offset makes holes a little bigger and pegs and pins a little smaller, so pieces fit straight off the printer."));
        body.append(infoBox());
        body.append(el("div", { class: "hint", style: { padding: "2px 0 4px" } }, "Each colour of tile is its own part, so a 3MF prints in colour (or paint by layer on a one-colour printer). After OK every part is an ordinary object: emboss, sketch, decorate or fillet it."));
      },
      start() { schedulePreview(def); },
    };
    const infoBox = () => {
      const r = make();
      return el("div", { class: "hint", id: "gb-info", style: { padding: "4px 0" } }, st.err ? "Can't make it: " + st.err : r ? el("span", {}, el("b", {}, r.info), ...r.warn.map((w) => el("div", { style: { color: "var(--warn,#a2591b)" } }, "• " + w))) : "");
    };
    // painting: a click on the board finds the tile under it
    const paintHandler = {
      down(e) {
        const f = scene.pickFace(e);
        if (!f || !last) return false;
        const p = f.point.clone().applyMatrix4(M4(st.M).invert());
        const i = tileAt(last.tiles, p.x, p.y);
        if (i < 0) return false;
        const o = st.o, t = last.tiles[i], P = st.paint;
        if (P.mode === "paint") o.colors = { ...o.colors, [i]: P.color };
        else if (P.mode === "write") o.texts = { ...o.texts, [i]: P.text };
        else if (P.mode === "up") o.levels = { ...o.levels, [i]: Math.min(6, (t.level || 0) + 1) };
        else if (P.mode === "down") o.levels = { ...o.levels, [i]: Math.max(0, (t.level || 0) - 1) };
        else if (P.mode === "peg") o.pegs = { ...o.pegs, [i]: !t.peg };
        schedulePreview(def);
        const n = panel.querySelector("#gb-info"); if (n) n.replaceWith(infoBox());
        return true;
      },
      move() {}, up() {}, hover(e) { const f = scene.pickFace(e); vp.canvas.style.cursor = f ? "crosshair" : "default"; },
      wantsTouch: (e) => !!scene.pickFace(e),
    };
    const startPaint = () => { if (st.o.show === "print") { st.o.show = "built"; schedulePreview(def); } st.paint.on = true; vp.handler = paintHandler; app.status(); };
    const stopPaint = () => { if (!st.paint.on) return; st.paint.on = false; vp.handler = def.handler || baseHandler(); /* jumpstart-3d */ vp.canvas.style.cursor = "default"; app.status(); };
    const exportBoard = (fmt) => {
      if (!last) return;
      const ids = [st.id, ...Object.values(st.ids)];
      def.ok();
      setTimeout(() => { app.select(ids.filter((id) => findBody(store.doc, id))); app.exportSelected && app.exportSelected(fmt); }, 0);
    };
    const sketchOnBoard = () => {
      if (!last) return;
      const o = st.o, m = M4(st.M).elements;
      const z = o.template === "four" || o.template === "faces" ? 8 : (+o.thick || 6) + (+o.tileH || 1);
      def.ok();
      setTimeout(() => { app.advanced.createSketch({ planeObj: { o: [m[12], m[13], m[14] + z], x: [1, 0, 0], n: [0, 0, 1] }, tool: "line" }); app.toast("Sketching on top of the board: draw, add shapes, or insert and trace a picture, then Extrude (E) to raise it."); }, 0);
    };
    openCmd(def);
  };
}
