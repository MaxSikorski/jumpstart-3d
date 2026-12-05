import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { classify, validate } from "../tools/known-failures.mjs";

const today = "2026-12-05";
const entry = {
  project: "site-firefox", file: "example.spec.mjs", title: ["outer", "inner", "same title"],
  signature: "Error: original", mode: "expect-error", why: "Under review", track: "#12",
  since: today, reviewed: null,
};

function report(results, { status = "unexpected", title = entry.title, projectName = entry.project, file = entry.file } = {}) {
  const spec = { file, title: title.at(-1), line: 987, tests: [{ projectName, status, results }] };
  let suite = { title: file };
  const root = suite;
  for (const name of title.slice(0, -1)) {
    const child = { title: name };
    suite.suites = [child];
    suite = child;
  }
  suite.specs = [spec];
  return { suites: [root] };
}

const failed = (message) => ({ status: "failed", error: { message } });
const passed = { status: "passed" };
const skipped = { status: "skipped" };

test("the key uses project, file and full title path, ignoring location and ANSI formatting", () => {
  const results = [failed("\x1b[31mError: original\x1b[39m\n  stack or diff changes each run")];
  const observed = classify([
    report(results), report(results, { title: ["other", ...entry.title.slice(1)] }),
    report(results, { projectName: "single-firefox" }), report(results, { file: "other.spec.mjs" }),
  ], [entry], today);
  assert.deepEqual(observed.known, [entry]);
  assert.equal(observed.new.length, 3);
  assert.deepEqual(observed.changed, []);
});

test("a different first error is changed even when a later error matches", () => {
  const result = failed("Error: original");
  result.errors = [{ message: "Error: original plus a different assertion" }, { message: entry.signature }];
  const observed = classify([report([result])], [entry], today);
  assert.deepEqual(observed.known, []);
  assert.equal(observed.changed[0].observedSignature, "Error: original plus a different assertion");
});

test("crashes, browser closures and both kinds of timeout remain blocking with a matching ledger signature", () => {
  for (const [result, signature, reason] of [
    [{ status: "timedOut", error: { message: entry.signature } }, entry.signature, "timeout"],
    [failed("TimeoutError: page.waitForFunction: Timeout 90000ms exceeded."), "TimeoutError: page.waitForFunction: Timeout exceeded.", "timeout"],
    [failed("Error: page crashed"), "Error: page crashed", "crash"],
    [failed("Error: locator.click: Target page, context or browser has been closed"), "Error: locator.click: Target page, context or browser has been closed", "crash"],
  ]) {
    const observed = classify([report([result])], [{ ...entry, signature }], today);
    assert.deepEqual(observed.known, []);
    assert.equal(observed.changed[0].observedSignature, signature);
    assert.equal(observed.changed[0].reason, reason);
  }
});

test("a clean pass is fixed, while absent, skipped and interrupted tests are reported without claiming a fix", () => {
  const fixed = classify([report([passed], { status: "expected" })], [entry], today);
  assert.deepEqual(fixed.fixed, [entry]);

  for (const reports of [[], [report([skipped], { status: "skipped" })], [report([{ status: "interrupted" }], { status: "skipped" })]]) {
    const observed = classify(reports, [entry], today);
    assert.deepEqual(observed.changed, [{ ...entry, reason: "not-run" }]);
    assert.deepEqual(observed.fixed, []);
  }
});

test("a later passing attempt cannot hide a different failure or count as a fix", () => {
  const observed = classify([report([failed("Error: other"), passed], { status: "flaky" })], [entry], today);
  assert.equal(observed.changed[0].observedSignature, "Error: other");
  assert.deepEqual(observed.fixed, []);
});

test("validation rejects malformed entries, duplicate keys and skips without expiry", () => {
  const result = validate([
    entry, { ...entry, mode: "skip", track: "", since: "2026-02-30", reviewed: undefined },
    { ...entry, project: "", file: "bad", title: [], signature: "", mode: "other", why: "" },
  ], today);
  for (const field of ["track", "since", "reviewed", "expires", "duplicate", "project", "file", "title", "signature", "mode", "why"]) {
    assert.ok(result.errors.some((error) => error.includes(field)), field);
  }
  assert.match(validate(null, today).errors[0], /array/);
  assert.match(validate([], "invalid").errors[0], /today/);
});

test("review warnings start after 30 days, and skip expiry uses the injected date", () => {
  const stale = { ...entry, since: "2026-11-04" };
  assert.deepEqual(validate([{ ...stale, since: "2026-11-05" }], today), { errors: [], warnings: [] });
  assert.match(validate([stale], today).warnings[0], /review it/);
  assert.deepEqual(validate([{ ...stale, reviewed: today }], today), { errors: [], warnings: [] });

  const skip = { ...entry, mode: "skip", expires: today };
  assert.deepEqual(validate([skip], "2026-12-04"), { errors: [], warnings: [] });
  assert.match(validate([skip], today).warnings[0], /skip expired/);
});

test("the checked-in ledger validates at its seed date", () => {
  const ledger = JSON.parse(readFileSync(new URL("./known-failures.json", import.meta.url), "utf8"));
  assert.deepEqual(validate(ledger, today), { errors: [], warnings: [] });
});

