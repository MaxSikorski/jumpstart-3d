import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { BUILDS, FORMATS, ROOT, fileKey, worldExpectation, validateInputs, parseInfo, slicerDiagnostics, parseGcode, parseFreecad, child, requireChild, progressAllowance, resolveExecutable, isolatedEnvironment, sliceFile, summaryTable, measurements, applyKnown, classifyCrossings, nativeVerdict, readKnown } from '../tools/judge-exports.mjs';
import { sha256, normalizeStep, IDENTITY } from './helpers.mjs';

const fixtures = path.join(ROOT, 'test/fixtures/judge');
const sampleInfo = '[cube.stl]\nsize_x = 10.000000\nnumber_of_facets = 12\nmanifold = yes\nnumber_of_parts = 1\nvolume = 1000.000000\n';
const sampleGcode = 'M83\nG1 X0 Y0\n;LAYER_CHANGE\nG1 X10 E1\n';
const temporary = t => {
  mkdirSync(path.join(ROOT, 'test-results'), { recursive: true });
  const dir = mkdtempSync(path.join(ROOT, 'test-results/judge-unit-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

function corpus(root) {
  mkdirSync(path.join(root, 'test/projects'), { recursive: true });
  const project = { bodies: [{ id: 'b', name: 'Box', m: IDENTITY }] };
  const projectBytes = Buffer.from(JSON.stringify(project));
  writeFileSync(path.join(root, 'test/projects/box.json'), projectBytes);
  const bytes = { stl: Buffer.from('binary-stl-placeholder'), '3mf': Buffer.from('zip-placeholder'), step: Buffer.from("FILE_NAME('','2026-10-21T12:00:00');\nSTEP translator 8.0 1'\n") };
  const golden = { 'box.json': { volumes: { 'b Box': 1000 }, ...Object.fromEntries(FORMATS.map(f => [f, sha256(f === 'step' ? normalizeStep(bytes[f]) : bytes[f])])) } };
  const goldenBytes = JSON.stringify(golden);
  writeFileSync(path.join(root, 'test/golden.json'), goldenBytes);
  writeFileSync(path.join(root, 'test/judge-solids.json'), '{"box.json":1}');
  for (const build of BUILDS) {
    const dir = path.join(root, 'test-results/judge', build);
    mkdirSync(dir, { recursive: true });
    const exports = {};
    for (const format of FORMATS) {
      writeFileSync(path.join(dir, `box.${format}`), bytes[format]);
      exports[format] = { path: `box.${format}`, bytes: bytes[format].length, sha256: sha256(bytes[format]) };
    }
    writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ schema: 1, build, runId: 'unit', goldenSha256: sha256(goldenBytes), fixtures: { 'box.json': { projectSha256: sha256(projectBytes), exports } } }));
  }
}

function changeManifest(root, change) {
  const file = path.join(root, 'test-results/judge/site/manifest.json');
  const data = JSON.parse(readFileSync(file)); change(data); writeFileSync(file, JSON.stringify(data));
}

test('world volume applies outer determinant and ignores hidden/hole bodies', () => {
  const m = [...IDENTITY]; m[0] = -2; m[5] = 3; m[10] = 4;
  const result = worldExpectation({ doc: { bodies: [{ id: 'x', name: 'Scaled', m }, { hidden: true }, { hole: true }] } }, { volumes: { 'x Scaled': 10 } });
  assert.deepEqual(result, { expectedVolume: 240, expectedObjects: 1 });
});

test('world volume rejects missing/null/nonfinite values and singular matrices', () => {
  for (const v of [null, undefined, NaN, Infinity, -1, 0]) assert.throws(() => worldExpectation({ bodies: [{ id: 'b', name: 'Box', m: IDENTITY }] }, { volumes: { 'b Box': v } }), /baseline volume/);
  for (const m of [undefined, [1], IDENTITY.map(() => 0), IDENTITY.map((x, i) => i === 0 ? Infinity : x)]) assert.throws(() => worldExpectation({ bodies: [{ id: 'b', name: 'Box', m }] }, { volumes: { 'b Box': 1 } }), /matrix|transform/);
  assert.throws(() => worldExpectation({ bodies: [] }, {}), /expected world volume/);
});

test('both complete manifests validate and raw STEP differs from normalized hash', t => {
  const root = temporary(t); corpus(root);
  const inputs = validateInputs(root, 'unit');
  assert.equal(inputs.length, 6);
  assert.deepEqual(new Set(inputs.map(x => x.build)), new Set(BUILDS));
  assert.equal(inputs[1].expectedVolume, 1000);
  assert.throws(() => validateInputs(root, ''), /JUDGE_RUN_ID/);
});

test('measure mode accepts a missing or empty solid file as unreviewed counts and still rejects extra keys', t => {
  const root = temporary(t); corpus(root);
  rmSync(path.join(root, 'test/judge-solids.json'));
  assert.throws(() => validateInputs(root, 'unit'), /ENOENT/);
  assert.ok(validateInputs(root, 'unit', { measure: true }).every(x => x.expectedSolids === null));
  writeFileSync(path.join(root, 'test/judge-solids.json'), '{"box.json":2}');
  assert.ok(validateInputs(root, 'unit', { measure: true }).every(x => x.expectedSolids === 2));
  writeFileSync(path.join(root, 'test/judge-solids.json'), '{"box.json":0}');
  assert.throws(() => validateInputs(root, 'unit', { measure: true }), /invalid expected solid count/);
  writeFileSync(path.join(root, 'test/judge-solids.json'), '{"other.json":1}');
  assert.throws(() => validateInputs(root, 'unit', { measure: true }), /extra keys/);
});

