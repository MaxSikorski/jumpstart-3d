import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { gameplayerOptions } from '../tools/gameplayer-build.mjs';
const exportModule = await build({ entryPoints: ['src/gameexport.js'], bundle: true, format: 'esm', write: false,
  plugins: [{ name: 'stub-export-dependencies', setup(b) {
    b.onResolve({ filter: /^\.\/(helperpages|util)\.js$/ }, (args) => ({ path: args.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const helperAsset = () => {}; export const makeZip = () => {};' }));
  } }],
});
const { gameHTML } = await import('data:text/javascript;base64,' + Buffer.from(exportModule.outputFiles[0].contents).toString('base64'));

test('exported game data remains valid JSON in a script', () => {
  const title = 'a<!--b</script>c';
  const html = gameHTML({ name: title, settings: {} });
  const data = html.match(/<script id="game-data" type="application\/json">([\s\S]*?)<\/script>/)[1];
  assert.equal(JSON.parse(data).name, title);
});

test('player bundle matches its source and is safe to inline', async () => {
  const result = await build(gameplayerOptions);
  const actual = await readFile(new URL('../src/gameplayer.bundle.txt', import.meta.url), 'utf8');
  assert.equal(actual, result.outputFiles[0].text);
  assert.equal(actual.includes('<!--'), false);
  assert.equal(actual.toLowerCase().includes('</script'), false);
});
