import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CROSS_SHARDS, buildReport, crossSummary, failingSpecs, shouldReplace } from "../tools/nightly-issue.mjs";

const report = {
  suites: [{ specs: [{ file: "a.spec.mjs", title: "ok", tests: [{ projectName: "site", status: "expected" }] }], suites: [
    { specs: [{ file: "a.spec.mjs", title: "bad", tests: [{ projectName: "site", status: "unexpected" }, { projectName: "single", status: "expected" }] }] },
  ] }],
};

test("failingSpecs lists only unexpected results, nested suites included", () => {
  assert.deepEqual(failingSpecs(report), ["a.spec.mjs › bad [site]"]);
});

test("a blocking failure opens the issue and names its specs", () => {
  const r = buildReport({ needs: { playwright: { result: "failure" }, judge: { result: "success" } }, reports: { playwright: ["x [site]"] }, runUrl: "U", ref: "main" });
  assert.equal(r.open, true);
  assert.match(r.body, /\*\*playwright\*\*: failure\n- x \[site\]/);
});

test("advisory jobs (export judge, chat judge, fuzz) run with continue-on-error: their failure, read from the job conclusions, is listed and opens the issue, apart from the gate", () => {
  // continue-on-error makes needs.<job>.result "success"; the run's job list still says failure
  const needs = { playwright: { result: "success" }, golden: { result: "success" }, judge: { result: "success" }, fuzz: { result: "success" } };
  const jobs = [{ name: "playwright (1/8)", conclusion: "success" }, { name: "export judge", conclusion: "failure" }, { name: "fuzz", conclusion: "success" }];
  const r = buildReport({ needs, jobs, reports: {}, runUrl: "U", ref: "main" });
  assert.equal(r.open, true);
  assert.match(r.body, /## Advisory \(not blocking\)\n\*\*judge\*\*: failure/);
  assert.doesNotMatch(r.body, /## Failing/);
  assert.equal(buildReport({ needs, jobs: jobs.map((j) => ({ ...j, conclusion: "success" })), reports: {}, runUrl: "U", ref: "main" }).open, false);
});

const pass = { suites: [{ specs: [{ file: "a.spec.mjs", title: "ok", tests: [{ projectName: "site-firefox", status: "expected", results: [{ status: "passed" }] }] }] }] };
const failure = (message) => ({ suites: [{ specs: [{ file: "b.spec.mjs", title: "t", tests: [{ projectName: "site-firefox", status: "unexpected", results: [{ status: "failed", error: { message } }] }] }] }] });
const putRaw = (dir, name, body) => { mkdirSync(join(dir, name), { recursive: true }); writeFileSync(join(dir, name, "pw-report.json"), typeof body === "string" ? body : JSON.stringify(body)); };
// a fixture as the named shard would write it: config.shard from the name, every test in that shard's project
const asShard = (name, body) => {
  const m = /^results-cross-(firefox|webkit)-(site|single)-(\d+)/.exec(name);
  if (!m || typeof body === "string" || !body || !Array.isArray(body.suites)) return body;
  const copy = JSON.parse(JSON.stringify(body));
  const walk = (suite) => { for (const sp of suite.specs ?? []) for (const t of sp.tests ?? []) t.projectName = `${m[2]}-${m[1]}`; for (const c of suite.suites ?? []) walk(c); };
  for (const suite of copy.suites) walk(suite);
  return { config: { shard: { current: Number(m[3]), total: 6 } }, ...copy };
};
const put = (dir, name, body) => putRaw(dir, name, asShard(name, body));
const fresh = (t) => {
  const dir = mkdtempSync(fileURLToPath(new URL("../.cross-summary-", import.meta.url)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test("crossSummary: known failures and clean passes stay green, changed and new failures turn red, and missing ledger tests are listed", (t) => {
  const dir = fresh(t);
  const name = CROSS_SHARDS[0];
  const ledger = [{
    project: "site-firefox", file: "b.spec.mjs", title: ["t"], signature: "Error: original",
    mode: "expect-error", why: "Under review", track: "#1", since: "2026-12-05", reviewed: null,
  }];
  const summarize = (body, entries = ledger) => {
    put(dir, name, body);
    return crossSummary(dir, entries, "2026-12-05", [name]);
  };
  let r = summarize(failure("Error: original"));
  assert.equal(r.ok, true, r.text);
  assert.match(r.text, /1 KNOWN/);
  r = summarize(failure("Error: different"));
  assert.equal(r.ok, false, r.text);
  assert.match(r.text, /CHANGED[\s\S]*b\.spec\.mjs › t[\s\S]*Error: different/);
  r = summarize(failure("Error: original"), []);
  assert.equal(r.ok, false, r.text);
  assert.match(r.text, /1 NEW/);
  const fixed = failure("unused");
  fixed.suites[0].specs[0].tests[0] = { projectName: "site-firefox", status: "expected", results: [{ status: "passed" }] };
  r = summarize(fixed);
  assert.equal(r.ok, true, r.text);
  assert.match(r.text, /FIXED.*remove from the ledger[\s\S]*b\.spec\.mjs › t/);
  r = summarize(pass);
  assert.equal(r.ok, false, "a known failure that no longer runs is red: take it out of the ledger (review, Composer)");
  assert.match(r.text, /DID NOT RUN[\s\S]*b\.spec\.mjs › t/);
  const skipped = failure("unused");
  skipped.suites[0].specs[0].tests[0] = { projectName: "site-firefox", status: "skipped", expectedStatus: "skipped", results: [{ status: "skipped" }] };
  skipped.suites[0].specs.push(pass.suites[0].specs[0]); // a real shard has other tests that run
  r = summarize(skipped, [{ ...ledger[0], mode: "skip", expires: "2026-12-05" }]);
  assert.equal(r.ok, true, r.text);
  assert.match(r.text, /skip expired on 2026-12-05/);
  assert.match(r.text, /DID NOT RUN[\s\S]*b\.spec\.mjs › t/);
});

test("crossSummary: all 24 named shards must report real results; a missing, empty, setup-failed or interrupted shard is red", (t) => {
  assert.equal(CROSS_SHARDS.length, 24);
  const full = () => { const d = fresh(t); for (const n of CROSS_SHARDS) put(d, n, pass); return d; };
  let d = full();
  let r = crossSummary(d);
  assert.equal(r.ok, true, r.text);
  assert.match(r.text, /24 of 24 shard reports/);
  // each defect alone turns it red and names the shard
  for (const [why, body, expect] of [
    ["missing", null, /results-cross-webkit-single-6: missing/],
    ["missing JSON", undefined, /results-cross-webkit-single-6: unreadable/],
    ["unreadable", "<html>", /results-cross-webkit-single-6: unreadable/],
    ["malformed", { suites: {} }, /results-cross-webkit-single-6: invalid report/],
    ["no attempts", { suites: [{ specs: [{ file: "a.spec.mjs", title: "ok", tests: [{ projectName: "site-firefox", status: "expected", results: [] }] }] }] }, /results-cross-webkit-single-6: no test ran/],
    ["empty", {}, /results-cross-webkit-single-6: no test ran/],
    ["setup error", { errors: [{ message: "webServer failed" }], suites: [] }, /results-cross-webkit-single-6: setup error: webServer failed/],
    ["interrupted", { suites: [{ specs: [{ file: "c.spec.mjs", title: "x", tests: [{ projectName: "single-webkit", status: "skipped", results: [{ status: "interrupted" }] }] }] }] }, /results-cross-webkit-single-6: interrupted/],
  ]) {
    d = full();
    rmSync(join(d, "results-cross-webkit-single-6"), { recursive: true });
    if (body === undefined) mkdirSync(join(d, "results-cross-webkit-single-6"));
    else if (body !== null) put(d, "results-cross-webkit-single-6", body);
    r = crossSummary(d);
    assert.equal(r.ok, false, why);
    assert.match(r.text, expect, why);
  }
  // an artifact that is not one of the 24 does not stand in for a missing one
  d = full(); rmSync(join(d, "results-cross-firefox-site-6"), { recursive: true }); put(d, "results-cross-firefox-site-7", pass);
  r = crossSummary(d);
  assert.equal(r.ok, false);
  assert.match(r.text, /results-cross-firefox-site-6: missing/);
  assert.match(r.text, /not one of the 24: results-cross-firefox-site-7/);
  // An anonymous report can show failures, but all 24 named shards are missing.
  d = fresh(t); writeFileSync(join(d, "pw-report.json"), JSON.stringify(failure("Error: original")));
  r = crossSummary(d);
  assert.equal(r.ok, false);
  assert.match(r.text, /b\.spec\.mjs › t/);
  assert.match(r.text, /MISSING: 24 of 24/);
  // more than 40 failures in a project says how many more
  d = full(); put(d, CROSS_SHARDS[1], { suites: [{ specs: Array.from({ length: 45 }, (_, i) => ({ file: "m.spec.mjs", title: "t" + i, tests: [{ projectName: "site-firefox", status: "unexpected", results: [{ status: "failed" }] }] })) }] });
  assert.match(crossSummary(d).text, /- \.\.\. and 5 more/);
});

test("advisory status unknown (the job list could not be read) is said in the report, never 'nothing failed'", () => {
  const needs = { playwright: { result: "success" }, judge: { result: "success" } };
  const r = buildReport({ needs, jobs: null, reports: {}, runUrl: "U", ref: "main" });
  assert.equal(r.unknown, true);
  assert.match(r.body, /Advisory status unknown/);
  assert.equal(r.open, false, "an API blip alone does not open the issue (the report job goes red instead)");
  const chat = buildReport({ needs: { ...needs, "chat-judge": { result: "success" } }, jobs: [{ name: "chat judge", conclusion: "failure" }], reports: {}, runUrl: "U", ref: "main" });
  assert.equal(chat.open, true);
  assert.match(chat.body, /\*\*chat-judge\*\*: failure/);
});

test("shouldReplace: an older run never overwrites the issue a newer run wrote", () => {
  const body = "Latest failing run: https://github.com/o/r/actions/runs/500 (branch `main`).";
  assert.equal(shouldReplace(body, "600"), true);
  assert.equal(shouldReplace(body, "400"), false);
  assert.equal(shouldReplace("no link", "400"), true);
});

test("a skipped job is not a failure; a cancelled one is", () => {
  assert.equal(buildReport({ needs: { fuzz: { result: "skipped" } }, reports: {}, runUrl: "U", ref: "main" }).open, false);
  assert.equal(buildReport({ needs: { fuzz: { result: "cancelled" } }, reports: {}, runUrl: "U", ref: "main" }).open, true);
});

test("a failing lighthouse job does not open the issue while the check only reports", () => {
  const r = buildReport({ needs: { lighthouse: { result: "failure" }, playwright: { result: "success" } }, reports: {}, runUrl: "U", ref: "main" });
  assert.equal(r.open, false);
  assert.equal(buildReport({ needs: { lighthouse: { result: "failure" }, playwright: { result: "failure" } }, reports: {}, runUrl: "U", ref: "main" }).open, true);
});

test("review (Sol): a report only covers its own shard: the wrong project, the wrong shard number, no shard info or only skipped tests are not coverage", (t) => {
  const full = () => { const d = fresh(t); for (const n of CROSS_SHARDS) put(d, n, pass); return d; };
  const slot = "results-cross-webkit-single-5";
  for (const [why, body, expect] of [
    ["another project's report", asShard("results-cross-webkit-site-5", pass), /results-cross-webkit-single-5: holds site-webkit results, not single-webkit/],
    ["the next shard's report", asShard("results-cross-webkit-single-6", pass), /results-cross-webkit-single-5: not shard 5\/6 \(the report says 6\/6\)/],
    ["no shard info", { ...pass }, /results-cross-webkit-single-5: not shard 5\/6 \(the report says no shard\)/],
    ["only skipped tests", asShard(slot, { suites: [{ specs: [{ file: "a.spec.mjs", title: "s", tests: [{ projectName: "x", status: "skipped", expectedStatus: "skipped", results: [{ status: "skipped" }] }] }] }] }), /results-cross-webkit-single-5: no test ran/],
  ]) {
    const d = full(); putRaw(d, slot, body);
    const r = crossSummary(d);
    assert.equal(r.ok, false, why);
    assert.match(r.text, expect, why);
  }
});

test("review (Sol): artifact names carry the run attempt, so a partial rerun cannot reuse an older attempt's report", (t) => {
  const d = fresh(t);
  for (const n of CROSS_SHARDS) put(d, n + "-a1", pass); // every shard from attempt 1
  const second = CROSS_SHARDS.map((n) => n + "-a2");
  put(d, second[0], pass); // only one shard was rerun in attempt 2
  let r = crossSummary(d, [], "2026-12-05", second);
  assert.equal(r.ok, false);
  assert.match(r.text, /results-cross-firefox-site-2-a2: missing/);
  for (const n of second) put(d, n, pass);
  r = crossSummary(d, [], "2026-12-05", second);
  assert.equal(r.ok, true, r.text);
});