test('measurements copy solid counts per fixture and flag build disagreement', () => {
  const step = (build, solids) => ({ key: `${build}/a.step`, build, fixture: 'a.json', format: 'step', ok: false, native: { details: { solids, valid: true, closed: true, shellsClosed: [true], volume: 8, deltaPercent: 0 } } });
  const same = measurements([step('single', 3), step('site', 3)]);
  assert.deepEqual(same.solids, { 'a.json': 3 }); assert.deepEqual(same.disagree, []);
  assert.match(same.lines[0], /^MEASURED single\/a.step solids=3 valid=true closed=true/);
  assert.deepEqual(measurements([step('single', 3), step('site', 2)]).disagree, ['a.json']);
});

for (const [name, mutate, pattern] of [
  ['wrong run', m => { m.runId = 'stale'; }, /run\/build/],
  ['wrong build', m => { m.build = 'single'; }, /run\/build/],
  ['wrong schema', m => { m.schema = 2; }, /schema/],
  ['baseline digest', m => { m.goldenSha256 = 'bad'; }, /baseline digest/],
  ['project digest', m => { m.fixtures['box.json'].projectSha256 = 'bad'; }, /project digest/],
  ['missing fixture', m => { delete m.fixtures['box.json']; }, /missing or extra/],
  ['extra fixture', m => { m.fixtures.extra = {}; }, /missing or extra/],
  ['missing format', m => { delete m.fixtures['box.json'].exports.stl; }, /missing or extra/],
  ['empty export', m => { m.fixtures['box.json'].exports.stl.bytes = 0; }, /empty\/length/],
  ['raw digest', m => { m.fixtures['box.json'].exports.stl.sha256 = 'bad'; }, /raw digest/],
  ['directory escape', m => { m.fixtures['box.json'].exports.stl.path = '../box.stl'; }, /export path/],
]) test(`manifest rejects ${name}`, t => { const root = temporary(t); corpus(root); changeManifest(root, mutate); assert.throws(() => validateInputs(root, 'unit'), pattern); });

for (const [name, action, pattern] of [
  ['missing file', r => rmSync(path.join(r, 'test-results/judge/site/box.stl')), /ENOENT/],
  ['extra file', r => writeFileSync(path.join(r, 'test-results/judge/site/extra.stl'), 'x'), /extra export files/],
  ['missing solids', r => writeFileSync(path.join(r, 'test/judge-solids.json'), '{}'), /judge-solids/],
  ['extra golden', r => { const p = path.join(r, 'test/golden.json'), g = JSON.parse(readFileSync(p)); g.extra = {}; writeFileSync(p, JSON.stringify(g)); }, /golden.json/],
  ['symlink export', r => { const p = path.join(r, 'test-results/judge/site/box.stl'); rmSync(p); symlinkSync('../single/box.stl', p); }, /regular input file/],
  ['hash not golden', r => { const p = path.join(r, 'test-results/judge/site/box.stl'); writeFileSync(p, 'wrong'); changeManifest(r, m => { m.fixtures['box.json'].exports.stl.bytes = 5; m.fixtures['box.json'].exports.stl.sha256 = sha256('wrong'); }); }, /golden hash/],
]) test(`coverage rejects ${name}`, t => { const root = temporary(t); corpus(root); action(root); assert.throws(() => validateInputs(root, 'unit'), pattern); });

test('Prusa info grammar accepts complete multi-object reports and rejects partial reports', () => {
  assert.equal(parseInfo(sampleInfo + sampleInfo, 2).length, 2);
  for (const key of ['number_of_facets', 'number_of_parts', 'volume', 'manifold']) assert.throws(() => parseInfo(sampleInfo.replace(new RegExp(`^${key}.*\\n`, 'm'), ''), 1), /info/);
  assert.throws(() => parseInfo(sampleInfo, 2), /object count/);
  assert.throws(() => parseInfo(sampleInfo.replace('yes', 'no'), 1), /manifold/);
  assert.throws(() => parseInfo(sampleInfo.replace('1000.000000', 'nan'), 1), /volume/);
  assert.throws(() => parseInfo(sampleInfo + 'volume = 1\n', 1), /duplicate/);
});

for (const counter of ['open_edges', 'degenerate_facets', 'edges_fixed', 'facets_removed', 'facets_reversed', 'backwards_edges']) test(`Prusa ${counter}: zero passes, positive/malformed fails`, () => {
  assert.equal(parseInfo(sampleInfo + `${counter} = 0\n`, 1).length, 1);
  for (const n of ['1', '-1', 'nan', '']) assert.throws(() => parseInfo(sampleInfo + `${counter} = ${n}\n`, 1), new RegExp(counter));
});

