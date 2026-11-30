import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
export const gameplayerOptions = {
  absWorkingDir: root, entryPoints: ['src/gameentry.js'], bundle: true, format: 'iife',
  minify: true, legalComments: 'none', target: 'es2020', write: false,
  alias: { three: './third_party/three/build/three.module.js' },
};
export async function writeGameplayer() {
  const result = await build(gameplayerOptions);
  await writeFile(new URL('../src/gameplayer.bundle.txt', import.meta.url), result.outputFiles[0].contents);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await writeGameplayer();
