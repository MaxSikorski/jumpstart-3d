// jumpstart-3d: JumpStart Academy's data half (src/academyprofile.js, split from the JumpStart original 3.0.8.62's academy.js),
// run in node: node --test test/academyprofile.test.mjs
// 1. The window (academy.js with qr.js) is not part of the data module: it loads on first use, one shared import, a toast and
//    a retry if it fails; report() still answers at once (the tutorial closes when it passes).
// 2. Data safety: an opened profile file with a stored profile's id is merged (nothing mastered lost, earliest date kept), or
//    added as a new profile when the name differs; caps of 200 profiles and 512 KB; a failed save says so; Remove.
// 3. Wire formats stay the original's: the QR text Class Quest reads, and the profile file the Download button writes.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initAcademy, cleanState, mergeMastered, qrText, KEY, MAX_PROFILES, MAX_BYTES } from "../src/academyprofile.js";

// a localStorage stand-in; quota: setItem throws once the stored text would pass it
function fakeStorage(seed = {}, quota = Infinity) {
  const m = new Map(Object.entries(seed));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { if (String(v).length > quota) { const e = new Error("QuotaExceededError"); e.name = "QuotaExceededError"; throw e; } m.set(k, String(v)); }, removeItem: (k) => m.delete(k), _m: m };
}
function setup({ seed, quota, failLoads = 0, name = "" } = {}) {
  const ls = fakeStorage(seed ? { [KEY]: JSON.stringify(seed) } : {}, quota);
  Object.defineProperty(globalThis, "localStorage", { value: ls, configurable: true, writable: true });
  const toasts = [], calls = [];
  let loads = 0, docName = name;
  const loadUI = async () => {
    loads++;
    if (loads <= failLoads) throw new Error("Failed to fetch dynamically imported module");
    return { initAcademyUI: (app, core) => { calls.push(["init", typeof core.importProfile]); return { open: () => calls.push(["open"]), showQR: (p, id, o) => calls.push(["qr", id, o]), showCheck: (rep, bad) => calls.push(["check", bad.map((b) => b.title)]) }; } };
  };
  const app = { toast: (msg, kind) => toasts.push([msg, kind || ""]), tutorials: { list: [] } };
  const academy = initAcademy(app, { docName: () => docName, loadUI });
  return { academy, app, ls, toasts, calls, loads: () => loads, setName: (n) => { docName = n; }, stored: () => JSON.parse(ls.getItem(KEY)) };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const maria = (mastered = {}, extra = {}) => ({ id: "apmaria1", first: "Maria", last: "Lopez", grade: 5, avatar: "🦊", color: "#fde68a", mastered, created: 1, ...extra });
const rec = (date, lesson = 1, title = "Gem trophy") => ({ date, xp: lesson ? 30 : 15, lesson, title });
const file = (p) => ({ app: "jumpstart-academy", v: 1, profile: p });
// reach the functions the window calls (the loader is handed core): capture it
function withCore(opts) {
  let captured;
  const s = setup(opts);
  const academy = initAcademy(s.app, { docName: () => "", loadUI: async () => ({ initAcademyUI: (app, c) => { captured = c; return { open() {}, showQR() {}, showCheck() {} }; } }) });
  return { ...s, academy, core: async () => { await academy.load(); return captured; } };
}

test("the data module loads in node without the window or the QR encoder", () => {
  const text = readFileSync(new URL("../src/academyprofile.js", import.meta.url), "utf8");
  assert.equal(/^\s*import\s/m.test(text), false, "academyprofile.js has no static imports (so qr.js and the window stay out of startup)");
  assert.match(text, /import\("\.\/academy\.js"\)/, "the window is a dynamic import");
  const app = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
  assert.match(app, /import \{ initAcademy \} from "\.\/academyprofile\.js"/);
  assert.doesNotMatch(app, /from "\.\/academy\.js"/, "app.js must not import the window statically");
});

test("open() loads the window once, shared by quick clicks; profile() needs no window", async () => {
  const s = setup({ seed: { profiles: [maria()], active: "apmaria1" } });
  assert.equal(s.academy.profile().first, "Maria");
  assert.equal(s.loads(), 0, "nothing loaded at startup");
  assert.equal(s.academy.ui, null);
  await Promise.all([s.academy.open(), s.academy.open(), s.academy.home()]);
  assert.equal(s.loads(), 1, "one shared import");
  assert.deepEqual(s.calls.filter((c) => c[0] === "open").length, 3);
  assert.ok(s.academy.ui);
});

test("a window that fails to load says so, and the next click tries again", async () => {
  const s = setup({ failLoads: 1 });
  await s.academy.open();
  assert.equal(s.toasts.length, 1);
  assert.match(s.toasts[0][0], /^Could not open JumpStart Academy: Failed to fetch/);
  assert.equal(s.toasts[0][1], "err");
  await s.academy.open();
  assert.equal(s.loads(), 2, "retried");
  assert.deepEqual(s.calls.at(-1), ["open"]);
});

test("report() answers at once: a pass is mastered and saved before the window loads", async () => {
  const s = setup({ seed: { profiles: [maria()], active: "apmaria1" }, name: "Lopez, Maria, Gem trophy" });
  const tut = { id: "b-t-gem", title: "Gem trophy", item: "Gem trophy", mode: "beginner" };
  const passed = s.academy.report({ tut, steps: [{ k: 0, title: "Name it", status: "ok" }], ok: true }, {});
  assert.equal(passed, true, "a boolean, not a promise (tutorials.js closes the tutorial on true)");
  const m = s.stored().profiles[0].mastered["b-t-gem"];
  assert.equal(m.xp, 30); assert.equal(m.lesson, 1); assert.match(m.date, /^\d{4}-\d{2}-\d{2}$/);
  await tick(); await tick();
  assert.deepEqual(s.calls.find((c) => c[0] === "qr"), ["qr", "b-t-gem", { fresh: true, levelUp: null, newBadge: true }]);
  // the same tutorial again: not fresh, no double XP
  assert.equal(s.academy.report({ tut, steps: [], ok: true }), true);
  await tick(); await tick();
  assert.equal(s.calls.filter((c) => c[0] === "qr").at(-1)[2].fresh, false);
  assert.equal(Object.keys(s.stored().profiles[0].mastered).length, 1);
});

test("report() on unfinished work or a design without the student's name returns false and shows what to fix", async () => {
  const s = setup({ seed: { profiles: [maria()], active: "apmaria1" }, name: "Untitled" });
  const tut = { id: "b-t-gem", title: "Gem trophy", item: "Gem trophy", mode: "beginner" };
  assert.equal(s.academy.report({ tut, steps: [{ k: 0, title: "Cylinder", status: "todo" }], ok: false }, {}), false);
  await tick(); await tick();
  assert.deepEqual(s.calls.find((c) => c[0] === "check"), ["check", ["Cylinder", "Your name on the design"]]);
  assert.deepEqual(s.stored().profiles[0].mastered, {}, "nothing mastered");
  s.setName("Lopez, Maria, Gem");
  assert.equal(s.academy.report({ tut, steps: [{ k: 0, title: "Cylinder", status: "ok" }], ok: true }, {}), true);
  // no profile: undefined (falsy), like the original
  const none = setup();
  assert.equal(none.academy.report({ tut, steps: [], ok: true }), undefined);
});

test("opening an older copy of the same profile merges: nothing mastered is lost, the earliest date wins", async () => {
  const stored = maria({ "b-t-gem": rec("2026-11-05"), "b-bookmark": rec("2026-11-06", 2, "Bookmark") });
  const s = withCore({ seed: { profiles: [stored], active: null } });
  const c = await s.core();
  // the file: an older download (gem done earlier there, no bookmark), plus one the stored copy lacks; the name in another case
  const kept = c.importProfile(file(maria({ "b-t-gem": rec("2026-11-01"), "b-marker": rec("2026-11-02", 3, "Marker") }, { first: "maria", grade: 9, avatar: "🐼" })));
  assert.ok(kept);
  const after = s.stored();
  assert.equal(after.profiles.length, 1, "not added twice");
  assert.equal(after.active, "apmaria1");
  const p = after.profiles[0];
  assert.deepEqual(Object.keys(p.mastered).sort(), ["b-bookmark", "b-marker", "b-t-gem"]);
  assert.equal(p.mastered["b-t-gem"].date, "2026-11-01", "earliest date kept");
  assert.equal(p.mastered["b-bookmark"].date, "2026-11-06", "not rolled back by the older file");
  assert.equal(p.first, "Maria"); assert.equal(p.grade, 5); assert.equal(p.avatar, "🦊", "this computer's copy keeps its details");
  assert.match(s.toasts.at(-1)[0], /1 mastered tutorial added/);
  // opening the same file again changes nothing
  c.importProfile(file(maria({ "b-t-gem": rec("2026-11-01") })));
  assert.equal(Object.keys(s.stored().profiles[0].mastered).length, 3);
  assert.match(s.toasts.at(-1)[0], /already had everything/);
});

test("a file with a stored profile's id but another student's name is added as a new profile, replacing nobody", async () => {
  const s = withCore({ seed: { profiles: [maria({ "b-t-gem": rec("2026-11-05") })], active: "apmaria1" } });
  const c = await s.core();
  const kept = c.importProfile(file({ id: "apmaria1", first: "Sam", last: "Chen", grade: 7, mastered: { "b-keychain": rec("2026-11-07") } }));
  const after = s.stored();
  assert.equal(after.profiles.length, 2);
  assert.notEqual(kept.id, "apmaria1");
  assert.equal(after.active, kept.id);
  const m = after.profiles.find((p) => p.id === "apmaria1");
  assert.equal(m.first, "Maria"); assert.deepEqual(Object.keys(m.mastered), ["b-t-gem"], "Maria untouched");
  assert.match(s.toasts.at(-1)[0], /as a new profile/);
});

test("not a profile file: refused with the original's message", async () => {
  const s = withCore();
  const c = await s.core();
  assert.equal(c.importProfile({ app: "other", profile: maria() }), null);
  assert.equal(c.importProfile(null), null);
  assert.equal(c.importProfile(file({ id: "x", first: "", last: "Y" })), null);
  assert.equal(s.toasts.length, 3);
  assert.ok(s.toasts.every(([m, k]) => m === "That isn't a JumpStart Academy profile file." && k === "err"));
  assert.equal(s.ls.getItem(KEY), null, "nothing written");
});

test(`no new profile past ${MAX_PROFILES} profiles`, async () => {
  const many = Array.from({ length: MAX_PROFILES }, (_, i) => ({ id: "p" + i, first: "F" + i, last: "L" + i, grade: 6 }));
  const s = withCore({ seed: { profiles: many, active: null } });
  const c = await s.core(), before = s.ls.getItem(KEY);
  assert.equal(c.addProfile({ id: "new1", first: "New", last: "Kid", grade: 5 }), null);
  assert.equal(c.importProfile(file({ id: "new2", first: "Other", last: "Kid", grade: 5 })), null);
  assert.equal(s.ls.getItem(KEY), before, "nothing written");
  assert.equal(s.toasts.length, 2);
  assert.ok(s.toasts.every(([m, k]) => /as many Academy profiles as it can/.test(m) && k === "err"));
  // removing one makes room
  assert.equal(c.removeProfile("p0"), true);
  assert.ok(c.addProfile({ id: "new1", first: "New", last: "Kid", grade: 5 }));
  assert.equal(s.stored().profiles.length, MAX_PROFILES);
});

test(`no new profile once the Academy would store more than ${MAX_BYTES / 1024} KB`, async () => {
  const big = (i) => { const m = {}; for (let k = 0; k < 500; k++) m[("tutorial-" + k).padEnd(60, "x")] = { date: "2026-11-01", xp: 15, lesson: 0, title: "T".repeat(80) }; return { id: "b" + i, first: "Big" + i, last: "Profile", grade: 8, mastered: m, created: 1 }; }; // about 98 KB stored each
  const s = withCore({ seed: { profiles: [0, 1, 2, 3, 4].map(big), active: null } });
  const c = await s.core();
  assert.ok(JSON.stringify(c.state()).length < MAX_BYTES, "five fit (about 488 KB)");
  assert.equal(c.importProfile(file(big(5))), null, "the sixth would pass 512 KB");
  assert.match(s.toasts.at(-1)[0], /512 KB/);
  assert.equal(c.state().profiles.length, 5);
  assert.ok(c.addProfile({ id: "small", first: "Small", last: "One", grade: 5 }), "a small profile still fits");
});

test("a failed save shows a toast instead of failing silently", async () => {
  const s = withCore({ quota: 10 });
  const c = await s.core();
  const kept = c.addProfile({ id: "apx", first: "Ana", last: "Ruiz", grade: 4 });
  assert.ok(kept, "kept in this page");
  assert.equal(s.toasts.length, 1);
  assert.match(s.toasts[0][0], /^Could not save your Academy profile on this computer/);
  assert.equal(s.toasts[0][1], "err");
  assert.equal(s.academy.profile().first, "Ana");
});

test("Remove from this computer: the profile goes, and the active one is cleared", async () => {
  const s = withCore({ seed: { profiles: [maria(), { id: "ap2", first: "Sam", last: "Chen", grade: 7 }], active: "apmaria1" } });
  const c = await s.core();
  assert.equal(c.removeProfile("apmaria1"), true);
  assert.deepEqual(s.stored(), { profiles: s.stored().profiles, active: null });
  assert.deepEqual(s.stored().profiles.map((p) => p.first), ["Sam"]);
  assert.equal(s.academy.profile(), null);
  assert.equal(c.removeProfile("nobody"), false);
});

test("merging stays within 500 mastered tutorials and ignores what cleanProfile drops", () => {
  const a = {}, b = {};
  for (let i = 0; i < 400; i++) a["a" + i] = rec("2026-01-01");
  for (let i = 0; i < 400; i++) b["b" + i] = rec("2026-01-01");
  assert.equal(Object.keys(mergeMastered(a, b)).length, 500);
  assert.equal(mergeMastered({ x: rec("") }, { x: rec("2026-01-02") }).x.date, "2026-01-02", "a dated record beats an undated one");
  assert.equal(Object.getPrototypeOf(mergeMastered({}, {})), null);
});

test("wire formats: the QR text Class Quest reads and the downloaded profile file are the original's", async () => {
  assert.equal(qrText({ first: "Maria", last: "Lopez", grade: 5 }, "b-t-gem", "Gem trophy", 1, "2026-12-09"), "JS3DQ1|Maria|Lopez|5|b-t-gem|1|Gem trophy|2026-12-09|7f27a3");
  assert.equal(qrText({ first: "A|B", last: "C\nD", grade: 9 }, "a-pot", "Pot", 0, "2026-01-01").split("|").length, 9, "separators in names are removed");
  // the profile file the window's Download button writes ({ app, v: 1, profile }) opens again, same fields
  const s = withCore();
  const c = await s.core();
  const p = maria({ "b-t-gem": rec("2026-11-05") });
  const text = JSON.stringify({ app: "jumpstart-academy", v: 1, profile: p }, null, 1);
  const back = c.importProfile(JSON.parse(text));
  assert.deepEqual({ ...back, mastered: { ...back.mastered } }, p);
  assert.deepEqual(cleanState({ profiles: "x" }), { profiles: [], active: null }, "a broken store does not break the chooser");
});

// jumpstart-3d: review of the 3.0.8.62 port: two tabs open for one student. Each tab loaded the profiles once, so the second tab's
// save wrote its old copy over the first tab's work. Now every change is made to what is stored at that moment, and a tab follows
// the other's saves (the storage event). Two separate module instances share one fake localStorage, as two tabs share the real one.
test("two tabs: mastering different lessons for one student keeps both, and a tab follows the other's saves", async () => {
  const ls = fakeStorage({ [KEY]: JSON.stringify({ profiles: [maria(), { id: "ap2", first: "Sam", last: "Chen", grade: 7 }], active: "apmaria1" }) });
  Object.defineProperty(globalThis, "localStorage", { value: ls, configurable: true, writable: true });
  const listeners = [];
  const saved = Object.getOwnPropertyDescriptor(globalThis, "addEventListener");
  Object.defineProperty(globalThis, "addEventListener", { value: (type, fn) => listeners.push([type, fn]), configurable: true, writable: true });
  try {
    const tab = async (q) => {
      const mod = await import("../src/academyprofile.js?" + q);
      const toasts = [], captured = {};
      const app = { toast: (m, k) => toasts.push([m, k || ""]), tutorials: { list: [] } };
      const academy = mod.initAcademy(app, { docName: () => "Lopez, Maria, Thing", loadUI: async () => ({ initAcademyUI: (a, c) => { captured.core = c; return { open() {}, showQR() {}, showCheck() {} }; } }) });
      await academy.load();
      return { academy, core: captured.core, toasts };
    };
    const A = await tab("tabA"), B = await tab("tabB");
    const pass = (t, id, title) => t.academy.report({ tut: { id, title, item: title, mode: "beginner" }, steps: [], ok: true }, {});
    assert.equal(pass(A, "b-t-gem", "Gem trophy"), true);
    assert.equal(pass(B, "b-bookmark", "Bookmark"), true); // B never saw A's save
    const stored = () => JSON.parse(ls.getItem(KEY));
    assert.deepEqual(Object.keys(stored().profiles[0].mastered).sort(), ["b-bookmark", "b-t-gem"], "the second save keeps the first tab's lesson");
    // the storage event: A hears B's save and shows it without a reload
    for (const [type, fn] of listeners.filter(([t]) => t === "storage")) fn({ key: KEY, newValue: ls.getItem(KEY) });
    assert.deepEqual(Object.keys(A.academy.profile().mastered).sort(), ["b-bookmark", "b-t-gem"], "tab A follows tab B's save");
    // A removes Sam; B (which still lists Sam) edits Maria: Sam stays removed, and Maria keeps both lessons
    assert.equal(A.core.removeProfile("ap2"), true);
    const bMaria = B.core.state().profiles.find((p) => p.id === "apmaria1");
    assert.ok(B.core.updateProfile(bMaria, { avatar: "🐼" }));
    assert.deepEqual(stored().profiles.map((p) => p.id), ["apmaria1"], "a removed profile is not brought back by the other tab");
    assert.equal(stored().profiles[0].avatar, "🐼");
    assert.deepEqual(Object.keys(stored().profiles[0].mastered).sort(), ["b-bookmark", "b-t-gem"]);
    // each tab keeps its own active student when the other switches
    assert.ok(A.core.addProfile({ id: "ap3", first: "Lee", last: "Park", grade: 6 }));
    pass(B, "b-marker", "Garden plant marker");
    assert.equal(B.academy.profile().id, "apmaria1", "B is still Maria's tab");
    assert.deepEqual(Object.keys(stored().profiles.find((p) => p.id === "apmaria1").mastered).sort(), ["b-bookmark", "b-marker", "b-t-gem"]);
    assert.deepEqual(stored().profiles.map((p) => p.id), ["apmaria1", "ap3"], "Lee, added by A, kept by B's save");
    // A removes Maria while B is still working as her: B's pass keeps her (with every lesson) rather than losing the work
    assert.equal(A.core.removeProfile("apmaria1"), true);
    assert.equal(pass(B, "b-t-pyramid", "Pyramid paperweight"), true);
    const back = stored().profiles.find((p) => p.id === "apmaria1");
    assert.ok(back, "Maria is kept by the tab that just recorded her work");
    assert.deepEqual(Object.keys(back.mastered).sort(), ["b-bookmark", "b-marker", "b-t-gem", "b-t-pyramid"]);
    assert.equal(B.academy.profile().id, "apmaria1");
    assert.deepEqual(A.toasts.concat(B.toasts).filter(([, k]) => k === "err"), []);
  } finally {
    if (saved) Object.defineProperty(globalThis, "addEventListener", saved); else delete globalThis.addEventListener;
  }
});

// jumpstart-3d: second review of the 3.0.8.62 port. Two tabs again, as above (two module instances, one storage), but the storage
// can be made to fail for a while. (1) A tab whose save failed held its old copy and, once storage worked again, wrote it whole
// over the other tab's newer lesson. Now every write starts from what is stored and adds only this tab's own unsaved changes.
// (2) An Edit form left open in one tab brought back a profile the other tab had removed. Now a removal wins: the edit is refused
// with a message.
async function twoTabs() {
  const m = new Map([[KEY, JSON.stringify({ profiles: [maria(), { id: "ap2", first: "Sam", last: "Chen", grade: 7 }], active: "apmaria1" })]]);
  let failing = false;
  const ls = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { if (failing) throw Object.assign(new Error("QuotaExceededError"), { name: "QuotaExceededError" }); m.set(k, String(v)); }, removeItem: (k) => m.delete(k) };
  Object.defineProperty(globalThis, "localStorage", { value: ls, configurable: true, writable: true });
  const tab = async (q) => {
    const mod = await import("../src/academyprofile.js?" + q);
    const toasts = [], captured = {};
    const app = { toast: (msg, k) => toasts.push([msg, k || ""]), tutorials: { list: [] } };
    const academy = mod.initAcademy(app, { docName: () => "Lopez, Maria, Thing", loadUI: async () => ({ initAcademyUI: (a, c) => { captured.core = c; return { open() {}, showQR() {}, showCheck() {} }; } }) });
    await academy.load();
    return { academy, core: captured.core, toasts };
  };
  const pass = (t, id, title) => t.academy.report({ tut: { id, title, item: title, mode: "beginner" }, steps: [], ok: true }, {});
  const stored = () => JSON.parse(m.get(KEY));
  return { tab, pass, stored, fail: (v) => { failing = v; } };
}