for (const diagnostic of ['WARNING: repaired mesh', 'repair needed', 'repairing', 'non-manifold', 'non manifold', 'nonmanifold', 'Nothing to print', 'Error: bad', '[error] bad', 'fatal error']) test(`forbidden diagnostic: ${diagnostic}`, () => {
  assert.equal(slicerDiagnostics(diagnostic).length, 1);
  assert.throws(() => parseInfo(sampleInfo + diagnostic, 1), /diagnostic/);
});

test('real probe silently slices the hole; G-code success alone cannot pass a mesh', () => {
  const stdout = readFileSync(path.join(fixtures, 'probe-open.stdout'), 'utf8');
  const stderr = readFileSync(path.join(fixtures, 'probe-open.stderr'), 'utf8');
  assert.deepEqual(slicerDiagnostics(stdout + stderr), []);
  const gcode = parseGcode(readFileSync(path.join(fixtures, 'probe-open.gcode'), 'utf8'));
  assert.equal(gcode.layers, 66);
  assert.ok(gcode.extrusionMoves > 0);
  const record = readFileSync(path.join(fixtures, 'probe-freecad.stdout'), 'utf8').split('\n').find(l => l.startsWith('PROBE_JSON ') && l.includes('bad_mesh'));
  const bad = JSON.parse(record.slice('PROBE_JSON '.length));
  assert.equal(bad.isSolid, false); assert.equal(bad.boundary_edges, 4); assert.equal(bad.hasNonManifolds, false);
});

test('G-code requires both a layer and XY extrusion, ignoring footer configuration', () => {
  for (const text of ['', ';comment\n', ';LAYER_CHANGE\n', ';LAYER_CHANGE\nG1 E1\n', ';LAYER_CHANGE\nG1 Z2 E1\n', 'G1 X2 E1\n;LAYER_CHANGE\n', '; prusaslicer_config = begin\n;LAYER_CHANGE\nG1 X2 E1\n', ';LAYER_CHANGE\nG0 X2 E1\n', '\0' + sampleGcode]) assert.throws(() => parseGcode(text), /G-code/);
  assert.equal(parseGcode(sampleGcode).extrusionMoves, 1);
  assert.equal(parseGcode('M82\nG92 E100\n;LAYER_CHANGE\nG1 X2 E99\nG1 X3 E100\nG92 E0\nG1 X4 E1').extrusionMoves, 2);
  assert.equal(parseGcode('M83\n;LAYER_CHANGE\nG1 X2 E1\nG1 X3 E-1\nG92 E0\nG1 X4 E1').extrusionMoves, 2);
  assert.equal(parseGcode('M83\nG91\n;LAYER_CHANGE\nG1 X2 E1\nG1 X2 E1\nG90\nG1 X4 E1').extrusionMoves, 2);
});

const request = { runId: 'unit', files: [{ key: 'site/cube.stl', build: 'site', fixture: 'cube.json', format: 'stl' }] };
const native = { runId: 'unit', build: 'site', fixture: 'cube.json', format: 'stl', ok: true, details: { meshes: [] }, elapsedMs: 1 };
function protocol(result = native) {
  return `JUDGE_VERSION {"version":"1.1.4"}\nJUDGE_BEGIN site/cube.stl\nJUDGE_RESULT ${JSON.stringify(result)}\nJUDGE_COMPLETE ${JSON.stringify({ runId: 'unit', count: 1, passed: result.ok ? 1 : 0, failed: result.ok ? 0 : 1 })}\n`;
}
const nativeProcess = stdout => ({ stdout, stderr: '', code: 0, signal: null });

test('FreeCAD protocol accepts explicit negative verdict despite zero process status', () => {
  assert.deepEqual(parseFreecad(nativeProcess(protocol()), request).errors, []);
  const bad = parseFreecad(nativeProcess(protocol({ ...native, ok: false, reason: 'open_edges=4' })), request);
  assert.deepEqual(bad.errors, []); assert.equal(bad.results.get('site/cube.stl').ok, false);
});

for (const [name, mutate] of [
  ['missing completion', s => s.replace(/JUDGE_COMPLETE[^\n]*\n/, '')],
  ['missing result', s => s.replace(/JUDGE_RESULT[^\n]*\n/, '')],
  ['duplicate result', s => s.replace('JUDGE_COMPLETE', `JUDGE_RESULT ${JSON.stringify(native)}\nJUDGE_COMPLETE`)],
  ['duplicate completion', s => s + 'JUDGE_COMPLETE {}\n'],
  ['wrong run', s => s.replace('"runId":"unit"', '"runId":"stale"')],
  ['wrong identity', s => s.replace('"fixture":"cube.json"', '"fixture":"other.json"')],
  ['wrong version', s => s.replace('1.1.4', '1.0.2')],
  ['truncated JSON', s => s.replace('"ok":true', '"ok":')],
  ['unreported import error', s => s + 'BRep_API: command not done\n'],
]) test(`FreeCAD protocol rejects ${name}`, () => assert.ok(parseFreecad(nativeProcess(mutate(protocol())), request).errors.length));

test('FreeCAD stderr errors and nonzero process status cannot be hidden by valid records', () => {
  for (const patch of [{ stderr: 'Exception: bad' }, { code: 1 }, { signal: 'SIGABRT' }, { error: 'timeout' }]) assert.ok(parseFreecad({ ...nativeProcess(protocol()), ...patch }, request).errors.length);
});

