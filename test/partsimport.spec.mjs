import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { boot, watchErrors, loadDoc, newDoc, waitIdle } from './helpers.mjs';
let page, errors;
test.beforeAll(async ({browser}, info) => { page=await browser.newPage(); errors=watchErrors(page); await boot(page,info); });
test.afterAll(async () => { await page?.close(); });
test.afterEach(() => { expect(errors, 'console or page errors').toEqual([]); });
async function choose(mode, name) {
  if(mode==='advanced') await page.click('#ad-insert');
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.click(mode==='beginner'?'#bb-import':'#ad-ins-model')]);
  expect((await chooser.element().getAttribute('accept')).split(',')).toContain('.glb');
  await chooser.setFiles(fileURLToPath(new URL(`./fixtures/tinkercad/${name}`,import.meta.url)));
}
for(const mode of ['beginner','advanced']) {
  test(`${mode}: OBJ zip imports two coloured bodies in one undo`,async()=>{
    await loadDoc(page,newDoc('Parts',mode)); await choose(mode,'obj-export.zip');
    await expect.poll(()=>page.evaluate(()=>window.__store.doc.bodies.length)).toBe(2); await waitIdle(page);
    const bodies=await page.evaluate(()=>window.__store.doc.bodies.map(({name,color})=>({name,color})));
    expect(bodies).toEqual([{name:'Box 1',color:'#e61a1a'},{name:'Cylinder 1',color:'#1a33e6'}]);
    const list=await page.evaluate(()=>window.JS3D.list()); for(const b of list) { expect(b.error).toBeNull(); expect(b.bbox.max[2]-b.bbox.min[2]).toBeCloseTo(20,3); }
    await page.evaluate(()=>window.JS3D.undo()); await waitIdle(page); expect(await page.evaluate(()=>window.__store.doc.bodies.length)).toBe(0);
  });
  test(`${mode}: GLB hierarchy can be ungrouped`,async()=>{
    await loadDoc(page,newDoc('Parts',mode)); await choose(mode,'nested.glb');
    await expect.poll(()=>page.evaluate(()=>window.__store.doc.bodies.length)).toBe(2); await waitIdle(page);
    const bodies=await page.evaluate(()=>window.__store.doc.bodies.map(({id,name,node})=>({id,name,type:node.t})));
    expect(bodies.map(({name,type})=>[name,type]).sort()).toEqual([['Pair','group'],['Peg 1','mesh']]);
    await page.evaluate(id=>window.JS3D.ungroup(id),bodies.find(b=>b.name==='Pair').id); await waitIdle(page);
    const names=await page.evaluate(()=>window.__store.doc.bodies.map(b=>b.name).sort()); expect(names).toEqual(['Box 1','Cylinder 1','Peg 1']);
  });
  test(`${mode}: single OBJ remains one body`,async()=>{
    await loadDoc(page,newDoc('Single',mode)); await choose(mode,'single.obj');
    await expect.poll(()=>page.evaluate(()=>window.__store.doc.bodies.length)).toBe(1); await waitIdle(page);
    expect((await page.evaluate(()=>window.JS3D.list()))[0].error).toBeNull();
  });
}
test('201 OBJ objects import as one body with a parts note', async () => {
  await loadDoc(page, newDoc('Many', 'beginner'));
  const vertices = 'v 0 0 0\nv 20 0 0\nv 20 20 0\nv 0 20 0\nv 0 0 20\nv 20 0 20\nv 20 20 20\nv 0 20 20\n';
  const faces = 'f 1 4 3 2\nf 5 6 7 8\nf 1 2 6 5\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8\n';
  const obj = vertices + Array.from({length: 201}, (_, i) => `o Cube ${i}\n${faces}`).join('');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#bb-import')]);
  await chooser.setFiles({name: 'many.obj', mimeType: 'model/obj', buffer: Buffer.from(obj)});
  await expect.poll(() => page.evaluate(() => window.__store.doc.bodies.length)).toBe(1);
  await expect(page.locator('.imp-toast')).toContainText('201 parts');
  await expect(page.locator('.imp-toast')).not.toContainText('From Tinkercad?');
});
test('OBJ parts toast explains units and import tooltips mention GLB', async () => {
  await loadDoc(page, newDoc('Units', 'beginner'));
  // tool previews move a button's title into data-tp-title, so read whichever holds it
  await expect.poll(() => page.locator('#bb-import').evaluate((b) => b.getAttribute('title') || b.dataset.tpTitle || '')).toMatch(/STL, OBJ, 3MF, GLB or STEP/);
  await choose('beginner', 'two-objects.obj');
  await expect(page.locator('#toasts')).toContainText('OBJ files carry no units, so the sizes were read as millimetres.');
  await loadDoc(page, newDoc('Tooltip', 'advanced'));
  await page.click('#ad-insert');
  await expect.poll(() => page.locator('#ad-ins-model').evaluate((b) => b.getAttribute('title') || b.dataset.tpTitle || '')).toMatch(/GLB/);
});
test('undo before parts are ready cancels their fit timer', async () => {
  await loadDoc(page, newDoc('Undo fit', 'beginner'));
  await page.evaluate(() => {
    window.__originalFit = window.__app.fit;
    window.__fitCalls = 0;
    window.__app.fit = () => { window.__fitCalls++; };
  });
  try {
    await choose('beginner', 'obj-export.zip');
    await expect.poll(() => page.evaluate(() => window.__store.doc.bodies.length)).toBe(2);
    await page.evaluate(() => window.JS3D.undo());
    await page.waitForTimeout(900);
    expect(await page.evaluate(() => window.__fitCalls)).toBe(0);
  } finally {
    await page.evaluate(() => { window.__app.fit = window.__originalFit; });
  }
});
