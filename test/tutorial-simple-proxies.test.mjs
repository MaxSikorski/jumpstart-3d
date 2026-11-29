import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Exercise Simple's real discovery and tutorial lookup with the Beginner menu IDs.
const simple = readFileSync(new URL('../src/simplemode.js', import.meta.url), 'utf8');
const beginner = readFileSync(new URL('../src/beginner.js', import.meta.url), 'utf8');
const discovery = simple.slice(simple.indexOf('    // jumpstart-3d: Beginner dropdown menus'), simple.indexOf('    for (const b of work.querySelectorAll', simple.indexOf('    // jumpstart-3d: Beginner dropdown menus')));
const lookup = simple.slice(simple.indexOf('  function proxyFor(id) {'), simple.indexOf('  const panel =', simple.indexOf('  function proxyFor(id) {')));

test('Simple discovers every detached Beginner menu tool and resolves tutorial targets', () => {
  const menuBlocks = [...beginner.matchAll(/dd\([^\n]+"(bb-dd-[^"]+)"[^\n]+\(\) => \{([\s\S]*?)\n    \}\);/g)];
  assert.equal(menuBlocks.length, 4);
  const originals = menuBlocks.flatMap(([, menu, body]) => [...body.matchAll(/"(bb-[\w-]+)", true\)/g)].map(([, id]) => ({ id, menu, getAttribute: () => id, textContent: id })));
  assert.ok(originals.some(b => b.id === 'bb-flowers') && originals.some(b => b.id === 'bb-expand'));
  const byId = new Map(originals.map(b => [b.id, b]));
  const proxies = [], TOOLS = {}, moreButton = { getClientRects: () => [1] }, shapeButton = {};
  const document = { querySelectorAll(selector) {
    assert.match(selector, /\.bb-menu\[id\^="bb-dd-"\] button\[id\^="bb-"\]/);
    return originals;
  } };
  const proxy = key => ({ dataset: { for: 'bb-' + key }, getClientRects: () => [], closest: sel => sel === '#simple-more' });
  const other = { querySelector: () => ({ append: b => proxies.push(b) }) };
  const work = { querySelectorAll: () => proxies };
  const $ = id => byId.get(id);
  Function('document', 'TOOLS', 'other', 'proxy', discovery)(document, TOOLS, other, proxy);
  const proxyFor = Function('work', 'moreButton', 'shapeButton', '$', `${lookup}; return proxyFor;`)(work, moreButton, shapeButton, $);
  for (const original of originals) assert.equal(proxyFor(original.id), moreButton, original.id);
  // Repeated syncs must not create duplicates.
  Function('document', 'TOOLS', 'other', 'proxy', discovery)(document, TOOLS, other, proxy);
  assert.equal(proxies.length, originals.length);
  assert.equal(proxyFor('bb-nonexistent'), null);
});