test('child captures stdout/stderr, exit status, missing executable, signal and timeout', async t => {
  const out = temporary(t), env = isolatedEnvironment(path.join(out, 'home'));
  const run = (script, options = {}) => child(process.execPath, ['-e', script], { env, timeoutMs: 1000, log: path.join(out, String(Math.random())), ...options });
  const good = await run('console.log("out");console.error("warn")');
  requireChild(good); assert.equal(good.stdout, 'out\n'); assert.equal(good.stderr, 'warn\n');
  assert.throws(() => requireChild({ ...good, code: 1 }), /exit=1/);
  assert.throws(() => resolveExecutable(path.join(out, 'absent')), /executable not found/);
  const missing = await child(path.join(out, 'absent'), [], { env, timeoutMs: 500, log: path.join(out, 'missing') });
  assert.throws(() => requireChild(missing), /spawn error/);
  const signal = await run('process.kill(process.pid, "SIGTERM")');
  assert.throws(() => requireChild(signal), /signal=SIGTERM/);
  const timeout = await run('setInterval(()=>{},100)', { timeoutMs: 50 });
  assert.throws(() => requireChild(timeout), /timeout/);
  const noProgress = await run('console.log("JUDGE_BEGIN site/cube.stl");setInterval(()=>console.log("noise"),10)', { startupMs: 1000, progressMs: 50 });
  assert.throws(() => requireChild(noProgress), /progress/);
  const deadline = await run('setInterval(()=>{},100)', { deadline: Date.now() + 50 });
  assert.throws(() => requireChild(deadline), /deadline/);
  // a big file gets a longer window after its BEGIN line; the next line goes back to the short one
  const slow = 'console.log("JUDGE_BEGIN site/big.stl");setTimeout(()=>console.log("JUDGE_RESULT {}"),300);';
  const longer = await run(slow, { startupMs: 1000, progressMs: 50, progressFor: line => line.startsWith('JUDGE_BEGIN site/big.stl') ? 2000 : 50 });
  requireChild(longer); assert.match(longer.stdout, /JUDGE_RESULT/);
  const stopped = await run(slow + 'setInterval(()=>{},100)', { startupMs: 1000, progressMs: 50, progressFor: line => line.startsWith('JUDGE_BEGIN site/big.stl') ? 2000 : 50 });
  assert.throws(() => requireChild(stopped), /progress/);
});

test('the no-progress window grows by 2 s per MB of the file being checked', t => {
  const dir = temporary(t), big = path.join(dir, 'big.stl'), small = path.join(dir, 'small.stl');
  writeFileSync(big, Buffer.alloc(66_000_001)); writeFileSync(small, Buffer.alloc(10));
  const allowance = progressAllowance([{ key: 'site/big.stl', path: big }, { key: 'site/small.stl', path: small }], 20_000);
  assert.equal(allowance('JUDGE_BEGIN site/big.stl'), 20_000 + 67 * 2000);
  assert.equal(allowance('JUDGE_BEGIN site/small.stl'), 20_000 + 2000);
  assert.equal(allowance('JUDGE_RESULT {"build":"site"}'), 20_000);
  assert.equal(allowance('JUDGE_BEGIN site/unknown.stl'), 20_000);
});

for (const [mode, reason] of [['missing', /missing G-code/], ['nonzero', /exit=9/], ['stderr', /slicer diagnostic/], ['good', null]]) test(`slicer child ${mode}, stale outputs never count`, async t => {
  const dir = temporary(t), executable = path.join(dir, 'prusa-stub');
  writeFileSync(executable, `#!${process.execPath}\nimport fs from 'node:fs';\nconst a=process.argv.slice(2);\nif(a.includes('--info')){console.log(${JSON.stringify(sampleInfo)});}else{${mode !== 'missing' ? `fs.writeFileSync(a[a.indexOf('--output')+1],${JSON.stringify(sampleGcode)});` : ''}${mode === 'nonzero' ? 'process.exit(9);' : ''}${mode === 'stderr' ? 'console.error("Warning: repaired mesh");' : ''}}\n`, { mode: 0o755 });
  const input = { ...request.files[0], path: path.join(dir, 'cube.stl'), expectedObjects: 1 };
  mkdirSync(path.join(dir, 'output/site'), { recursive: true });
  writeFileSync(path.join(dir, 'output/site/cube.stl.gcode'), sampleGcode);
  const result = await sliceFile(input, { executable, out: path.join(dir, 'output'), logs: path.join(dir, 'logs'), env: isolatedEnvironment(path.join(dir, 'home')) });
  assert.equal(result.ok, mode === 'good', JSON.stringify(result));
  if (reason) assert.match(result.reasons.join('; '), reason);
  if (mode === 'missing') assert.equal(existsSync(path.join(dir, 'output/site/cube.stl.gcode')), false);
});

