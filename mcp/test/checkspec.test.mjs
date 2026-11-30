import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startServer, call, data } from './helpers.mjs';

let server;
before(async () => { server = await startServer({ JS3D_MODE: 'headless' }); });
after(async () => { await server.close(); });

test('check_spec checks the open-box recipe and accepts JSON text', async () => {
  const client = server.client;
  const invoke = async (name, args) => data(await call(client, name, args));
  const sketch = await invoke('add_sketch', { plane: 'XY', name: 'Base', shapes: [{ type: 'rect', center: [0, 0], size: [60, 40] }] });
  const { body } = await invoke('extrude', { sketch: sketch.sketch, dist: 25, name: 'Open box' });
  await invoke('shell_body', { id: body, th: 2, open: 'top' });
  await invoke('fillet_edges', { id: body, edges: 'edges of top and (>X or <X or >Y or <Y)', r: 1 });
  await invoke('add_holes', { id: body, face: 'bottom', points: [[-22, -12, 0], [22, -12, 0], [-22, 12, 0], [22, 12, 0]], size: 'M3' });
  const spec = JSON.parse(await readFile(new URL('../../examples/specs/open-box.json', import.meta.url), 'utf8'));
  const objectResult = await invoke('check_spec', { spec });
  assert.equal(objectResult.ok, true, JSON.stringify(objectResult));
  const textResult = await invoke('check_spec', { spec: JSON.stringify(spec) });
  assert.deepEqual(textResult, objectResult);
  const wrong = structuredClone(spec);
  wrong.checks.find(c => c.id === 'size').value[2] = 24;
  const failed = await invoke('check_spec', { spec: wrong });
  assert.equal(failed.ok, false);
  assert.deepEqual(failed.items.filter(item => item.status === 'fail').map(item => item.id), ['size']);
  const bad = await call(client, 'check_spec', { spec: { spec: 2, checks: [] } });
  assert.equal(bad.isError, true);
  assert.match(bad.content[0].text, /spec/i);
});
