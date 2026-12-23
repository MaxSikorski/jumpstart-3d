// Chat Builder: type what you want made, in plain words, and it is built for you, in whichever mode
// is open (Beginner / Advanced, Architect, Game Studio). It keeps a running chat for the session,
// says what it did, asks when something is unclear and offers next steps, so a design can be
// refined until it is right. Every change is an ordinary step: it shows in the timeline (or the
// studio's history) and Undo takes it back. The chat is kept in the design (doc.chatBuilder), so it
// is saved in the project file and carries on when the file is opened again.
// Entirely self-contained: no network, no outside services; the language understanding is the
// small set of rules below. Off unless turned on (Customize menu → Chat Builder). It can also use
// the program's own tools: it makes hinges, fasteners and gears to the sizes asked for, and finds
// and opens any other tool ("open the storage from shape tool", "how do I make a lattice?").
import * as THREE from "three";
import { store, findBody, IDENTITY, nextSeq } from "./store.js";
import { uid } from "./util.js";
import { PRIM_DEFAULTS, nextName, groupBodiesChecked, copyMakerSets } from "./ops.js"; // jumpstart-3d: copyMakerSets
import { getUnit } from "./units.js";
import { ASSETS } from "./gameassets.js";
import { RULE_WHEN, RULE_DO, SKIES, MUSIC, CAMERAS, WEATHER } from "./gameruntime.js";
import { FURN } from "./archfurn.js";
import { DOORS, WINDOWS } from "./arch.js";
import { FASTENER_KINDS, sizesFor, defaultLength, fastenerPart } from "./fasteners.js";
import { HINGE_TYPES, hingeParts } from "./hinges.js";
import { gearSet } from "./gearlib.js"; // jumpstart-3d: his gears.js is gearlib.js here

const PREF = "jumpstart3d.chatbuilder";
const MAXMSG = 400;
// jumpstart-3d: the chat in an opened file is outside data. Only who said what is kept, at a sane length; its buttons (c) are not: a click on
// one is sent as the person's own command, so a file could put words in their mouth
const MAXTEXT = 2000;
export const savedChat = (c) => (Array.isArray(c?.msgs) ? c.msgs : []).slice(-MAXMSG).filter((m) => typeof m?.t === "string").map((m) => ({ r: m.r === "u" ? "u" : "b", t: m.t.slice(0, MAXTEXT) }));

// ------------------------------------------------------------------ words → meaning
const NUMW = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, dozen: 12, couple: 2, pair: 2, few: 3, several: 4, half: 0.5, double: 2, twice: 2, triple: 3, thrice: 3 };
const COLORS = { red: "#e4572e", crimson: "#c0263a", maroon: "#7a1f2b", orange: "#f39a1f", yellow: "#f6d02f", gold: "#d4a62a", golden: "#d4a62a", lime: "#8ccf3a", green: "#29a35a", olive: "#7a8a35", teal: "#1aa6a6", cyan: "#2ec4e0", turquoise: "#2bc4b4", aqua: "#38d6e0", blue: "#2b7bb9", navy: "#1e3566", "sky blue": "#6fb7f0", purple: "#7b4fa8", violet: "#8c5ad6", lavender: "#b9a3e3", magenta: "#d63aa0", pink: "#ef7fb0", brown: "#8c5a36", tan: "#c8a27a", beige: "#e3d3b4", black: "#26292e", white: "#f4f4f2", grey: "#8b929b", gray: "#8b929b", silver: "#c0c5cc", "light blue": "#8cc8ef", "dark blue": "#1f4f8c", "light green": "#8fd48f", "dark green": "#1f6b3a", "dark red": "#9b2226", "light grey": "#c9cfd6", "light gray": "#c9cfd6", "dark grey": "#4a5058", "dark gray": "#4a5058", wood: "#a5713f", wooden: "#a5713f", terracotta: "#c8643c", cream: "#f3ead2", mint: "#9fe2bf", coral: "#ff7f6b", peach: "#ffb38a", rose: "#e6738f", bronze: "#b07a3c", copper: "#b8693d", charcoal: "#3a3f45", ivory: "#f6f1e1", sand: "#d9c49a" };
const UNITS = [["millimeters", 1], ["millimetres", 1], ["millimeter", 1], ["millimetre", 1], ["mm", 1], ["centimeters", 10], ["centimetres", 10], ["centimeter", 10], ["centimetre", 10], ["cm", 10], ["meters", 1000], ["metres", 1000], ["meter", 1000], ["metre", 1000], ["m", 1000], ["inches", 25.4], ["inch", 25.4], ["in", 25.4], ['"', 25.4], ["feet", 304.8], ["foot", 304.8], ["ft", 304.8], ["'", 304.8]];

// the shapes Beginner / Advanced can make directly
const PRIMS = [
  ["box", ["box", "cube", "block", "brick", "square", "rectangle", "slab", "plate", "board", "tile"]],
  ["cylinder", ["cylinder", "rod", "peg", "post", "pillar", "column", "disc", "disk", "coin", "can", "puck", "dowel", "circle"]],
  ["sphere", ["sphere", "ball", "orb", "marble", "globe"]],
  ["cone", ["cone"]], ["pyramid", ["pyramid"]], ["wedge", ["wedge", "ramp", "slope"]],
  ["torus", ["torus", "donut", "doughnut", "ring", "hoop", "loop"]], ["tube", ["tube", "pipe", "straw", "sleeve", "spacer"]],
  ["hemisphere", ["hemisphere", "dome", "half sphere", "half ball"]], ["prism", ["prism", "hexagon", "hex", "octagon", "pentagon", "triangle"]],
  ["star", ["star"]], ["heart", ["heart"]], ["gem", ["gem", "diamond", "crystal", "jewel"]], ["capsule", ["capsule", "pill"]],
  ["arrow", ["arrow"]], ["spring", ["spring", "coil"]], ["roof", ["roof"]], ["paraboloid", ["paraboloid"]], ["text", ["text", "letters", "word", "words", "lettering"]],
];
const PRIM_OF = new Map(); for (const [k, ws] of PRIMS) for (const w of ws) PRIM_OF.set(w, k);
const PRIM_SAY = { box: "box", cylinder: "cylinder", sphere: "ball", cone: "cone", pyramid: "pyramid", wedge: "wedge", torus: "ring", tube: "tube", hemisphere: "dome", prism: "prism", star: "star", heart: "heart", gem: "gem", capsule: "capsule", arrow: "arrow", spring: "spring", roof: "roof", paraboloid: "paraboloid", text: "text" };