test('a multi-object 3MF is sliced object by object and one bad object fails the file', async t => {
  const dir = temporary(t), executable = path.join(dir, 'prusa-stub');
  writeFileSync(executable, `#!${process.execPath}\nimport fs from 'node:fs';\nconst a=process.argv.slice(2);\nif(a.includes('--info')){console.log(${JSON.stringify(sampleInfo + sampleInfo)});}else{if(a.at(-1).endsWith('bad.3mf'))process.exit(9);fs.writeFileSync(a[a.indexOf('--output')+1],${JSON.stringify(sampleGcode)});}\n`, { mode: 0o755 });
  const input = { ...request.files[0], format: '3mf', key: 'site/two.3mf', path: path.join(dir, 'two.3mf'), expectedObjects: 2 };
  const run = slicePaths => sliceFile({ ...input, slicePaths }, { executable, out: path.join(dir, 'output'), logs: path.join(dir, 'logs'), env: isolatedEnvironment(path.join(dir, 'home')) });
  const good = await run([path.join(dir, 'a.3mf'), path.join(dir, 'b.3mf')]);
  assert.equal(good.ok, true, JSON.stringify(good)); assert.equal(good.sliced, 2); assert.equal(good.layers, 2);
  assert.ok(existsSync(path.join(dir, 'output/site/two.3mf.object2.gcode')));
  const bad = await run([path.join(dir, 'a.3mf'), path.join(dir, 'bad.3mf')]);
  assert.equal(bad.ok, false); assert.match(bad.reasons.join('; '), /object 2: child exit=9/);
});

test('known defects: a failing listed file warns, a passing listed file fails, unlisted and unmatched failures stay failures', () => {
  const row = (fixture, format, reasons, warnings = []) => ({ fixture, format, reasons, warnings: [...warnings] });
  const known = { 'a.stl': { match: 'zero-area', defect: 'two degenerate triangles', followUp: 'drop them' } };
  const run = rows => ({ rows, problems: applyKnown(rows, known) });
  let { rows } = run([row('a.json', 'stl', ['ValueError: zero-area triangle']), row('a.json', '3mf', ['open edges']), row('b.json', 'stl', [], ['near-duplicate vertices'])]);
  assert.equal(rows[0].reasons.length, 0); assert.match(rows[0].warnings[0], /known defect: two degenerate triangles; follow-up: drop them/);
  assert.deepEqual(rows[1].reasons, ['open edges']);
  assert.deepEqual(rows[2].warnings, ['near-duplicate vertices']);
  ({ rows } = run([row('a.json', 'stl', [])]));
  assert.match(rows[0].reasons[0], /remove it from judge-known.json/);
  ({ rows } = run([row('a.json', 'stl', ['ValueError: zero-area triangle', 'info open_edges=4'])]));
  assert.deepEqual(rows[0].reasons, ['ValueError: zero-area triangle', 'info open_edges=4']);
  assert.match(applyKnown([row('b.json', 'stl', [])], known)[0], /not a golden file/);
  assert.match(applyKnown([row('a.json', 'stl', [])], { 'a.stl': { match: 'x' } })[0], /needs match, defect and followUp/);
});

test('crossings: only a finite, nonempty, short measurement may warn; the 0.01 mm limit is inclusive', () => {
  const c = (longest_mm, extra = {}) => ({ mesh: 0, component: 1, count: 3, finite: true, longest_mm, ...extra });
  assert.equal(classifyCrossings([c(0.01)]).failures.length, 0);
  assert.equal(classifyCrossings([c(0.01)]).warnings.length, 1);
  assert.match(classifyCrossings([c(0.0100001)]).failures[0], /longer than 0.01 mm/);
  assert.match(classifyCrossings([c(0.9)]).failures[0], /0.9000 mm/);
  for (const bad of [c(null, { count: 0 }), c(null, { count: null }), c(null), c(NaN), c(Infinity), c(0.001, { finite: false }), c(0.001, { count: undefined }), c('nan')]) {
    assert.match(classifyCrossings([bad]).failures[0], /without a usable measurement/, JSON.stringify(bad));
    assert.equal(classifyCrossings([bad]).warnings.length, 0);
  }
  assert.deepEqual(classifyCrossings(), { failures: [], warnings: [] });
});

test('a malformed or missing judge-known.json is detected before verdicts', t => {
  const root = temporary(t); mkdirSync(path.join(root, 'test'), { recursive: true });
  assert.deepEqual(readKnown(root), {});
  writeFileSync(path.join(root, 'test/judge-known.json'), '{ not json');
  assert.throws(() => readKnown(root), /JSON/);
});

test('a known crossing does not clear an unrelated failure of the same file', () => {
  const known = { 'fasteners.stl': { match: 'self-intersection longer than', defect: 'a 0.9 mm crossing', followUp: 'investigate' } };
  const native = details => ({ ok: !details.failures, reason: 'x', details });
  const row = result => ({ fixture: 'fasteners.json', format: 'stl', native: result, reasons: nativeVerdict(result).failures, warnings: nativeVerdict(result).warnings });
  const crossing = { mesh: 0, component: 2, count: 4, finite: true, longest_mm: 0.88 };
  const only = row(native({ crossings: [crossing] }));
  assert.deepEqual(applyKnown([only], known), []); assert.equal(only.reasons.length, 0); assert.match(only.warnings.join(' '), /known defect/);
  const both = row(native({ failures: ['FreeCAD hasNonManifolds=true'], crossings: [crossing] }));
  assert.equal(both.reasons.length, 2);
  applyKnown([both], known);
  assert.deepEqual(both.reasons, ['FreeCAD hasNonManifolds=true', both.reasons[1]]); assert.match(both.reasons[1], /longer than/);
  assert.equal(both.known, undefined);
  const unmeasured = row(native({ crossings: [{ mesh: 0, component: 0, count: 0, finite: true, longest_mm: null }] }));
  applyKnown([unmeasured], known); assert.match(unmeasured.reasons[0], /without a usable measurement/);
});

