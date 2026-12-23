// jumpstart-3d: Fitted Case Maker's dialog (from the JumpStart original 3.0.8.90, where it sits in advanced.js), in its own
// file so it loads on first use (makersload.js). Lines changed on our behalf are marked.
import * as THREE from "three";
import { store, findBody, nextSeq } from "./store.js";
import { el, uid, round } from "./util.js";
import { M4, arr, nextName, deleteBodies, pruneGroups } from "./ops.js";
import { fontSelect } from "./fonts.js";
import { traceImage } from "./trace.js";
import { itemShadows, fitCase, FIT_DEFAULTS, FIT_ITEMS, FIT_TEMPLATES, ART_SHAPES, templateMesh, templateNode, templateName, artFromTrace, MAX_FIT } from "./fitbox.js";
import { ownParts } from "./makersload.js";
import { cleanFitcase } from "./makerguard.js";

const MOST_ITEMS = 600; // ready-made items in one case, all kinds together (as makerguard.js reads them back)

export function initFitCase(app, { vp, scene, panel, openCmd, closeCmd, commit, schedulePreview, row, seg }) {
  // ------------------------------------------------------------------ Fitted Case Maker
  // A case with a snug pocket for each item (fitbox.js): click items in the design to add or
  // remove them, and/or add ready-made items (batteries, pencils, cards…), or none at all for an
  // empty case of a typed size with compartments. Set the fit, depth (flat, or a cradle that
  // follows each item's underside), finger holes, the lid (lift-off, magnets or a hinge) and
  // artwork on the lid, then OK. Whole cases are ready to start from in Templates.
  return function fitCaseCmd(editingId = null) {
    const existing = editingId ? findBody(store.doc, editingId) : null;
    let pref = {}; try { pref = JSON.parse(localStorage.getItem("jumpstart3d.fitcase") || "{}") || {}; } catch (e) {}
    const f0 = existing ? existing.fitcase : null;
    const { items: items0, ids: ids0, putIn: putIn0, ...o0 } = cleanFitcase(f0 || pref); // jumpstart-3d: checked settings
    const usable = (b) => b && !b.hole && !b.hidden && !b.fitcase && !b.fitPart;
    const st = { o: o0, id: existing ? existing.id : uid("b"), ids: ownParts(ids0, editingId, "fitPart"), // jumpstart-3d: only its own parts
      items: f0 ? items0.filter((id) => usable(findBody(store.doc, id))) : app.sel.filter((id) => usable(findBody(store.doc, id))),
      m: existing ? existing.m.slice() : null, putIn: !!f0 && putIn0, shadows: [], err: "", addTpl: "aa", addN: 1 };
    const own = new Set(Object.values(st.ids)); // jumpstart-3d: the parts it came with: the only other bodies Edit may take out, and Delete deletes
    if (!existing) st.o.artRings = st.o.art === "picture" ? st.o.artRings : null;
    // each item's outline from above: the picked bodies as they are now (not the preview, which
    // may move them), and the ready-made items
    const readShadows = () => {
      st.read = (st.read || 0) + 1; st.shadows = []; st.box = null; st.readErr = ""; // jumpstart-3d: the outlines changed
      try { readItems(); } catch (err) { st.shadows = []; st.readErr = err.message; } // jumpstart-3d: too big or damaged: the dialog says so instead of failing to open
    };
    const readItems = () => {
      const list = [];
      for (const id of st.items) {
        const v = scene.views.get(id), b = findBody(store.doc, id);
        if (!v || !v.data || !v.data.vertices || !v.data.triangles) continue;
        v.group.updateMatrixWorld(true);
        const P = v.data.vertices, M = v.mesh ? v.mesh.matrixWorld : v.group.matrixWorld, V = new Float32Array(P.length), q = new THREE.Vector3();
        for (let i = 0; i < P.length; i += 3) { q.set(P[i], P[i + 1], P[i + 2]).applyMatrix4(M); V[i] = q.x; V[i + 1] = q.y; V[i + 2] = q.z; }
        list.push({ id, name: b ? b.name : "", V, T: v.data.triangles });
      }
      for (const t of st.o.tpl) for (let k = 0; k < Math.max(0, Math.min(60, t.n | 0)); k++) { const m = templateMesh(t.id); if (m) list.push({ id: `tpl:${t.id}:${k}`, name: templateName(t.id), tpl: t.id, ...m }); }
      st.shadows = list.length ? itemShadows(list) : [];
      for (const id of st.items) { const bb = scene.bodyTightBox(id); if (bb) st.box = st.box ? st.box.union(bb) : bb.clone(); }
    };
    readShadows();
    // jumpstart-3d: worked out once per change (the preview, the panel and its info line all ask)
    let memo = null;
    const make = () => {
      const key = st.read + JSON.stringify(st.o);
      if (!memo || memo.key !== key) { memo = { key, r: null, err: "" }; try { if (st.readErr) throw new Error(st.readErr); memo.r = fitCase(st.shadows, st.o); } catch (err) { memo.err = err.message; } }
      st.err = memo.err; return memo.r;
    };
    // the case's spot: beside the picked items (or where it was, or the middle of the view)
    const spot = (r) => {
      if (st.m && (existing || st.placed)) return M4(st.m);
      const b = st.box, c = b ? b.getCenter(new THREE.Vector3()) : vp.view.target.clone(), sz = b ? b.getSize(new THREE.Vector3()) : new THREE.Vector3();
      const x = !b || st.putIn ? c.x : c.x + sz.x / 2 + r.size[0] / 2 + 15;
      return new THREE.Matrix4().makeTranslation(round(x, 1), round(c.y, 1), 0);
    };
    let last = null;
    const def = {
      title: existing ? "Edit fitted case" : "Fitted Case Maker",
      keepSelection: true,
      canOk: () => !!last,
      apply(doc) {
        const r = make();
        last = r;
        if (!r) return;
        const fresh = (n) => JSON.parse(JSON.stringify(n)); // jumpstart-3d: the result is kept between changes: the design gets copies
        const M = spot(r);
        st.m = arr(M);
        let main = findBody(doc, st.id);
        if (!main) { main = { id: st.id, name: nextName(doc, "Fitted case"), seq: nextSeq(doc), color: r.parts[0].color, hole: false, hidden: false, m: st.m.slice(), node: fresh(r.parts[0].node) }; doc.bodies.push(main); }
        main.node = fresh(r.parts[0].node); main.m = st.m.slice();
        const keep = new Set([st.id]), now = {};
        const part = (key, node, name, color, mat) => {
          const id = (now[key] = st.ids[key] = st.ids[key] || uid("b"));
          keep.add(id);
          let b = findBody(doc, id);
          if (!b) { b = { id, name: main.name + " · " + name, seq: nextSeq(doc), color, hole: false, hidden: false, m: mat, node }; doc.bodies.push(b); }
          b.node = node; b.m = mat; b.fitPart = st.id;
        };
        for (const q of r.parts) if (q.key !== "main") part(q.key, fresh(q.node), q.name.toLowerCase(), q.color, arr(M.clone().multiply(new THREE.Matrix4().makeTranslation(q.dx, q.dy, q.z))));
        // the items into their pockets (picked bodies are moved, ready-made ones are made)
        if (st.putIn) {
          const o = new THREE.Vector3().setFromMatrixPosition(M);
          for (const pl of r.places) {
            if (pl.tpl) { part(pl.id, templateNode(pl.tpl), templateName(pl.tpl).toLowerCase(), "#c9c2b0", arr(new THREE.Matrix4().makeTranslation(o.x + pl.shift[0], o.y + pl.shift[1], o.z + pl.floorZ))); continue; }
            const b = findBody(doc, pl.id), b0 = findBody(store.doc, pl.id);
            if (!b || !b0) continue;
            b.m = arr(new THREE.Matrix4().makeTranslation(o.x + pl.shift[0], o.y + pl.shift[1], o.z + pl.floorZ - pl.zlo).multiply(M4(b0.m)));
          }
        }
        // parts no longer made (no lid, no pin, fewer ready-made items, not put in)
        doc.bodies = doc.bodies.filter((b) => !own.has(b.id) || keep.has(b.id)); // jumpstart-3d: only its own
        pruneGroups(doc);
        main.fitcase = { ...st.o, items: st.items.slice(), ids: now, putIn: st.putIn };
      },
      ok() {
        try { const keep = { ...st.o }; delete keep.artRings; localStorage.setItem("jumpstart3d.fitcase", JSON.stringify(keep)); } catch (e) {}
        commit(def, existing ? "Edit fitted case" : "Fitted case");
      },
      onDelete: existing ? () => { closeCmd(false); deleteBodies([existing.id, ...own].filter((id) => findBody(store.doc, id))); } : null, // jumpstart-3d: every part it owns
      hint: () => st.shadows.length ? "Click objects in the design to add or remove them. Set the fit, then OK." : "Pick a template, add ready-made items, click objects in the design, or just set the size for an empty case. Then OK.",
      build(body) {
        const o = st.o;
        const upd = (rerender, reread) => { if (reread) readShadows(); schedulePreview(def); if (rerender) def.render(); else { const n = panel.querySelector("#fc-info"); if (n) n.textContent = infoText(); } };
        const num = (label, k, opt = {}) => el("label", {}, label, app.numField({ value: o[k], id: "fc-" + k, len: opt.len !== false, min: opt.min ?? 0, max: opt.max ?? 1e5, step: opt.step ?? 1, live: true, onCommit: (v) => { o[k] = opt.int ? Math.max(opt.min || 1, Math.round(v)) : v; upd(!!opt.rerender); } }));
        const r3 = (...kids) => el("div", { class: "row3" }, ...kids);
        const check = (id, on, label, fn, title = "") => el("label", { class: "check", title }, el("input", { type: "checkbox", id, checked: !!on, onchange: (e) => fn(e.target.checked) }), label);
        // whole cases to start from
        const tsel = el("select", { class: "num", id: "fc-template", "aria-label": "Template" }, el("option", { value: "" }, "Start from a template…"), ...FIT_TEMPLATES.map(([id, label]) => el("option", { value: id }, label)));
        tsel.onchange = () => {
          const t = FIT_TEMPLATES.find((x) => x[0] === tsel.value);
          if (!t) return;
          Object.assign(o, FIT_DEFAULTS, { radius: o.radius, fit: o.fit }, JSON.parse(JSON.stringify(t[2])));
          st.items = []; app.select([]);
          if (!existing) st.placed = false;
          upd(true, true);
        };
        body.append(row("Templates", tsel, "fc-template"));
        // what goes in
        body.append(el("div", { class: "subhead" }, "Items"));
        const names = st.items.map((id) => (findBody(store.doc, id) || {}).name).filter(Boolean);
        body.append(el("div", { class: "hint", id: "fc-items", style: { padding: "0 0 4px" } }, names.length ? el("span", {}, el("b", {}, names.length + " from your design"), ": " + names.slice(0, 6).join(", ") + (names.length > 6 ? "…" : "") + ". Click one to take it out.") : "Click objects in your design to add them (optional)."));
        const pick = el("select", { class: "num", id: "fc-add", "aria-label": "Ready-made item" }, ...FIT_ITEMS.map(([id, label]) => el("option", { value: id, selected: id === st.addTpl }, label)));
        pick.onchange = () => { st.addTpl = pick.value; };
        const cnt = app.numField({ value: st.addN, id: "fc-addn", min: 1, max: 60, step: 1, unit: "", onCommit: (v) => { st.addN = Math.max(1, Math.min(60, Math.round(v))); } });
        const addBtn = el("button", { class: "btn", id: "fc-addbtn", type: "button", onclick: () => {
          const ex = o.tpl.find((x) => x.id === st.addTpl), room = MOST_ITEMS - o.tpl.reduce((n, t) => n + t.n, 0), add = Math.min(st.addN, room); // jumpstart-3d: a total
          if (add <= 0) { app.toast(`A case holds at most ${MOST_ITEMS} ready-made items.`); return; }
          if (ex) ex.n = Math.min(60, ex.n + add); else o.tpl.push({ id: st.addTpl, n: add });
          upd(true, true);
        } }, "Add");
        body.append(el("div", { class: "row", style: { display: "grid", gridTemplateColumns: "1fr 64px auto", gap: "6px", alignItems: "center" } }, pick, cnt, addBtn));
        if (o.tpl.length) {
          const list = el("div", { id: "fc-tpl", style: { display: "grid", gap: "2px", margin: "4px 0" } });
          o.tpl.forEach((t, i) => {
            const step = (d) => { t.n = Math.max(0, Math.min(60, t.n + d)); if (!t.n) o.tpl.splice(i, 1); upd(true, true); };
            list.append(el("div", { style: { display: "flex", alignItems: "center", gap: "6px" } }, el("span", { style: { flex: "1" } }, `${t.n} × ${templateName(t.id)}`),
              el("button", { class: "btn", type: "button", title: "One fewer", onclick: () => step(-1) }, "−"), el("button", { class: "btn", type: "button", title: "One more", onclick: () => step(1) }, "+"),
              el("button", { class: "btn", type: "button", title: "Take these out", onclick: () => { o.tpl.splice(i, 1); upd(true, true); } }, "×")));
          });
          body.append(list);
        }
        const hasItems = st.shadows.length > 0;
        body.append(row("Case", seg([["rect", "Square"], ["rounded", "Rounded"], ["circle", "Round"]], o.shape, (v) => { o.shape = v; upd(true); }, "fc-shape")));
        if (hasItems) {
          body.append(row("Style", seg([["block", "Solid block"], ["light", "Light cups"]], o.style, (v) => { o.style = v; upd(true); }, "fc-style")));
          body.append(el("div", { class: "subhead" }, "Pockets"));
          body.append(r3(num("Fit gap", "fit", { max: MAX_FIT, step: 0.1 }), o.depthMode === "set" ? num("Depth", "depth", { min: 0.5 }) : num("Depth %", "depthPct", { len: false, min: 5, max: 100, step: 5 }), el("label", {}, "Depth by", seg([["share", "Height %"], ["set", "Set"]], o.depthMode, (v) => { o.depthMode = v; upd(true); }, "fc-depthmode"))));
          body.append(check("fc-cradle", o.cradle, "Shape the floor to each item's underside", (v) => { o.cradle = v; upd(true); }, "A cradle: round things (batteries, pens) lie in a curved floor instead of a flat one"));
          if (o.cradle) body.append(row("Cradle steps", app.numField({ value: o.cradleStep, id: "fc-cradleStep", len: true, min: 0.2, max: 3, step: 0.1, live: true, onCommit: (v) => { o.cradleStep = v; upd(false); } }), "fc-cradleStep"));
          body.append(row("Finger holes", seg([["none", "None"], ["ends", "Both ends"], ["sides", "Both sides"]], o.fingers, (v) => { o.fingers = v; upd(true); }, "fc-fingers")));
          if (o.fingers !== "none") body.append(row("Finger hole size", app.numField({ value: o.fingerD, id: "fc-fingerD", len: true, min: 4, step: 1, live: true, onCommit: (v) => { o.fingerD = v; upd(false); } }), "fc-fingerD"));
          if (st.items.length && !o.tpl.length) body.append(row("Items", seg([["keep", "Where they are"], ["row", "Line them up"]], o.layout, (v) => { o.layout = v; upd(true); }, "fc-layout")));
          if (o.layout === "row" || o.tpl.length) body.append(row("Space between", app.numField({ value: o.spacing, id: "fc-spacing", len: true, min: 1, step: 1, live: true, onCommit: (v) => { o.spacing = v; upd(false); } }), "fc-spacing"));
        }
        body.append(el("div", { class: "subhead" }, "Size"));
        if (hasItems) {
          body.append(check("fc-auto", o.auto, "Fit the case to the items", (v) => { o.auto = v; upd(true); }));
        }
        if (!hasItems || !o.auto) body.append(r3(num(o.shape === "circle" ? "Diameter" : "Width", "w", { min: 10 }), o.shape === "circle" ? el("span") : num("Depth", "d", { min: 10 }), num("Height", "h", { min: 3 })));
        if (!hasItems) body.append(r3(num("Columns", "cols", { len: false, int: true, min: 1, max: 20, rerender: false }), num("Rows", "rows", { len: false, int: true, min: 1, max: 20 }), num("Divider", "divider", { min: 0.8, step: 0.2 })));
        body.append(r3(num("Wall", "wall", { min: 1.2 }), num("Floor", "floor", { min: 0.6, step: 0.5 }), o.shape === "rounded" ? num("Corner radius", "radius") : el("span")));
        if (hasItems && o.style === "light") body.append(row("Cup wall", app.numField({ value: o.cupWall, id: "fc-cupWall", len: true, min: 0.8, step: 0.2, live: true, onCommit: (v) => { o.cupWall = v; upd(false); } }), "fc-cupWall"));
        body.append(el("div", { class: "subhead" }, "Lid"));
        body.append(row("Lid", seg([["none", "None"], ["lip", "Lift-off"], ["magnets", "Magnets"], ["hinge", "Hinged"]], o.lid, (v) => { o.lid = v; upd(true); }, "fc-lid")));
        if (o.lid === "lip") body.append(r3(num("Lip height", "lipH", { min: 1 }), num("Lid top", "lidT", { min: 0.8, step: 0.2 }), num("Clearance", "clear", { step: 0.05 })));
        if (o.lid === "magnets") body.append(r3(num("Magnet size", "magnetD", { min: 2 }), num("Magnet height", "magnetH", { min: 1, step: 0.5 }), num("Lid top", "lidT", { min: 0.8, step: 0.2 })));
        if (o.lid === "hinge") body.append(r3(num("Pin size", "pinD", { min: 1.5, step: 0.25 }), num("Lid top", "lidT", { min: 0.8, step: 0.2 }), el("span")));
        if (o.lid !== "none") {
          body.append(row("Show the lid", seg([["beside", "Beside (to print)"], ["closed", "Closed"]], o.lidShow, (v) => { o.lidShow = v; upd(true); }, "fc-lidshow")));
          // artwork on the lid
          body.append(row("Lid artwork", seg([["none", "None"], ["text", "Words"], ["shape", "Shape"], ["picture", "Picture"]], o.art, (v) => { o.art = v; upd(true); }, "fc-art")));
          if (o.art === "text") {
            const ti = el("input", { type: "text", class: "num", id: "fc-arttext", value: o.artText || "", maxlength: 40, placeholder: "Words for the lid", style: { width: "100%" } });
            ti.oninput = () => { o.artText = ti.value; clearTimeout(st.typing); st.typing = setTimeout(() => upd(false), 400); };
            const fs = fontSelect("fc-artfont", o.artFont || "sans"); fs.onchange = () => { o.artFont = fs.value; upd(false); };
            body.append(row("Words", ti, "fc-arttext"), row("Font", fs, "fc-artfont"));
          }
          if (o.art === "shape") body.append(row("Shape", seg(ART_SHAPES, o.artShape, (v) => { o.artShape = v; upd(true); }, "fc-artshape")));
          if (o.art === "picture") {
            const fi = el("input", { type: "file", accept: "image/*", id: "fc-artfile", style: { display: "none" } });
            fi.onchange = () => {
              const f = fi.files && fi.files[0]; if (!f) return;
              const url = URL.createObjectURL(f), im = new Image();
              im.onload = () => {
                const k = Math.min(1, 600 / Math.max(im.naturalWidth, im.naturalHeight)), W = Math.max(8, Math.round(im.naturalWidth * k)), H = Math.max(8, Math.round(im.naturalHeight * k));
                const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
                const g = cv.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.drawImage(im, 0, 0, W, H);
                URL.revokeObjectURL(url);
                try { const tr = traceImage(g.getImageData(0, 0, W, H), { tol: 1.2, minArea: 0.003, maxRings: 200 }); o.artRings = artFromTrace(tr.rings, W, H); st.artName = f.name; }
                catch (err) { app.toast("That picture couldn't be traced: " + err.message, "err"); }
                upd(true);
              };
              im.onerror = () => { URL.revokeObjectURL(url); app.toast("That picture couldn't be read.", "err"); };
              im.src = url;
            };
            body.append(fi, row("Picture", el("button", { class: "btn", type: "button", id: "fc-artpick", onclick: () => fi.click() }, o.artRings && o.artRings.length ? `${o.artRings.length} outline${o.artRings.length > 1 ? "s" : ""} traced · choose another…` : "Choose a picture…"), "fc-artpick"));
            body.append(el("div", { class: "hint", style: { padding: "0 0 4px" } }, "A clear, dark drawing or logo on a light background traces best. The dark parts become the artwork."));
          }
          if (o.art !== "none") body.append(r3(num("Size %", "artSize", { len: false, min: 10, max: 95, step: 5 }), el("label", {}, "Made", seg([["engrave", "Engraved"], ["raise", "Raised"]], o.artMode, (v) => { o.artMode = v; upd(true); }, "fc-artmode")), num("Depth", "artDepth", { min: 0.2, step: 0.2 })));
          if (o.art !== "none" && o.artMode === "raise") body.append(el("div", { class: "hint", style: { padding: "0 0 4px" } }, "The lid prints upside down, so raised artwork needs supports under the lid; engraved artwork prints clean."));
        }
        if (hasItems) body.append(check("fc-putin", st.putIn, "Put the items into their pockets", (v) => { st.putIn = v; if (!existing) st.placed = false; upd(true); }));
        body.append(el("div", { class: "hint", id: "fc-info", style: { padding: "2px 0" } }, infoText()));
        if (hasItems) body.append(el("div", { class: "hint", style: { padding: "0 0 4px" } }, "Each pocket is the item's outline seen from above, plus the fit gap. Lay an item down the way it should sit before you start. A gap of 0.3 to 0.6 suits most printers."));
      },
      start() { schedulePreview(def); },
      handler: {
        down(e) {
          const f = scene.pickFace(e, (b) => usable(b) && b.id !== st.id && !Object.values(st.ids).includes(b.id));
          if (!f) return true;
          const i = st.items.indexOf(f.body);
          if (i >= 0) st.items.splice(i, 1); else st.items.push(f.body);
          readShadows();
          app.select(st.items);
          if (!existing) st.placed = false;
          schedulePreview(def); def.render();
          return true;
        },
      },
    };
    const infoText = () => { const r = make(); return st.err ? "Can't make it: " + st.err : r ? r.info : ""; };
    openCmd(def);
    if (st.items.length) app.select(st.items);
  };
}