// jumpstart-3d: is this message about a hinge, gears or a fastener? Two rules. "Insert" with something after it is the verb, not a heat-set
// insert ("insert a box", but "an M3 insert"). And the first thing named is the thing to make: "a box with screws" is a box, "4 screws for the
// box" are screws ("in the box", "for my mug" only say where it goes). names(text): does the chat know a thing in it? Returns { kind, t } or null.
const PART_WORDS = {
  hinge: /\bhinges?\b/, gear: /\b(gears?|cogs?|cogwheels?|rack and pinion|planetary|sun and planets?|pinion)\b/,
  fastener: /\b(bolts?|nuts?|washers?|screws|screw(?![- ]?(holes?|lids?|caps?|tops?|on (lid|cap))\b)|heat[- ]?set|inserts?|dowel pins?|threaded rods?|nylocs?)\b/,
};
export function partAsked(t0, names) {
  const t = t0.replace(/((?:^|\b(?:please|and|then|now|also|you|to))\s*)insert(?=\s+\S)(?!\s+(?:m\s?\d|#?\d+[-/]\d)[\dmx×., "/#-]*$)/g, "$1add");
  for (const [kind, re] of Object.entries(PART_WORDS)) {
    const m = t.match(re);
    if (!m) continue;
    const before = t.slice(0, m.index).replace(/\b(can|could|would) you\b|\bhex(agon(al)?)?\b|\w+[- ]head\b/g, " ")
      .replace(/\b(in|on|into|onto|to|for|through|inside|of) (the|my|this|that|these|those|each|it)\b.*?(?=,|\b(put|add|make|place|create|give|i)\b|$)/g, " ")
      .replace(/[\w-]+\s*$/, " "); // the word right before it belongs to it: "spring washer", "ring gear"
    return names(before.replace(/\s+/g, " ")) ? null : { kind, t };
  }
  return null;
}

// ------------------------------------------------------------------ small helpers
const r1 = (v) => Math.round(v * 10) / 10;
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[n];
}
const sing = (w) => (w.length > 3 && /(ches|shes|sses|xes)$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith("ies") ? w.slice(0, -3) + "y" : w.length > 3 && w.endsWith("ves") ? w.slice(0, -3) + "f" : w.length > 2 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
const words = (t) => t.toLowerCase().replace(/[^a-z0-9'"\s.-]/g, " ").split(/\s+/).filter(Boolean);
const has = (t, re) => re.test(t);

// numbers (words and digits), with units turned into millimetres
function parseNums(text, defUnit) {
  let t = " " + text.toLowerCase().replace(/(\d)\s*[x×]\s*(?=\d)/g, "$1 x ").replace(/\b(\d+(?:\.\d+)?)\s*(x|by)\s*(\d+(?:\.\d+)?)(?:\s*(x|by)\s*(\d+(?:\.\d+)?))?\s*(mm|cm|m|in|inches|ft|feet|meters|metres)\b/g, (m0, a, x1, b, x2, c, u) => `${a} ${u} ${x1} ${b} ${u}` + (c ? ` ${x2} ${c} ${u}` : "")).replace(/,(?=\d{3}\b)/g, "") + " ";
  for (const [w, v] of Object.entries(NUMW)) if (v >= 1 && !["half", "couple", "pair", "few", "several", "double", "twice", "triple", "thrice", "dozen"].includes(w)) t = t.replace(new RegExp("\\b" + w + "\\b", "g"), String(v));
  t = t.replace(/\b(\d+) and a half\b/g, (m, a) => String(+a + 0.5)).replace(/\b(\d+)\s+(\d+)\/(\d+)/g, (m, a, b, c) => String(+a + b / c)).replace(/\b(\d+)\/(\d+)\b/g, (m, a, b) => String(a / b));
  const out = [];
  const re = /(-?\d+(?:\.\d+)?)\s*(millimet(?:er|re)s?|mm|centimet(?:er|re)s?|cm|met(?:er|re)s?|m\b|inches|inch|in\b|"|feet|foot|ft\b|'|%|degrees?|deg\b|°)?/g;
  let m;
  while ((m = re.exec(t))) {
    const raw = +m[1], u = m[2] || "";
    let mm = raw, unit = u;
    const U = UNITS.find(([n]) => n === u);
    if (U) mm = raw * U[1];
    else if (!u && defUnit === "in") mm = raw * 25.4;
    else if (!u && defUnit === "m") mm = raw * 1000;
    out.push({ v: raw, mm, unit, pct: u === "%", deg: /deg|°/.test(u), at: m.index, end: m.index + m[0].length });
  }
  return { nums: out, t };
}
// sizes said in words: "40 wide", "height 30", "40 x 30 x 20", "diameter 25"
function parseDims(text, defUnit) {
  const { nums, t } = parseNums(text, defUnit);
  const d = {};
  const near = (n) => t.slice(n.end, n.end + 22), before = (n) => t.slice(Math.max(0, n.at - 22), n.at);
  // 40 x 30 x 20
  const xm = t.match(/(-?\d+(?:\.\d+)?)\s*(?:[a-z"']{0,11})\s*(?:x|by)\s*(-?\d+(?:\.\d+)?)\s*(?:[a-z"']{0,11})(?:\s*(?:x|by)\s*(-?\d+(?:\.\d+)?))?/);
  if (xm) {
    const used = nums.filter((n) => n.at >= xm.index && n.at <= xm.index + xm[0].length);
    if (used.length >= 2) { d.w = used[0].mm; d.d = used[1].mm; if (used[2]) d.h = used[2].mm; d.xUsed = new Set(used); }
  }
  for (const n of nums) {
    if (n.pct || n.deg || (d.xUsed && d.xUsed.has(n))) continue;
    const a = near(n), b = before(n);
    const after = (re) => re.test(a.slice(0, 14)), bef = (re) => re.test(b.slice(-14));
    // a word after the number wins ("30 wide 50 tall"); otherwise the word before it ("height 50")
    const KEYS = [["w", /^\s*(?:[a-z]+\s)?(wide|width)\b/, /(width|wide)\s*(of|is|=|:)?\s*$/], ["h", /^\s*(?:[a-z]+\s)?(tall|high|height)\b/, /(height|tall|high)\s*(of|is|=|:)?\s*$/], ["d", /^\s*(?:[a-z]+\s)?(deep|depth|long|length)\b/, /(depth|deep|length|long)\s*(of|is|=|:)?\s*$/], ["t", /^\s*(?:[a-z]+\s)?(thick|thickness)\b/, /(thickness|thick|walls?)\s*(of|is|=|:)?\s*$/], ["dia", /^\s*(?:[a-z]+\s)?(diameter|dia\b|round|across)/, /(diameter|dia|ø)\s*(of|is|=|:)?\s*$/], ["r", /^\s*(?:[a-z]+\s)?radius/, /radius\s*(of|is|=|:)?\s*$/], ["size", /^\s*(?:big|in size|size)\b/, /(size|big|about|around)\s*(of|is|=|:)?\s*$/]];
    let k = KEYS.find(([, A]) => after(A));
    if (!k) k = KEYS.find(([key, , Bf]) => bef(Bf) && d[key] == null);
    if (k) { if (k[0] === "r") d.dia = n.mm * 2; else d[k[0]] = n.mm; }
  }
  delete d.xUsed;
  return d;
}
function findColor(t) {
  const low = " " + t.toLowerCase() + " ";
  let best = null;
  for (const [n, hex] of Object.entries(COLORS)) { const i = low.indexOf(" " + n + " "); if (i >= 0 && (!best || n.length > best.n.length)) best = { n, hex }; }
  const hm = t.match(/#([0-9a-f]{6}|[0-9a-f]{3})\b/i);
  if (hm) return { n: "#" + hm[1], hex: "#" + hm[1] };
  return best;
}
function quoted(t) {
  const m = t.match(/["“”]([^"“”]{1,40})["“”]/) || t.match(/(?:^|\s)'([^']{1,40})'(?:\s|$|[.,!])/) || t.match(/\b(?:says?|saying|reads?|reading|text|written|letters|initials|engraved with)\s+["“”']?([A-Za-z0-9][A-Za-z0-9 !?&.-]{0,30}?)["“”']?\s*(?:$|[.,!]|\son\b|\sin\b|\sat\b)/i);
  if (!m) return null;
  const s = m[1].trim();
  if (/^(it|that|this|them|a|an|the|my|me|on|in|top|front)$/i.test(s)) return null;
  return s;
}

// ------------------------------------------------------------------ the module
export function initChatBuilder(app) {
  // jumpstart-3d: off unless turned on (Customize menu → Chat Builder, or Tool search). The JumpStart original 3.0.8.78 turned it on
  // for everyone; here the AI chat has the corner and Simple stays simple
  let enabled = false;
  try { enabled = localStorage.getItem(PREF) === "1"; } catch (e) {}
  // the session: what was said, and what the chat is working on
  let log = [];
  const ctx = { focus: [], pending: null, lastRecipe: null, lastMade: null };

  // ---------------------------------------------------------------- the window
  const launcher = document.createElement("button");
  launcher.id = "cb-launch"; launcher.className = "cb-launch"; launcher.title = "Chat Builder"; launcher.setAttribute("aria-label", "Open Chat Builder");
  launcher.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/></svg>`;
  const panel = document.createElement("section");
  panel.id = "cb-panel"; panel.className = "cb-panel"; panel.hidden = true; panel.setAttribute("aria-label", "Chat Builder");
  panel.innerHTML = `<header class="cb-head"><b>Chat Builder</b><span class="cb-mode" id="cb-mode"></span><span class="cb-sp"></span>
      <button id="cb-labels" aria-pressed="false" title="Feature labels: tag every face, edge and hole (A-F3, A-E2, A-H1) so you can tell me exactly which one to change">Labels</button><button id="cb-new" title="Start a new chat (what was built stays)">New chat</button><button id="cb-min" title="Hide the chat" aria-label="Hide the chat">—</button></header>
    <div class="cb-log" id="cb-log" role="log" aria-live="polite"></div>
    <div class="cb-chips" id="cb-chips"></div>
    <form class="cb-form" id="cb-form"><textarea id="cb-in" rows="2" placeholder="Tell me what to make… e.g. a mug 80 mm tall with my name on it" aria-label="What do you want made?"></textarea><button type="submit" id="cb-send" title="Send (Enter)">Send</button></form>
    <div class="cb-foot">Works offline · every step is in the timeline · Undo takes it back</div>`;
  document.body.append(launcher, panel);
  const logEl = panel.querySelector("#cb-log"), chipsEl = panel.querySelector("#cb-chips"), input = panel.querySelector("#cb-in");
  launcher.onclick = () => (panel.hidden ? open() : close());
  panel.querySelector("#cb-min").onclick = () => close();
  panel.querySelector("#cb-labels").onclick = () => {
    if (!app.labels) return;
    app.labels.toggle();
    if (app.labels.on && (curMode() === "cad")) say("Labels are on. Each body has a letter, and its faces, edges and holes are numbered: A-F3 is face 3 of body A, A-E2 an edge, A-H1 a hole. Click a tag to put its name here. Try 'round A-E1 2 mm', 'push A-F1 out 5', 'make A-H1 8 mm' or 'sketch on A-F2'.", ["What features does it have?"]);
  };
  setTimeout(() => { const b = panel.querySelector("#cb-labels"); if (b && app.labels) { b.classList.toggle("on", app.labels.on); b.setAttribute("aria-pressed", app.labels.on); } }, 0);
  panel.querySelector("#cb-new").onclick = () => { log = []; ctx.pending = null; ctx.focus = []; persist(); render(); greet(); };
  panel.querySelector("#cb-form").addEventListener("submit", (e) => { e.preventDefault(); const t = input.value.trim(); if (!t) return; input.value = ""; send(t); });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); panel.querySelector("#cb-form").requestSubmit(); } e.stopPropagation(); });
  input.addEventListener("keyup", (e) => e.stopPropagation());
  // (keys typed in the chat never reach the design's shortcuts)
  panel.addEventListener("keydown", (e) => e.stopPropagation());

  function modeName() { const m = curMode(); return m === "game" ? "Game Studio" : m === "arch" ? "Architect" : m === "chisel" ? "Chisel" : app.mode === "beginner" ? "Beginner" : "Advanced"; }
  function curMode() {
    if (app.gameStudio && app.gameStudio.isOpen) return "game";
    if (app.mode === "arch") return "arch";
    if (app.mode === "chisel") return "chisel";
    return "cad";
  }
  function open() {
    if (!enabled) return;
    panel.hidden = false; launcher.classList.add("on");
    panel.querySelector("#cb-mode").textContent = modeName();
    if (!log.length) greet(); else render();
    setTimeout(() => input.focus(), 30);
  }
  function close() { panel.hidden = true; launcher.classList.remove("on"); }
  function setEnabled(on) {
    enabled = !!on;
    try { localStorage.setItem(PREF, enabled ? "1" : "0"); } catch (e) {}
    launcher.hidden = !enabled;
    if (!enabled) close();
    const b = document.getElementById("tm-chatbuilder");
    if (b) { b.setAttribute("aria-checked", enabled); const sm = b.querySelector("small"); if (sm) sm.textContent = enabled ? "on" : "off"; }
    if (enabled && app.toast) app.toast("Chat Builder is on: the chat button is at the bottom right.");
  }
  launcher.hidden = !enabled;
  const tmb = document.getElementById("tm-chatbuilder");
  if (tmb) {
    tmb.setAttribute("aria-checked", enabled); const sm = tmb.querySelector("small"); if (sm) sm.textContent = enabled ? "on" : "off";
    tmb.addEventListener("click", () => { setEnabled(!enabled); const m = document.getElementById("menu-theme"); if (m) m.hidden = true; });
  }

  // ---------------------------------------------------------------- the chat log
  function say(text, chips) { log.push({ r: "b", t: text, ...(chips && chips.length ? { c: chips.slice(0, 5) } : {}) }); trim(); persist(); render(); }
  function heard(text) { log.push({ r: "u", t: text }); trim(); persist(); render(); }
  function trim() { if (log.length > MAXMSG) log = log.slice(-MAXMSG); }
  function render() {
    panel.querySelector("#cb-mode").textContent = modeName();
    logEl.innerHTML = "";
    for (const m of log) {
      const d = document.createElement("div");
      d.className = "cb-msg " + (m.r === "u" ? "cb-u" : "cb-b");
      d.textContent = m.t;
      logEl.append(d);
    }
    const last = log[log.length - 1];
    chipsEl.innerHTML = "";
    if (last && last.r === "b" && last.c) for (const c of last.c) {
      const b = document.createElement("button"); b.type = "button"; b.className = "cb-chip"; b.textContent = c;
      b.onclick = () => send(c);
      chipsEl.append(b);
    }
    logEl.scrollTop = logEl.scrollHeight;
  }
  function greet() {
    const m = curMode();
    const ex = m === "game" ? ["Make a 2D platformer", "Add 5 coins", "Make it night", "Add a dragon"] : m === "arch" ? ["Make a room 4 by 5 m", "Add a front door", "Add windows", "Add a gable roof"] : m === "chisel" ? ["What can you do here?", "Switch to Beginner"] : ["Make a mug with a handle", "A name plate that says SAM", "A box 40 x 30 x 20 mm", "What can you make?"];
    say(m === "chisel"
      ? "Hi! In Chisel you sculpt by hand, so I can't sculpt for you, but I can build shapes in Beginner or a game in Game Studio. What would you like to make?"
      : `Hi! Tell me what you'd like to make in ${modeName()} and I'll build it. Then tell me what to change: bigger, rounder, another color, a hole here… Every step goes in the ${m === "game" ? "studio's history" : "timeline"}, and Undo takes it back.`, ex);
  }
  // the chat is part of the design: saved with it, and back again when the file is opened
  function persist() { if (store.doc) store.doc.chatBuilder = { v: 1, msgs: log }; app.projects && app.projects.changed && app.projects.changed(); }
  store.on((kind) => {
    if (kind === "load") {
      log = savedChat(store.doc && store.doc.chatBuilder); // jumpstart-3d
      if (store.doc && store.doc.chatBuilder !== undefined) store.doc.chatBuilder = { v: 1, msgs: log }; // jumpstart-3d: nothing else from the file is saved again
      ctx.focus = []; ctx.pending = null;
      if (!panel.hidden) render();
    } else if (store.doc && store.doc.chatBuilder !== undefined && (store.doc.chatBuilder.msgs !== log)) {
      // undo / redo bring back an older design: the chat stays as it is
      if (log.length) store.doc.chatBuilder = { v: 1, msgs: log };
    } else if (store.doc && log.length && !store.doc.chatBuilder) store.doc.chatBuilder = { v: 1, msgs: log };
  });

  // ---------------------------------------------------------------- one message
  function send(text) {
    // (parts still being made by their tools: this message is answered once they're done)
    heard(text);
    // jumpstart-3d: checked again when its turn comes, so a second waiting message doesn't run while the first one's parts are being made
    const turn = () => (partsBusy ? partsQueue.then(turn) : answerAndSay(text));
    if (partsBusy) { turn(); return null; }
    return answerAndSay(text);
  }
  // jumpstart-3d: combining full-detail meshes answers later (groupBodiesChecked), so a reply may be a promise
  function answerAndSay(text) {
    const reply = answer(text);
    const report = (r) => { if (r) say(r.t, r.c); return r; };
    return reply?.then ? reply.then(report) : report(reply);
  }
  function answer(text) {
    let reply;
    try { reply = understand(text); }
    catch (e) { console.warn(e); reply = { t: "Something went wrong while I was building that, so I stopped. Nothing half-made was left behind. Could you say it another way?" }; }
    return reply;
  }
  function understand(raw) {
    const text = raw.trim();
    const t = " " + text.toLowerCase().replace(/[?!]+/g, " ").replace(/\s+/g, " ").trim() + " ";
    // an answer to the question just asked
    if (ctx.pending) {
      const p = ctx.pending;
      if (/^\s*(no|nope|cancel|never ?mind|stop|forget it)\b/.test(t)) { ctx.pending = null; return { t: "OK, left as it is. What next?" }; }
      const r = p.answer(text, t);
      // a new request instead of an answer: the question is dropped and the request handled
      if (r && r.keep && VERB_MAKE.test(t)) ctx.pending = null;
      else if (r !== undefined) { if (!r || !r.keep) ctx.pending = null; return r; }
      ctx.pending = null;
    }
    if (has(t, /^\s*(hi|hello|hey|yo|good (morning|afternoon|evening))\b\s*$/)) return { t: `Hi! What would you like to make in ${modeName()}?`, c: examples() };
    if (has(t, /\b(thanks|thank you|cool|awesome|great|perfect|nice|love it|looks good)\b/) && words(t).length <= 5) return { t: "Glad you like it! Anything else to change or add?", c: examples() };
    if (has(t, /^\s*(turn (the )?labels on|labels on|show (the )?labels)\b/) && app.labels) { app.labels.setOn(true); return { t: "Labels are on." }; }
    if (has(t, /\b(help|what can you (do|make|build)|what do you know|examples?|ideas?|how does this work|what can i (say|ask))\b/)) return helpReply();
    if (has(t, /^\s*(undo|take (that|it) back|go back|oops|revert)\b/)) return doUndo();
    if (has(t, /^\s*(redo|put it back|bring it back)\b/)) return doRedo();
    // the program's own tools: "open the storage from shape tool", "how do I make a lattice?"
    { const r = toolIntent(text, t); if (r) return r; }
    const m = curMode();
    // a game wanted from outside the studio: open it
    if (m !== "game" && has(t, /\b(game|platformer|racing game|race game|maze game|rpg|level for)\b/) && has(t, /\b(make|create|build|start|new|design|want|let'?s)\b/) && app.gameStudio) {
      (app.gameStudio.openQuiet || app.gameStudio.open)();
      return game(text, t, true);
    }
    if (m !== "arch" && has(t, /\b(floor ?plan|house plan|rooms?\b.*\b(walls?|doors?)|architect)\b/) && has(t, /\b(make|create|build|design|draw)\b/)) {
      return { t: "Houses with walls, doors, windows and roofs are made in Architect mode. Switch to Architect and I'll start the plan there?", c: ["Switch to Architect", "No, make it here"] , ...ask((a, low) => { if (/architect|yes|sure|ok/.test(low)) { app.setMode("arch"); return { t: "You're in Architect now. Tell me the room: for example 'a room 4 by 5 m'.", c: ["A room 4 by 5 m", "A house 10 by 8 m"] }; } return undefined; }) };
    }
    if (m === "game") return game(text, t);
    if (m === "arch") return arch(text, t);
    if (m === "chisel") {
      if (has(t, /\b(beginner|advanced|switch|shapes?|yes)\b/)) { app.setMode(has(t, /advanced/) ? "advanced" : "beginner"); return { t: `You're in ${app.mode === "advanced" ? "Advanced" : "Beginner"} now. What should I make?`, c: examples() }; }
      if (has(t, /\bgame\b/) && app.gameStudio) { (app.gameStudio.openQuiet || app.gameStudio.open)(); return { t: "Game Studio is open. What kind of game?", c: ["A 2D platformer", "A 3D adventure", "A racing game", "A maze game"] }; }
      if (findRecipe(t) || findPrim(t)) {
        const what = (findRecipe(t) || {}).name || PRIM_SAY[(findPrim(t) || {}).k] || "that";
        return { t: `In Chisel the clay is shaped by hand, so I can't build there. Switch to Beginner and make the ${what.toLowerCase()} there?`, c: ["Yes, switch", "No"], ...ask((a, low) => { if (/\b(yes|sure|ok|switch|please)\b/.test(low)) { app.setMode("beginner"); return cad(text, t); } return undefined; }) };
      }
      return { t: "In Chisel the clay is shaped by hand with the brushes. I can make shapes in Beginner or a game in Game Studio. Switch to Beginner?", c: ["Switch to Beginner", "Open Game Studio"] };
    }
    return cad(text, t);
  }
  // a question waiting for an answer (chips are the likely answers)
  function ask(answer) { ctx.pending = { answer }; return {}; }
  function examples() {
    const m = curMode();
    if (m === "game") return ["Add 3 enemies", "Make it snow", "Win at 20 points", "Play it"];
    if (m === "arch") return ["Add a window to each wall", "Add a hip roof", "Add a bed", "Walls 2.7 m tall"];
    return ["Make it bigger", "Round the corners", "Add a hole", "Make it blue"];
  }
  function helpReply() {
    const m = curMode();
    if (m === "game") return { t: "In Game Studio I can: start a game from a template ('make a racing game'), add things ('add 5 coins', 'add 3 goblins in a row'), set the mood ('make it night', 'make it rain', 'happy music'), set lives, a timer or how to win ('win at 20 points'), add rules ('when the score reaches 10, show a message'), change things ('make the dragon bigger', 'remove the coins') and play it.", c: ["Make a 2D platformer", "Add 5 coins", "Make it night", "Play it"] };
    if (m === "arch") return { t: "In Architect I can: draw rooms ('a room 4 by 5 m', 'a house 12 by 9 m'), add doors and windows ('a front door', 'windows on every wall'), raise walls ('walls 2.7 m tall'), add a floor and a roof ('a gable roof') and furniture ('add a bed, a sofa and a table').", c: ["A room 4 by 5 m", "Add a front door", "Add a gable roof"] };
    return { t: `I can make shapes (box, cylinder, ball, cone, pyramid, ring, tube, star, heart, text…) and things: ${RECIPE_NAMES.slice(0, 18).join(", ")} and more. Give sizes like '40 x 30 x 20 mm' or '50 tall'. Then change it: bigger / smaller / taller, round the corners, a color, make it hollow, add a hole, write text on it, copy it 4 times, move it up 10, turn it 90°, put it on top of the box, combine them. Press Labels (at the top of this chat) to name every face, edge and hole, then use the names: 'round A-E2 2 mm', 'push A-F3 in 4', 'make A-H1 8 mm', 'sketch on A-F1'. I can also use the program's tools: hinges ('a print-in-place hinge 50 mm long'), fasteners ('4 M3 x 16 socket screws', 'an M5 nut', 'a 1/4-20 bolt 1 inch long'), gears ('a gear pair 20 and 40 teeth') and any other tool ('open the storage from shape tool', 'how do I make a lattice?').`, c: ["Make a mug", "A hinge 50 mm long", "An M3 x 20 bolt", "A gear pair 20 and 40 teeth"] };
  }
  function doUndo() {
    if (curMode() === "game") { document.getElementById("gs-undo") && document.getElementById("gs-undo").click(); return { t: "Undone." }; }
    const l = store.undo(); return l ? { t: `Undone: ${l}.` } : { t: "There's nothing to undo." };
  }
  function doRedo() {
    if (curMode() === "game") { document.getElementById("gs-redo") && document.getElementById("gs-redo").click(); return { t: "Redone." }; }
    const l = store.redo(); return l ? { t: `Redone: ${l}.` } : { t: "There's nothing to redo." };
  }

  // ================================================================ the program's own tools
  // Any tool can be found by what it is called or what it does, and opened (switching mode first
  // when it lives in another one). Hinges, fasteners and gears are made straight away, to the
  // sizes asked for, as the same editable parts their tools make (double-click to change them).
  const TOOL_STOP = new Set("a an the to for me my please can could would you i we want need like lets let's use using open show start run launch bring up go get find where is are how do does did what which tool tools thing it some there way of in on with into make making made create build draw design add new please just really this that them very".split(" "));
  const toolWords = (t) => words(t).filter((w) => !TOOL_STOP.has(w) && w.length > 1);
  // loose: a single word may match (only when a tool was asked for by name)
  function findTools(t, loose) {
    const ts = app.toolSearch;
    if (!ts || !ts.find) return [];
    const ws = toolWords(t);
    if (!ws.length) return [];
    let r = [];
    try {
      r = ts.find(ws.join(" "));
      if (!r.length) r = ts.find(ws.map(sing).join(" "));
      // one word fewer at a time ("open the lovely lattice tool")
      if (!r.length && ws.length > 1 && ws.length <= 5) for (let i = 0; i < ws.length && !r.length; i++) r = ts.find(ws.filter((_, j) => j !== i).map(sing).join(" "));
      if (!r.length && loose) for (const w of ws) { if (w.length < 4) continue; r = ts.find(sing(w)); if (r.length) break; }
    } catch (e) { r = []; }
    return r;
  }
  function runTool(tool) {
    try {
      if (app.command && app.command.cancel) app.command.cancel();
      if (tool.run) tool.run(); else if (tool.fn) tool.fn();
      return true;
    } catch (e) { console.warn(e); return false; }
  }
  // say what the tool is and offer to open it (and the next best ones)
  function offerTool(list, lead) {
    const t0 = list[0];
    const more = list.slice(1, 3).filter((x) => x.label !== t0.label);
    const desc = t0.title && t0.title !== t0.label ? t0.title.replace(/\s+/g, " ").slice(0, 220) + (t0.title.length > 220 ? "…" : "") : "";
    const r = { t: `${lead}${desc ? " " + desc + (/[.!?…]$/.test(desc) ? "" : ".") : ""} Open it?`, c: ["Open " + t0.label, ...more.map((x) => "Open " + x.label), "No"] };
    ctx.pending = { answer: (a, low) => {
      if (/^\s*(yes|yeah|yep|sure|ok|okay|please|do it|go|open( it)?)\b\s*$/.test(low) || low.trim() === ("open " + t0.label).toLowerCase()) { runTool(t0); return { t: `Opened ${t0.label}. Tell me if you want something else.` }; }
      const pick = more.find((x) => low.trim() === ("open " + x.label).toLowerCase());
      if (pick) { runTool(pick); return { t: `Opened ${pick.label}.` }; }
      return undefined;
    } };
    return r;
  }
  function toolIntent(text, t) {
    // "open / use / start / launch / show me the … (tool)"
    const opener = /^\s*(please\s+)?(open|use|start|launch|run|show me|bring up|go to|take me to|switch to|turn on)\b/.test(t);
    const toolish = /\b(tool|tools|maker|generator|studio|app|panel|menu|window|mode|workspace|tab|dialog|wizard|library)\b/.test(t);
    const howto = /^\s*(how (do|can|could|would|should) (i|you|we)|how to|where('?s| is| are| can i find| do i find)|is there (a|an) (way|tool)|what tool|which tool|can (i|you) (make|do|use))\b/.test(t);
    // (things the chat does itself stay with it: "use it as a lid", "show me what you made")
    if (opener && (toolish || words(t).length <= 6) && !/\b(it|that|this|them|what)\b/.test(t.replace(/^\s*(please\s+)?(open|use|start|launch|run|show me|bring up|go to|take me to)\s+/, "")) && !/^\s*switch to (beginner|advanced|architect|chisel)\b/.test(t)) {
      const list = findTools(t, true);
      if (list.length) {
        const t0 = list[0];
        runTool(t0);
        const more = list.slice(1, 3).filter((x) => x.label !== t0.label);
        if (more.length) ctx.pending = { answer: (a, low) => { const pick = more.find((x) => low.trim() === ("open " + x.label).toLowerCase()); if (pick) { runTool(pick); return { t: `Opened ${pick.label}.` }; } return undefined; } };
        return { t: `Opened ${t0.label} (${t0.group}).` + (more.length ? " If you meant another one:" : ""), c: more.map((x) => "Open " + x.label) };
      }
      if (toolish) return { t: "I couldn't find a tool by that name. Try another word for what it does (like 'round', 'cut', 'bins' or 'hinge'), or press the magnifier at the top to search all the tools." };
    }
    if (howto) {
      // what the chat can make itself is answered by making it
      if (/\b(hinge|bolt|nut|screw|washer|gear|cog)s?\b/.test(t)) return null;
      const list = findTools(t.replace(/^\s*(how (do|can|could|would|should) (i|you|we)|how to|where('?s| is| are| can i find| do i find)|is there (a|an) (way|tool)( to)?|what tool|which tool|can (i|you) (make|do|use))\b/, " "), false);
      if (list.length) return offerTool(list, `Use ${list[0].label} (${list[0].group}).`);
    }
    return null;
  }

  // ---- hinges, fasteners and gears: made by their own tools, set up from the words
  const isCadTools = () => app.advanced && app.advanced.hinge;
  // open a tool already set up, press OK, and wait for it to finish; one after another
  let partsQueue = Promise.resolve(), partsBusy = 0;
  function makeWithTool(open, n, label) {
    partsBusy++;
    const before = new Set(store.doc.bodies.map((b) => b.id));
    const one = (i) => new Promise((res) => {
      try { if (app.command && app.command.cancel) app.command.cancel(); open(i); } catch (e) { console.warn(e); res(false); return; }
      const def = app.command;
      setTimeout(() => {
        if (app.command === def) app.submitCommand();
        const t0 = performance.now();
        const wait = () => { if (app.command !== def || performance.now() - t0 > 40000) { if (app.command === def && def.cancel) def.cancel(); res(true); return; } setTimeout(wait, 120); };
        wait();
      }, 60);
    });
    partsQueue = partsQueue.then(async () => { for (let i = 0; i < n; i++) await one(i); const made = store.doc.bodies.filter((b) => !before.has(b.id)).map((b) => b.id); if (made.length) { ctx.lastMade = made; focus(made); } }).catch((e) => console.warn(e)).then(() => { partsBusy--; });
    return partsQueue;
  }
  const spotAt = (w, i, step) => { const a = freeSpot(w + (step || 0) * i); return [r1(a[0] + (step || 0) * i), r1(a[1])]; };
  // how many: the first number said that isn't a size ("4 M3 x 16 screws", "two hinges")
  function countOf(t) {
    const toks = t.trim().split(/\s+/);
    for (let i = 0; i < toks.length; i++) {
      const w = toks[i];
      const v = /^\d+$/.test(w) ? +w : w === "pair" && toks[i - 1] === "a" ? 2 : NUMW[w] != null && NUMW[w] >= 2 && !["half", "double", "twice", "triple", "thrice", "few", "several"].includes(w) ? NUMW[w] : null;
      if (v == null) { if (/\d/.test(w)) return 1; continue; }
      const nx = toks[i + 1] || "", pv = toks[i - 1] || "";
      if (/^(mm|cm|m|in|inch|inches|ft|feet|millimet|centimet|"|teeth|tooth|t|knuckles?|long|wide|tall|thick|degrees?|%|x|×|by|and)$/.test(nx) || /^(x|×|by|m|length|of)$/.test(pv)) return 1;
      return clampN(v, 1, 12);
    }
    return 1;
  }
  function partsIntent(text, t, dims, col) {
    if (!isCadTools()) return null;
    const part = partAsked(t, (s) => findRecipe(s) || findPrim(s)); // jumpstart-3d
    if (!part) return null;
    // (a question about one, not a request: "what is a hinge?")
    if (/^\s*(what('?s| is| are)|why|explain)\b/.test(t) && !VERB_MAKE.test(t)) return null;
    if (part.kind === "hinge") return hingeIntent(text, t);
    if (part.kind === "gear") return gearIntent(text, t);
    return fastenerIntent(text, part.t);
  }
  // a change to the hinge, gears or fastener just made: "make it longer", "more teeth", "add threads"
  function partFollow(text, t) {
    if (!isCadTools()) return null;
    const ids = (app.sel && app.sel.length ? app.sel : ctx.lastMade || []).slice().reverse();
    let b = null, kind = null;
    for (const id of ids) { const x = findBody(store.doc, id); if (!x) continue; if (x.hinge) { b = x; kind = "hinge"; break; } if (x.gear) { b = x; kind = "gear"; break; } if (x.fastener) { b = x; kind = "fastener"; break; } if (x.hingePart) { b = findBody(store.doc, x.hingePart); kind = "hinge"; if (b) break; } if (x.gearPart) { b = findBody(store.doc, x.gearPart); kind = "gear"; if (b) break; } }
    if (!b) return null;
    // a new part asked for by name is made new ("a gear 30 teeth"), not a change
    if (/^\s*(an?|one|another|\d+)\s/.test(t) && !/\binstead\b/.test(t)) return null;
    const edit = (open) => { makeWithTool(open, 1, kind).then(() => { ctx.lastMade = ids.slice().reverse(); }); };
    const more = /\b(longer|bigger|larger|more|thicker|wider|taller)\b/.test(t), less = /\b(shorter|smaller|less|fewer|thinner|narrower)\b/.test(t);
    if (kind === "hinge") {
      const o = {};
      if (/\b(living|flex(ible)?|bendy)\b/.test(t)) o.type = "living"; else if (/\bpin hinge|with a pin\b/.test(t)) o.type = "pin"; else if (/\bprint[- ]in[- ]place\b/.test(t)) o.type = "pip";
      const L = lenNear(t, /^\s*(long|length)\b/);
      if (L) o.len = clampN(L, 10, 400); else if (/\b(longer|shorter)\b/.test(t)) o.len = clampN(r1(b.hinge.len * (more ? 1.5 : 1 / 1.5)), 10, 400);
      if (/\bscrew ?holes?|with screws\b/.test(t)) o.screws = !/\b(no|without|remove)\b/.test(t);
      const kn = t.match(/\b(\d+)\s*knuckles?\b/); if (kn) o.knuckles = clampN(+kn[1], 3, 15); else if (/\bknuckles?\b/.test(t) && (more || less)) o.knuckles = clampN((b.hinge.knuckles || 5) + (more ? 2 : -2), 3, 15);
      if (/\b(thicker|wider) barrel|bigger barrel\b/.test(t)) o.dia = clampN((b.hinge.dia || 8) * 1.25, 4, 40);
      if (!Object.keys(o).length) return null;
      edit(() => app.advanced.hinge(b.id, { o }));
      return { t: `Changed the hinge: ${Object.entries(o).map(([k, v]) => k === "len" ? "now " + say1(v) + " long" : k === "type" ? (HINGE_TYPES.find((x) => x[0] === v) || [, v])[1].toLowerCase() : k === "screws" ? (v ? "with screw holes" : "no screw holes") : k === "knuckles" ? v + " knuckles" : "a wider barrel").join(", ")}.`, c: ["Make it longer", "Add screw holes", "Undo"] };
    }
    if (kind === "gear") {
      const go = b.gear.o || {}, o = {};
      if (/\bteeth\b/.test(t) && (more || less)) { const k = more ? 1.5 : 1 / 1.5; o.z = clampN(Math.round((go.z || 20) * k), 6, 200); o.z2 = clampN(Math.round((go.z2 || 40) * k), 6, 200); }
      const tz = t.match(/\b(\d+)\s*teeth\b/); if (tz) o.z = clampN(+tz[1], 6, 200);
      if (/\b(thicker|thinner)\b/.test(t)) o.thick = clampN(r1((go.thick || 8) * (more ? 1.5 : 1 / 1.5)), 1, 100);
      const th = lenNear(t, /^\s*thick\b/); if (th) o.thick = th;
      if (/\b(bigger|smaller|larger)\b/.test(t) && !o.z) o.m = clampN(r1((go.m || 2) * (more ? 1.5 : 1 / 1.5) * 10) / 10, 0.3, 10);
      const bore = lenNear(t, /^\s*(hex |round |d[- ]?)?(bore|shaft|axle|hole)\b/); if (bore) o.boreD = bore;
      if (/\bhex (bore|shaft|hole)\b/.test(t)) o.bore = "hex"; else if (/\bd[- ]?shaft\b/.test(t)) o.bore = "d"; else if (/\bround (bore|hole)\b/.test(t)) o.bore = "round";
      if (/\bspokes?\b/.test(t)) o.spokes = !/\b(no|without|remove)\b/.test(t);
      if (!Object.keys(o).length) return null;
      edit(() => app.advanced.gears({ o }, b.id));
      let info = []; try { info = gearSet({ ...go, ...o }).info; } catch (e) {}
      return { t: `Changed the gears. ${info.slice(0, 2).join(" ")}`.trim(), c: ["More teeth", "Thicker gears", "Undo"] };
    }
    if (kind === "fastener") {
      const f = b.fastener, p = {};
      if (/\b(matching|same size|to fit|that fits)\b/.test(t) && /\b(nut|washer|insert|bolt|screw)s?\b/.test(t)) {
        const k = /\bwasher/.test(t) ? "washer" : /\binsert/.test(t) ? "insert" : /\bnut/.test(t) ? "nut" : /\bbolt/.test(t) ? "hexbolt" : "shcs";
        const kk = FASTENER_KINDS.find((x) => x.id === k), size = f.size, std = kk.metricOnly ? "metric" : f.std;
        if (!sizesFor(k, std).includes(size)) return { t: `There's no ${kk.label.toLowerCase()} in ${size}.` };
        const len = kk.len ? f.len : null, name = fastenerPart(k, std, size, len, {}).name;
        makeWithTool(() => app.advanced.fastener({ kind: k, std, size, len, threads: false, at: spotAt(20, 0, 0) }), 1, "fastener");
        return { t: `Made a matching ${name}.`, c: ["Add a matching washer", "Undo"] };
      }
      if (/\bthreads?\b|\bthreaded\b/.test(t)) p.threads = !/\b(no|without|remove|plain)\b/.test(t);
      const L = lenNear(t.replace(/\bm\s?\d+(?:\.\d+)?/, " "), /^\s*(long|length)\b/);
      if (L) p.len = L; else if (/\b(longer|shorter)\b/.test(t) && f.len) p.len = clampN(r1(f.len * (more ? 1.5 : 1 / 1.5)), 2, 500);
      if (/\b(bigger|smaller|larger|thicker|thinner)\b/.test(t) && !/\b(longer|shorter)\b/.test(t)) { const all = sizesFor(f.kind, f.std), i = all.indexOf(f.size), j = clampN(i + (more ? 1 : -1), 0, all.length - 1); if (j !== i) { p.size = all[j]; p.len = defaultLength(f.kind, f.std, p.size); } }
      const mm = t.match(/\bm\s?(\d+(?:\.\d+)?)\b/); if (mm && sizesFor(f.kind, "metric").includes("M" + mm[1])) { p.size = "M" + mm[1]; p.std = "metric"; }
      if (!Object.keys(p).length) return null;
      // all the fasteners just made ("make them longer")
      const all = ids.map((id) => findBody(store.doc, id)).filter((x) => x && x.fastener).reverse();
      makeWithTool((i) => app.advanced.fastener(p, all[i].id), all.length, kind).then(() => { ctx.lastMade = ids.slice().reverse(); });
      let name = ""; try { const q = { ...f, ...p }; name = fastenerPart(q.kind, q.std, q.size, q.len, { threads: q.threads }).name; } catch (e) {}
      return { t: `Changed ${all.length > 1 ? "all " + all.length : "it"}: ${name}${p.threads ? ", with a modeled thread" : p.threads === false ? ", plain (no thread)" : ""}.`, c: ["Make it longer", "Add a matching nut", "Undo"] };
    }
    return null;
  }
  function lenNear(t, re) {
    const { nums } = parseNums(t, DU());
    for (const n of nums) { if (n.pct || n.deg) continue; const after = t.slice(n.end, n.end + 14); if (re.test(after)) return n.mm; }
    return null;
  }
  function hingeIntent(text, t) {
    const o = {};
    o.type = /\b(living|flex(ible|y)?|bendy|bend)\b/.test(t) ? "living" : /\b(pin hinge|with a pin|screw pin|m2|m3|filament pin|printed pin|separate pin)\b/.test(t) ? "pin" : "pip";
    if (o.type === "pin") o.pin = /\bm3\b/.test(t) ? "m3" : /\bm2\b/.test(t) ? "m2" : /\bprinted pin\b/.test(t) ? "printed" : "filament";
    const L = lenNear(t, /^\s*(long|length|wide)\b/) || (t.match(/\blength (?:of )?(\d+(?:\.\d+)?)/) || [])[1] && +t.match(/\blength (?:of )?(\d+(?:\.\d+)?)/)[1] || (parseNums(t, DU()).nums.find((n) => n.unit && !n.pct && !n.deg) || {}).mm;
    if (L) o.len = clampN(L, 10, 400);
    const kn = t.match(/\b(\d+)\s*knuckles?\b/); if (kn) o.knuckles = clampN(+kn[1], 3, 15);
    const dia = lenNear(t, /^\s*(barrel|diameter|dia|across)\b/) || (t.match(/\b(?:barrel|diameter) (\d+(?:\.\d+)?)/) || [])[1];
    if (dia && o.type !== "living") o.dia = clampN(+dia, 4, 40);
    if (/\b(screw holes|with screws|screwed|mounting holes)\b/.test(t)) o.screws = true;
    let info;
    try { const hi = hingeParts(o).info || {}; info = o.type === "living" ? (hi.strip ? `The bending strip is ${say1(hi.strip)} thin: print it in PETG, PP or TPU.` : "") : `${hi.knuckles} knuckles, a ${say1(hi.pinD)} pin in a ${say1(hi.hole)} hole${o.type === "pip" ? ": it prints already put together and turns straight off the plate" : ""}.`; } catch (e) { return { t: `That hinge can't be made: ${e.message}. Try a longer hinge or fewer knuckles.`, c: ["A hinge 60 mm long", "A hinge with 3 knuckles"] }; }
    const n = countOf(t);
    makeWithTool((i) => app.advanced.hinge(null, { o, at: spotAt((o.len || 40) + 10, i, (o.len || 40) + 15) }), n, "hinge");
    const kind = (HINGE_TYPES.find((x) => x[0] === o.type) || HINGE_TYPES[0])[1].toLowerCase().replace(/ hinge$/, "");
    const len = o.len || 40;
    return { t: `Made ${n > 1 ? n + " " + kind + " hinges" : "a " + kind + " hinge"}, ${say1(len)} long${o.knuckles ? `, with ${o.knuckles} knuckles` : ""}${o.type === "pin" ? ` (the pin: ${o.pin === "m3" ? "an M3 screw" : o.pin === "m2" ? "an M2 screw" : o.pin === "printed" ? "a printed pin" : "a piece of 1.75 mm filament"})` : ""}. ${info} Double-click it in the Browser to change it, or use Join to fix a leaf to your part.`.replace(/\s+/g, " "), c: ["Make it longer", "A living hinge instead", "Add screw holes", "Undo"], ...(ctx.lastPart = { kind: "hinge", o }, {}) };
  }
  function gearIntent(text, t) {
    const o = {};
    o.type = /\b(rack|pinion)\b/.test(t) ? "rack" : /\b(planet|planetary|sun)\b/.test(t) ? "planet" : /\b(ring gear|internal)\b/.test(t) ? "ring" : /\b(pair|two gears|2 gears|gears that mesh|meshing|gear train|gears)\b/.test(t) || (t.match(/\b\d+\s*(?:teeth|tooth|t)\b/g) || []).length > 1 ? "pair" : "spur";
    const teeth = [...t.matchAll(/\b(\d+)\s*(?:-\s*)?(?:teeth|tooth|t)\b/g)].map((m) => +m[1]);
    const and = t.match(/\b(\d+)\s+and\s+(\d+)\s*(?:teeth|tooth|t)\b/);
    if (and) { teeth.length = 0; teeth.push(+and[1], +and[2]); }
    if (teeth[0]) o.z = clampN(teeth[0], 6, 200);
    if (teeth[1]) o.z2 = clampN(teeth[1], 6, 200);
    if (o.type === "planet") { if (teeth[0]) { o.zs = clampN(teeth[0], 6, 100); delete o.z; } if (teeth[1]) { o.zp = clampN(teeth[1], 6, 100); delete o.z2; } const np = t.match(/\b(\d)\s*planets?\b/); if (np) o.nPlanets = clampN(+np[1], 2, 6); }
    const ratio = t.match(/\b(\d+(?:\.\d+)?)\s*(?::|to)\s*(\d+(?:\.\d+)?)\s*(?:ratio)?\b/);
    if (ratio && o.type === "pair" && !teeth.length) { const a = +ratio[1], b = +ratio[2]; o.z = 20; o.z2 = clampN(Math.round(20 * (b / a)), 6, 200); }
    const mod = t.match(/\bmodule\s*(\d+(?:\.\d+)?)|\b(\d+(?:\.\d+)?)\s*module\b/); if (mod) o.m = clampN(+(mod[1] || mod[2]), 0.3, 10);
    const th = lenNear(t, /^\s*(thick|deep|wide face|face width)\b/); if (th) o.thick = clampN(th, 1, 100);
    const bore = lenNear(t, /^\s*(bore|shaft|axle|hole)\b/) || ((t.match(/\b(?:bore|shaft|axle|hole) (?:of )?(\d+(?:\.\d+)?)/) || [])[1]);
    if (bore) o.boreD = clampN(+bore, 0.5, 100);
    if (/\bhex (bore|shaft|hole)\b/.test(t)) o.bore = "hex"; else if (/\bd[- ]?shaft\b/.test(t)) o.bore = "d"; else if (/\bkey ?way\b/.test(t)) o.bore = "key"; else if (/\bno (bore|hole)\b/.test(t)) o.bore = "none";
    if (/\bspokes?\b/.test(t)) o.spokes = true;
    if (/\bhub\b/.test(t)) o.hub = true;
    let set;
    try { set = gearSet(o); } catch (e) { return { t: `Those gears can't be made: ${e.message}.`, c: ["A gear 20 teeth", "A gear pair 20 and 40 teeth"] }; }
    makeWithTool(() => app.advanced.gears({ o, at: spotAt(80, 0, 0) }), 1, "gears");
    const what = { spur: "a gear", pair: "a pair of gears that mesh", ring: "a ring gear", rack: "a rack and pinion", planet: "a planetary gear set" }[o.type];
    return { t: `Made ${what}. ${set.info.slice(0, 3).join(" ")} They can turn together in Motion. Double-click one in the Browser to change the teeth, size or bore.`.replace(/\s+/g, " "), c: ["More teeth", "A 5 mm hex bore", "Thicker gears", "Undo"] };
  }
  function fastenerIntent(text, t) {
    const pick = (re, id) => (re.test(t) ? id : null);
    const kind = pick(/\bthreaded rods?\b/, "rod") || pick(/\b(nyloc|nylon lock nut|lock ?nuts?)\b/, "nyloc") || pick(/\bsquare nuts?\b/, "sqnut") || pick(/\bnuts?\b/, "nut")
      || pick(/\b(lock washers?|split washers?|spring washers?)\b/, "lockw") || pick(/\bwashers?\b/, "washer") || pick(/\b(heat[- ]?set|threaded inserts?|inserts?)\b/, "insert")
      || pick(/\bdowel( pins?)?\b|\bpins?\b/, "dowel") || pick(/\b(set|grub) screws?\b/, "set") || pick(/\bwood screws?\b/, "wood") || pick(/\b(countersunk|counter-sunk|flat head|flathead)\b/, "flat")
      || pick(/\bbutton( head)?\b/, "button") || pick(/\b(socket|cap screw|allen|shcs)\b/, "shcs") || pick(/\bhex( head)? bolts?\b|\bbolts?\b/, "hexbolt") || "shcs";
    const K = FASTENER_KINDS.find((k) => k.id === kind);
    // the size: M3, M2.5, #6-32, 1/4-20, 1/4"
    let std = null, size = null, len = null;
    const mm = t.match(/\bm\s?(\d+(?:\.\d+)?)(?:\s*[x×]\s*(\d+(?:\.\d+)?))?/);
    const inch = t.match(/(#\d+|\d+\/\d+)\s*(?:"|in(?:ch)?)?\s*-\s*(\d+)/) || t.match(/\b(\d+\/\d+)\s*(?:"|inch)/);
    if (mm) { std = "metric"; size = "M" + mm[1]; if (mm[2]) len = +mm[2]; }
    else if (inch) { std = "inch"; const name = inch[1].startsWith("#") ? `${inch[1]}-${inch[2]}` : inch[2] ? `${inch[1]}"-${inch[2]}` : null; const all = sizesFor(kind, "inch"); size = name && all.includes(name) ? name : all.find((z) => z.startsWith(inch[1] + (inch[1].startsWith("#") ? "-" : '"'))) || null; }
    if (!std) std = getUnit() === "in" ? "inch" : "metric";
    if (K && K.metricOnly) std = "metric";
    const sizes = sizesFor(kind, std);
    if (size && !sizes.includes(size)) { const near = sizes.map((z) => ({ z, d: Math.abs(parseFloat(z.replace(/^M/, "")) - parseFloat(size.replace(/^M/, ""))) })).sort((a, b) => a.d - b.d)[0]; return { t: `There's no ${size} ${K.label.toLowerCase()} in the library. The nearest is ${near.z}. Make that?`, c: [`Yes, ${near.z}`, "No"], ...ask((a, low) => (/\b(yes|sure|ok)\b/.test(low) ? fastenerIntent(text, t.replace(/\bm\s?\d+(?:\.\d+)?/, near.z.toLowerCase())) : undefined)) }; }
    if (!size) size = sizes.includes(std === "inch" ? '1/4"-20' : "M3") ? (std === "inch" ? '1/4"-20' : "M3") : sizes[0];
    if (K && K.len) {
      if (!len) len = lenNear(t.replace(/\bm\s?\d+(?:\.\d+)?/, " "), /^\s*(long|length|in length)\b/);
      if (!len) { const ln = t.match(/\blength (?:of )?(\d+(?:\.\d+)?)\s*(mm|cm|in|inch|inches)?/); if (ln) len = +ln[1] * (ln[2] === "cm" ? 10 : /^in/.test(ln[2] || "") ? 25.4 : 1); }
      if (!len && std === "inch") { const il = t.match(/\b(\d+(?:\.\d+)?|\d+\/\d+)\s*(?:"|inch(?:es)?)\s*long\b/); if (il) len = (il[1].includes("/") ? il[1].split("/").reduce((a, b) => a / b) : +il[1]) * 25.4; }
      if (!len) len = defaultLength(kind, std, size);
      len = clampN(len, 1, 500);
    } else len = null;
    const threads = /\b(modeled |real |with )?threads?\b|\bthreaded\b/.test(t) && !/\bthreaded (rod|insert)/.test(t.replace(/\bwith threads\b/, "")) || /\bwith threads\b/.test(t);
    let name;
    try { name = fastenerPart(kind, std, size, len, { threads }).name; } catch (e) { return { t: `That part can't be made: ${e.message}.` }; }
    const n = countOf(t);
    makeWithTool((i) => app.advanced.fastener({ kind, std, size, len, threads, at: spotAt(20, i, Math.max(12, (parseFloat(size.replace(/^M/, "")) || 6) * 3)) }), n, "fastener");
    return { t: `Made ${n > 1 ? n + " × " : "a "}${name}${threads ? " with a modeled thread" : ""}. Double-click it in the Browser to change the size or length, or drag it onto a face or into a hole with Move.`, c: [threads ? "Make it without threads" : "Add threads", `Make ${n > 1 ? "them" : "it"} longer`, "Add a matching nut", "Undo"], ...(ctx.lastPart = { kind: "fastener", f: { kind, std, size, len, threads } }, {}) };
  }

  // ================================================================ Beginner / Advanced
  const DU = () => (getUnit() === "in" ? "in" : "mm");
  const say1 = (mm) => (getUnit() === "in" ? r1(mm / 25.4 * 100) / 100 + " in" : r1(mm) + " mm");
  const T4 = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  function matOf(pos = [0, 0, 0], rot = [0, 0, 0]) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((rot[0] * Math.PI) / 180, (rot[1] * Math.PI) / 180, (rot[2] * Math.PI) / 180, "XYZ"));
    m.setPosition(pos[0], pos[1], pos[2]);
    return m.toArray();
  }
  // where a body sits (world box): from what is drawn, or worked out from its sizes
  function boxOf(b) {
    const v = app.scene && app.scene.views && app.scene.views.get(b.id);
    if (v && v.group && v.data) { const bb = new THREE.Box3().setFromObject(v.group); if (!bb.isEmpty()) return bb; }
    return approxBox(b.node, new THREE.Matrix4().fromArray(b.m));
  }
  function approxBox(node, M) {
    const bb = new THREE.Box3();
    if (node.t === "prim") {
      const p = node.p, w = p.w || (p.size || 15) * Math.max(1, String(p.text || "").length * 0.7), d = p.d || p.size || 15, h = p.h || 10;
      for (const x of [-w / 2, w / 2]) for (const y of [-d / 2, d / 2]) for (const z of [0, h]) bb.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(M));
    } else if (node.t === "group") for (const c of node.children || []) { if (!c.hole) bb.union(approxBox(c.node, M.clone().multiply(new THREE.Matrix4().fromArray(c.m)))); }
    else bb.expandByPoint(new THREE.Vector3().setFromMatrixPosition(M));
    return bb;
  }
  function sceneBox() {
    const bb = new THREE.Box3();
    for (const b of store.doc.bodies) if (!b.hidden) bb.union(boxOf(b));
    return bb;
  }
  // a free spot: to the right of everything that is there
  function freeSpot(w) {
    const bb = sceneBox();
    if (bb.isEmpty()) return [0, 0];
    return [bb.max.x + 10 + w / 2, (bb.min.y + bb.max.y) / 2];
  }
  // which bodies "it", "the box", "the red one", "everything" mean
  function refBodies(t) {
    const B = store.doc.bodies.filter((b) => !b.hidden);
    if (!B.length) return [];
    if (/\b(everything|all of (them|it)|all the (things|shapes|bodies|parts)|the whole (thing|design|model))\b/.test(t)) return B.map((b) => b.id);
    const exact = B.filter((b) => { const n = b.name.toLowerCase(); return n.length > 2 && t.includes(" " + n + " "); });
    if (exact.length) return exact.map((b) => b.id);
    const named = B.filter((b) => new RegExp("\\bthe " + esc(b.name.toLowerCase().replace(/\s\d+$/, "")) + "(s|es)?\\b").test(t));
    if (named.length) {
      const plural = named.some((b) => new RegExp("\\bthe " + esc(b.name.toLowerCase().replace(/\s\d+$/, "")) + "(s|es)\\b").test(t)) || /\b(all|both|every)\b/.test(t);
      // "the roof" means the newest roof; "the fins" means all of them (from the newest thing made)
      if (plural) { const last = new Set(ctx.lastMade || []); const mine = named.filter((b) => last.has(b.id)); return (mine.length ? mine : named).map((b) => b.id); }
      return [named[named.length - 1].id];
    }
    const col = findColor(t);
    const kinds = [];
    for (const w of words(t)) { const k = PRIM_OF.get(sing(w)); if (k) kinds.push(k); }
    const recipeW = words(t).map(sing).find((w) => RECIPE_OF.has(w));
    let L = B;
    if (kinds.length && /\bthe\b/.test(t)) L = L.filter((b) => b.node.t === "prim" && kinds.includes(b.node.kind) || kinds.some((k) => b.name.toLowerCase().includes(PRIM_SAY[k])));
    else if (recipeW && /\bthe\b/.test(t)) L = L.filter((b) => b.name.toLowerCase().includes(RECIPE_OF.get(recipeW).name.toLowerCase()));
    else L = [];
    if (col && /\bthe\b[^.]*\b(one|ones|shape|thing|part|piece|body)\b/.test(t)) L = (L.length ? L : B).filter((b) => colorDist(b.color, col.hex) < 60);
    if (L.length) return /\b(all|both|every)\b/.test(t) ? L.map((b) => b.id) : [L[L.length - 1].id];
    if (app.sel && app.sel.length) return app.sel.slice();
    const f = ctx.focus.filter((id) => findBody(store.doc, id));
    if (f.length) return f;
    return [B[B.length - 1].id];
  }
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // "the roof", "the box": something already in the design (so not a new one)
  function refersExisting(t) {
    if (!/\bthe\b/.test(t) || /\b(on top of|next to|beside|under|behind|in front of|left of|right of|onto)\s+the\b/.test(t) && !/^\s*(make|turn|paint|color|colour|move|delete|remove)\s+the\b/.test(t)) return false;
    if (partRef(t)) return true;
    return store.doc.bodies.some((b) => !b.hidden && new RegExp("\\bthe " + esc(b.name.toLowerCase().replace(/\s\d+$/, "")) + "(s|es)?\\b").test(t));
  }
  function colorDist(a, b) {
    const h = (c) => { c = String(c || "#888888").replace("#", ""); if (c.length === 3) c = c.split("").map((x) => x + x).join(""); return [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16)); };
    const [p, q] = [h(a), h(b)]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  }
  const nameList = (ids) => ids.map((id) => (findBody(store.doc, id) || {}).name).filter(Boolean).join(", ");
  function focus(ids) { ctx.focus = ids.slice(); if (app.select) try { app.select(ids); } catch (e) {} }

  // ---- making things: a list of parts → bodies (one body, or a group of solids and holes)
  function build(spec, label) {
    // spec: { name, parts: [{ kind, p, pos, rot, hole, color }], color, at: [x, y] | null, separate }
    let made = [];
    const bb = new THREE.Box3();
    for (const pt of spec.parts) if (!pt.hole) bb.union(approxBox({ t: "prim", kind: pt.kind, p: { ...PRIM_DEFAULTS[pt.kind], ...pt.p } }, new THREE.Matrix4().fromArray(matOf(pt.pos, pt.rot))));
    const W = bb.isEmpty() ? 20 : bb.max.x - bb.min.x;
    const at = spec.at || freeSpot(W);
    const lift = spec.z || 0;
    store.update((doc) => {
      const color = spec.color || null;
      const mk = (pt) => {
        const p = { ...PRIM_DEFAULTS[pt.kind], ...pt.p };
        return { node: { t: "prim", kind: pt.kind, p, mods: pt.mods || [] }, m: matOf([pt.pos[0], pt.pos[1], pt.pos[2]], pt.rot || [0, 0, 0]), hole: !!pt.hole, name: pt.name || (pt.hole ? "Hole" : PRIM_SAY[pt.kind]), color: pt.color || color || "#2b7bb9" };
      };
      const place = T4(at[0], at[1], lift);
      if (spec.parts.length === 1 || spec.separate) {
        for (const pt of spec.parts) {
          const c = mk(pt);
          const M = new THREE.Matrix4().fromArray(place).multiply(new THREE.Matrix4().fromArray(c.m));
          // a part joined onto the one before (a lid's lip): the two become one body
          if (pt.join && made.length) {
            const pb = doc.bodies.find((x) => x.id === made[made.length - 1]);
            const Pinv = new THREE.Matrix4().fromArray(pb.m).invert();
            if (pb.node.t !== "group") pb.node = { t: "group", children: [{ node: pb.node, m: IDENTITY.slice(), hole: false, name: pb.name.replace(/\s\d+$/, "").toLowerCase(), color: pb.color }], mods: [] };
            pb.node.children.push({ ...c, m: Pinv.multiply(M).toArray() });
            continue;
          }
          const b = { id: uid("b"), name: nextName(doc, pt.title || spec.name || cap(PRIM_SAY[pt.kind])), seq: nextSeq(doc), color: c.color, hole: c.hole, hidden: false, m: M.toArray(), node: c.node };
          doc.bodies.push(b); made.push(b.id);
        }
      } else {
        const solids = spec.parts.filter((pt) => !pt.hole), holes = spec.parts.filter((pt) => pt.hole);
        // a body shows one color: parts in other colors (a red roof, a carrot nose) become bodies of their own, made together and picked together
        const colOf = (pt) => mk(pt).color;
        const cols = [...new Set(solids.map(colOf))];
        cols.forEach((cc, i) => {
          const mine = solids.filter((pt) => colOf(pt) === cc), withHoles = i === 0 ? [...mine, ...holes] : mine;
          const title = i === 0 ? spec.name || "Group" : cap(mine[0].name || PRIM_SAY[mine[0].kind]);
          let b;
          if (withHoles.length === 1) { const c = mk(withHoles[0]); b = { id: uid("b"), name: nextName(doc, title), seq: nextSeq(doc), color: cc, hole: false, hidden: false, m: new THREE.Matrix4().fromArray(place).multiply(new THREE.Matrix4().fromArray(c.m)).toArray(), node: c.node }; }
          else b = { id: uid("b"), name: nextName(doc, title), seq: nextSeq(doc), color: cc, hole: false, hidden: false, m: place.slice(), node: { t: "group", children: withHoles.map(mk), mods: [] } };
          doc.bodies.push(b); made.push(b.id);
        });
      }
    }, label);
    focus(made);
    ctx.lastMade = made;
    return made;
  }
  const cap = (s) => String(s || "").charAt(0).toUpperCase() + String(s || "").slice(1);

  // ---- the things it knows how to make
  // each returns a spec; sizes in mm, sitting on the ground, centred on 0
  const RECIPES = [
    { name: "Mug", words: ["mug", "coffee mug", "tea mug"], make: (o) => { const h = o.h || 90, D = o.dia || o.w || 80, t = o.t || 3.5; return { name: "Mug", parts: [P("cylinder", D, D, h), P("cylinder", D - 2 * t, D - 2 * t, h, [0, 0, t], { hole: true }), P("torus", h * 0.62, h * 0.62, Math.max(8, t * 3), [D / 2 + h * 0.12, 0, h / 2], { rot: [90, 0, 0], p: { tube: Math.max(8, t * 3) }, name: "handle" })], say: `a mug ${say1(h)} tall, ${say1(D)} across, with ${say1(t)} walls and a handle`, next: ["Put my name on it", "Make it taller", "Make it red", "Make it 3D-print ready"] }; } },
    { name: "Cup", words: ["cup", "glass", "tumbler", "beaker"], make: (o) => { const h = o.h || 90, D = o.dia || o.w || 70, t = o.t || 3; return { name: "Cup", parts: [P("cylinder", D, D, h), P("cylinder", D - 2 * t, D - 2 * t, h, [0, 0, t], { hole: true })], say: `a cup ${say1(h)} tall and ${say1(D)} across, ${say1(t)} walls`, next: ["Add a handle", "Make it shorter", "Make it green"] }; } },
    { name: "Bowl", words: ["bowl", "dish"], make: (o) => { const D = o.dia || o.w || 120, h = o.h || D * 0.45, t = o.t || 3; return { name: "Bowl", parts: [P("hemisphere", D, D, h, [0, 0, h], { rot: [180, 0, 0] }), P("hemisphere", D - 2 * t, D - 2 * t, h - t, [0, 0, h + 0.01], { rot: [180, 0, 0], hole: true }), P("cylinder", D * 0.45, D * 0.45, 2, [0, 0, 0])], say: `a bowl ${say1(D)} across and ${say1(h)} deep`, next: ["Make it wider", "Make it blue", "Make it shallower"] }; } },
    { name: "Vase", words: ["vase", "flower vase"], make: (o) => { const h = o.h || 160, D = o.dia || o.w || 80, t = o.t || 3; return { name: "Vase", parts: [P("prism", D, D, h, [0, 0, 0], { p: { sides: 8, r: 0 } }), P("cylinder", D * 0.8 - 2 * t, D * 0.8 - 2 * t, h, [0, 0, t], { hole: true })], say: `an eight-sided vase ${say1(h)} tall`, next: ["Make it taller", "Make it purple", "Round the corners"] }; } },
    { name: "Pencil holder", words: ["pencil holder", "pen holder", "pencil cup", "pen cup", "pencil pot", "desk organizer", "desk organiser"], make: (o) => { const h = o.h || 100, D = o.dia || o.w || 75, t = o.t || 3; return { name: "Pencil holder", parts: [P("prism", D, D, h, [0, 0, 0], { p: { sides: 6 } }), P("prism", D - 2 * t, D - 2 * t, h, [0, 0, t], { p: { sides: 6 }, hole: true })], say: `a six-sided pencil holder ${say1(h)} tall`, next: ["Put my name on it", "Make it shorter", "Make it orange"] }; } },
    { name: "Planter", words: ["planter", "flower pot", "plant pot", "pot"], make: (o) => { const h = o.h || 90, D = o.dia || o.w || 100, t = o.t || 3; return { name: "Planter", parts: [P("cone", D, D, h, [0, 0, h], { rot: [180, 0, 0], p: { top: D * 0.72 } }), P("cone", D - 2 * t, D - 2 * t, h - t, [0, 0, h + 0.01], { rot: [180, 0, 0], p: { top: D * 0.72 - 2 * t }, hole: true }), P("cylinder", 10, 10, t + 2, [0, 0, -1], { hole: true })], say: `a planter ${say1(D)} across with a drainage hole`, next: ["Make it bigger", "Make it terracotta", "Make it shorter"] }; } },
    { name: "Coaster", words: ["coaster"], make: (o) => { const D = o.dia || o.w || 95, h = o.h || 5; return { name: "Coaster", parts: [P("cylinder", D, D, h), P("cylinder", D - 8, D - 8, 2, [0, 0, h - 1.5], { hole: true })], say: `a coaster ${say1(D)} across with a raised rim`, next: ["Make 4 of them", "Add a star on it", "Make it blue"] }; } },
    { name: "Phone stand", words: ["phone stand", "phone holder", "tablet stand", "stand"], make: (o) => { const w = o.w || 80; return { name: "Phone stand", parts: [P("box", w, 70, 6), P("box", w, 6, 80, [0, 10, 0], { rot: [-20, 0, 0] }), P("box", w, 12, 14, [0, -28, 6])], say: `a phone stand ${say1(w)} wide, leaning back 20°`, next: ["Make it wider", "Round the corners", "Make it black"] }; } },
    { name: "Keychain", words: ["keychain", "key chain", "key tag", "keyring", "key ring", "bag tag", "tag"], make: (o) => { const txt = o.text || "HELLO", w = o.w || Math.max(45, txt.length * 10 + 22), d = o.d || 20, h = o.h || 3; return { name: "Keychain", parts: [P("box", w, d, h, [0, 0, 0], { p: { r: 0 } }), P("text", 0, 0, 2, [3, 0, h], { p: { text: txt, size: Math.min(12, (w - 22) / Math.max(1, txt.length) * 1.5), h: 2 } }), P("cylinder", 6, 6, h + 2, [-w / 2 + 7, 0, -1], { hole: true })], say: `a keychain ${say1(w)} long that says "${txt}", with a hole for the ring`, next: ["Change the text", "Make the letters cut in", "Make it pink"], text: txt }; } },
    { name: "Name plate", words: ["name plate", "nameplate", "name tag", "nametag", "sign", "door sign", "desk sign", "plaque", "label"], make: (o) => { const txt = o.text || "NAME", w = o.w || Math.max(80, txt.length * 14 + 20), d = o.d || 30, h = o.h || 4; return { name: "Name plate", parts: [P("box", w, d, h), P("text", 0, 0, 2, [0, 0, h], { p: { text: txt, size: Math.min(18, (w - 16) / Math.max(1, txt.length) * 1.5), h: 2 } })], say: `a name plate ${say1(w)} wide that says "${txt}"`, next: ["Change the text", "Add two screw holes", "Make it gold"], text: txt }; } },
    { name: "Box with lid", words: ["box with a lid", "box with lid", "storage box", "trinket box", "jewelry box", "jewellery box", "container"], make: (o) => { const w = o.w || 60, d = o.d || 45, h = o.h || 35, t = o.t || 2; return { name: "Box", separate: true, parts: [{ ...P("box", w, d, h), title: "Box", mods: [{ id: uid("f"), seq: 0, t: "shell", g: 90, th: t, faces: [{ c: [0, 0, h] }], dir: "in" }] }, { ...P("box", w, d, t + 3, [w + 12, 0, 0]), title: "Lid", mods: [] }, { ...P("box", w - 2 * t - 0.6, d - 2 * t - 0.6, 3, [w + 12, 0, t + 3]), title: "Lid lip", name: "lip", join: true }], say: `a box ${say1(w)} × ${say1(d)} × ${say1(h)} with ${say1(t)} walls, and a lid with a lip that fits inside`, next: ["Round the corners", "Make it bigger", "Put a heart on the lid"] }; } },
    { name: "Tray", words: ["tray", "catch-all", "valet tray", "dish tray"], make: (o) => { const w = o.w || 120, d = o.d || 80, h = o.h || 20, t = o.t || 2.5; return { name: "Tray", parts: [P("box", w, d, h, [0, 0, 0], { p: { r: 4 } }), P("box", w - 2 * t, d - 2 * t, h, [0, 0, t], { p: { r: 2 }, hole: true })], say: `a tray ${say1(w)} × ${say1(d)}, ${say1(h)} deep`, next: ["Make it deeper", "Make it wood colored", "Make it bigger"] }; } },
    { name: "Table", words: ["table", "desk", "coffee table"], make: (o) => { const w = o.w || 120, d = o.d || 70, h = o.h || 75, t = 5, L = 6; const legs = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => P("box", L, L, h - t, [a * (w / 2 - L), b * (d / 2 - L), 0])); return { name: "Table", parts: [P("box", w, d, t, [0, 0, h - t]), ...legs], say: `a table ${say1(w)} × ${say1(d)}, ${say1(h)} tall, with four legs`, next: ["Make it shorter", "Make it brown", "Make a chair too"] }; } },
    { name: "Chair", words: ["chair", "seat"], make: (o) => { const s = o.w || 45, h = o.h || 45, L = 4; const legs = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => P("box", L, L, h - 4, [a * (s / 2 - L), b * (s / 2 - L), 0])); return { name: "Chair", parts: [P("box", s, s, 4, [0, 0, h - 4]), P("box", s, 4, s, [0, s / 2 - 2, h]), ...legs], say: `a chair with a ${say1(s)} seat, ${say1(h)} high`, next: ["Make it taller", "Make it red", "Make a table too"] }; } },
    { name: "Stool", words: ["stool"], make: (o) => { const D = o.dia || o.w || 35, h = o.h || 45; return { name: "Stool", parts: [P("cylinder", D, D, 4, [0, 0, h - 4]), ...[0, 120, 240].map((a) => P("cylinder", 4, 4, h - 4, [Math.cos(a * Math.PI / 180) * D * 0.33, Math.sin(a * Math.PI / 180) * D * 0.33, 0]))], say: `a three-legged stool ${say1(h)} tall`, next: ["Make it taller", "Make it blue"] }; } },
    { name: "Snowman", words: ["snowman", "snow man"], make: (o) => { const s = (o.h || 90) / 90; return { name: "Snowman", parts: [P("sphere", 40 * s, 40 * s, 40 * s, [0, 0, 0], { color: "#f4f4f2", name: "snowman" }), P("sphere", 30 * s, 30 * s, 30 * s, [0, 0, 34 * s], { color: "#f4f4f2" }), P("sphere", 22 * s, 22 * s, 22 * s, [0, 0, 59 * s], { color: "#f4f4f2" }), P("cone", 5 * s, 5 * s, 12 * s, [0, -10 * s, 70 * s], { rot: [90, 0, 0], color: "#f39a1f", name: "nose" }), P("cylinder", 20 * s, 20 * s, 3 * s, [0, 0, 79 * s], { color: "#26292e", name: "hat" }), P("cylinder", 14 * s, 14 * s, 12 * s, [0, 0, 81 * s], { color: "#26292e", name: "hat" })], say: `a snowman ${say1(90 * s)} tall with a carrot nose and a hat`, next: ["Make it bigger", "Remove the hat", "Make the hat red"] }; } },
    { name: "Robot", words: ["robot", "bot", "droid"], make: (o) => { const s = (o.h || 100) / 100; return { name: "Robot", parts: [P("box", 40 * s, 25 * s, 45 * s, [0, 0, 30 * s]), P("box", 30 * s, 24 * s, 22 * s, [0, 0, 77 * s], { p: { r: 3 * s } }), P("cylinder", 6 * s, 6 * s, 3 * s, [-7 * s, -12.5 * s, 85 * s], { rot: [90, 0, 0], color: "#f6d02f", name: "eye" }), P("cylinder", 6 * s, 6 * s, 3 * s, [7 * s, -12.5 * s, 85 * s], { rot: [90, 0, 0], color: "#f6d02f", name: "eye" }), P("cylinder", 2 * s, 2 * s, 10 * s, [0, 0, 99 * s]), P("sphere", 5 * s, 5 * s, 5 * s, [0, 0, 108 * s], { color: "#e4572e", name: "light" }), P("box", 12 * s, 14 * s, 30 * s, [-11 * s, 0, 0]), P("box", 12 * s, 14 * s, 30 * s, [11 * s, 0, 0]), P("box", 9 * s, 9 * s, 38 * s, [-26 * s, 0, 34 * s]), P("box", 9 * s, 9 * s, 38 * s, [26 * s, 0, 34 * s])], say: `a robot ${say1(110 * s)} tall`, next: ["Make it gold", "Make it bigger", "Make 2 more"] }; } },
    { name: "House", words: ["house", "cottage", "cabin", "hut", "home"], make: (o) => { const w = o.w || 60, d = o.d || 45, h = o.h || 35; return { name: "House", parts: [P("box", w, d, h), P("roof", w + 8, d + 8, d * 0.55, [0, 0, h], { color: "#9b2226", name: "roof" }), P("box", 12, 6, 22, [0, -d / 2 + 2, 0], { hole: true }), P("box", 10, 6, 10, [-w / 4 - 2, -d / 2 + 2, h * 0.45], { hole: true }), P("box", 10, 6, 10, [w / 4 + 2, -d / 2 + 2, h * 0.45], { hole: true }), P("box", 8, 8, d * 0.4, [w * 0.25, d * 0.15, h + d * 0.12], { color: "#8c5a36", name: "chimney" })], say: `a little house ${say1(w)} × ${say1(d)} with a roof, a door, two windows and a chimney`, next: ["Make the roof blue", "Make it bigger", "Remove the chimney"] }; } },
    { name: "Tower", words: ["castle tower", "tower", "castle", "turret"], make: (o) => { const D = o.dia || o.w || 40, h = o.h || 90; const cren = Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return P("box", D * 0.16, D * 0.16, 7, [Math.cos(a) * D * 0.42, Math.sin(a) * D * 0.42, h], { rot: [0, 0, (a * 180) / Math.PI] }); }); return { name: "Tower", parts: [P("cylinder", D, D, h), ...cren, P("box", 9, 8, 15, [0, -D / 2 + 2, 0], { hole: true })], say: `a castle tower ${say1(h)} tall with battlements and a door`, next: ["Make it taller", "Make it grey", "Make 4 of them"] }; } },
    { name: "Rocket", words: ["rocket", "spaceship", "space ship", "rocket ship"], make: (o) => { const h = o.h || 120, D = o.dia || o.w || h * 0.22; const fins = [0, 120, 240].map((a) => P("wedge", D * 0.08, D * 0.7, h * 0.22, [Math.cos(a * Math.PI / 180) * D * 0.55, Math.sin(a * Math.PI / 180) * D * 0.55, 0], { rot: [0, 0, a - 90], color: "#e4572e", name: "fin" })); return { name: "Rocket", parts: [P("cylinder", D, D, h * 0.65, [0, 0, h * 0.05], { name: "body" }), P("cone", D, D, h * 0.3, [0, 0, h * 0.7], { color: "#e4572e", name: "nose" }), P("cone", D * 0.7, D * 0.7, h * 0.05, [0, 0, h * 0.05], { rot: [180, 0, 0], color: "#26292e", name: "nozzle" }), ...fins, P("cylinder", D * 0.35, D * 0.35, 2, [0, -D / 2 + 0.5, h * 0.48], { rot: [90, 0, 0], color: "#8cc8ef", name: "window" })], say: `a rocket ${say1(h)} tall with three fins and a window`, next: ["Make it bigger", "Make it white", "Make the fins blue"] }; } },
    { name: "Car", words: ["car", "race car", "racecar", "truck", "vehicle"], make: (o) => { const w = o.w || 90, d = o.d || 42; const wh = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => P("cylinder", 22, 22, 8, [a * w * 0.3, b * (d / 2 + 4), 11], { rot: [90, 0, 0], color: "#26292e", name: "wheel" })); return { name: "Car", parts: [P("box", w, d, 20, [0, 0, 8], { p: { r: 4 } }), P("box", w * 0.5, d * 0.9, 16, [-w * 0.05, 0, 26], { p: { r: 4 } }), ...wh], say: `a car ${say1(w)} long with four wheels`, next: ["Make it red", "Make it longer", "Make the wheels white"] }; } },
    { name: "Tree", words: ["tree", "pine tree", "christmas tree", "fir tree"], make: (o) => { const h = o.h || 100; return { name: "Tree", parts: [P("cylinder", h * 0.12, h * 0.12, h * 0.25, [0, 0, 0], { color: "#8c5a36", name: "trunk" }), P("cone", h * 0.6, h * 0.6, h * 0.45, [0, 0, h * 0.2], { color: "#29a35a", name: "leaves" }), P("cone", h * 0.45, h * 0.45, h * 0.4, [0, 0, h * 0.45], { color: "#29a35a", name: "leaves" }), P("cone", h * 0.3, h * 0.3, h * 0.3, [0, 0, h * 0.7], { color: "#29a35a", name: "leaves" })], say: `a tree ${say1(h)} tall`, next: ["Add a star on top", "Make 5 of them", "Make it bigger"] }; } },
    { name: "Trophy", words: ["trophy", "cup trophy", "award"], make: (o) => { const h = o.h || 120; return { name: "Trophy", parts: [P("box", h * 0.45, h * 0.45, h * 0.12, [0, 0, 0], { color: "#26292e" }), P("cylinder", h * 0.08, h * 0.08, h * 0.3, [0, 0, h * 0.12]), P("cone", h * 0.45, h * 0.45, h * 0.45, [0, 0, h * 0.42], { p: { top: h * 0.45 * 0.99 } }), P("cylinder", h * 0.38, h * 0.38, h * 0.45, [0, 0, h * 0.45], { hole: true }), P("cone", h * 0.45, h * 0.45, h * 0.4, [0, 0, h * 0.82], { rot: [180, 0, 0], p: { top: h * 0.12 } })], color: "#d4a62a", say: `a trophy ${say1(h)} tall`, next: ["Add text on the base", "Make it silver", "Make it bigger"] }; } },
    { name: "Medal", words: ["medal", "medallion"], make: (o) => { const D = o.dia || o.w || 50; return { name: "Medal", parts: [P("cylinder", D, D, 4), P("star", D * 0.6, D * 0.6, 2, [0, 0, 4]), P("cylinder", 5, 5, 6, [0, D / 2 - 5, -1], { hole: true })], color: "#d4a62a", say: `a medal ${say1(D)} across with a star and a ribbon hole`, next: ["Make it silver", "Put a number 1 on it", "Make it bigger"] }; } },
    { name: "Dice", words: ["dice", "die", "game die"], make: (o) => { const s = o.size || o.w || 20, r = s * 0.1, k = s * 0.25; const pip = (x, y, z, rot) => P("sphere", s * 0.16, s * 0.16, s * 0.16, [x, y, z], { hole: true, rot }); const parts = [P("box", s, s, s, [0, 0, 0], { p: { r } }), pip(0, 0, s - s * 0.06)]; for (const [a, b] of [[-k, -k], [k, k]]) parts.push(pip(a, b, -s * 0.1 + 0.0)); parts.push(pip(s / 2 - s * 0.06, 0, s / 2), pip(s / 2 - s * 0.06, -k, s / 2 - k), pip(s / 2 - s * 0.06, k, s / 2 + k)); for (const [a, b] of [[-k, -k], [k, k], [-k, k], [k, -k]]) parts.push(pip(-s / 2 + s * 0.06 - 0.0, a, s / 2 + b)); return { name: "Dice", parts, say: `a dice ${say1(s)} across with rounded edges`, next: ["Make it bigger", "Make it red", "Make 2 of them"] }; } },
    { name: "Ring", words: ["finger ring", "wedding ring", "band"], make: (o) => { const D = o.dia || 18; return { name: "Ring", parts: [P("tube", D + 4, D + 4, 6, [0, 0, 0], { p: { wall: 2 } })], say: `a ring for a ${say1(D)} finger`, next: ["Make it wider", "Make it gold", "Make it silver"] }; } },
    { name: "Hook", words: ["hook", "wall hook", "coat hook"], make: (o) => { const h = o.h || 70; return { name: "Hook", parts: [P("box", 20, 5, h), P("box", 20, 25, 5, [0, -12.5, 0]), P("box", 20, 5, 15, [0, -22.5, 0]), P("cylinder", 4, 4, 10, [0, 0, h * 0.75], { rot: [90, 0, 0], hole: true }), P("cylinder", 4, 4, 10, [0, 0, h * 0.35], { rot: [90, 0, 0], hole: true })], say: `a wall hook ${say1(h)} tall with two screw holes`, next: ["Make it bigger", "Make it black", "Round the corners"] }; } },
    { name: "Birdhouse", words: ["birdhouse", "bird house", "bird box", "nest box"], make: (o) => { const w = o.w || 80, h = o.h || 100; return { name: "Birdhouse", parts: [P("box", w, w, h), P("box", w - 6, w - 6, h - 3, [0, 0, 3], { hole: true }), P("roof", w + 16, w + 16, w * 0.5, [0, 0, h], { color: "#9b2226" }), P("cylinder", 30, 30, 10, [0, -w / 2 + 2, h * 0.6], { rot: [90, 0, 0], hole: true }), P("cylinder", 6, 6, 20, [0, -w / 2 - 8, h * 0.4], { rot: [90, 0, 0] })], say: `a birdhouse ${say1(w)} wide with a 30 mm entrance and a perch`, next: ["Make it green", "Make it bigger", "Make the roof blue"] }; } },
    { name: "Bookend", words: ["bookend", "book end"], make: (o) => { const h = o.h || 120; return { name: "Bookend", parts: [P("box", 100, 100, 5), P("box", 100, 5, h, [0, 47.5, 0]), P("wedge", 5, 60, 60, [0, 15, 5], { rot: [0, 0, 180] })], say: `an L-shaped bookend ${say1(h)} tall`, next: ["Make it taller", "Make it black", "Make 2 of them"] }; } },
    { name: "Ornament", words: ["ornament", "bauble", "christmas ornament", "decoration"], make: (o) => { const D = o.dia || o.w || 50; return { name: "Ornament", parts: [P("star", D, D, 4), P("cylinder", 4, 4, 6, [0, D * 0.35, -1], { hole: true })], say: `a star ornament ${say1(D)} across with a hanging hole`, next: ["Make it gold", "Put a name on it", "Make 6 of them"] }; } },
  ];
  function P(kind, w, d, h, pos = [0, 0, 0], o = {}) {
    const p = { ...(kind === "text" ? {} : { w, d, h }), ...(o.p || {}) };
    if (kind === "text") Object.assign(p, { h });
    return { kind, p, pos, rot: o.rot || [0, 0, 0], hole: !!o.hole, color: o.color, name: o.name };
  }
  const RECIPE_OF = new Map(); for (const r of RECIPES) for (const w of r.words) RECIPE_OF.set(w, r);
  const RECIPE_NAMES = RECIPES.map((r) => r.name.toLowerCase());
  function findRecipe(t) {
    let best = null;
    for (const [w, r] of RECIPE_OF) if (t.includes(" " + w + " ") || t.includes(" " + w + "s ") || t.includes(" " + w + "es ")) if (!best || w.length > best.w.length) best = { w, r };
    return best && best.r;
  }
  function findPrim(t) {
    let best = null;
    for (const w of words(t)) { const k = PRIM_OF.get(w) || PRIM_OF.get(sing(w)); if (k && (!best)) best = { k, w }; }
    for (const [w, k] of PRIM_OF) if (w.includes(" ") && t.includes(" " + w + " ")) best = { k, w };
    return best;
  }
  const VERB_MAKE = /\b(make|create|add|build|draw|design|give me|i want|i need|i'd like|can you|could you|put|place|insert|generate|model|print)\b/;

  function cad(text, t) {
    const fr = featureRefs(text);
    if (fr.refs.length || /\b(what|which|list|show)\b.*\bfeatures?\b|\bfeatures? (does|of)\b/.test(t)) { const r = featureCmd(text, t, fr); if (r) return r; }
    const dims = parseDims(text, DU());
    const col = findColor(t);
    const B = store.doc.bodies.filter((b) => !b.hidden);
    // ---- talk about the design
    if (/\b(what('?s| is) (in|on) (the|my) (design|scene)|list (the )?(things|shapes|bodies|objects|parts)|what did (you|we) (make|build)|show me what)\b/.test(t)) {
      if (!B.length) return { t: "The design is empty so far. What should I make?", c: ["A mug", "A box 40 x 30 x 20", "A robot"] };
      return { t: `The design has ${B.length} thing${B.length > 1 ? "s" : ""}: ${B.map((b) => b.name).join(", ")}.`, c: ["Combine them", "Make everything blue", "Delete the last one"] };
    }
    if (/\b(how (big|large|tall|wide)|what size|dimensions?|measure)\b/.test(t) && !VERB_MAKE.test(t)) {
      const ids = refBodies(t); if (!ids.length) return { t: "There's nothing in the design yet." };
      const bb = new THREE.Box3(); for (const id of ids) bb.union(boxOf(findBody(store.doc, id)));
      const s = bb.getSize(new THREE.Vector3());
      return { t: `${nameList(ids)} is about ${say1(s.x)} wide, ${say1(s.y)} deep and ${say1(s.z)} tall.` };
    }
    // ---- clear everything
    if (/\b(start over|clear (it|everything|all|the design)|delete everything|remove everything|wipe)\b/.test(t)) {
      if (!B.length) return { t: "It's already empty. What should I make?" };
      return { t: `Delete all ${B.length} things in the design? (Undo can bring them back.)`, c: ["Yes, delete everything", "No"], ...ask((a, low) => { if (/\byes|sure|ok|delete\b/.test(low)) { store.update((d) => { d.bodies = []; d.sketches = []; }, "Chat: clear the design"); ctx.focus = []; return { t: "Cleared. What should I make?", c: examples() }; } return undefined; }) };
    }
    // ---- a part of something made: "make the roof blue", "remove the chimney"
    {
      const pr = partRef(t);
      if (pr && (col || /\b(remove|delete|take off|get rid of)\b/.test(t) || /\b(bigger|smaller|larger)\b/.test(t))) return partChange(pr, t, col);
    }
    // ---- delete
    if (/^\s*(delete|remove|erase|get rid of|throw away|take away)\b/.test(t) || /\b(delete|remove|erase) (it|that|this|them|the)\b/.test(t)) {
      if (!B.length) return { t: "There's nothing to delete." };
      const ids = refBodies(t);
      const names = nameList(ids);
      store.update((d) => { d.bodies = d.bodies.filter((b) => !ids.includes(b.id)); }, "Chat: delete " + names);
      ctx.focus = [];
      return { t: `Deleted ${names}.`, c: ["Undo", "Make something new"] };
    }
    // ---- combine
    if (/\b(combine|merge|join|group|weld|glue|stick) (them|it|all|everything|these|those|the)\b|\b(combine|merge|join|group)\s*$/.test(t)) {
      const ids = /\b(all|everything)\b/.test(t) ? B.map((b) => b.id) : (app.sel && app.sel.length > 1 ? app.sel.slice() : ctx.lastMade && ctx.lastMade.length > 1 ? ctx.lastMade : B.map((b) => b.id));
      if (ids.length < 2) return { t: "There's only one thing, so there's nothing to combine with. Make another shape first?", c: ["Add a cylinder", "Add a sphere"] };
      const combined = (gid) => {
        if (!gid) return { t: "I couldn't combine those bodies. Select at least two existing bodies and try again." };
        focus([gid]);
        return { t: `Combined ${ids.length} things into one${B.some((b) => b.hole) ? " (holes cut out of the solids)" : ""}.`, c: ["Make it hollow", "Round the corners", "Undo"] };
      };
      const group = groupBodiesChecked(app, ids, { label: "Chat: combine" });
      return group?.then ? group.then(combined, error => ({ t: `I couldn't combine those bodies. ${error.message}` })) : combined(group);
    }
    // ---- rename
    const rn = text.match(/\b(?:call|name|rename)\s+(?:it|that|this|the \w+)?\s*(?:to|as)?\s*["“]?([A-Za-z0-9][\w -]{0,30}?)["”]?\s*$/i);
    if (rn && !/\b(make|create|tag|plate|sign)\b/i.test(text)) {
      const ids = refBodies(t); if (!ids.length) return { t: "There's nothing to name yet." };
      store.update((d) => { const b = findBody(d, ids[0]); if (b) b.name = rn[1].trim(); }, "Chat: rename");
      return { t: `Renamed it "${rn[1].trim()}".` };
    }
    // ---- a hole
    if (/\bholes?\b/.test(t) && !findRecipe(t)) return addHoles(text, t, dims);
    // ---- parts made by the program's tools: hinges, gears, bolts, nuts, screws, washers…
    { const r = partFollow(text, t) || partsIntent(text, t, dims, col); if (r) return r; }
    // ---- hollow
    if (/\b(hollow|shell|empty (it|inside)|open (top|it up))\b/.test(t) && !findRecipe(t)) {
      if (!B.length) return { t: "Make something first, then I can hollow it out.", c: ["A box 40 x 30 x 20", "A cylinder"] };
      const ids = refBodies(t), th = dims.t || (parseNums(text, DU()).nums.find((n) => !n.pct) || {}).mm || 2;
      const askClosed = /\b(closed|all (the )?way round|sealed|no opening|inside)\b/.test(t) && !/\bopen\b/.test(t);
      const already = ids.filter((id) => { const b = findBody(store.doc, id); return b && ((b.node.t === "group" && b.node.children.some((c) => c.hole && c.name === "Hole" && c.node.t === "prim" && ["cylinder", "box", "prism", "cone", "hemisphere"].includes(c.node.kind) && approxBox(c.node, new THREE.Matrix4()).getSize(new THREE.Vector3()).x > 0.5 * mainBox(b).getSize(new THREE.Vector3()).x)) || (b.node.mods || []).some((m) => m.t === "shell")); });
      if (already.length === ids.length) return { t: `${nameList(ids)} is already hollow. Want the walls thicker or thinner?`, c: ["Thicker walls", "Thinner walls"] };
      let rounded = 0;
      store.update((d) => {
        for (const id of ids) {
          const b = findBody(d, id); if (!b || already.includes(id)) continue;
          // a round top (a ball, a dome, a point) has no flat face to open: hollowed closed all round
          const closed = askClosed || !flatTop(b);
          if (closed && !askClosed) rounded++;
          const bb = boxOf(b), Minv = new THREE.Matrix4().fromArray(b.m).invert();
          const top = new THREE.Vector3((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, bb.max.z).applyMatrix4(Minv);
          b.node.mods = b.node.mods || [];
          b.node.mods.push({ id: uid("f"), seq: nextSeq(d), t: "shell", g: 90, th, faces: closed ? [] : [{ c: [r1(top.x), r1(top.y), r1(top.z)] }], dir: "in" });
        }
      }, "Chat: hollow");
      return { t: `Hollowed ${nameList(ids)} with ${say1(th)} walls${askClosed ? ", closed all round" : rounded === ids.length ? ", closed all round (its top is round, so there's no flat face to leave open)" : rounded ? ", open at the top (round-topped ones are closed all round)" : ", open at the top"}. It's a Shell step in the timeline.`, c: ["Thicker walls", "Make it closed", "Undo"] };
    }
    // ---- text on it
    if ((/\b(write|engrave|emboss|carve|put|add|print)\b.*\b(text|name|word|words|letters|initials|number|says?|saying)\b|\b(text|name|letters)\s+on\b/.test(t) || (/\b(write|engrave|emboss|carve|spell)\b/.test(t) && quoted(text)) || /^\s*(write|engrave|emboss|carve)\s+\S+\s+(on|into)\b/.test(t)) && B.length && !findRecipe(t)) return addText(/["“”']/.test(text) ? text : text.replace(/^\s*(write|engrave|emboss|carve)\s+(\S+)/i, '$1 "$2"'), t, dims);
    // ---- making something new
    const rec = findRecipe(t), prim = findPrim(t);
    const wantsNew = VERB_MAKE.test(t) || /^\s*(an?|the|some|\d+)\s/.test(t) || !B.length;
    if ((rec || prim) && (wantsNew || !/\b(it|that|this|them)\b/.test(t)) && !(refersExisting(t) && !/\b(another|a new|one more|an? (\w+ )?(\d+|small|big|little|large))\b/.test(t) && !/^\s*(add|put|place|insert)\b/.test(t))) {
      // "put a sphere on top of the box": a new thing where it was asked
      return makeNew(text, t, dims, col, rec, prim);
    }
    // ---- changing what is there
    if (B.length) {
      const r = modify(text, t, dims, col);
      if (r) return r;
    }
    // ---- not understood: the closest words it knows
    const vocab = [...RECIPE_OF.keys(), ...PRIM_OF.keys()].filter((w) => !w.includes(" "));
    const guesses = [];
    for (const w of words(t)) { if (w.length < 4 || /^(make|made|please|want|would|could|like|with|that|this|some|have|need|what|they|them|give|build|create|draw|design)$/.test(w)) continue; let b = null; const near = vocab.map((v) => ({ v, d: lev(w, v) })).filter((x) => x.d <= 2 && x.v !== w).sort((a, b) => a.d - b.d); guesses.push(...near.slice(0, 3).map((x) => x.v)); void b; }
    if (guesses.length) { const g2 = [...new Set(guesses)].slice(0, 3); return { t: `I'm not sure what you mean. Did you mean ${g2.map((g) => `"${g}"`).join(" or ")}?`, c: [...g2.map((g) => `Make a ${g}`), "What can you make?"] }; }
    // ---- not something to build from shapes, but one of the program's tools does it
    { const tl = findTools(t, false); if (tl.length) return offerTool(tl, `I can't build that from words alone, but the ${tl[0].label} tool does it (${tl[0].group}).`); }
    const noun = words(t).filter((w) => w.length > 3 && !/^(make|create|build|please|want|would|could|like|with|that|this|some|have|need)$/.test(w)).pop();
    return { t: noun && VERB_MAKE.test(t) ? `I don't know how to make a "${noun}" yet. I can build it from shapes with you: tell me the main shape first (for example "a cylinder 40 wide and 80 tall"), then add the parts one by one. Or pick one of these:` : "I didn't quite get that. Try telling me a thing to make and its size, or a change like 'make it bigger' or 'round the corners'.", c: ["What can you make?", "A box 40 x 30 x 20", "A mug", "A robot"] };
  }

  // "the roof", "the wheels": parts of something made, by name (the most recent first)
  function partRef(t) {
    const B = store.doc.bodies.filter((b) => !b.hidden && b.node.t === "group");
    for (let i = B.length - 1; i >= 0; i--) {
      const b = B[i];
      // only parts with names of their own (a handle, a roof), not plain shapes
      const generic = new Set(Object.values(PRIM_SAY));
      const names = [...new Set(b.node.children.filter((c) => c.name && !c.hole && !generic.has(c.name)).map((c) => c.name))];
      for (const n of names) if (new RegExp("\\bthe " + n + "s?\\b").test(t) && !new RegExp("\\bthe " + n + "s? on\\b").test(t) && b.name.toLowerCase().replace(/\s\d+$/, "") !== n) return { id: b.id, name: n, body: b.name };
    }
    return null;
  }
  function partChange(pr, t, col) {
    const k = /\b(smaller)\b/.test(t) ? 0.8 : 1.25;
    const resizeIt = !col && /\b(bigger|smaller|larger)\b/.test(t);
    store.update((d) => {
      const b = findBody(d, pr.id); if (!b) return false;
      if (col) {
        // a body shows one color, so the part becomes a body of its own in the new color
        const M = new THREE.Matrix4().fromArray(b.m);
        for (const c of b.node.children.filter((c) => c.name === pr.name && !c.hole)) {
          d.bodies.push({ id: uid("b"), name: nextName(d, cap(pr.name)), seq: nextSeq(d), color: col.hex, hole: false, hidden: false, m: M.clone().multiply(new THREE.Matrix4().fromArray(c.m)).toArray(), node: c.node });
        }
        b.node.children = b.node.children.filter((c) => !(c.name === pr.name && !c.hole));
        if (b.node.children.length === 1 && !b.node.children[0].hole && !(b.node.mods || []).length) { const only = b.node.children[0]; b.m = M.multiply(new THREE.Matrix4().fromArray(only.m)).toArray(); b.node = only.node; }
      }
      else if (resizeIt) { for (const c of b.node.children) if (c.name === pr.name && c.node.t === "prim") { const p = c.node.p; for (const a of ["w", "d", "h", "tube"]) if (p[a]) p[a] *= k; } }
      else b.node.children = b.node.children.filter((c) => c.name !== pr.name);
    }, col ? `Chat: ${pr.name} ${col.n}` : resizeIt ? `Chat: ${pr.name} ${k > 1 ? "bigger" : "smaller"}` : `Chat: remove the ${pr.name}`);
    focus([pr.id]);
    const pl = /s$/.test(pr.name) ? pr.name : pr.name;
    return { t: col ? `Made the ${pl}${/s$/.test(pl) ? "" : /\bthe \w+s\b/.test(t) ? "s" : ""} ${col.n}.` : resizeIt ? `Made the ${pl} of ${pr.body} ${k > 1 ? "bigger" : "smaller"}.` : `Removed the ${pl} from ${pr.body}.`, c: ["Undo", "Make it bigger", "Another color"] };
  }
  // ---- labelled features: "round A-E2 2 mm", "push A-F3 out 5", "make A-H1 8 mm", "sketch on F2"
  function featureRefs(text) {
    const refs = [];
    let rest = text;
    const take = (re, fn) => { rest = rest.replace(re, (...m) => { refs.push(fn(m)); return " "; }); };
    take(/\b([A-Za-z]{1,2})\s*-\s*([FEHfeh])\s*(\d+)\b/g, (m) => `${m[1].toUpperCase()}-${m[2].toUpperCase()}${m[3]}`);
    take(/\b([A-Z]{1,2})([FEH])(\d+)\b/g, (m) => `${m[1]}-${m[2]}${m[3]}`);
    take(/\b(?:(face|edge|hole)s?\s+)?([FEHfeh])(\d+)\b/g, (m) => `${m[2].toUpperCase()}${m[3]}`);
    take(/\b(face|edge|hole)\s*(?:number\s*|#\s*)?(\d+)\b(?!\s*(?:mm|cm|m\b|in\b|inch|inches|"|millim|centim|wide|across|deep|diameter|dia\b|x\b|by\b|%))/gi, (m) => `${m[1][0].toUpperCase()}${m[2]}`);
    return { refs, rest };
  }
  function featureCmd(text, t, fr) {
    const L = app.labels;
    if (!L) return null;
    const fallback = ctx.focus.length === 1 ? ctx.focus[0] : null;
    if (!fr.refs.length) {
      const ids = refBodies(t); if (!ids.length) return { t: "There's nothing in the design yet." };
      const lines = ids.slice(0, 4).map((id) => { const sm = L.summary(id), b = findBody(store.doc, id); return sm ? `${sm.letter} · ${b.name}: faces ${sm.letter}-F1 to ${sm.letter}-F${sm.faces}, edges ${sm.letter}-E1 to ${sm.letter}-E${sm.edges}${sm.holes.length ? ", holes " + sm.holes.join(", ") : ", no holes"}.` : `${b.name} is still building.`; });
      if (!L.on) L.setOn(true);
      return { t: lines.join("\n") + "\nThe labels are on in the view, so you can see which is which.", c: ["Round all the edges", "Make it hollow"] };
    }
    const found = [];
    for (const r of fr.refs) {
      const f = L.find(r, fallback);
      if (!f) continue;
      if (f.error === "which") return { t: `Which body is ${r} on? Put its letter in front, like A-${r}. (Turn on Labels to see the letters.)`, c: ["Turn the labels on"], ...ask((a, low) => { if (/label/.test(low)) { L.setOn(true); return { t: "Labels are on. Now tell me again with the letter, like A-" + r + "." }; } return undefined; }) };
      if (f.error === "building") return { t: "That body is still being built. Give it a moment and try again." };
      if (f.error === "none") return { t: `There's no ${f.name}: that body has ${f.max} ${f.kind}${f.max === 1 ? "" : "s"}.${L.on ? "" : " Turn on Labels to see them."}`, c: L.on ? [] : ["Turn the labels on"] };
      found.push(f);
    }
    if (!found.length) return null;
    L.flash(found[0]);
    focus([...new Set(found.map((f) => f.body))]);
    const low = " " + fr.rest.toLowerCase().replace(/[?!]+/g, " ").replace(/\s+/g, " ") + " ";
    const nums = parseNums(fr.rest, DU()).nums.filter((n) => !n.pct);
    const n0 = nums[0];
    const col = findColor(low);
    const names = found.map((f) => f.name).join(", ");
    const kinds = new Set(found.map((f) => f.kind));
    const byBody = (list) => { const m = new Map(); for (const f of list) { if (!m.has(f.body)) m.set(f.body, []); m.get(f.body).push(f); } return m; };
    const mod = (doc, id, m) => { const b = findBody(doc, id); if (!b) return; b.node.mods = b.node.mods || []; b.node.mods.push({ id: uid("f"), seq: nextSeq(doc), ...m }); };
    const faceRef = (f) => (f.info.n ? { c: f.info.c, t: f.info.t, n: f.info.n } : { c: f.info.c, t: f.info.t });
    const after = " The labels renumber after a change, so check the new ones before the next step.";
    // just pointing at it
    if (/\b(where|which|show|point|highlight|find|what is|what's)\b/.test(low) && !/\b(make|round|push|pull|hole|color|colour)\b/.test(low)) return { t: `${names} is lit up in the view${found[0].bodyName ? ` (on ${found[0].bodyName})` : ""}.` };
    // ---- edges
    if (kinds.has("edge") && /\b(round|fillet|smooth|soften|curve|chamfer|bevel|angle)\b/.test(low)) {
      const edges = found.filter((f) => f.kind === "edge");
      const cham = /\b(chamfer|bevel|angle)\b/.test(low);
      const r = n0 ? n0.mm : 1;
      store.update((d) => { for (const [id, list] of byBody(edges)) mod(d, id, cham ? { t: "chamfer", edges: list.map((f) => f.info), d: r } : { t: "fillet", edges: list.map((f) => f.info), r }); }, `Chat: ${cham ? "chamfer" : "round"} ${edges.map((f) => f.name).join(", ")}`);
      return { t: `${cham ? "Chamfered" : "Rounded"} ${edges.map((f) => f.name).join(", ")} by ${say1(r)}${n0 ? "" : " (say a size to change it, like '3 mm')"}. It's a ${cham ? "Chamfer" : "Fillet"} step in the timeline.${after}`, c: ["Undo", cham ? "Make it a fillet" : "Bigger rounding"] };
    }
    // ---- holes
    if (kinds.has("hole")) {
      const holes = found.filter((f) => f.kind === "hole");
      if (/\b(fill|remove|delete|close|plug|get rid)\b/.test(low)) {
        store.update((d) => { for (const [id, list] of byBody(holes)) mod(d, id, { t: "smartremove", faces: list.flatMap((f) => f.faces.map((fi) => { const q = f.src.data.faceInfo[fi]; return { c: q.c, t: q.t }; })), grow: "feature", size: "medium", method: "auto" }); }, "Chat: fill " + holes.map((f) => f.name).join(", "));
        return { t: `Filled ${holes.map((f) => f.name).join(", ")}.${after}`, c: ["Undo"] };
      }
      let nr = null;
      if (n0) nr = (/\bradius\b/.test(low) ? n0.mm : n0.mm / 2);
      else if (/\b(bigger|larger|wider)\b/.test(low)) nr = holes[0].r * 1.25;
      else if (/\b(smaller|narrower|tighter)\b/.test(low)) nr = holes[0].r * 0.8;
      if (nr != null) {
        let bad = false;
        store.update((d) => { for (const f of holes) { const dr = nr - f.r; if (nr <= 0.05) { bad = true; continue; } mod(d, f.body, { t: "offset", g: 90, d: -dr, faces: f.faces.map((fi) => { const q = f.src.data.faceInfo[fi]; return { c: q.c, t: q.t }; }) }); } if (bad && holes.length === 1) return false; }, "Chat: hole " + holes.map((f) => f.name).join(", ") + " " + say1(nr * 2));
        return bad && holes.length === 1 ? { t: "That size is too small for a hole." } : { t: `${holes.map((f) => f.name).join(", ")} ${holes.length > 1 ? "are" : "is"} ${say1(nr * 2)} across now (was ${say1(holes[0].r * 2)}). It's an Offset face step in the timeline.${after}`, c: ["Undo", "Fill it"] };
      }
      return { t: `${holes.map((f) => f.name).join(", ")} is ${say1(holes[0].r * 2)} across. What should change: a new size (like '8 mm'), bigger, smaller, or fill it?`, c: ["Bigger", "Smaller", "Fill it"], ...ask((a) => featureCmd(a + " " + holes.map((f) => f.name).join(" "), " " + a.toLowerCase() + " ", featureRefs(a + " " + holes.map((f) => f.name).join(" ")))) };
    }
    // ---- faces
    const faces = found.filter((f) => f.kind === "face");
    if (!faces.length) return { t: `What should I do with ${names}? For an edge: 'round it 2 mm' or 'chamfer it 1 mm'.`, c: ["Round it 2 mm", "Chamfer it 1 mm"], ...ask((a) => featureCmd(a + " " + names, " " + a.toLowerCase() + " ", featureRefs(a + " " + names))) };
    const f0 = faces[0], flat = f0.info.t === "PLANE";
    if (/\bsketch\b/.test(low)) {
      if (!flat) return { t: `${f0.name} is curved; sketches go on flat faces. Pick a flat one.` };
      if (app.mode !== "advanced") app.setMode("advanced");
      const ok = app.sketchOnFace && app.sketchOnFace(f0.body, f0.fi);
      return ok ? { t: `A new sketch is open on ${f0.name}. Draw on it, then Finish sketch; Extrude can then push or cut it.` } : { t: `I couldn't start a sketch on ${f0.name}.` };
    }
    if (col) {
      store.update((d) => { for (const f of faces) { const b = findBody(d, f.body); if (!b) continue; const a = (b.appearance = { ...(b.appearance || {}) }); const ref = faceRef(f); a.faces = (a.faces || []).filter((x) => !(x.t === ref.t && Math.hypot(x.c[0] - ref.c[0], x.c[1] - ref.c[1], x.c[2] - ref.c[2]) < 1e-6)); a.faces.push({ ...ref, mat: "paint", color: col.hex }); } }, `Chat: ${names} ${col.n}`);
      return { t: `Colored ${names} ${col.n}${app.mode === "advanced" ? "" : " (face colors show in Advanced, and in a 3MF export)"}.`, c: ["Undo"] };
    }
    if (/\b(holes?|drill)\b/.test(low)) {
      if (!flat) return { t: `${f0.name} is curved; holes are drilled into flat faces. Pick a flat one.` };
      if (!n0) return { t: `How wide should the hole in ${f0.name} be?`, c: ["3 mm", "5 mm", "10 mm"], ...ask((a) => { const n = parseNums(a, DU()).nums[0]; if (!n) return { t: "I need a number, like 5 mm.", keep: true }; return featureCmd(`hole ${n.mm} mm in ${names}`, ` hole ${n.mm} mm in `, featureRefs(`hole ${n.mm} mm in ${names}`)); }) };
      const deep = nums.find((n) => n !== n0);
      const blind = /\bdeep\b/.test(low) && deep;
      store.update((d) => { for (const [id, list] of byBody(faces.filter((f) => f.info.t === "PLANE"))) mod(d, id, { t: "hole", g: 90, kind: "simple", dia: n0.mm, through: !blind, depth: blind ? deep.mm : 10, at: list.map((f) => ({ p: f.info.c, n: f.info.n })) }); }, `Chat: hole in ${names}`);
      return { t: `Drilled a ${say1(n0.mm)} hole ${blind ? say1(deep.mm) + " deep" : "right through"} in the middle of ${names}. It's a Hole step in the timeline.${after}`, c: ["Undo", "Make the hole bigger"] };
    }
    if (/\b(open|hollow|shell)\b/.test(low)) {
      const th = n0 ? n0.mm : 2;
      store.update((d) => { for (const [id, list] of byBody(faces)) mod(d, id, { t: "shell", g: 90, th, faces: list.map((f) => ({ c: f.info.c })), dir: "in" }); }, `Chat: hollow, ${names} open`);
      return { t: `Hollowed it with ${say1(th)} walls, leaving ${names} open.${after}`, c: ["Undo", "Thicker walls"] };
    }
    if (/\b(remove|delete|get rid of|fill)\b/.test(low)) {
      store.update((d) => { for (const [id, list] of byBody(faces)) mod(d, id, { t: "smartremove", faces: list.map(faceRef), grow: "feature", size: "medium", method: "auto" }); }, `Chat: remove ${names}`);
      return { t: `Removed the feature at ${names} (the faces around it close up). If that took more than you wanted, Undo.${after}`, c: ["Undo"] };
    }
    const txt = quoted(text);
    if (txt && /\b(write|text|emboss|engrave|carve|says?|letters?)\b/.test(low)) {
      if (!flat) return { t: `${f0.name} is curved; for text on a curved face use Emboss text in Advanced (Decorate).` };
      const cut = /\b(engrave|carve|cut|into)\b/.test(low);
      const M = new THREE.Matrix4().fromArray(f0.src.m), N = new THREE.Vector3(...f0.info.n).transformDirection(M).normalize();
      const P0 = new THREE.Vector3(...f0.info.c).applyMatrix4(M);
      const up = Math.abs(N.z) > 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
      const X = new THREE.Vector3().crossVectors(up, N).normalize(), Y = new THREE.Vector3().crossVectors(N, X);
      const depth = 1.5, area = f0.area, size = Math.max(3, Math.min(Math.sqrt(area) * 0.8 / (txt.length * 0.72), Math.sqrt(area) * 0.4));
      const W = new THREE.Matrix4().makeBasis(X, Y, N).setPosition(P0.clone().addScaledVector(N, cut ? -depth : -0.01));
      cutInto(f0.body, [{ kind: "text", p: { text: txt, size, h: depth + (cut ? 1 : 0), font: "sans" }, mw: W.toArray(), hole: cut }], `Chat: text "${txt}" on ${f0.name}`);
      return { t: `${cut ? "Cut" : "Raised"} "${txt}" on ${f0.name}.${after}`, c: ["Undo", cut ? "Raise the letters" : "Cut the letters in"] };
    }
    // push / pull
    const inward = /\b(push|in|inward|inwards|lower|down|shrink|thinner|shorter|cut|deeper)\b/.test(low);
    const outward = /\b(pull|out|outward|outwards|raise|up|extrude|grow|thicker|taller|extend|longer|move)\b/.test(low);
    if (inward || outward || n0) {
      if (!n0) return { t: `How far should ${names} move ${inward ? "in" : "out"}?`, c: ["2 mm", "5 mm", "10 mm"], ...ask((a) => featureCmd(`${inward ? "push" : "pull"} ${names} ${a}`, ` ${inward ? "push" : "pull"} ${a.toLowerCase()} `, featureRefs(`${inward ? "push" : "pull"} ${names} ${a}`))) };
      const dd = (inward && !/\bout\b/.test(low) ? -1 : 1) * Math.abs(n0.mm);
      store.update((d) => { for (const [id, list] of byBody(faces)) mod(d, id, { t: "offset", g: 90, d: dd, faces: list.map(faceRef) }); }, `Chat: ${dd > 0 ? "pull" : "push"} ${names} ${say1(Math.abs(dd))}`);
      return { t: `${dd > 0 ? "Pulled" : "Pushed"} ${names} ${dd > 0 ? "out" : "in"} by ${say1(Math.abs(dd))}. It's an Offset face step in the timeline.${after}`, c: ["Undo", dd > 0 ? "Pull it out 5 more" : "Push it in 5 more"] };
    }
    const q = f0.info;
    return { t: `${f0.name} is a ${flat ? "flat" : q.t === "CYLINDRE" ? "round" : "curved"} face of ${f0.bodyName} (lit up in the view). I can: color it, push or pull it ('pull it out 5 mm'), ${flat ? "drill a hole in it, sketch on it, write text on it, " : ""}leave it open while hollowing ('hollow with it open'), or remove it.`, c: flat ? ["Pull it out 5 mm", "Drill a 5 mm hole", "Sketch on it", "Make it red"] : ["Pull it out 2 mm", "Make it red"], ...ask((a) => featureCmd(a.replace(/\bit\b/, names) + " " + names, " " + a.toLowerCase() + " ", featureRefs(a + " " + names))) };
  }
  function makeNew(text, t, dims, col, rec, prim) {
    const nums = parseNums(text, DU()).nums;
    // how many: "3 cubes", "four legs"
    let count = 1;
    const tq = t.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\b/g, (w) => String(NUMW[w]));
    const qm = tq.match(/\b(\d+|a couple of|a pair of|a few|several|a dozen)\s+(?:(?:small|big|little|large|tall|short|tiny|huge|round|square|[a-z]+ish|red|blue|green|yellow|orange|purple|pink|black|white|grey|gray|gold|silver|brown) )*(\w+)/);
    if (qm && !new RegExp("\\b(height|width|depth|length|tall|wide|deep|long|size|diameter|radius|thick|thickness|of|is|by|x)\\s*$").test(tq.slice(0, qm.index))) { const n = /couple|pair/.test(qm[1]) ? 2 : /few/.test(qm[1]) ? 3 : /several/.test(qm[1]) ? 4 : /dozen/.test(qm[1]) ? 12 : +qm[1]; const w = sing(qm[2]); if ((PRIM_OF.has(w) || RECIPE_OF.has(w) || RECIPE_OF.has(qm[2])) && n >= 1 && n <= 50 && !nums.some((x) => x.v === n && x.unit)) count = n; }
    // size words
    let scale = /\b(tiny|very small|mini)\b/.test(t) ? 0.4 : /\b(small|little)\b/.test(t) ? 0.65 : /\b(huge|giant|very big|enormous)\b/.test(t) ? 2.5 : /\b(big|large)\b/.test(t) ? 1.6 : 1;
    // a lone size: "a 30 mm cube", "a ball 40 mm"
    const lone = nums.filter((n) => !n.pct && !n.deg && n.v !== count);
    const o = { ...dims, text: quoted(text) };
    if (!o.w && !o.d && !o.h && !o.dia && !o.size && lone.length === 1 && (lone[0].unit || lone[0].v >= 3)) o.size = lone[0].mm;
    let spec;
    if (rec) {
      const opts = { ...o };
      if (o.size && !o.h && !o.w) { opts.h = o.size; }
      spec = rec.make(opts);
      if (scale !== 1 && !o.w && !o.h && !o.dia) spec = scaleSpec(spec, scale);
      ctx.lastRecipe = rec;
    } else {
      const k = prim.k, def = PRIM_DEFAULTS[k];
      const p = { ...def };
      if (k === "text") {
        const txt = o.text || quoted(text) || "TEXT";
        p.text = txt; if (o.h) p.h = o.h; if (o.size) p.size = o.size;
      } else {
        const s = o.size || 20 * scale;
        p.w = o.w || o.dia || s; p.d = o.d || o.dia || (o.w && !o.dia && ["sphere", "cylinder", "cone", "torus", "tube", "hemisphere", "prism", "star", "gem"].includes(k) ? o.w : s); p.h = o.h || (k === "hemisphere" ? p.w / 2 : ["star", "heart", "arrow"].includes(k) ? 5 : s);
        if (prim.w === "disc" || prim.w === "disk" || prim.w === "coin" || prim.w === "puck") { p.h = o.h || Math.max(2, p.w / 8); }
        if (prim.w === "plate" || prim.w === "slab" || prim.w === "board" || prim.w === "tile") { p.h = o.h || o.t || 4; if (!o.w) { p.w = 60 * scale; p.d = o.d || 40 * scale; } }
        if (prim.w === "rod" || prim.w === "peg" || prim.w === "dowel" || prim.w === "post" || prim.w === "pillar" || prim.w === "column") { p.h = o.h || 60 * scale; p.w = p.d = o.dia || o.w || 8 * scale; }
        if (k === "sphere" && (o.dia || o.size)) p.w = p.d = p.h = o.dia || o.size;
        if (k === "prism") p.sides = /octagon/.test(t) ? 8 : /pentagon/.test(t) ? 5 : /triangle/.test(t) ? 3 : 6;
        if (k === "torus") { p.tube = o.t || Math.max(2, p.w / 5); p.h = p.tube; }
        if (k === "tube") p.wall = o.t || 2;
        if (/\b(rounded|round(ed)? (corners|edges))\b/.test(t) && "r" in def) p.r = Math.min(p.w, p.d, p.h) / 6;
      }
      spec = { name: cap(PRIM_SAY[k]), parts: [{ kind: k, p, pos: [0, 0, 0], rot: [0, 0, 0], hole: /\b(as a hole|hole shape)\b/.test(t) }], say: describePrim(k, p) };
    }
    if (col) spec.color = col.hex;
    // where: on top of / next to / under something that is there
    const where = placeRelative(t, spec);
    const made = [];
    for (let i = 0; i < count; i++) {
      const s2 = { ...spec };
      if (where) { s2.at = [where.at[0] + i * (where.step || 0), where.at[1]]; s2.z = where.z; }
      else if (i > 0) { s2.at = null; }
      made.push(...build(s2, `Chat: ${count > 1 ? count + " × " : ""}${spec.name.toLowerCase()}`));
    }
    focus(made);
    ctx.lastMade = made;
    const nm = count > 1 ? `${count} ${spec.name.toLowerCase()}${/(s|x|ch|sh)$/.test(spec.name) ? "es" : "s"}` : spec.say || spec.name.toLowerCase();
    const follow = (rec ? spec.next : ["Make it bigger", "Round the corners", "Make it hollow", "Add a hole"]).slice();
    if (!col) follow.push("Make it blue");
    const q = rec && rec.name === "Keychain" && !o.text ? " What should it say?" : rec && rec.name === "Name plate" && !o.text ? " What name should it show?" : "";
    const reply = { t: `Made ${nm}${where ? " " + where.say : ""}${col ? " in " + col.n : ""}. It's in the timeline as ${made.length > 1 ? made.length + " new bodies" : "a new body"}${spec.separate && count === 1 ? " (the lid is printed upside down, lip up)" : ""}.${q || " What would you like to change?"}`, c: follow };
    if (q) Object.assign(reply, { c: ["SAM", "MY NAME", "No text"] }, ask((a) => { if (/^no text$/i.test(a.trim())) return { t: "OK, no text." }; return setText(made, a.trim().replace(/^["']|["']$/g, "")); }));
    return reply;
  }
  function describePrim(k, p) {
    if (k === "text") return `the text "${p.text}"`;
    if (["sphere"].includes(k)) return `a ball ${say1(p.w)} across`;
    if (["cylinder", "cone", "tube", "torus", "hemisphere"].includes(k) && p.w === p.d) return `a ${PRIM_SAY[k]} ${say1(p.w)} across and ${say1(p.h)} tall`;
    return `a ${PRIM_SAY[k]} ${say1(p.w)} × ${say1(p.d)} × ${say1(p.h)}`;
  }
  function scaleSpec(spec, k) {
    return { ...spec, parts: spec.parts.map((pt) => ({ ...pt, pos: pt.pos.map((v) => v * k), p: Object.fromEntries(Object.entries(pt.p).map(([a, v]) => [a, typeof v === "number" && !["sides", "points", "turns", "inner"].includes(a) ? v * k : v])) })) };
  }
  function placeRelative(t, spec) {
    const m = t.match(/\b(on top of|on|onto|above|under|below|beneath|next to|beside|left of|right of|to the left of|to the right of|behind|in front of)\s+(the\s+)?([a-z][a-z ]*?)\s*$/) || t.match(/\b(on top of|onto|above|under|below|beneath|next to|beside|to the left of|to the right of|left of|right of|behind|in front of)\s+(the\s+)?([a-z]+(?: \d+)?)\b/);
    if (!m) {
      // "a star on top": on top of what was just made (or picked)
      if (!/\b(on top|on it|on that)\b/.test(t) || !store.doc.bodies.length) return null;
      const tid = (app.sel && app.sel.length ? app.sel : ctx.focus.length ? ctx.focus : [store.doc.bodies[store.doc.bodies.length - 1].id]);
      const tb = new THREE.Box3(); let nm = ""; for (const id of tid) { const b = findBody(store.doc, id); if (b) { tb.union(boxOf(b)); nm = nm || b.name; } }
      if (tb.isEmpty()) return null;
      const c = tb.getCenter(new THREE.Vector3());
      return { at: [c.x, c.y], z: tb.max.z, say: `on top of ${nm}`, step: 25 };
    }
    const ids = refBodies(" the " + m[3] + " ");
    const target = ids.length ? findBody(store.doc, ids[ids.length - 1]) : null;
    if (!target || (ctx.lastMade && false)) return null;
    const bb = boxOf(target), c = bb.getCenter(new THREE.Vector3());
    const sb = new THREE.Box3(); for (const pt of spec.parts) if (!pt.hole) sb.union(approxBox({ t: "prim", kind: pt.kind, p: { ...PRIM_DEFAULTS[pt.kind], ...pt.p } }, new THREE.Matrix4().fromArray(matOf(pt.pos, pt.rot))));
    const sw = sb.isEmpty() ? 20 : sb.max.x - sb.min.x, sd = sb.isEmpty() ? 20 : sb.max.y - sb.min.y, sh = sb.isEmpty() ? 20 : sb.max.z - sb.min.z;
    const rel = m[1];
    if (/on|onto|above|top/.test(rel) && !/front/.test(rel)) return { at: [c.x, c.y], z: bb.max.z, say: `on top of ${target.name}`, step: sw + 5 };
    if (/under|below|beneath/.test(rel)) return { at: [c.x, c.y], z: Math.max(0, bb.min.z - sh), say: `under ${target.name}`, step: sw + 5 };
    if (/left/.test(rel)) return { at: [bb.min.x - 5 - sw / 2, c.y], z: bb.min.z, say: `left of ${target.name}`, step: -(sw + 5) };
    if (/behind/.test(rel)) return { at: [c.x, bb.max.y + 5 + sd / 2], z: bb.min.z, say: `behind ${target.name}`, step: sw + 5 };
    if (/front/.test(rel)) return { at: [c.x, bb.min.y - 5 - sd / 2], z: bb.min.z, say: `in front of ${target.name}`, step: sw + 5 };
    return { at: [bb.max.x + 5 + sw / 2, c.y], z: bb.min.z, say: `next to ${target.name}`, step: sw + 5 };
  }

  function addHoles(text, t, dims) {
    const B = store.doc.bodies.filter((b) => !b.hidden);
    if (!B.length) return { t: "Make something first, then I can put holes in it.", c: ["A box 40 x 30 x 20", "A name plate"] };
    const ids = refBodies(t.replace(/\bholes?\b/g, " "));
    // several picked (a robot's parts): the biggest one
    const vol = (id) => { const s3 = boxOf(findBody(store.doc, id)).getSize(new THREE.Vector3()); return s3.x * s3.y * s3.z; };
    const target = findBody(store.doc, ids.length > 1 ? ids.slice().sort((a, b) => vol(b) - vol(a))[0] : ids[0]);
    const nums = parseNums(text, DU()).nums;
    let count = 1; const qm = t.match(/\b(\d+|two|three|four|a couple of|a pair of)\s+(?:\w+\s)?holes\b/); if (qm) count = /couple|pair/.test(qm[1]) ? 2 : +qm[1] || 2;
    if (/\b(corners|each corner|four corners)\b/.test(t)) count = 4;
    // the size: a number with a unit first; a bare number only if it isn't the count ("4 holes")
    let skip = !!qm && /^\d+$/.test(qm[1]);
    const bare = nums.filter((n) => { if (n.pct || !(n.mm > 0)) return false; if (skip && n.v === count && !n.unit) { skip = false; return false; } return true; });
    const dia = dims.dia || (nums.find((n) => !n.pct && n.unit && n.mm > 0) || bare[0] || {}).mm || null;
    if (!dia) {
      return { t: `How wide should the hole${count > 1 ? "s" : ""} be?`, c: [getUnit() === "in" ? "1/8 in" : "3 mm", getUnit() === "in" ? "1/4 in" : "5 mm", getUnit() === "in" ? "1/2 in" : "10 mm"], ...ask((a) => { const n = parseNums(a, DU()).nums[0]; if (!n) return { t: "I need a number, like 5 mm.", keep: true }; return addHoles(text + " " + n.mm + " mm diameter", t + ` ${n.mm} mm diameter `, { ...dims, dia: n.mm }); }) };
    }
    const bb = boxOf(target), c = bb.getCenter(new THREE.Vector3()), size = bb.getSize(new THREE.Vector3());
    const side = /\b(side|sideways|through the side|horizontal)\b/.test(t) ? (/\b(front|back)\b/.test(t) ? "y" : "x") : "z";
    const blind = dims.d && /\bdeep\b/.test(t) ? dims.d : null;
    const pts = [];
    if (count === 1) pts.push([c.x, c.y]);
    else if (count === 4 || /corners/.test(t)) { const mx = Math.max(dia, Math.min(size.x * 0.12, 10)) + dia / 2, my = Math.max(dia, Math.min(size.y * 0.12, 10)) + dia / 2; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push([c.x + a * (size.x / 2 - mx), c.y + b * (size.y / 2 - my)]); }
    else { const span = (side === "z" ? Math.max(size.x, size.y) : side === "x" ? size.y : size.x) * 0.7; const alongX = side === "y" || (side === "z" && size.x >= size.y); for (let i = 0; i < count; i++) { const u = count === 1 ? 0 : -span / 2 + (span * i) / (count - 1); pts.push(alongX ? [c.x + u, c.y] : [c.x, c.y + u]); } }
    const parts = pts.map(([x, y]) => {
      if (side === "z") { const h = blind || size.z + 2; return { kind: "cylinder", p: { w: dia, d: dia, h, r: 0, c: 0 }, pos: [x, y, blind ? bb.max.z - blind : bb.min.z - 1], rot: [0, 0, 0], hole: true }; }
      if (side === "x") return { kind: "cylinder", p: { w: dia, d: dia, h: size.x + 2, r: 0, c: 0 }, pos: [bb.min.x - 1, y, c.z], rot: [0, 90, 0], hole: true };
      return { kind: "cylinder", p: { w: dia, d: dia, h: size.y + 2, r: 0, c: 0 }, pos: [x, bb.min.y - 1, c.z], rot: [-90, 0, 0], hole: true };
    });
    cutInto(target.id, parts, `Chat: ${count} hole${count > 1 ? "s" : ""}`);
    return { t: `Put ${count > 1 ? count + " holes" : "a hole"} ${say1(dia)} across ${blind ? say1(blind) + " deep " : "right through "}${side === "z" ? "from the top of" : "through the side of"} ${target.name}.`, c: ["Make the holes bigger", "Add holes in the corners", "Undo"] };
  }
  // new parts joined into a body (holes cut it, solids add to it): the body becomes a group
  function cutInto(id, parts, label) {
    store.update((d) => {
      const b = findBody(d, id); if (!b) return false;
      const Minv = new THREE.Matrix4().fromArray(b.m).invert();
      const kids = parts.map((pt) => ({ node: { t: "prim", kind: pt.kind, p: { ...PRIM_DEFAULTS[pt.kind], ...pt.p }, mods: [] }, m: Minv.clone().multiply(new THREE.Matrix4().fromArray(pt.mw || matOf(pt.pos, pt.rot))).toArray(), hole: !!pt.hole, name: pt.hole ? "Hole" : PRIM_SAY[pt.kind], color: pt.color || b.color }));
      if (b.node.t === "group" && !(b.node.mods && b.node.mods.length) && !b.node.op) b.node.children.push(...kids);
      else b.node = { t: "group", children: [{ node: b.node, m: IDENTITY.slice(), hole: false, name: b.name, color: b.color }, ...kids], mods: [] };
    }, label);
    focus([id]);
  }
  function addText(text, t, dims) {
    const txt = quoted(text);
    const ids = refBodies(t);
    if (!txt) return { t: "What should the text say?", c: ["HELLO", "My name", "2026"], ...ask((a) => addText(`write "${a.trim()}" on it`, ` write "${a.trim().toLowerCase()}" on it `, dims)) };
    const target = findBody(store.doc, ids[ids.length - 1]);
    // the main part (a mug without its handle)
    const bb = mainBox(target), c = bb.getCenter(new THREE.Vector3()), size = bb.getSize(new THREE.Vector3());
    const cut = /\b(engrave|carve|cut|sunk|into|deboss|cut in)\b/.test(t);
    const tall = size.z > Math.max(size.x, size.y) * 0.8;
    const front = /\b(front|side|around)\b/.test(t) || ((tall || (curved(target) && size.z > 0.6 * Math.min(size.x, size.y))) && !/\b(top|lid)\b/.test(t));
    const across = front ? size.x * (curved(target) ? 0.6 : 0.85) : Math.max(size.x, size.y) * 0.8;
    const sizeTxt = Math.max(3, Math.min(across / (Math.max(1, txt.length) * 0.72), front ? size.z * 0.35 : Math.min(size.x, size.y) * 0.6));
    const depth = dims.t || 1.5;
    const pt = front
      ? (() => { const R0 = Math.min(size.x, size.y) / 2, tw = Math.min(size.x * 0.8, txt.length * sizeTxt * 0.72), sag = curved(target) ? Math.max(0, R0 - Math.sqrt(Math.max(0, R0 * R0 - (tw / 2) * (tw / 2)))) : 0;
          return { kind: "text", p: { text: txt, size: sizeTxt, h: cut ? depth + sag + 1 : depth + sag + 0.5, font: "sans" }, pos: [c.x, cut ? bb.min.y + depth + sag : bb.min.y + sag + 0.5, c.z], rot: [90, 0, 0], hole: cut }; })()
      : { kind: "text", p: { text: txt, size: sizeTxt, h: depth + (cut ? 1 : 0), font: "sans" }, pos: [c.x, c.y, cut ? bb.max.z - depth : bb.max.z - 0.01], rot: [0, 0, 0], hole: cut };
    cutInto(target.id, [pt], `Chat: text "${txt}"`);
    return { t: `${cut ? "Cut" : "Raised"} "${txt}" ${front ? "on the front" : "on top"} of ${target.name}, ${say1(depth)} ${cut ? "deep" : "high"}.`, c: [cut ? "Raise it instead" : "Cut it in instead", "Make the letters bigger", "Change the text"] };
  }
  // round sides (a mug, a can): letters on the front reach into the curve so none float in the air
  function curved(b) { let round = false; const walk = (n) => { if (n.t === "prim" && ["cylinder", "sphere", "cone", "tube", "torus", "hemisphere", "prism"].includes(n.kind)) round = true; if (n.children) for (const c of n.children) if (!c.hole) walk(c.node); }; walk(b.node); return round; }
  function setText(ids, txt) {
    let n = 0;
    store.update((d) => {
      for (const id of ids) {
        const b = findBody(d, id); if (!b) continue;
        const walk = (node) => { if (node.t === "prim" && node.kind === "text") { node.p.text = txt; n++; } if (node.children) for (const c of node.children) walk(c.node); };
        walk(b.node);
      }
    }, `Chat: text "${txt}"`);
    return n ? { t: `It says "${txt}" now.`, c: ["Make the letters bigger", "Make it red", "Cut the letters in"] } : { t: `There's no text on it yet. Write "${txt}" on it?`, c: [`Write "${txt}" on top`] };
  }

  // ---- changing what is there
  function modify(text, t, dims, col) {
    const ids = refBodies(t);
    if (!ids.length) return null;
    const names = nameList(ids);
    const nums = parseNums(text, DU()).nums;
    // letters cut in / raised
    if (/\b(cut (the )?(letters|text) in|letters? cut in|engrave (it|them|the (letters|text))|cut it in instead|raise (it|the (letters|text)) instead|raised letters|raise the (letters|text))\b/.test(t)) {
      const cut = !/raise/.test(t); let n = 0;
      store.update((d) => { for (const id of ids) { const b = findBody(d, id); if (!b || b.node.t !== "group") continue; for (const c of b.node.children) if (c.node.t === "prim" && c.node.kind === "text" && c.hole !== cut) { const h = c.node.p.h || 2; c.hole = cut; c.node.p.h = cut ? h + 1 : Math.max(0.6, h - 1); const M = new THREE.Matrix4().fromArray(c.m); const dz = new THREE.Vector3(0, 0, cut ? -(h) : h).applyMatrix3(new THREE.Matrix3().setFromMatrix4(M)); c.m[12] += dz.x; c.m[13] += dz.y; c.m[14] += dz.z; n++; } } }, cut ? "Chat: cut the letters in" : "Chat: raise the letters");
      return n ? { t: cut ? "The letters are cut in now." : "The letters stand out now.", c: ["Undo", "Make it bigger"] } : { t: "There are no letters on it to change. Write some on it?", c: ["Write HELLO on it"] };
    }
    if (/\b(make (it|them) closed|close the top|closed all round)\b/.test(t)) {
      let n = 0; store.update((d) => { for (const id of ids) { const b = findBody(d, id); for (const m of (b && b.node.mods) || []) if (m.t === "shell") { m.faces = []; n++; } } }, "Chat: closed shell");
      return n ? { t: `${names} is hollow and closed all round now.` } : { t: `${names} isn't hollow yet. Make it hollow first?`, c: ["Make it hollow"] };
    }
    if (/\b(add|put|give it|with) (a )?handle\b/.test(t)) {
      const b = findBody(store.doc, ids[ids.length - 1]); const bb = boxOf(b), s0 = bb.getSize(new THREE.Vector3()), c0 = bb.getCenter(new THREE.Vector3());
      const tube = Math.max(6, Math.min(12, s0.x * 0.1)), H = s0.z * 0.62;
      cutInto(b.id, [{ kind: "torus", p: { w: H, d: H, h: tube, tube }, pos: [bb.max.x - tube * 0.3 + H * 0.2, c0.y, c0.z], rot: [90, 0, 0], hole: false, color: b.color }], "Chat: handle");
      return { t: `Added a handle to ${b.name}.`, c: ["Make it taller", "Make it red", "Undo"] };
    }
    // text change: "change the text to BOB"
    const ct = text.match(/\b(?:change|set|make)\s+(?:the\s+)?(?:text|name|words?|letters)\s+(?:to|say|read)\s+["“]?([^"”]{1,30})["”]?/i) || text.match(/\b(?:make it|have it)\s+say\s+["“]?([^"”]{1,30})["”]?/i);
    if (ct) return setText(ids, ct[1].trim());
    if (/\b(change the text|different text|change the name)\b/.test(t)) return { t: "What should it say?", ...ask((a) => setText(ids, a.trim())) };
    // color
    if (col && (/\b(make|color|colour|paint|turn|change|it|them|everything|the)\b/.test(t) || words(t).length <= 3)) {
      store.update((d) => { for (const id of ids) { const b = findBody(d, id); if (b) { b.color = col.hex; if (b.node.t === "group") for (const c of b.node.children) if (!c.hole) c.color = col.hex; } } }, `Chat: ${col.n}`);
      return { t: `Made ${names} ${col.n}.`, c: ["Make it bigger", "Round the corners", "Another color"] };
    }
    if (/\b(another|different) colou?r\b/.test(t)) return { t: "Which color?", c: ["Red", "Blue", "Green", "Yellow", "Purple"] };
    // round the corners
    if (/\b(round|rounder|rounded|smooth|soften|fillet)\b/.test(t) && !/\bmake (it|them) round\b/.test(t)) {
      let n = 0, skipped = 0;
      const rr = dims.dia ? dims.dia / 2 : nums.find((x) => !x.pct) ? nums.find((x) => !x.pct).mm : null;
      store.update((d) => {
        for (const id of ids) {
          const b = findBody(d, id); if (!b) continue;
          const walk = (node) => { if (node.t === "prim" && "r" in (PRIM_DEFAULTS[node.kind] || {})) { const p = node.p; const lim = Math.min(p.w || 99, p.d || 99, p.h || 99) / 2 - 0.05; p.r = clampN(rr || (/\b(more|rounder|very)\b/.test(t) ? Math.min(p.w, p.d, p.h) / 3.5 : Math.min(p.w, p.d, p.h) / 7), 0.2, lim); n++; } else if (node.t === "prim") skipped++; if (node.children) for (const c of node.children) if (!c.hole) walk(c.node); };
          walk(b.node);
        }
      }, "Chat: round the corners");
      return n ? { t: `Rounded the edges of ${names}.`, c: ["Rounder", "Less round", "Undo"] } : { t: `${names} has no corners I can round (it's already curved). Want a different change?`, c: examples() };
    }
    if (/\bless round|sharp(er)? (corners|edges)|square (corners|edges)\b/.test(t)) {
      store.update((d) => { for (const id of ids) { const b = findBody(d, id); if (!b) continue; const walk = (node) => { if (node.t === "prim" && node.p.r) node.p.r = /sharp|square/.test(t) ? 0 : node.p.r / 2; if (node.children) for (const c of node.children) walk(c.node); }; walk(b.node); } }, "Chat: sharper corners");
      return { t: `Made the corners of ${names} ${/sharp|square/.test(t) ? "sharp" : "less round"}.` };
    }
    // size: explicit numbers
    const sz = { ...dims };
    if (/\b(make|set|change|resize|scale)\b/.test(t) && (sz.w || sz.d || sz.h || sz.dia || sz.size)) return resize(ids, sz, null, t);
    // relative size
    const pct = nums.find((n) => n.pct);
    const factorWord = /\b(twice|double) (as )?(big|large|tall|wide)\b/.test(t) ? 2 : /\b(triple|three times)\b/.test(t) ? 3 : /\bhalf (the size|as big|size)\b/.test(t) ? 0.5 : null;
    let k = null, axis = "all";
    if (/\b(bigger|larger|grow|enlarge|scale up|increase)\b/.test(t)) k = factorWord || (pct ? 1 + pct.v / 100 : /\b(much|a lot|way)\b/.test(t) ? 1.6 : /\b(a (little|bit)|slightly)\b/.test(t) ? 1.1 : 1.25);
    else if (/\b(smaller|shrink|tiny|scale down|decrease|reduce)\b/.test(t)) k = factorWord || (pct ? 1 - pct.v / 100 : /\b(much|a lot|way)\b/.test(t) ? 0.6 : /\b(a (little|bit)|slightly)\b/.test(t) ? 0.9 : 0.8);
    else if (factorWord) k = factorWord;
    else if (/\b(taller|higher)\b/.test(t)) { axis = "h"; k = 1.25; }
    else if (/\b(shorter|lower|flatter|shallower)\b/.test(t)) { axis = "h"; k = 0.8; }
    else if (/\b(wider|broader|fatter)\b/.test(t)) { axis = "w"; k = 1.25; }
    else if (/\b(narrower|skinnier|slimmer|thinner)\b/.test(t)) { axis = /thinner/.test(t) && !/\bwalls?\b/.test(t) ? "h" : "w"; k = 0.8; }
    else if (/\b(thicker)\b/.test(t) && !/\bwalls?\b/.test(t)) { axis = "h"; k = 1.25; }
    else if (/\b(longer|deeper)\b/.test(t)) { axis = "d"; k = 1.25; }
    if (/\b(thicker|thinner) walls?\b/.test(t)) return wallThickness(ids, /thicker/.test(t) ? 1.5 : 0.67, nums);
    if (k) {
      const by = nums.find((n) => !n.pct && n.unit !== "" && !n.deg);
      if (by && axis !== "all" && /\bby\b/.test(t)) return resize(ids, null, { axis, add: /shorter|narrower|thinner|lower|smaller/.test(t) ? -by.mm : by.mm }, t);
      return resize(ids, null, { axis, k }, t);
    }
    // move
    const mv = t.match(/\b(move|shift|slide|push|nudge|raise|lift|lower|drop)\b/);
    if (mv || /\b(up|down|left|right|forward|backward|back)\s+(by\s+)?\d/.test(t)) {
      if (/\b(on|onto|on top of|next to|beside|left of|right of|under|behind|in front of)\s+the\b/.test(t)) return moveRelative(ids, t);
      if (/\b(center|centre|middle|origin)\b/.test(t)) return moveTo(ids, "center");
      if (/\b(drop|ground|floor|down to the (ground|floor))\b/.test(t) && !nums.length) return moveTo(ids, "ground");
      const n = nums.find((x) => !x.pct && !x.deg); const dist = n ? n.mm : 10;
      const v = [0, 0, 0];
      if (/\b(up|raise|lift|higher)\b/.test(t)) v[2] = dist; else if (/\b(down|lower)\b/.test(t)) v[2] = -dist;
      else if (/\bleft\b/.test(t)) v[0] = -dist; else if (/\bright\b/.test(t)) v[0] = dist;
      else if (/\b(back|backward|backwards|away)\b/.test(t)) v[1] = dist; else if (/\b(forward|forwards|front|toward me|towards me)\b/.test(t)) v[1] = -dist;
      else return { t: "Which way should it move: up, down, left, right, forward or back? And how far?", c: ["Up 10", "Left 20", "Right 20", "Down to the ground"] };
      store.update((d) => { for (const id of ids) { const b = findBody(d, id); if (b) { b.m[12] += v[0]; b.m[13] += v[1]; b.m[14] += v[2]; } } }, "Chat: move");
      return { t: `Moved ${names} ${say1(Math.abs(v[0] || v[1] || v[2]))} ${v[2] > 0 ? "up" : v[2] < 0 ? "down" : v[0] < 0 ? "left" : v[0] > 0 ? "right" : v[1] > 0 ? "back" : "forward"}.`, c: ["Up 10", "Center it", "Down to the ground"] };
    }
    if (/\b(down to the (ground|floor)|on the (ground|floor)|to the (ground|floor)|sit on the ground)\b/.test(t)) return moveTo(ids, "ground");
    if (/\b(put|place|set|stack)\b.*\b(on|onto|on top of|next to|beside|under|behind|in front of)\b/.test(t)) return moveRelative(ids, t);
    if (/\b(center|centre) (it|them)\b/.test(t)) return moveTo(ids, "center");
    // turn
    if (/\b(rotate|turn|spin|tilt|flip|lay (it )?(flat|down|on its side)|stand (it )?up)\b/.test(t)) {
      const deg = (nums.find((x) => x.deg) || nums.find((x) => !x.pct && [15, 30, 45, 60, 90, 120, 180, 270].includes(x.v)) || {}).v;
      let ax = /\b(x|tip|tilt|forward|backward|on its side|lay|flat|stand)\b/.test(t) ? "x" : /\by\b|\bsideways\b/.test(t) ? "y" : "z";
      let a = deg != null ? deg : /\b(flip|upside down)\b/.test(t) ? 180 : 90;
      if (/\bflip|upside down\b/.test(t)) ax = "x";
      if (/\b(counter|anti)[- ]?clockwise|left\b/.test(t)) a = -a;
      store.update((d) => {
        for (const id of ids) {
          const b = findBody(d, id); if (!b) continue;
          const M = new THREE.Matrix4().fromArray(b.m), c = boxOf(b).getCenter(new THREE.Vector3());
          const R = new THREE.Matrix4()[ax === "x" ? "makeRotationX" : ax === "y" ? "makeRotationY" : "makeRotationZ"]((a * Math.PI) / 180);
          const T1 = new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z), T2 = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z);
          b.m = T2.multiply(R).multiply(T1).multiply(M).toArray();
          // turned things can dip below the ground: lifted back onto it
          const nb = approxBox(b.node, new THREE.Matrix4().fromArray(b.m));
          if (!nb.isEmpty() && nb.min.z < bb0z(c, M, b)) b.m[14] += bb0z(c, M, b) - nb.min.z;
        }
      }, "Chat: turn");
      return { t: `Turned ${names} ${Math.abs(a)}° ${ax === "z" ? (a > 0 ? "anticlockwise" : "clockwise") : "about " + ax.toUpperCase()}.`, c: ["Turn it 90° more", "Lay it flat", "Undo"] };
    }
    // copies
    if (/\b(copy|copies|duplicate|clone|repeat|more of (it|them)|another one|one more|\d+ more|\d+ of (them|it|those|these)|\d+ in total)\b/.test(t)) {
      const nm = t.match(/\b(\d+)\s*(more|copies|times|of them|of it|of those|of these|in total)?\b/); let n = nm ? +nm[1] : 1;
      if (nm && /of (them|it|those|these)|in total/.test(nm[2] || "")) n = Math.max(1, n - 1);
      n = clampN(n, 1, 40);
      const circle = /\b(circle|ring|around|round)\b/.test(t), grid = /\bgrid\b/.test(t), up = /\b(stack|on top|up)\b/.test(t);
      const made = [], sets = Array.from({ length: n + 1 }, () => []); // jumpstart-3d: every repeat is a set of its own
      store.update((d) => {
        for (const id of ids) {
          const b = findBody(d, id); if (!b) continue;
          const bb = boxOf(b), s = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
          for (let i = 1; i <= n; i++) {
            const nb = JSON.parse(JSON.stringify(b)); nb.id = uid("b"); nb.seq = nextSeq(d); nb.name = nextName(d, b.name.replace(/\s\d+$/, ""));
            let off = [0, 0, 0];
            if (circle) { const R = Math.max(s.x, s.y) * 1.2 + 5, a0 = (i / (n + 1)) * Math.PI * 2; off = [Math.cos(a0) * R - R, Math.sin(a0) * R, 0]; }
            else if (grid) { const cols = Math.ceil(Math.sqrt(n + 1)); off = [(i % cols) * (s.x + 5), Math.floor(i / cols) * (s.y + 5), 0]; }
            else if (up) off = [0, 0, i * s.z];
            else off = [i * (s.x + 5), 0, 0];
            nb.m[12] += off[0]; nb.m[13] += off[1]; nb.m[14] += off[2];
            d.bodies.push(nb); made.push(nb.id); sets[i].push([id, nb.id]);
          }
          void c;
        }
        for (const pairs of sets) copyMakerSets(d, pairs);
      }, `Chat: ${n} cop${n > 1 ? "ies" : "y"}`);
      focus([...ids, ...made]); ctx.lastMade = [...ids, ...made];
      return { t: `Made ${made.length} cop${made.length > 1 ? "ies" : "y"} of ${names}${circle ? " in a circle" : grid ? " in a grid" : up ? ", stacked" : " in a row"}.`, c: ["Combine them", "Make them all red", "Undo"] };
    }
    // mirror
    if (/\b(mirror|reflect)\b/.test(t)) {
      const made = [], pairs = [];
      store.update((d) => { for (const id of ids) { const b = findBody(d, id); if (!b) continue; const bb = boxOf(b); const nb = JSON.parse(JSON.stringify(b)); nb.id = uid("b"); nb.seq = nextSeq(d); nb.name = nextName(d, b.name.replace(/\s\d+$/, "")); const X = bb.max.x; const Mi = new THREE.Matrix4().makeTranslation(2 * X + 4, 0, 0).multiply(new THREE.Matrix4().makeScale(-1, 1, 1)); nb.m = Mi.multiply(new THREE.Matrix4().fromArray(b.m)).toArray(); d.bodies.push(nb); made.push(nb.id); pairs.push([id, nb.id]); } copyMakerSets(d, pairs); }, "Chat: mirror");
      focus(made);
      return { t: `Mirrored ${names} to the right.`, c: ["Combine them", "Undo"] };
    }
    // make it a hole / solid
    if (/\b(make (it|them) a hole|turn (it|them) into a hole|as a hole)\b/.test(t)) { store.update((d) => { for (const id of ids) { const b = findBody(d, id); if (b) b.hole = true; } }, "Chat: hole"); return { t: `${names} is a hole now: combine it with a solid to cut it out.`, c: ["Combine them"] }; }
    if (/\b(make (it|them) solid|not a hole)\b/.test(t)) { store.update((d) => { for (const id of ids) { const b = findBody(d, id); if (b) b.hole = false; } }, "Chat: solid"); return { t: `${names} is solid again.` }; }
    // hide / show
    if (/\b(hide)\b/.test(t)) { store.update((d) => { for (const id of ids) { const b = findBody(d, id); if (b) b.hidden = true; } }, "Chat: hide"); return { t: `Hid ${names}.`, c: ["Show everything"] }; }
    if (/\bshow (everything|all|it)\b/.test(t)) { store.update((d) => { for (const b of d.bodies) b.hidden = false; }, "Chat: show all"); return { t: "Everything is showing." }; }
    // 3D printing check
    if (/\b(3d[- ]?print|printable|print ready|ready to print)\b/.test(t)) {
      const bb = sceneBox(); const s = bb.getSize(new THREE.Vector3());
      const notes = [];
      if (bb.min.z < -0.5) notes.push("part of it is below the ground; 'drop it to the ground' fixes that");
      if (Math.max(s.x, s.y) > 250 || s.z > 250) notes.push(`it is ${say1(Math.max(s.x, s.y, s.z))} at its biggest, which is larger than many printers (about 220–250 mm)`);
      return { t: notes.length ? "Before printing: " + notes.join("; ") + ". When it's ready, use Open/Export → STL or 3MF." : `It sits on the ground and is ${say1(s.x)} × ${say1(s.y)} × ${say1(s.z)}, which fits most printers. Export it with Open/Export → STL or 3MF.`, c: ["Down to the ground", "Make it smaller"] };
    }
    return null;
  }
  // does the highest part end in a flat face, so a shell can leave it open?
  function mainBox(b) {
    if (b.node.t !== "group") return boxOf(b);
    const M = new THREE.Matrix4().fromArray(b.m);
    const c0 = b.node.children.find((c) => !c.hole);
    return c0 ? approxBox(c0.node, M.clone().multiply(new THREE.Matrix4().fromArray(c0.m))) : boxOf(b);
  }
  function flatTop(b) {
    const FLAT = ["box", "cylinder", "prism", "tube", "wedge", "text", "star", "heart", "arrow"];
    let best = null;
    const walk = (node, M) => {
      if (node.t === "prim") { const bb = approxBox(node, M); if (!best || bb.max.z > best.z + 0.01) best = { z: bb.max.z, k: node.kind, p: node.p, up: Math.abs(M.elements[10]) > 0.99 }; }
      else if (node.t === "group") for (const c of node.children || []) if (!c.hole) walk(c.node, M.clone().multiply(new THREE.Matrix4().fromArray(c.m)));
    };
    walk(b.node, new THREE.Matrix4().fromArray(b.m));
    if (!best) return false;
    if (best.k === "cone") return (best.p.top || 0) > 1;
    return FLAT.includes(best.k) && (best.up || best.k === "box");
  }
  function bb0z(c, M, b) { const ob = approxBox(b.node, M); return ob.isEmpty() ? 0 : Math.max(0, Math.min(ob.min.z, 0.0)) ; }
  function settle(ids) {
    const lift = [];
    for (const id of ids) { const b = findBody(store.doc, id); if (!b) continue; const bb = approxBox(b.node, new THREE.Matrix4().fromArray(b.m)); if (bb.min.z < -0.01 && bb.min.z > -1e6) lift.push([id, -bb.min.z]); }
    if (!lift.length) return;
    const top = store.undoStack.pop();
    store.update((d) => { for (const [id, z] of lift) { const b = findBody(d, id); if (b) b.m[14] += z; } }, top ? top.label : "Chat: turn");
    if (top) { const cur = store.undoStack.pop(); store.undoStack.push(top); void cur; }
  }
  function moveTo(ids, where) {
    store.update((d) => {
      for (const id of ids) {
        const b = findBody(d, id); if (!b) continue;
        const bb = boxOf(b), c = bb.getCenter(new THREE.Vector3());
        if (where === "center") { b.m[12] -= c.x; b.m[13] -= c.y; }
        if (where === "ground" || where === "center") b.m[14] -= bb.min.z;
      }
    }, where === "center" ? "Chat: center" : "Chat: down to the ground");
    return { t: where === "center" ? `Moved ${nameList(ids)} to the middle.` : `${nameList(ids)} sits on the ground now.` };
  }
  function moveRelative(ids, t) {
    const m = t.match(/\b(on top of|onto|on|next to|beside|left of|right of|under|below|behind|in front of)\s+(?:the\s+)?([a-z]+(?: \d+)?)/);
    if (!m) return null;
    const others = refBodies(" the " + m[2] + " ").filter((x) => !ids.includes(x));
    if (!others.length) return { t: `I couldn't find "${m[2]}" in the design. It has: ${store.doc.bodies.map((b) => b.name).join(", ")}.` };
    const target = findBody(store.doc, others[others.length - 1]);
    const tb = boxOf(target), tc = tb.getCenter(new THREE.Vector3());
    store.update((d) => {
      for (const id of ids) {
        const b = findBody(d, id); if (!b) continue;
        const bb = boxOf(b), c = bb.getCenter(new THREE.Vector3()), s = bb.getSize(new THREE.Vector3());
        let to;
        if (/on/.test(m[1]) && !/front/.test(m[1])) to = [tc.x, tc.y, tb.max.z + s.z / 2];
        else if (/under|below/.test(m[1])) to = [tc.x, tc.y, Math.max(s.z / 2, tb.min.z - s.z / 2)];
        else if (/left/.test(m[1])) to = [tb.min.x - 5 - s.x / 2, tc.y, tb.min.z + s.z / 2];
        else if (/behind/.test(m[1])) to = [tc.x, tb.max.y + 5 + s.y / 2, tb.min.z + s.z / 2];
        else if (/front/.test(m[1])) to = [tc.x, tb.min.y - 5 - s.y / 2, tb.min.z + s.z / 2];
        else to = [tb.max.x + 5 + s.x / 2, tc.y, tb.min.z + s.z / 2];
        b.m[12] += to[0] - c.x; b.m[13] += to[1] - c.y; b.m[14] += to[2] - c.z;
      }
    }, "Chat: move " + m[1] + " " + target.name);
    return { t: `Moved ${nameList(ids)} ${m[1]} ${target.name}.`, c: ["Combine them", "Undo"] };
  }
  function resize(ids, abs, rel, t) {
    let said = "";
    store.update((d) => {
      for (const id of ids) {
        const b = findBody(d, id); if (!b) continue;
        const bb0 = boxOf(b), s0 = bb0.getSize(new THREE.Vector3()), base = [(bb0.min.x + bb0.max.x) / 2, (bb0.min.y + bb0.max.y) / 2, bb0.min.z];
        let kx = 1, ky = 1, kz = 1;
        if (abs) {
          if (abs.size) kx = ky = kz = abs.size / Math.max(s0.x, s0.y, s0.z);
          if (abs.dia) { kx = abs.dia / s0.x; ky = abs.dia / s0.y; if (!abs.h) kz = 1; }
          if (abs.w) kx = abs.w / s0.x; if (abs.d) ky = abs.d / s0.y; if (abs.h) kz = abs.h / s0.z;
          if ((abs.w || abs.d || abs.dia) && !abs.h && /\b(keep (the )?(shape|proportions)|in proportion|evenly)\b/.test(t)) kz = kx;
        } else if (rel.add != null) {
          if (rel.axis === "h") kz = (s0.z + rel.add) / s0.z; else if (rel.axis === "w") kx = (s0.x + rel.add) / s0.x; else ky = (s0.y + rel.add) / s0.y;
        } else {
          if (rel.axis === "all") kx = ky = kz = rel.k; else if (rel.axis === "h") kz = rel.k; else if (rel.axis === "w") kx = rel.k; else ky = rel.k;
        }
        if (![kx, ky, kz].every((v) => isFinite(v) && v > 0.01 && v < 100)) continue;
        // a single shape: its own sizes change (it stays a clean shape); otherwise the body is stretched
        if (b.node.t === "prim" && !(b.node.mods && b.node.mods.length) && Math.abs(b.m[0] - 1) < 1e-9 && Math.abs(b.m[5] - 1) < 1e-9 && Math.abs(b.m[10] - 1) < 1e-9) {
          const p = b.node.p;
          if (b.node.kind === "text") { p.size = (p.size || 15) * Math.sqrt(kx * ky); p.h = (p.h || 5) * kz; }
          else { if (p.w) p.w *= kx; if (p.d) p.d *= ky; if (p.h) p.h *= kz; if (p.tube) p.tube *= Math.min(kx, kz); if (p.r) p.r = Math.min(p.r, Math.min(p.w, p.d, p.h) / 2 - 0.05); }
        } else {
          const S = new THREE.Matrix4().makeScale(kx, ky, kz), T1 = new THREE.Matrix4().makeTranslation(-base[0], -base[1], -base[2]), T2 = new THREE.Matrix4().makeTranslation(base[0], base[1], base[2]);
          b.m = T2.multiply(S).multiply(T1).multiply(new THREE.Matrix4().fromArray(b.m)).toArray();
        }
        said = `${say1(s0.x * kx)} × ${say1(s0.y * ky)} × ${say1(s0.z * kz)}`;
      }
    }, "Chat: resize");
    return said ? { t: `${nameList(ids)} is now about ${said}.`, c: ["Bigger", "Smaller", "Taller", "Undo"] } : { t: "That size didn't make sense to me. Try something like 'make it 50 mm tall'." };
  }
  function wallThickness(ids, k, nums) {
    let n = 0;
    store.update((d) => { for (const id of ids) { const b = findBody(d, id); if (!b) continue; for (const m of b.node.mods || []) if (m.t === "shell") { const v = nums.find((x) => !x.pct); m.th = v ? v.mm : r1(m.th * k * 10) / 10; n++; } } if (!n) return false; }, "Chat: wall thickness");
    if (!n) {
      // made containers (a cup, a planter): the big inner hole is made wider or narrower
      store.update((d) => {
        for (const id of ids) {
          const b = findBody(d, id); if (!b || b.node.t !== "group") continue;
          const outer = b.node.children.find((c) => !c.hole); if (!outer || !outer.node.p) continue;
          for (const c of b.node.children) {
            if (!c.hole || c.node.t !== "prim" || !(c.node.p.w > 0.5 * outer.node.p.w)) continue;
            const old = (outer.node.p.w - c.node.p.w) / 2, v = nums.find((x) => !x.pct);
            const nw = clampN(v ? v.mm : old * k, 0.6, outer.node.p.w / 2 - 1);
            const dw = 2 * (old - nw);
            c.node.p.w += dw; if (c.node.p.d) c.node.p.d += dw; if (c.node.p.top) c.node.p.top += dw;
            n++;
          }
        }
        if (!n) return false;
      }, "Chat: wall thickness");
    }
    return n ? { t: `Changed the wall thickness of ${nameList(ids)}.` } : { t: `${nameList(ids)} isn't hollow. Make it hollow first?`, c: ["Make it hollow"] };
  }

  // ================================================================ Game Studio
  const ASSET_LIST = Object.entries(ASSETS).map(([k, a]) => ({ k, name: a.name.toLowerCase(), cat: a.cat, words: new Set([k, ...a.name.toLowerCase().replace(/\(.*?\)/g, "").split(/[\s/-]+/).filter((w) => w.length > 2)]) }));
  const ASSET_SYN = { enemy: "goblin", enemies: "goblin", monster: "slime", monsters: "slime", baddie: "goblin", baddy: "goblin", villain: "goblin", player: "hero", character: "villager", person: "villager", people: "villager", npc: "villager", money: "coin", coins: "coin", gold: "coin", treasure: "treasure", jewel: "gem", diamond: "gem", life: "heart", health: "heart", powerup: "star", "power-up": "star", "power up": "star", trap: "spikes", spike: "spikes", platforms: "platform", floor: "ground", wall: "wall", door: "gate", goal: "flag", finish: "finishline", tree: "tree", trees: "tree", house: "house", houses: "house", car: "car", cars: "car", water: "water", lava: "lava", fire: "campfire", torch: "torch", snow: "snowcloud", rain: "raincloud", teleport: "teleporter", teleporter: "teleporter", portal: "portal", checkpoint: "checkpoint", switch: "switchpad", lever: "lever", saw: "sawblade", ball: "soccerball", football: "soccerball", basketball: "basketball", hoop: "hoop", trampoline: "bouncepad", spring: "bouncepad", cloud: "cloud", rock: "rock", rocks: "rock", flower: "flower", flowers: "flower", crate: "crate", box: "crate", key: "key", chest: "chest", sword: "sword", shield: "shield", ghost: "ghost", bat: "bat", dragon: "dragon", wizard: "wizard", knight: "knight", robot: "robot", ninja: "ninja", pirate: "pirate", zombie: "zombie", skeleton: "skeleton", spider: "spider", alien: "alien", princess: "princess", cat: "cat", dog: "dog", bee: "bee", frog: "frog", penguin: "penguin", slime: "slime", goblin: "goblin" };
  function findAsset(phrase) {
    const ws = words(phrase).map(sing);
    for (let i = 0; i < ws.length; i++) {
      const two = ws[i] + " " + (ws[i + 1] || "");
      if (ASSET_SYN[two]) return ASSET_SYN[two];
    }
    for (const w of ws) if (ASSETS[w]) return w;
    for (const w of ws) if (ASSET_SYN[w]) return ASSET_SYN[w];
    let best = null;
    for (const a of ASSET_LIST) { let sc = 0; for (const w of ws) if (a.words.has(w)) sc += 2; if (sc && (!best || sc > best.sc)) best = { k: a.k, sc }; }
    if (best) return best.k;
    for (const w of ws) { if (w.length < 4) continue; for (const a of ASSET_LIST) if (lev(w, a.k) <= 1) return a.k; }
    return null;
  }
  const GENRES = [[/\b(platformer|platform game|side ?scroll|jump(ing)? game|mario)\b/, ["platformer2d", "action3d", "galaxy3d"]], [/\b(race|racing|kart|driving|car game)\b/, ["kart2d", "racing3d", "street3d"]], [/\b(maze|pac)\b/, ["maze2d"]], [/\b(rpg|role.?playing|quest|village)\b/, ["quest2d", "rpg3d", "dungeon3d"]], [/\b(dungeon)\b/, ["dungeon3d", "puzzle2d"]], [/\b(soccer|football)\b/, ["sports3d"]], [/\b(basketball|hoops?)\b/, ["hoops2d", "hoops3d"]], [/\b(puzzle|sokoban|crate)\b/, ["puzzle3d", "puzzle2d"]], [/\b(adventure|island|explore|exploration)\b/, ["adventure3d", "cave2d"]], [/\b(space|galaxy|planet)\b/, ["galaxy3d"]], [/\b(survival|survive|waves?|arena|fight(ing)?|brawl)\b/, ["survive3d", "arena3d"]], [/\b(haunted|spooky|ghost|mystery|horror)\b/, ["manor3d"]], [/\b(block|minecraft|cube world|voxel)\b/, ["blocks3d"]], [/\b(road|crossing|frogger)\b/, ["crossing2d"]], [/\b(climb|tower)\b/, ["climb2d"]], [/\b(lava|escape|speed ?run)\b/, ["lava2d"]], [/\b(cave|crystal)\b/, ["cave2d"]], [/\b(obstacle|runner|parkour)\b/, ["action3d"]]];
  function game(text, t, justOpened) {
    const gs = app.gameStudio;
    if (!gs) return { t: "Game Studio isn't available here." };
    const G = () => gs.game;
    const nums = parseNums(text, "mm").nums;
    const n0 = nums.find((x) => !x.pct);
    // a new game
    if (/\b(make|create|build|start|new|design|want|let'?s)\b/.test(t) && /\b(game|level|platformer)\b/.test(t)) {
      const want2 = /\b2d\b/.test(t), want3 = /\b3d\b/.test(t);
      let ids = null; for (const [re, list] of GENRES) if (re.test(t)) { ids = list; break; }
      const T = gs.templates;
      let tpl = null;
      if (ids) tpl = ids.map((id) => T.find((x) => x.id === id)).find((x) => x && (!want2 || x.mode === "2d") && (!want3 || x.mode === "3d")) || T.find((x) => x.id === ids[0]);
      const empty = /\b(empty|blank|from scratch|nothing)\b/.test(t);
      if (empty || !tpl) tpl = T.find((x) => x.id === (want2 ? "blank2d" : "blank3d"));
      gs.load(tpl.make());
      gs.closeDialog && gs.closeDialog();
      const g = G();
      return { t: `${justOpened ? "Opened Game Studio and started" : "Started"} ${tpl.genre === "blank" ? "an empty " + (g.mode === "2d" ? "2D level" : "3D world") : `"${tpl.name}", a ${tpl.kind.toLowerCase()} game in ${g.mode.toUpperCase()}`}. ${tpl.genre === "blank" ? "Tell me what to put in it." : "It's playable already: press Play, or tell me what to change."}`, c: tpl.genre === "blank" ? ["Add a hero", "Add 10 coins", "Add 3 enemies", "Make it night"] : ["Play it", "Add 3 more enemies", "Make it night", "Win at 20 points"] };
    }
    const g = G();
    if (!g) { (gs.openQuiet || gs.open)(); return { t: "Game Studio is open. What kind of game should we make?", c: ["A 2D platformer", "A racing game", "A maze game", "An empty 3D world"] }; }
    if (/^\s*(play( it| the game)?|test it|try it|run it|let'?s play)\b/.test(t)) { gs.play(); return { t: "Playing! Press Play again (or Esc) to stop. Tell me what to change after.", c: ["Make it harder", "Make it easier", "Add more coins"] }; }
    // mood
    const sky = SKIES.find(([k, n]) => new RegExp("\\b(" + k + "|" + n.toLowerCase().replace(/[^a-z ]/g, "") + ")\\b").test(t)) || (/\b(dark|evening)\b/.test(t) ? ["night"] : /\b(morning|daytime|sunny|bright)\b/.test(t) ? ["day"] : null);
    if (sky && /\b(make|set|change|sky|it|turn)\b/.test(t) && !/\badd\b/.test(t)) { gs.edit((x) => { x.settings.sky = sky[0]; }); return { t: `The sky is ${SKIES.find((s) => s[0] === sky[0])[1].toLowerCase()} now.`, c: ["Spooky music", "Make it snow", "Play it"] }; }
    const wx = (WEATHER || []).find(([k]) => k && new RegExp("\\b" + k + "(ing|y|s)?\\b").test(t));
    if ((wx || /\b(no weather|stop (the )?(rain|snow))\b/.test(t)) && /\b(make|add|let|set|it|weather|stop|no)\b/.test(t)) { const v = wx && !/\b(no|stop)\b/.test(t) ? wx[0] : "none"; gs.edit((x) => { x.settings.weather = v; }); return { t: v === "none" ? "No weather now." : `It's ${(wx[1] || v).toLowerCase()} now.`, c: ["Make it night", "Play it"] }; }
    const mus = MUSIC.find(([k, n]) => new RegExp("\\b(" + k + "|" + n.toLowerCase() + ")\\b").test(t));
    if (/\b(music|song|tune|soundtrack)\b/.test(t)) {
      const m = /\b(no|off|stop|silent|quiet)\b/.test(t) ? ["none"] : mus || (/\bspooky|scary\b/.test(t) ? ["mystery"] : /\bfast|exciting\b/.test(t) ? ["action"] : /\bcheerful|fun\b/.test(t) ? ["happy"] : /\brelax|chill|peaceful\b/.test(t) ? ["calm"] : /\b8.?bit|arcade|old.?school\b/.test(t) ? ["retro"] : null);
      if (!m) return { t: "Which music?", c: MUSIC.slice(1).map(([, n]) => n + " music") };
      gs.edit((x) => { x.settings.music = m[0]; }); return { t: m[0] === "none" ? "Music off." : `Playing ${MUSIC.find((x) => x[0] === m[0])[1].toLowerCase()} music.` };
    }
    if (/\blives?\b/.test(t) && n0) { gs.edit((x) => { x.settings.lives = clampN(Math.round(n0.v), 1, 99); }); return { t: `The player has ${Math.round(n0.v)} li${n0.v === 1 ? "fe" : "ves"}.` }; }
    if (/\b(timer|time limit|seconds|minutes?)\b/.test(t) && (n0 || /\bno\b/.test(t))) { const sec = /\bno\b/.test(t) ? 0 : /minute/.test(t) ? n0.v * 60 : n0.v; gs.edit((x) => { x.settings.time = Math.round(sec); }); return { t: sec ? `A ${Math.round(sec)}-second timer: finish before it runs out.` : "No time limit." }; }
    if (/\b(win|winning|goal of the game)\b/.test(t) && !/\bwhen\b.*\bthen\b|\bwhen\b.*,/.test(t)) {
      const wr = /\b(points?|score)\b/.test(t) && n0 ? ["score", n0.v] : /\b(collect|all the coins|everything)\b/.test(t) ? ["collect"] : /\b(defeat|beat|enemies)\b/.test(t) ? ["enemies"] : /\b(flag|finish|goal|reach)\b/.test(t) ? ["goal"] : null;
      if (wr) { gs.edit((x) => { x.settings.win = wr[0] === "collect" ? "collect" : wr[0] === "enemies" ? "enemies" : wr[0]; if (wr[0] === "score") x.settings.winScore = Math.round(wr[1]); }); return { t: wr[0] === "score" ? `You win at ${Math.round(wr[1])} points.` : wr[0] === "collect" ? "You win by collecting everything." : wr[0] === "enemies" ? "You win by defeating every enemy." : "You win by reaching the flag.", c: ["Play it", "Add a timer of 60 seconds"] }; }
    }
    if (/\b(camera|view)\b/.test(t)) { const c = ((CAMERAS || {})[gs.game.mode] || []).find(([k, n]) => new RegExp("\\b(" + k + "|" + String(n).toLowerCase().split(" ")[0] + ")\\b").test(t)); if (c) { gs.edit((x) => { x.settings.camera = c[0]; }); return { t: `Camera: ${c[1]}.` }; } }
    if (/\bgravity\b/.test(t) || /\b(moon|floaty|low gravity|high gravity|heavy)\b/.test(t)) { const k = /\b(low|moon|floaty|less)\b/.test(t) ? 0.5 : /\b(high|heavy|more|strong)\b/.test(t) ? 1.6 : 1; gs.edit((x) => { x.settings.gravity = Math.round((x.mode === "2d" ? 32 : 25) * k); }); return { t: k < 1 ? "Low gravity: big floaty jumps." : k > 1 ? "Strong gravity: short, snappy jumps." : "Normal gravity." }; }
    if (/\b(harder|more difficult|tougher)\b/.test(t)) { gs.batch((x) => { x.settings.lives = Math.max(1, (x.settings.lives || 3) - 1); addMany(x.mode === "2d" ? "slime" : "goblin", 2); }); return { t: "Harder: one life fewer and two more enemies.", c: ["Play it", "Undo"] }; }
    if (/\b(easier|too hard|simpler)\b/.test(t)) { let gone = 0; gs.edit((x) => { x.settings.lives = (x.settings.lives || 3) + 2; const en = x.entities.filter((e) => ["goblin", "slime", "ghost", "bat", "zombie", "skeleton", "spider"].includes(e.asset)); if (en.length > 1) { const drop = en.slice(0, Math.ceil(en.length / 3)).map((e) => e.id); gone = drop.length; x.entities = x.entities.filter((e) => !drop.includes(e.id)); } }); return { t: `Easier: two more lives${gone ? ` and ${gone} fewer enem${gone > 1 ? "ies" : "y"}` : ""}.`, c: ["Play it"] }; }
    if (/\b(name|title|call)\b/.test(t)) { const q = quoted(text) || (text.match(/\b(?:call(?:ed)?|name(?:d)?|title)\s+(?:it|the game)?\s*["“]?([^"”]{2,40})["”]?$/i) || [])[1]; if (q) { gs.edit((x) => { x.name = q.trim(); x.settings.title = q.trim(); }); return { t: `The game is called "${q.trim()}".` }; } }
    // rules: "when the score reaches 10, win"
    const rm = t.match(/\b(?:when|if|whenever|every time)\b(.+?)(?:,|\bthen\b|\bdo\b)(.+)$/);
    if (rm) return addRule(rm[1], rm[2], text);
    // remove things
    if (/\b(remove|delete|get rid of|take away|no more)\b/.test(t)) {
      const a = findAsset(t.replace(/\b(remove|delete|get rid of|take away|no more|all|the|of)\b/g, " "));
      if (!a) return { t: "Which things should go? For example 'remove the coins'." };
      let n = 0; const all = /\ball\b|\bthe \w+s\b/.test(t) || /s\s*$/.test(t.trim());
      gs.edit((x) => { const L = x.entities.filter((e) => e.asset === a); const drop = all ? L : L.slice(-1); n = drop.length; x.entities = x.entities.filter((e) => !drop.includes(e)); });
      return { t: n ? `Removed ${n} ${ASSETS[a].name.toLowerCase()}${n > 1 ? "s" : ""}.` : `There are no ${ASSETS[a].name.toLowerCase()}s in the game.` };
    }
    // bigger / smaller / faster things
    if (/\b(bigger|larger|smaller|tinier|huge|giant)\b/.test(t)) {
      const a = findAsset(t); const k = /\b(smaller|tinier)\b/.test(t) ? 0.7 : /\b(huge|giant)\b/.test(t) ? 2.5 : 1.5;
      let n = 0; gs.edit((x) => { for (const e of x.entities) if (!a || e.asset === a) { if (a || e.id === (x.entities[x.entities.length - 1] || {}).id) { e.sx = (e.sx || 1) * k; e.sy = (e.sy || 1) * k; e.sz = (e.sz || 1) * k; n++; } } });
      return { t: n ? `Made ${a ? "the " + ASSETS[a].name.toLowerCase() + (n > 1 ? "s" : "") : "it"} ${k > 1 ? "bigger" : "smaller"}.` : "I couldn't find that in the game." };
    }
    // add things: "add 5 coins", "put a dragon on the castle", "add trees in a circle"
    if (/\b(add|put|place|more|make|spawn|give|i want|need|scatter|drop)\b/.test(t) || findAsset(t)) {
      const a = findAsset(t.replace(/\b(add|put|place|more|make|spawn|give|some|a|an|the|in|on|row|circle|line|around|lots|of|i|want|need)\b/g, " "));
      if (!a) return { t: "I'm not sure which thing you mean. Some I know: hero, coin, gem, star, heart, goblin, slime, dragon, tree, house, platform, spikes, lava, flag, campfire, portal…", c: ["Add 5 coins", "Add 3 goblins", "Add a flag"] };
      let n = 1; const qn = nums.find((x) => !x.pct && x.v >= 1 && x.v <= 60); if (qn) n = Math.round(qn.v); else if (/\b(some|a few)\b/.test(t)) n = 3; else if (/\b(lots|many|loads)\b/.test(t)) n = 10; else if (/\b(couple|pair)\b/.test(t)) n = 2;
      const shape = /\bcircle|around\b/.test(t) ? "circle" : /\b(row|line)\b/.test(t) ? "row" : "scatter";
      const k = /\b(big|large|giant|huge)\b/.test(t) ? (/\b(giant|huge)\b/.test(t) ? 2.5 : 1.6) : /\b(small|little|tiny)\b/.test(t) ? 0.6 : 1;
      const placed = addMany(a, n, shape, k, findColor(t));
      return { t: `Added ${placed} ${ASSETS[a].name.toLowerCase()}${placed > 1 ? "s" : ""}${shape !== "scatter" && placed > 1 ? " in a " + shape : ""}. Select one to move it, or tell me what to change.`, c: ASSETS[a].cat === "chars" && a !== "hero" ? ["Make them bigger", "Add 5 coins", "Play it"] : ["Add 3 enemies", "Make it night", "Play it"] };
    }
    return { t: "I didn't catch that for the game. Try 'add 5 coins', 'make it night', 'win at 20 points', 'when the player touches lava, lose' or 'play it'.", c: ["Add 5 coins", "Make it night", "Play it"] };
  }
  function addMany(a, n, shape = "scatter", k = 1, col = null) {
    const gs = app.gameStudio, g = gs.game; if (!g) return 0;
    const is2 = g.mode === "2d";
    const hero = g.entities.find((e) => e.asset === "hero") || { x: 0, y: 0, z: 0 };
    let placed = 0;
    gs.batch(() => {
    const R = Math.max(4, Math.sqrt(n) * 3.2);
    let seed = (g.entities.length * 9301 + 49297) % 233280;
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    for (let i = 0; i < n; i++) {
      let x, z, y;
      if (shape === "circle") { const ang = (i / n) * Math.PI * 2; x = hero.x + Math.cos(ang) * R; z = (hero.z || 0) + Math.sin(ang) * R; }
      else if (shape === "row") { x = hero.x + 3 + i * 2.5; z = hero.z || 0; }
      else { const ang = rnd() * Math.PI * 2, rr = 3 + rnd() * R; x = hero.x + Math.cos(ang) * rr; z = (hero.z || 0) + Math.sin(ang) * rr; }
      if (is2) { x = hero.x + 3 + i * 2.2 + (shape === "scatter" ? rnd() * 2 : 0); y = (hero.y || 0) + 1 + (["coin", "gem", "star", "heart"].includes(a) ? 1.5 + rnd() * 2 : 0); z = 0; }
      const e = gs.addEntity(a, is2 ? [x, y, 0] : [x, 0, z]);
      if (e) { placed++; if (k !== 1) { e.sx = k; e.sy = k; e.sz = k; } if (col) e.color = col.hex; const rt = (g.rules || []).find((r) => r.when === "touch" && findAsset(String(r.arg)) === a); if (rt && !e.tag) e.tag = String(rt.arg); }
    }
    });
    return placed;
  }
  function addRule(when, doIt, raw) {
    const gs = app.gameStudio;
    const W = when.trim(), D = doIt.trim();
    const num = (s) => { const n = parseNums(s, "mm").nums.find((x) => !x.pct); return n ? n.v : null; };
    let w = null, wa = "";
    if (/\b(start|begins?)\b/.test(W)) w = "start";
    else if (/\bscore\b/.test(W)) { w = "score"; wa = num(W) ?? 10; }
    else if (/\b(collect(s|ed)? (all|everything)|all the (coins|gems))\b/.test(W)) w = "collect-all";
    else if (/\b(collect|pick(s|ed)? up|gets?)\b/.test(W)) { w = "collected"; wa = num(W) ?? 5; }
    else if (/\b(touch(es|ed)?|hits?|walks? into|reach(es|ed)?|steps? on|falls? in(to)?)\b/.test(W)) { w = "touch"; wa = (W.match(/\b(?:touch(?:es|ed)?|hits?|walks? into|reach(?:es|ed)?|steps? on|falls? in(?:to)?)\s+(?:the\s+|a\s+|an\s+)?([a-z]+)/) || [])[1] || "goal"; wa = sing(wa); }
    else if (/\bevery\b/.test(W)) { w = "every"; wa = num(W) ?? 5; }
    else if (/\b(seconds?|timer|time)\b/.test(W)) { w = "timer"; wa = num(W) ?? 30; }
    else if (/\b(all (the )?enemies|every enemy)\b/.test(W)) w = "enemies-gone";
    else if (/\b(enemy is defeated|defeats? an enemy|beats? an enemy)\b/.test(W)) w = "defeat";
    else if (/\blives?\b/.test(W)) { w = "lives"; wa = num(W) ?? 1; }
    else if (/\b(hurt|hit|damaged)\b/.test(W)) w = "hurt";
    else if (/\bjumps?\b/.test(W)) w = "jump";
    else if (/\b(press(es)?|key)\b/.test(W)) { w = "key"; wa = ((W.match(/\b(?:press(?:es)?|key)\s+(?:the\s+)?([a-z0-9])\b/) || [])[1] || "e").toUpperCase(); }
    let d = null, da = "";
    if (/\bwin\b/.test(D)) d = "win";
    else if (/\b(lose|game over|dies?)\b/.test(D)) d = "lose";
    else if (/\b(say|show|message|tell)\b/.test(D)) { d = "message"; da = quoted(raw) || D.replace(/^\s*(show|say|tell|a|the|message)\s*/g, "").trim() || "Well done!"; }
    else if (/\b(points?|score)\b/.test(D)) { d = "score"; da = num(D) ?? 1; }
    else if (/\b(lives?|life|heart)\b/.test(D)) { d = "life"; da = num(D) ?? 1; }
    else if (/\b(explo|boom|fireworks?|confetti|sparkle|effect)\b/.test(D)) { d = "effect"; da = /confetti|fireworks/.test(D) ? "confetti" : /explo|boom/.test(D) ? "explosion" : "sparkle"; }
    else if (/\bshake\b/.test(D)) d = "shake";
    else if (/\b(faster|speed)\b/.test(D)) { d = "speed"; da = num(D) ?? 1.5; }
    else if (/\b(time|seconds)\b/.test(D)) { d = "time"; da = num(D) ?? 10; }
    else if (/\b(sound|play)\b/.test(D)) { d = "sound"; da = ["coin", "jump", "hit", "win", "lose", "power", "door", "boom"].find((s) => D.includes(s)) || "power"; }
    else if (/\b(slow|slower)\b/.test(D)) { d = "slow"; da = 0.5; }
    if (!w || !d) return { t: `I couldn't turn that into a rule. Rules look like: 'when the score reaches 10, win', 'when the player touches lava, lose', 'every 5 seconds, add 1 point', 'when the player jumps, play a sound'.`, c: ["When the score reaches 10, win", "When the player touches lava, lose"] };
    let tagged = 0, none = false;
    gs.batch((x) => {
      if (w === "touch") { const a = findAsset(wa); none = !x.entities.some((e) => e.tag === wa || (e.name || "").toLowerCase() === wa || (a && e.asset === a)); }
      // "touches lava": the lava pieces get that tag, so the rule knows them
      if (w === "touch") { const a = findAsset(wa); if (a) for (const e of x.entities) if (e.asset === a) { if (!e.tag) { e.tag = wa; tagged++; } else if (e.tag !== wa) { wa = e.tag; } } }
      x.rules.push({ when: w, arg: wa, do: d, arg2: da });
    });
    const wn = (RULE_WHEN.find((r) => r[0] === w) || [, w])[1], dn = (RULE_DO.find((r) => r[0] === d) || [, d])[1];
    return { t: `Added a rule: when "${wn}${wa !== "" ? " " + wa : ""}" → "${dn}${da !== "" ? " " + da : ""}".${tagged ? ` (${tagged} thing${tagged > 1 ? "s" : ""} got the tag "${wa}" so the rule knows ${tagged > 1 ? "them" : "it"}.)` : ""} It's in the Rules tab.${none ? ` There's no ${wa} in the game yet: add some and give it the tag "${wa}" (or ask me to add it).` : ""}`, c: none && findAsset(wa) ? [`Add 3 ${wa}`, "Play it"] : ["Play it", "Undo"] };
  }

  // ================================================================ Architect
  function arch(text, t) {
    const A = () => store.doc.arch;
    if (!A()) return { t: "Architect isn't ready yet. Try again in a moment." };
    const st = app.arch.state || {}, lvl = st.level || (A().levels[0] || {}).id || "L1";
    const unitM = getUnit() === "in" ? "in" : "m";
    const { nums } = parseNums(text.replace(/(\d+(?:\.\d+)?)\s*m\b(?!m)/g, "$1 meters"), getUnit() === "in" ? "ft" : unitM === "m" ? "m" : "mm");
    const lenOf = (n) => (n.unit ? n.mm : getUnit() === "in" ? n.v * 304.8 : n.v < 60 ? n.v * 1000 : n.v);
    const walls = () => A().walls.filter((w) => w.lvl === lvl);
    // sizes are said back the way they were asked (metres when metres were used)
    if (/\d\s*(m|cm|mm|meters?|metres?)\b/.test(t)) ctx.archMetric = true; else if (/\d\s*(ft|feet|foot|in|inch(es)?|'|")/.test(t)) ctx.archMetric = false;
    // a room / house
    if (/\b(room|house|cabin|garage|shed|building|cottage|bedroom|kitchen|bathroom|office|studio)\b/.test(t) && /\b(make|create|build|draw|add|design|want|need|a|an)\b/.test(t) && !/\b(door|window|roof|floor|bed|sofa|table|chair)\b/.test(t.replace(/\b(bedroom|kitchen|bathroom)\b/, ""))) {
      const L = nums.filter((n) => !n.pct).map(lenOf).filter((v) => v > 500);
      const kind = (t.match(/\b(bedroom|kitchen|bathroom|office|garage|living room)\b/) || [])[1];
      let w = L[0] || (kind === "bathroom" ? 2500 : kind === "garage" ? 6000 : /house|cottage|cabin|building/.test(t) ? 10000 : 4000), d = L[1] || (kind === "bathroom" ? 2000 : kind === "garage" ? 6000 : /house|cottage|cabin|building/.test(t) ? 8000 : 3500);
      const ws = walls();
      let x0 = 0, y0 = 0;
      if (ws.length) { let mx = -Infinity, my = Infinity; for (const q of ws) for (const p of [q.a, q.b]) { mx = Math.max(mx, p[0]); my = Math.min(my, p[1]); } x0 = mx; y0 = my; }
      const c = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + d], [x0, y0 + d]];
      store.update((doc) => { const a = doc.arch; for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4]; if (ws.length && i === 3) { const shared = ws.some((o) => Math.abs(o.a[0] - x0) < 1 && Math.abs(o.b[0] - x0) < 1); if (shared) continue; } a.walls.push({ id: uid("w"), lvl, a: [p[0], p[1]], b: [q[0], q[1]], t: a.wallT, h: a.wallH, ...(a.wallColor ? { fin: { color: a.wallColor } } : {}) }); } }, `Chat: ${kind || "room"} ${fmtA(w)} × ${fmtA(d)}`);
      return { t: `Drew ${kind ? "a " + kind : /house|cottage|cabin|building/.test(t) ? "the outside walls of a house" : "a room"} ${fmtA(w)} × ${fmtA(d)}, with walls ${fmtA(A().wallH)} tall.${ws.length ? " It's joined onto the side of what was there." : ""}`, c: ["Add a front door", "Add a window to each wall", "Add a gable roof", "Add a floor"] };
    }
    if (!walls().length) return { t: "Let's start with the walls. How big is the room or house?", c: ["A room 4 by 5 m", "A house 10 by 8 m"] };
    // wall height
    if (/\b(walls?)\b/.test(t) && /\b(tall|high|height|raise)\b/.test(t)) {
      const n = nums.find((x) => !x.pct); const h = n ? lenOf(n) : 2700;
      store.update((doc) => { for (const w of doc.arch.walls) if (w.lvl === lvl) w.h = h; doc.arch.wallH = h; }, "Chat: walls " + fmtA(h));
      return { t: `The walls are ${fmtA(h)} tall now.` };
    }
    const outline = () => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const w of walls()) for (const p of [w.a, w.b]) { x0 = Math.min(x0, p[0] - w.t / 2); y0 = Math.min(y0, p[1] - w.t / 2); x1 = Math.max(x1, p[0] + w.t / 2); y1 = Math.max(y1, p[1] + w.t / 2); } return { x0, y0, x1, y1 }; };
    // which wall: front (south, lowest y), back, left, right; or the longest
    const wallFor = (side) => {
      const ws = walls(); const o = outline();
      const score = (w) => { const mx = (w.a[0] + w.b[0]) / 2, my = (w.a[1] + w.b[1]) / 2; return side === "back" ? my : side === "left" ? -mx : side === "right" ? mx : -my; };
      return ws.slice().sort((a, b) => score(b) - score(a) || Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]) - Math.hypot(a.b[0] - a.a[0], a.b[1] - a.a[1]))[0] || (void o, null);
    };
    const sideOf = (s) => (/\b(back|rear|north)\b/.test(s) ? "back" : /\b(left|west)\b/.test(s) ? "left" : /\b(right|east)\b/.test(s) ? "right" : "front");
    const fits = (a, w, s, ow, sill, oh) => { const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]); return s >= 50 && s + ow <= L - 50 && !a.openings.some((o) => o.wall === w.id && s < o.s + o.w + 50 && o.s < s + ow + 50 && sill < o.sill + o.h && o.sill < sill + oh); };
    if (/\bdoors?\b/.test(t)) {
      const inch = getUnit() === "in";
      const P = DOORS.find((d) => d.id === (/\b(garage)\b/.test(t) ? (inch ? "garage9" : "garage9") : /\b(double)\b/.test(t) ? "dbl60" : /\b(sliding|patio)\b/.test(t) ? "patio72" : /\b(arch)/.test(t) ? "archfront" : /\b(front|main|entrance|outside)\b/.test(t) ? (inch ? "ext36" : "m900") : inch ? "int32" : "m800"));
      const side = sideOf(t), w = wallFor(side);
      const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]); const s = Math.round((L - P.w) / 2);
      if (!fits(A(), w, s, P.w, 0, P.h)) return { t: `The ${side} wall has no room for a ${P.name.toLowerCase()} in the middle. Try another wall?`, c: ["A door on the back wall", "A door on the left wall"] };
      store.update((doc) => { doc.arch.openings.push({ id: uid("o"), wall: w.id, k: "door", preset: P.id, s, w: P.w, h: P.h, sill: 0 }); for (const q of doc.arch.walls) if (q.lvl === lvl && !(q.h > 0)) q.h = doc.arch.wallH; }, "Chat: " + P.name.toLowerCase());
      return { t: `Added a ${P.name.toLowerCase()} in the middle of the ${side} wall.`, c: ["Add a window to each wall", "Add a gable roof", "Undo"] };
    }
    if (/\bwindows?\b/.test(t)) {
      const inch = getUnit() === "in";
      const P = WINDOWS.find((x) => /\b(big|large|picture)\b/.test(t) ? x.w >= 1500 : /\b(small|little)\b/.test(t) ? x.w <= 700 : true) || WINDOWS[0];
      const every = /\b(each|every|all)\b/.test(t);
      const ws = every ? walls() : [wallFor(sideOf(t))];
      let n0 = 0;
      store.update((doc) => {
        const a = doc.arch;
        for (const w of ws) {
          const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
          const cands = [(L - P.w) / 2, L * 0.25 - P.w / 2, L * 0.75 - P.w / 2];
          for (const s0 of cands) { const s = Math.round(s0); if (fits(a, w, s, P.w, P.sill, P.h)) { a.openings.push({ id: uid("o"), wall: w.id, k: "window", preset: P.id, s, w: P.w, h: P.h, sill: P.sill }); n0++; break; } }
        }
        for (const q of a.walls) if (q.lvl === lvl && !(q.h > 0)) q.h = a.wallH;
      }, "Chat: windows");
      void inch;
      return n0 ? { t: `Added ${n0} window${n0 > 1 ? "s" : ""} (${P.name}).`, c: ["Add a gable roof", "Add a bed", "Undo"] } : { t: "There wasn't room for a window there (doors or other windows are in the way)." };
    }
    if (/\broof\b/.test(t)) {
      const kind = /\bhip\b/.test(t) ? "hip" : /\bflat\b/.test(t) ? "flat" : /\bshed|lean.?to|slant\b/.test(t) ? "shed" : "gable";
      const o = outline(), base = st.roof || {};
      store.update((doc) => { doc.arch.roofs = doc.arch.roofs.filter((r) => r.lvl !== lvl || !/\b(replace|change|instead)\b/.test(t)); doc.arch.roofs.push({ id: uid("r"), lvl, fit: "level", ...base, kind, x0: o.x0, y0: o.y0, x1: o.x1, y1: o.y1, pitch: kind === "flat" ? 2 : base.pitch || 26.6, over: base.over != null ? base.over : 300 }); }, "Chat: " + kind + " roof");
      return { t: `Added a ${kind} roof over the walls.`, c: ["Add a floor", "Add furniture: a bed", "Undo"] };
    }
    if (/\b(floor|slab|foundation)\b/.test(t) && !/\b(second|upstairs|another)\b/.test(t)) {
      const o = outline();
      store.update((doc) => { doc.arch.slabs.push({ id: uid("s"), lvl, x0: o.x0, y0: o.y0, x1: o.x1, y1: o.y1, thick: 150 }); }, "Chat: floor");
      return { t: "Added a floor under the walls." };
    }
    // furniture
    const fw = words(t).map(sing);
    let f = null;
    for (const item of FURN) { const nm = item.name.toLowerCase(); const ws = nm.split(/[\s,()]+/).map(sing); let sc = 0; for (const w of fw) if (w.length > 2 && ws.includes(w)) sc += 2; if (t.includes(nm)) sc += 5; if (sc && (!f || sc > f.sc)) f = { item, sc }; }
    if (f && /\b(add|put|place|want|need|a|an)\b/.test(t)) {
      const o = outline(), cx = (o.x0 + o.x1) / 2, cy = (o.y0 + o.y1) / 2;
      const k = A().furn.filter((x) => x.lvl === lvl).length;
      store.update((doc) => { doc.arch.furn.push({ id: uid("f"), lvl, k: f.item.id, x: Math.round(cx + ((k % 3) - 1) * 900), y: Math.round(cy + (Math.floor(k / 3) % 3 - 1) * 900), r: 0 }); }, "Chat: " + f.item.name.toLowerCase());
      return { t: `Added ${/^[aeiou]/i.test(f.item.name) ? "an" : "a"} ${f.item.name.toLowerCase()} near the middle. Drag it where you want it.`, c: ["Add a sofa", "Add a table", "Add a lamp"] };
    }
    return { t: "I didn't catch that for the house. Try 'a room 4 by 5 m', 'a front door', 'a window on each wall', 'a hip roof', 'walls 2.7 m tall' or 'add a bed'.", c: ["Add a front door", "Add a gable roof", "Add a bed"] };
  }
  function fmtA(mm) { return getUnit() === "in" && !ctx.archMetric ? `${Math.floor(mm / 304.8)}′ ${Math.round((mm % 304.8) / 25.4)}″` : `${r1(mm / 1000)} m`; }

  return {
    get enabled() { return enabled; }, setEnabled, open, close, send,
    // (tests) once the parts being made are done
    idle: () => partsQueue,
    get log() { return log; }, get isOpen() { return !panel.hidden; },
  };
}