test('summary has all six build/format rows, failures included', () => {
  const table = summaryTable([{ build: 'site', format: 'stl', ok: false, elapsedMs: 100 }]);
  assert.equal(table.split('\n').length, 9); assert.match(table, /\| Total \| \| 1 \| 0 \| 1 \|/);
  assert.equal(fileKey({ build: 'site', fixture: 'advanced-text.json', format: 'step' }), 'site/advanced-text.step');
});

test('reviewed solid counts cover exactly the current fixtures', () => {
  const solids = JSON.parse(readFileSync(path.join(ROOT, 'test/judge-solids.json')));
  const golden = JSON.parse(readFileSync(path.join(ROOT, 'test/golden.json')));
  assert.deepEqual(Object.keys(solids).sort(), Object.keys(golden).sort());
  assert.ok(Object.values(solids).every(n => Number.isSafeInteger(n) && n > 0));
});

test('nightly known crossings accept measured failures but reject worse or unrelated failures', () => {
  // Run 40701065926 (spring unchanged since run 40509173084): identical
  // measurements in single and site.
  const cases = {
    'advanced-tapped-hole.stl': [[0.6454, 0, 0]],
    'fasteners.stl': [[0.2807, 0, 0], [0.2192, 0, 2], [0.2496, 0, 3]],
    'spring.3mf': [[0.0102, 1, 0], [0.0583, 2, 0]],
    'spring.stl': [[0.0102, 0, 1], [0.0583, 0, 2]],
  };
  const known = readKnown();
  for (const [name, measurements] of Object.entries(cases)) {
    // Once a geometry fix removes an entry, it needs no exemption test.
    if (!known[name]) continue;
    const reason = ([value, mesh, component]) => classifyCrossings([{ longest_mm: value, mesh, component, count: 1, finite: true }]).failures[0];
    const reasons = measurements.map(reason);
    const run = failures => {
      const row = { fixture: name.replace(/\.(stl|3mf)$/, '.json'), format: name.split('.').pop(), reasons: [...failures] };
      assert.deepEqual(applyKnown([row], { [name]: known[name] }), []);
      return row;
    };
    assert.equal(run(reasons).reasons.length, 0, name);
    for (const [i, [value, mesh, component]] of measurements.entries()) {
      const worse = [...reasons];
      worse[i] = reason([value + 0.0001, mesh, component]);
      assert.deepEqual(run(worse).reasons, worse, `${name}: larger crossing must fail`);
    }
    for (const extra of ['open_edges=4', 'FreeCAD self-intersection without a usable measurement (mesh 0 component 0)', reasons[0] + ' unexpected failure']) {
      assert.deepEqual(run([...reasons, extra]).reasons, [...reasons, extra], name);
    }
    assert.match(run([]).reasons[0], /remove it from judge-known.json/);
  }
});

test('golden collector rejects missing run ID and baseline-update mode before running tests', async t => {
  const out = temporary(t);
  for (const [name, settings] of [
    ['no-run-id', { JUDGE_EXPORTS: '1', JUDGE_RUN_ID: '', UPDATE_GOLDEN: '' }],
    ['update', { JUDGE_EXPORTS: '1', JUDGE_RUN_ID: 'unit', UPDATE_GOLDEN: '1' }],
  ]) {
    const result = await child(process.execPath, [path.join(ROOT, 'node_modules/playwright/cli.js'), 'test', 'test/golden.spec.mjs', '--list'], {
      env: { ...process.env, ...settings }, timeoutMs: 15_000, log: path.join(out, name),
    });
    assert.notEqual(result.code, 0);
    assert.match(result.stdout + result.stderr, /JUDGE_EXPORTS requires JUDGE_RUN_ID and forbids UPDATE_GOLDEN/);
  }
});