test("two tabs: a tab whose save failed does not write its old copy over the other tab's lesson later", async () => {
  const t = await twoTabs();
  const A = await t.tab("failA"), B = await t.tab("failB");
  t.fail(true);
  assert.equal(t.pass(A, "b-t-gem", "Gem trophy"), true, "A's pass still shows its QR code");
  assert.match(A.toasts.at(-1)[0], /^Could not save your Academy profile/);
  t.fail(false);
  assert.equal(t.pass(B, "b-bookmark", "Bookmark"), true); // B saves its lesson
  A.core.setActive("ap2"); // storage works again: A switches student
  const mariaNow = t.stored().profiles.find((p) => p.id === "apmaria1");
  assert.deepEqual(Object.keys(mariaNow.mastered).sort(), ["b-bookmark", "b-t-gem"], "B's lesson stays, and A's unsaved lesson is saved now too");
  assert.equal(A.academy.profile().id, "ap2");
  // A's next change after a success writes nothing old: B removes Sam, A switches back, Sam stays removed
  assert.equal(B.core.removeProfile("ap2"), true);
  A.core.setActive("apmaria1");
  assert.deepEqual(t.stored().profiles.map((p) => p.id), ["apmaria1"]);
});

test("two tabs: saving a stale Edit form for a profile removed in the other tab is refused with a message", async () => {
  const t = await twoTabs();
  const A = await t.tab("editA"), B = await t.tab("editB");
  const aSam = A.core.state().profiles.find((p) => p.id === "ap2"); // A's Edit form is open on Sam
  assert.equal(B.core.removeProfile("ap2"), true);
  assert.equal(A.core.updateProfile(aSam, { ...aSam, avatar: "🐼" }), null);
  assert.deepEqual(t.stored().profiles.map((p) => p.id), ["apmaria1"], "Sam stays removed");
  assert.match(A.toasts.at(-1)[0], /removed from this computer/);
  assert.equal(A.toasts.at(-1)[1], "err");
  assert.equal(A.core.state().profiles.some((p) => p.id === "ap2"), false, "A shows the removal now");
  // an edit that failed to save, for a profile then removed elsewhere, is dropped too rather than brought back later
  const aMaria = A.core.state().profiles.find((p) => p.id === "apmaria1");
  t.fail(true);
  assert.ok(A.core.updateProfile(aMaria, { ...aMaria, avatar: "🐙" }), "kept in this page");
  t.fail(false);
  assert.equal(B.core.removeProfile("apmaria1"), true);
  assert.ok(A.core.addProfile({ id: "ap9", first: "Lee", last: "Park", grade: 6 }));
  assert.deepEqual(t.stored().profiles.map((p) => p.id), ["ap9"], "Maria's removal wins over A's unsaved edit");
});