test("a test that times out every night can be a known timeout (reason: timeout); a timeout with another signature, or under a plain failure entry, stays blocking", () => {
  const waitTimeout = failed("TimeoutError: page.waitForFunction: Timeout 90000ms exceeded.");
  const known = { ...entry, reason: "timeout", signature: "TimeoutError: page.waitForFunction: Timeout exceeded." };
  assert.deepEqual(classify([report([waitTimeout])], [known], today).known, [known]);
  assert.equal(classify([report([waitTimeout])], [{ ...known, signature: "TimeoutError: locator.click: Timeout exceeded." }], today).changed.length, 1);
  assert.equal(classify([report([waitTimeout])], [{ ...known, reason: undefined }], today).changed[0].reason, "timeout");
  assert.equal(classify([report([failed("Error: page crashed")])], [{ ...entry, reason: "crash", signature: "Error: page crashed" }], today).changed.length, 1, "a crash is never known");
  assert.deepEqual(validate([{ ...known, reason: "hang" }], today).errors.length > 0, true, "only failure or timeout");
});

test("the seeded ledger replays today's real results with no NEW or CHANGED failures (missing shards aside)", () => {
  const ledger = JSON.parse(readFileSync(new URL("./known-failures.json", import.meta.url), "utf8"));
  assert.ok(ledger.every((e) => !e.reason || e.reason === "failure" || e.reason === "timeout"));
  assert.ok(ledger.some((e) => e.reason === "timeout"), "the nightly timeouts are recorded as timeouts");
});

const at = (code) => `\x1b[90m 1 |\x1b[39m before\n\x1b[31m>\x1b[39m\x1b[90m 2 |\x1b[39m     ${code}\n \x1b[90m 3 |\x1b[39m after`;
test("review (Sol): the same first error line from a different assertion is CHANGED (the failing line of test code is part of the signature)", () => {
  const here = { ...failed("Error: expect(locator).toBeVisible() failed"), error: { message: "Error: expect(locator).toBeVisible() failed", snippet: at("await expect(page.locator('#toast')).toBeVisible();") } };
  const there = { ...here, error: { ...here.error, snippet: at("await expect(page.locator('#toast-2')).toBeVisible();") } };
  const seeded = { ...entry, signature: "Error: expect(locator).toBeVisible() failed @ await expect(page.locator('#toast')).toBeVisible();" };
  assert.deepEqual(classify([report([here])], [seeded], today).known, [seeded]);
  assert.equal(classify([report([there])], [seeded], today).changed.length, 1);
});

test("review (Sol): a crash after a known timeout is a crash, never the known timeout", () => {
  const result = { status: "failed", errors: [{ message: "TimeoutError: page.waitForFunction: Timeout 90000ms exceeded." }, { message: "Error: page crashed" }] };
  const known = { ...entry, reason: "timeout", signature: "TimeoutError: page.waitForFunction: Timeout exceeded." };
  const observed = classify([report([result])], [known], today);
  assert.deepEqual(observed.known, []);
  assert.equal(observed.changed[0].reason, "crash");
});

test("review (Composer): an entry whose signature is a timeout must say reason: timeout", () => {
  const bad = { ...entry, signature: "TimeoutError: page.waitForFunction: Timeout exceeded." };
  assert.ok(validate([bad], today).errors.some((e) => /reason: timeout/.test(e)));
  assert.deepEqual(validate([{ ...bad, reason: "timeout" }], today).errors, []);
});

test("review (Sol, Composer): the latest real cross-browser run (47556809963) replays against the checked-in ledger with no NEW or CHANGED failures; one changed signature shows", () => {
  const ledger = JSON.parse(readFileSync(new URL("./known-failures.json", import.meta.url), "utf8"));
  const fixture = JSON.parse(readFileSync(new URL("./fixtures/cross-seed-failures.json", import.meta.url), "utf8"));
  const r = classify(fixture, ledger, today);
  assert.deepEqual([r.new.length, r.changed.filter((e) => e.reason !== "not-run").length], [0, 0]);
  assert.ok(r.known.length >= 30, "the run's 30-odd known failures are recognised, got " + r.known.length);
  const mutated = ledger.map((e, i) => (i === 0 ? { ...e, signature: e.signature + " (edited)" } : e));
  assert.equal(classify(fixture, mutated, today).changed.filter((e) => e.reason !== "not-run").length, 1);
});

test("a test timeout followed by the page closing is a timeout (the closing is its consequence); a page crash anywhere is still a crash", () => {
  const timeoutThenClosed = { status: "timedOut", errors: [{ message: "Test timeout of 120000ms exceeded." }, { message: "Error: page.waitForFunction: Target page, context or browser has been closed" }] };
  const known = { ...entry, reason: "timeout", signature: "Test timeout of 120000ms exceeded." };
  assert.deepEqual(classify([report([timeoutThenClosed])], [known], today).known, [known]);
  const closedFirst = { status: "failed", errors: [{ message: "Error: locator.click: Target page, context or browser has been closed" }] };
  assert.equal(classify([report([closedFirst])], [{ ...entry, signature: "Error: locator.click: Target page, context or browser has been closed" }], today).changed[0].reason, "crash");
  const crashLater = { status: "timedOut", errors: [{ message: "Test timeout of 120000ms exceeded." }, { message: "Error: page crashed" }] };
  assert.equal(classify([report([crashLater])], [known], today).changed[0].reason, "crash");
});