// Exercise the actual writer bodies without starting their browser UI closures.
function stlWriter(file, name, next, bindings = {}) {
  const source = readFileSync(path.join(ROOT, file), 'utf8');
  const start = source.indexOf(`function ${name}(`), end = source.indexOf(next, start);
  assert.ok(start >= 0 && end > start, `${file}: writer boundaries`);
  return new Function(...Object.keys(bindings), `return (${source.slice(start, end)});`)(...Object.values(bindings));
}
function stlFacets(bytes) {
  const data = Buffer.from(bytes), count = data.readUInt32LE(80);
  assert.equal(data.length, 84 + count * 50, 'header count agrees with exact returned length');
  return Array.from({ length: count }, (_, i) => data.subarray(84 + i * 50, 134 + i * 50));
}
function zeroAreaFacets(bytes) {
  return stlFacets(bytes).filter(facet => {
    const p = Array.from({ length: 9 }, (_, i) => facet.readFloatLE(12 + i * 4));
    const ab = p.slice(3, 6).map((x, i) => x - p[i]), ac = p.slice(6, 9).map((x, i) => x - p[i]);
    return ab[1] * ac[2] === ab[2] * ac[1] && ab[2] * ac[0] === ab[0] * ac[2] && ab[0] * ac[1] === ab[1] * ac[0];
  }).length;
}
const validFacets = [
  [0, 0, 0, 1, 0, 0, 0, 1, 0],
  [0, 0, 0, 1e-20, 0, 0, 0, 1e-20, 0], // tiny but nonzero
  [0, 0, 0, 1, 0, 0, 1, 1e-20, 0], // skinny but nonzero
];
// Exact records from the original writers, including normals and attributes.
const validFacetHex = [
  "00000000000000000000803f0000000000000000000000000000803f0000000000000000000000000000803f000000000000",
  "00000000000000000000803f00000000000000000000000008e53c1e00000000000000000000000008e53c1e000000000000",
  "00000000000000000000803f0000000000000000000000000000803f00000000000000000000803f08e53c1e000000000000"
];
const invalidFacets = [
  [0, 0, 0, 0, 0, 0, 1, 1, 1], // coincident positions with distinct indices
  [1, 2, 3, 2, 4, 6, 3, 6, 9], // three different collinear positions
  [1, 0, 0, 1 + 1e-8, 0, 0, 1, 1, 0], // only collapses in the STL float32 output
];
const indexedMesh = facets => ({ vertices: facets.flat(), triangles: facets.flatMap((_, i) => [i * 3, i * 3 + 1, i * 3 + 2]) });
function projectSTL(facets, matrix = IDENTITY) {
  // 2.9.3: the writer takes the meshes to write ({ data, m }; a list of bodies goes through the view's meshes first)
  return stlWriter('src/projects.js', 'stlBytes', '  async function exportSTL')([{ data: indexedMesh(facets), m: { elements: matrix } }]);
}
const stlWriters = [
  ['projects', projectSTL],
  ['lathe', facets => {
    const { vertices: V, triangles: I } = indexedMesh(facets);
    return stlWriter('src/lathe.js', 'stlFile', '  const num =')([{ V, I }]);
  }],
  ...['tools/flexi-source.html', 'src/flexigen.html'].map(file => [file, facets => stlWriter(file, 'toSTL', '  function to3MF')([facets.flat()])]),
  ...['tools/chisel-source.html', 'src/chisel.html'].map(file => [file, facets => stlWriter(file, 'buildSTL', 'function buildOBJ', {
    worldTris: o => o, Core: { transformTris: t => t }, C2J: { elements: IDENTITY },
  })([facets.flat()])]),
];
for (const [name, write] of stlWriters) {
  test(`${name} STL drops zero-area output facets and preserves valid records in order`, () => {
    const good = write(validFacets);
    const mixed = write([invalidFacets[0], validFacets[0], invalidFacets[1], validFacets[1], validFacets[2], invalidFacets[2]]);
    assert.equal(stlFacets(mixed).length, 3);
    assert.equal(zeroAreaFacets(mixed), 0);
    assert.deepEqual(Buffer.from(mixed), Buffer.from(good), 'headers, normals, positions, attributes and facet order are unchanged');
    assert.deepEqual(stlFacets(good).map(f => f.toString('hex')), validFacetHex, 'good facet bytes match the original writers');
  });
  test(`${name} STL handles empty and all-degenerate meshes`, () => {
    for (const facets of [[], invalidFacets]) {
      const bytes = write(facets);
      if (name === 'projects') assert.equal(bytes, null);
      else assert.equal(stlFacets(bytes).length, 0);
    }
  });
}

test('project STL tests transformed output coordinates and retains mirrored winding', () => {
  const collapsed = [...IDENTITY]; collapsed[12] = 2 ** 25;
  assert.equal(projectSTL([validFacets[0]], collapsed), null);
  const singular = [...IDENTITY]; singular[5] = 0;
  assert.equal(projectSTL([validFacets[0]], singular), null);
  const mirror = [...IDENTITY]; mirror[0] = -2; mirror[5] = 3; mirror[10] = 4;
  const facets = stlFacets(projectSTL([validFacets[0]], mirror));
  assert.equal(facets.length, 1);
  assert.deepEqual(Array.from({ length: 12 }, (_, i) => facets[0].readFloatLE(i * 4)), [0, -0, 1, 0, 0, 0, 0, 3, 0, -2, 0, 0]);
});

for (const build of BUILDS) test(`${build} fresh collected regression STLs contain no zero-area facets`, t => {
  if (!process.env.JUDGE_RUN_ID) { t.skip('requires JUDGE_RUN_ID and exports from the golden collector'); return; }
  const inputs = validateInputs(ROOT, process.env.JUDGE_RUN_ID);
  for (const fixture of ['advanced-3d-sketch-tube.json', 'beginner-peg-block.json']) {
    const input = inputs.find(x => x.build === build && x.fixture === fixture && x.format === 'stl');
    assert.ok(input, `${build}/${fixture} collected STL`);
    const bytes = readFileSync(input.path);
    assert.ok(stlFacets(bytes).length > 0);
    assert.equal(zeroAreaFacets(bytes), 0, fixture);
  }
});

