// Draws the pictures for the shape library's tiles (Beginner's More shapes and ready-made objects)
// from the real shapes: each is built by the app's engine and rendered from the front right, and
// all the pictures go in one sheet, written into src/kitthumbs.js. (The page is opened afresh
// every few objects: building a hundred groups in one go runs the browser out of memory.)
// Run (with the debug build served): PORT=8800 node tools/make_kit_thumbs.cjs   (ONLY=id,id to try some)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const URL = 'http://localhost:' + (process.env.PORT || 8800) + '/dist/dbg.html';
const CELL = 96, CHUNK = 12;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  let p = null;
  const open = async () => {
    if (p) await p.close().catch(() => {});
    p = await b.newPage({ viewport: { width: 1000, height: 800 } });
    await p.goto(URL); await p.waitForFunction(() => window.__app && __app.kernel && __app.kernel.ready, null, { timeout: 90000 }); await p.waitForTimeout(600);
  };
  await open();
  const ids = await p.evaluate(() => [...__app.kitsMod.MORE.keys(), ...__app.kitsMod.KITS.keys()]);
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  const list = only ? ids.filter((i) => only.includes(i)) : ids;
  const cells = {}, times = [];
  for (let n = 0; n < list.length; n++) {
    if (n && n % CHUNK === 0) await open();
    const id = list[n], t0 = Date.now();
    let res;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        res = await p.evaluate(async ([id, CELL]) => {
          const K = __app.kitsMod, T = __app.THREE;
          let bid = null;
          __store.update((d) => {
            d.bodies = [];
            let body;
            if (K.KITS.has(id)) body = K.makeKitBody(d, K.KITS.get(id), null);
            else { const it = K.MORE.get(id); body = { id: 'm1', name: it.name, seq: 1, color: it.color, hole: false, hidden: false, m: [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1], node: { t: 'prim', kind: it.kind, p: { ...it.p }, mods: [] } }; }
            d.bodies.push(body); bid = body.id;
          }, 'thumb');
          let v;
          for (let i = 0; i < 900; i++) { await new Promise((r) => setTimeout(r, 50)); v = __app.scene.views.get(bid); if (v && v.data && !v.pending) break; if (v && v.error) break; }
          if (!v || !v.data) return { err: (v && v.error) || 'no mesh' };
          const d = v.data, body = __store.doc.bodies[0];
          if (!window.__tr) { const cv = document.createElement('canvas'); cv.width = cv.height = CELL * 2; const r = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setClearColor(0x000000, 0); r.outputColorSpace = T.SRGBColorSpace; const small = document.createElement('canvas'); small.width = small.height = CELL; window.__tr = { r, cv, small }; }
          const g = new T.BufferGeometry();
          g.setAttribute('position', new T.BufferAttribute(d.vertices, 3)); g.setAttribute('normal', new T.BufferAttribute(d.normals, 3)); g.setIndex(new T.BufferAttribute(d.triangles, 1));
          const cols = body.node.multi ? body.node.children.map((c) => c.color) : null, mats = [], byCol = new Map();
          const mat = (c) => { if (!byCol.has(c)) { mats.push(new T.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.05 })); byCol.set(c, mats.length - 1); } return byCol.get(c); };
          mat(body.color);
          d.faceGroups.forEach(([s, c], i) => g.addGroup(s, c, cols && d.faceKids && d.faceKids[i] >= 0 ? mat(cols[d.faceKids[i]]) : 0));
          const scene = new T.Scene();
          scene.add(new T.Mesh(g, mats));
          scene.add(new T.HemisphereLight(0xffffff, 0x7a8494, 1.7));
          const dl = new T.DirectionalLight(0xffffff, 1.9); dl.position.set(1, -1.4, 2.2); scene.add(dl);
          const dl2 = new T.DirectionalLight(0xffffff, 0.5); dl2.position.set(-2, 1, 0.5); scene.add(dl2);
          g.computeBoundingSphere();
          const bs = g.boundingSphere, cam = new T.PerspectiveCamera(28, 1, 0.1, 5000);
          const dir = new T.Vector3(0.75, -1.25, 0.85).normalize();
          cam.up.set(0, 0, 1); cam.position.copy(bs.center).addScaledVector(dir, bs.radius / Math.sin(14 * Math.PI / 180) * 1.02); cam.lookAt(bs.center);
          const { r, cv, small } = __tr;
          r.render(scene, cam);
          const sx = small.getContext('2d'); sx.clearRect(0, 0, CELL, CELL); sx.drawImage(cv, 0, 0, CELL, CELL);
          g.dispose(); mats.forEach((m) => m.dispose());
          return { png: small.toDataURL('image/png'), faces: d.faceGroups.length };
        }, [id, CELL]);
        break;
      } catch (e) { console.log('retry', id, e.message.split('\n')[0]); await open(); }
    }
    times.push([id, Date.now() - t0]);
    if (!res || res.err) { console.log('FAILED', id, res && res.err); continue; }
    cells[id] = res.png;
    if (process.env.V) console.log(n, id, Date.now() - t0, res.faces);
  }
  // the sheet
  const done = list.filter((id) => cells[id]);
  const cols = Math.ceil(Math.sqrt(done.length)), rows = Math.ceil(done.length / cols);
  await open();
  const url = await p.evaluate(async ([pngs, cols, rows, CELL]) => {
    const sheet = document.createElement('canvas'); sheet.width = cols * CELL; sheet.height = rows * CELL;
    const x = sheet.getContext('2d');
    for (let i = 0; i < pngs.length; i++) { const im = new Image(); im.src = pngs[i]; await im.decode(); x.drawImage(im, (i % cols) * CELL, Math.floor(i / cols) * CELL); }
    return sheet.toDataURL('image/webp', 0.9);
  }, [done.map((id) => cells[id]), cols, rows, CELL]);
  const index = Object.fromEntries(done.map((id, i) => [id, i]));
  fs.writeFileSync(path.join(require('os').tmpdir(), 'kit_sheet.webp'), Buffer.from(url.split(',')[1], 'base64'));
  fs.writeFileSync(path.join(require('os').tmpdir(), 'kit_index.json'), JSON.stringify(done));
  if (!only) {
    const out = path.join(__dirname, '..', 'src', 'kitthumbs.js');
    const src = fs.readFileSync(out, 'utf8').replace(/export const THUMBS = [^\n]*\n/, `export const THUMBS = { sheet: ${JSON.stringify(url)}, cols: ${cols}, rows: ${rows}, index: ${JSON.stringify(index)} };\n`);
    fs.writeFileSync(out, src);
  }
  times.sort((a, c) => c[1] - a[1]);
  console.log('items', done.length, '/', list.length, 'sheet KB', Math.round(url.length * 0.75 / 1024), 'slowest', times.slice(0, 6).map((t) => t[0] + ' ' + t[1] + 'ms').join(', '));
  await b.close();
})();
