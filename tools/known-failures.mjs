import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const SEED_DATE = "2026-12-05";
const TEST_STATUSES = new Set(["expected", "unexpected", "flaky", "skipped"]);
const RESULT_STATUSES = new Set(["passed", "failed", "timedOut", "skipped", "interrupted"]);
const DAY = 86_400_000;
const key = ({ project, file, title }) => JSON.stringify([project, file, title]);
const nonempty = (s) => typeof s === "string" && s.trim().length > 0;
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function dateValue(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN;
}

export function validate(ledger, today) {
  const errors = [], warnings = [];
  const now = dateValue(today);
  if (!Number.isFinite(now)) errors.push("today must be a valid YYYY-MM-DD date");
  if (!Array.isArray(ledger)) return { errors: [...errors, "ledger must be an array"], warnings };

  const keys = new Set();
  for (const [index, entry] of ledger.entries()) {
    const label = `entry ${index + 1}`;
    if (!isObject(entry)) {
      errors.push(`${label}: expected an object`);
      continue;
    }
    const { project, file, title, signature, mode, why, track, since, reviewed, expires, reason } = entry;
    // reason: what kind of known failure it is. "timeout" for a test that times out every night; a crash is never known (it says the machine, not the test)
    if (reason !== undefined && reason !== "failure" && reason !== "timeout") errors.push(`${label}: reason must be failure or timeout`);
    if (reason !== "timeout" && looksLikeTimeout(signature)) errors.push(`${label}: a timeout signature needs reason: timeout`);
    if (!nonempty(project)) errors.push(`${label}: project is required`);
    if (!nonempty(file) || !/\.spec\.mjs$/.test(file)) errors.push(`${label}: file must name a .spec.mjs file`);
    if (!Array.isArray(title) || !title.length || !title.every(nonempty)) errors.push(`${label}: title must be a nonempty array of titles`);
    if (!nonempty(signature) || /[\r\n]/.test(signature)) errors.push(`${label}: signature must be a nonempty single line`);
    if (mode !== "expect-error" && mode !== "skip") errors.push(`${label}: mode must be expect-error or skip`);
    if (!nonempty(why)) errors.push(`${label}: why is required`);
    if (typeof track !== "string" || !/^(?:#[1-9]\d*|test\/known-failures\.md#[\w-]+)$/.test(track)) {
      errors.push(`${label}: track must be an issue/PR number or a test/known-failures.md anchor`);
    }

    const sinceTime = dateValue(since);
    const reviewedTime = dateValue(reviewed);
    const expiry = dateValue(expires);
    if (!Number.isFinite(sinceTime)) errors.push(`${label}: since must be a valid date`);
    if (reviewed !== null && !Number.isFinite(reviewedTime)) errors.push(`${label}: reviewed must be null or a valid date`);
    if ((mode === "skip" || expires !== undefined) && !Number.isFinite(expiry)) errors.push(`${label}: expires must be a valid date`);
    const identity = key(entry);
    if (keys.has(identity)) errors.push(`${label}: duplicate project, file and title`);
    keys.add(identity);

    const name = `${project} / ${file} / ${Array.isArray(title) ? title.join(" › ") : title}`;
    if (now - dateValue(reviewed ?? since) > 30 * DAY) warnings.push(`${name}: older than 30 days, review it`);
    if (mode === "skip" && expiry <= now) warnings.push(`${name}: skip expired on ${expires}, review it`);
  }
  return { errors, warnings };
}

function arrayField(object, field, optional = false) {
  if (optional && object[field] === undefined) return [];
  if (!Array.isArray(object[field])) throw new Error(`${field} must be an array`);
  return object[field];
}

// Playwright's outer suites are files. Inner suite titles are the describe path.
export function reportTests(report) {
  if (!isObject(report)) throw new Error("expected a report object");
  arrayField(report, "errors", true);
  const tests = [];
  const walk = (suite, parents) => {
    if (!isObject(suite)) throw new Error("invalid suite");
    for (const spec of arrayField(suite, "specs", true)) {
      if (!isObject(spec) || !nonempty(spec.file ?? suite.file) || !nonempty(spec.title)) throw new Error("invalid spec");
      for (const test of arrayField(spec, "tests")) {
        if (!isObject(test) || !nonempty(test.projectName) || !TEST_STATUSES.has(test.status)) throw new Error("invalid test");
        const results = arrayField(test, "results");
        if (results.some((r) => !isObject(r) || !RESULT_STATUSES.has(r.status))) throw new Error("invalid test result");
        for (const result of results) arrayField(result, "errors", true);
        tests.push({
          project: test.projectName, file: spec.file ?? suite.file, title: [...parents, spec.title],
          status: test.status, expectedStatus: test.expectedStatus, results,
        });
      }
    }
    for (const child of arrayField(suite, "suites", true)) {
      if (!isObject(child) || typeof child.title !== "string") throw new Error("invalid describe suite");
      walk(child, child.title ? [...parents, child.title] : parents);
    }
  };
  for (const suite of arrayField(report, "suites", true)) walk(suite, []);
  return tests;
}

function firstLine(message) {
  return typeof message === "string" ? message.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").trim().split(/\r?\n/, 1)[0].trim() : "";
}

// The line of test code that failed: the snippet's line marked ">" (no line number), so two assertions with the same message stay apart.
function failingCode(snippet) {
  if (typeof snippet !== "string") return "";
  const line = snippet.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").split(/\r?\n/).find((l) => /^\s*>/.test(l));
  return line ? line.replace(/^\s*>\s*\d*\s*\|/, "").trim().replace(/\s+/g, " ").slice(0, 160) : "";
}
const TIMEOUT_TEXT = /\bTimeoutError\b|^\s*(?:Error: )?(?:Test|Fixture|Hook) timeout\b|\bTimeout\s+[\d,_]+\s*ms\s+exceeded\b|\bTimeout exceeded\b/i;
export const looksLikeTimeout = (signature) => TIMEOUT_TEXT.test(String(signature ?? ""));

function failureOf(result) {
  const errors = result.errors?.length ? result.errors : [result.error];
  const messages = errors.map((error) => firstLine(error?.message ?? error?.value));
  const first = (messages[0] ?? "").replace(/\b(timeout)\s+[\d,_]+\s*ms\s+exceeded\b/gi, "$1 exceeded");
  const code = failingCode(errors[0]?.snippet ?? result.error?.snippet);
  const signature = code ? `${first} @ ${code}` : first;
  // a crash anywhere in the attempt wins: a known timeout must never hide one
  // a real crash word anywhere wins; "browser has been closed" is a crash only as the FIRST error (after a test timeout it is the timeout's consequence)
  if (messages.some((line) => /\bcrash(?:ed|es)?\b|\bworker process exited\b|\bSIG(?:KILL|SEGV|ABRT|BUS)\b/i.test(line)) ||
      /\btarget page, context or browser has been closed\b/i.test(messages[0] ?? "")) {
    return { reason: "crash", signature };
  }
  if (result.status === "timedOut" || errors.some((error) => error?.name === "TimeoutError") ||
      messages.some((line) => /\bTimeoutError\b|^\s*(?:Error: )?(?:Test|Fixture|Hook) timeout\b|\bTimeout\s+[\d,_]+\s*ms\s+exceeded\b/i.test(line))) {
    return { reason: "timeout", signature };
  }
  if (messages.some((line) => /\bcrash(?:ed|es)?\b|\bworker process exited\b|\btarget page, context or browser has been closed\b|\bSIG(?:KILL|SEGV|ABRT|BUS)\b/i.test(line))) {
    return { reason: "crash", signature };
  }
  return { reason: "failure", signature };
}

function observations(reports) {
  const tests = new Map();
  for (const report of reports) {
    for (const { status, results, ...identity } of reportTests(report)) {
      const id = key(identity);
      const test = tests.get(id) ?? { ...identity, failures: [], ran: false, clean: true };
      const attempts = results.filter((r) => r.status === "failed" || r.status === "timedOut");
      test.failures.push(...attempts.map(failureOf));
      if (!attempts.length && status === "unexpected" && !results.some((r) => r.status === "interrupted")) {
        test.failures.push({ reason: "unexpected Playwright outcome", signature: "" });
      }
      test.ran ||= results.some((r) => r.status === "passed" || r.status === "failed" || r.status === "timedOut");
      test.clean &&= status === "expected" && results.length > 0 && results.every((r) => r.status === "passed");
      tests.set(id, test);
    }
  }
  return tests;
}

// Calendar-based review and expiry warnings come from validate().
export function classify(reports, ledger, _today) {
  const classified = { new: [], known: [], fixed: [], changed: [] };
  const tests = observations(reports);
  const entries = new Map(ledger.map((entry) => [key(entry), entry]));
  for (const [id, { failures, project, file, title }] of tests) {
    if (!failures.length) continue;
    const entry = entries.get(id);
    if (!entry) {
      classified.new.push({ project, file, title, ...failures[0] });
      continue;
    }
    const kind = entry.reason === "timeout" ? "timeout" : "failure"; // never "crash", whatever the entry says
    const changed = failures.find((f) => f.reason !== kind || f.signature !== entry.signature);
    if (changed) classified.changed.push({ ...entry, reason: changed.reason, observedSignature: changed.signature });
    else classified.known.push(entry);
  }
  for (const [id, entry] of entries) {
    const test = tests.get(id);
    if (!test?.ran && !test?.failures.length) classified.changed.push({ ...entry, reason: "not-run" });
    else if (test?.clean) classified.fixed.push(entry);
  }
  return classified;
}

function seed(reports) {
  return [...observations(reports).values()].filter((test) => test.failures.length).map(({ project, file, title, failures }) => ({
    project, file, title, signature: failures[0].signature || "No error message reported",
    ...(failures[0].reason === "timeout" ? { reason: "timeout" } : {}),
    mode: "expect-error", why: `seeded ${SEED_DATE}, not looked at yet`,
    track: `test/known-failures.md#seeded-${SEED_DATE}`, since: SEED_DATE, reviewed: null,
  })).sort((a, b) => key(a).localeCompare(key(b), "en"));
}

function selfTest() {
  const test = { projectName: "site-firefox", status: "unexpected", results: [{ status: "failed", error: { message: "Error: original" } }] };
  const report = { suites: [{ title: "file", suites: [{ title: "group", specs: [{ file: "a.spec.mjs", title: "title", tests: [test] }] }] }] };
  const ledger = seed([report]);
  assert.deepEqual(validate(ledger, SEED_DATE), { errors: [], warnings: [] });
  assert.deepEqual(ledger[0].title, ["group", "title"]);
  assert.equal(classify([report], ledger).known.length, 1);
  test.results[0].error.message = "Error: different";
  assert.equal(classify([report], ledger).changed[0].observedSignature, "Error: different");
  test.status = "expected";
  test.results = [{ status: "passed" }];
  assert.equal(classify([report], ledger).fixed.length, 1);
  assert.equal(classify([], ledger).changed[0].reason, "not-run");
  console.log("known-failures self-test passed");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , command, dir] = process.argv;
  if (command === "--self-test") selfTest();
  else if (command === "--seed" && dir) {
    const paths = readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith("results-cross-"))
      .map((entry) => join(dir, entry.name, "pw-report.json")).sort();
    if (!paths.length) throw new Error(`No cross-browser shard reports in ${dir}`);
    const reports = paths.map((file) => JSON.parse(readFileSync(file, "utf8")));
    console.log(JSON.stringify(seed(reports), null, 2));
  } else {
    console.error("Usage: node tools/known-failures.mjs --self-test | --seed <dir>");
    process.exitCode = 1;
  }
}