// jumpstart-3d: rf5-key-stl (fourth review, Codex Sol). Convert mode's `written` tally must not slow down ordinary STL export: rf4's
// per-facet arrays made a million-facet export about 2.5x slower than the writer before it (188-247 ms to 524-575 ms). Both paths
// write the same bytes; without a tally the writer stays within 1.8x of that earlier writer, kept below as the reference (about
// 1.1x now, 2.6x with rf4's arrays).
const tallyWriter = () => stlWriter('src/projects.js', 'stlBytes', '  async function exportSTL', {
  MIN_AREA: 1e-9, tally: (w, b, n) => { if (w && b) w.set(b.id, (w.get(b.id) || 0) + n); },
});
test('project STL writes the same bytes with or without the convert tally, and the tally counts each body', () => {
  const nan = [0, 0, 0, NaN, 1, 0, 0, 1, 0];
  const facets = [validFacets[0], invalidFacets[0], nan, validFacets[1], validFacets[2]];
  const item = (id) => ({ data: indexedMesh(facets), m: { elements: IDENTITY }, b: { id } });
  const write = tallyWriter(), written = new Map();
  const plain = write([item('a')]), tallied = write([item('a')], written);
  assert.deepEqual(Buffer.from(tallied), Buffer.from(plain));
  assert.equal(stlFacets(plain).length, 3, 'zero-area and NaN facets dropped, the tiny ones kept');
  assert.equal(written.get('a'), -Infinity, 'a body with a corner that is not finite is marked');
  const clean = new Map();
  write([{ ...item('b'), data: indexedMesh(validFacets) }, { ...item('c'), data: indexedMesh([validFacets[0], validFacets[0]]) }], clean);
  assert.deepEqual([...clean], [['b', 1], ['c', 2]], 'facets above the area threshold, per body (the 1e-20 ones are written but do not count)');
});
// jumpstart-3d: a timing check: local only (shared CI runners are too noisy for a 1.8x limit and it must not flake the release gate)
test('project STL without a tally is as quick as the writer before the tally', { skip: process.env.CI ? 'timing check, local only' : false }, () => {
  const grid = 300, V = new Float32Array((grid + 1) ** 2 * 3), T = new Uint32Array(grid * grid * 6);
  for (let y = 0, k = 0; y <= grid; y++) for (let x = 0; x <= grid; x++) { V[k++] = x * 0.1; V[k++] = y * 0.1; V[k++] = Math.sin(x * 0.3) * Math.cos(y * 0.2); }
  for (let y = 0, k = 0; y < grid; y++) for (let x = 0; x < grid; x++) { const a = y * (grid + 1) + x, c = a + grid + 1; T.set([a, a + 1, c + 1, a, c + 1, c], k); k += 6; }
  const items = [{ data: { vertices: V, triangles: T }, m: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 6, 7, 1] } }];
  function reference(tris) { // the project writer before convert's tally (build 3.0.8.62 port, 2b04940), same output for these facets
    const count = tris.reduce((s, t) => s + t.data.triangles.length / 3, 0), dv = new DataView(new ArrayBuffer(84 + count * 50));
    let o = 84;
    for (const { data, m } of tris) {
      const M = m.elements, P = data.vertices, T = data.triangles;
      const tp = (i) => [M[0] * P[i * 3] + M[4] * P[i * 3 + 1] + M[8] * P[i * 3 + 2] + M[12], M[1] * P[i * 3] + M[5] * P[i * 3 + 1] + M[9] * P[i * 3 + 2] + M[13], M[2] * P[i * 3] + M[6] * P[i * 3 + 1] + M[10] * P[i * 3 + 2] + M[14]];
      for (let t = 0; t < T.length; t += 3) {
        const a = tp(T[t]), b = tp(T[t + 1]), c = tp(T[t + 2]);
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        for (const f of [nx, ny, nz, ...a, ...b, ...c]) { dv.setFloat32(o, f, true); o += 4; }
        dv.setUint16(o, 0, true); o += 2;
        const p = o - 50, coord = (k) => dv.getFloat32(p + 12 + k * 4, true);
        const abx = coord(3) - coord(0), aby = coord(4) - coord(1), abz = coord(5) - coord(2), acx = coord(6) - coord(0), acy = coord(7) - coord(1), acz = coord(8) - coord(2);
        if (aby * acz - abz * acy === 0 && abz * acx - abx * acz === 0 && abx * acy - aby * acx === 0) o = p;
      }
    }
    dv.setUint32(80, (o - 84) / 50, true);
    return new Uint8Array(dv.buffer, 0, o);
  }
  const write = tallyWriter();
  const time = (f) => { const t0 = performance.now(); f(); return performance.now() - t0; };
  assert.deepEqual(Buffer.from(write(items)).subarray(80), Buffer.from(reference(items)).subarray(80), 'the same facets');
  let now = Infinity, before = Infinity; // the best of 8 runs each, taken in turns (a pause for garbage collection hits either)
  for (let i = 0; i < 8; i++) { now = Math.min(now, time(() => write(items))); before = Math.min(before, time(() => reference(items))); }
  assert.ok(now < before * 1.8, `${T.length / 3} facets: ${now.toFixed(1)} ms now, ${before.toFixed(1)} ms before the tally`);
});
