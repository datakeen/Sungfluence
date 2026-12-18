// The layer stack: adding, copying, renaming, ordering and deleting vector layers, their blending,
// undo and redo, the layer cap, saving and opening, and text art that stays the same.
// SPDX-License-Identifier: AGPL-3.0-or-later
const path = require('path');
const fs = require('fs');
const { launch } = require('./browser');
fs.mkdirSync(__dirname + '/out', { recursive: true });
const wait = async (p, ms = 90000) => { const t0 = Date.now(); await p.waitForTimeout(300); while (Date.now() - t0 < ms) { const busy = await p.evaluate(() => Object.keys(window.__sungfluence.jobs).length); if (!busy) break; await p.waitForTimeout(150); } await p.waitForTimeout(300); };
let fails = 0;
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) fails++; };

(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, reducedMotion: 'reduce' });
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.abort());
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && /Unknown layer/.test(m.text())) errs.push(m.text()); });
  await p.goto(require('url').pathToFileURL(path.resolve(__dirname, '../src/index.html')).href); await p.waitForTimeout(2000);
  await p.evaluate(() => window.__sungfluence.useSample('coffee')); await wait(p);
  await p.evaluate(() => window.__sungfluence.applyTextArt()); await wait(p);

  // what the text art looks like now: letter counts and a hash of its picture
  const textPrint = () => p.evaluate(async () => {
    const S = window.__sungfluence, c = S.textCanvas;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const h = await crypto.subtle.digest('SHA-1', d);
    return S.out.layers.map((l) => l.items.length).join(',') + ':' + [...new Uint8Array(h)].map((v) => v.toString(16).padStart(2, '0')).join('');
  });
  // the middle pixel of the artwork canvas
  const mid = () => p.evaluate(() => { const S = window.__sungfluence; S.compose(); const c = S.canvas; return Array.from(c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data); });
  const text0 = await textPrint();
  const nLines0 = await p.evaluate(() => window.__sungfluence.doc.lines.paths.length);

  // add a vector layer and draw a filled box on it
  const id = await p.evaluate(() => { const S = window.__sungfluence; S.setView('photo'); return S.addLayer('lines'); });
  check(/^L\d+$/.test(id || ''), 'a new vector layer gets an id like L1: ' + id);
  const st = await p.evaluate((id) => { const S = window.__sungfluence; return { kind: S.kindOf(id), name: S.layerName(id), active: S.activeVecId(), tab: S.ui.tab, inOrder: S.doc.order.includes(id), rows: document.querySelectorAll('#stack .stack-row').length, n: S.doc.order.length }; }, id);
  check(st.kind === 'lines' && st.active === id && st.tab === 'lines' && st.inOrder, 'the new layer is a vector layer, active, with the Vector panel open');
  check(st.name === 'Vector 2', 'it is named Vector 2: ' + st.name);
  check(st.rows === st.n && st.n === 4, 'the stack shows a row for each of the 4 layers');
  await p.evaluate(() => {
    const S = window.__sungfluence, [w, h] = S.imgSize, n = (x, y) => ({ x, y, ix: 0, iy: 0, ox: 0, oy: 0 });
    S.addPath({ nodes: [n(w * 0.3, h * 0.3), n(w * 0.7, h * 0.3), n(w * 0.7, h * 0.7), n(w * 0.3, h * 0.7)], closed: true, fill: '#ff0000', fillOnly: true });
  });
  await wait(p);
  const counts = await p.evaluate((id) => { const S = window.__sungfluence; return [S.vecPaths(id).length, S.doc.lines.paths.length]; }, id);
  check(counts[0] === 1 && counts[1] === nLines0, 'the box lands on the active layer, not on the main Vector layer: ' + counts.join(' / '));
  check(await textPrint() === text0, 'a vector layer with a shape leaves the text art exactly as it was');

  // order: on top it shows, under the photo it is covered
  await p.evaluate((id) => window.__sungfluence.moveLayerTo(id, 0), id);
  let px = await mid();
  check(px[0] > 240 && px[1] < 15 && px[2] < 15, 'on top of the stack the red box shows: ' + px.slice(0, 3));
  await p.evaluate((id) => window.__sungfluence.moveLayerTo(id, 99), id);
  px = await mid();
  check(!(px[0] > 240 && px[1] < 15 && px[2] < 15), 'under the photo the box is covered: ' + px.slice(0, 3));
  await p.evaluate((id) => { const S = window.__sungfluence; S.moveLayerTo(id, S.doc.order.indexOf('text')); }, id);
  let order = await p.evaluate(() => window.__sungfluence.doc.order.join(','));
  check(order.startsWith(id + ',text'), 'it moves above the text art: ' + order);
  await p.evaluate((id) => { const S = window.__sungfluence; S.moveLayerTo(id, S.doc.order.indexOf('text')); }, id);
  order = await p.evaluate(() => window.__sungfluence.doc.order.join(','));
  check(order.startsWith('text,' + id), 'and below it: ' + order);
  await p.evaluate((id) => window.__sungfluence.moveLayerTo(id, 0), id);

  // opacity and blend of the new layer
  await p.evaluate((id) => { const S = window.__sungfluence; S.layerOf(id).opacity = 0.5; }, id);
  const half = await mid();
  check(half[0] > 120 && (half[1] > 20 || half[2] > 20) && !(half[1] < 15 && half[2] < 15), 'at 50% opacity the photo shows through the box: ' + half.slice(0, 3));
  await p.evaluate((id) => { const S = window.__sungfluence; S.layerOf(id).opacity = 1; S.layerOf(id).blend = 'screen'; }, id);
  const scr = await mid();
  check(scr[0] > 240 && scr[1] > 100 && scr[2] > 100, 'Screen lets the light photo under the box show: ' + scr.slice(0, 3));
  const bl = await p.evaluate((id) => { const S = window.__sungfluence; S.buildPanel(); return !!document.getElementById('sec-blend-' + id); }, id);
  check(bl, 'the Vector panel shows Layer blending for the active vector layer');
  await p.evaluate((id) => { window.__sungfluence.layerOf(id).blend = 'normal'; }, id);

  // a layered SVG carries the new layer as its own group
  const svgBody = await p.evaluate(() => window.__sungfluence.vectorSVG());
  check(/fill="#ff0000"|#ff0000/.test(svgBody), 'the vector SVG has the box from the new layer');

  // duplicate and rename
  await p.evaluate(() => window.__sungfluence.commitHistory());
  const dup = await p.evaluate((id) => window.__sungfluence.duplicateStackLayer(id), id);
  const ds = await p.evaluate(([id, dup]) => { const S = window.__sungfluence; const a = S.vecPaths(id)[0], c = S.vecPaths(dup)[0]; return { n: S.vecPaths(dup).length, newId: a.id !== c.id, same: JSON.stringify(a.nodes) === JSON.stringify(c.nodes), above: S.doc.order.indexOf(dup) === S.doc.order.indexOf(id) - 1, name: S.layerName(dup), active: S.activeVecId() }; }, [id, dup]);
  check(ds.n === 1 && ds.newId && ds.same && ds.above && ds.active === dup, 'Duplicate copies the lines with new ids, just above, and makes the copy active');
  check(ds.name === 'Vector 3', 'the copy is named Vector 3: ' + ds.name);
  const dupMain = await p.evaluate(() => { const S = window.__sungfluence; const n = S.doc.order.length; const d = S.duplicateStackLayer('lines'); return [d && S.kindOf(d), S.doc.order.length - n, d && S.vecPaths(d).length === S.doc.lines.paths.length]; });
  check(dupMain[0] === 'lines' && dupMain[1] === 1 && dupMain[2], 'Duplicate on the main Vector layer makes a new vector layer with its lines');
  await p.evaluate(() => { const S = window.__sungfluence; S.deleteLayer(S.ui.layer); });
  await p.evaluate((dup) => window.__sungfluence.startLayerRename(dup), dup);
  const inp = p.locator('#stack input.rename');
  check(await inp.count() === 1, 'renaming happens in the row');
  await inp.fill('Sky'); await inp.press('Enter');
  check(await p.evaluate((dup) => window.__sungfluence.layerName(dup), dup) === 'Sky', 'Enter keeps the new name');
  await p.evaluate((dup) => window.__sungfluence.startLayerRename(dup), dup);
  await p.locator('#stack input.rename').fill('Nope'); await p.locator('#stack input.rename').press('Escape');
  check(await p.evaluate((dup) => window.__sungfluence.layerName(dup), dup) === 'Sky', 'Escape keeps the old name');
  check(await p.locator('#stack .stack-row[data-id="' + dup + '"] .nm b').textContent() === 'Sky', 'the row shows the name');

  // the main layers cannot be deleted
  const prim = await p.evaluate(() => { const S = window.__sungfluence; S.selectLayer('lines'); const en = S.menuSpec && S.COMMANDS.get('layer.delete').enabled(); const t = S.COMMANDS.get('layer.delete').title(); return { gone: S.deleteLayer('lines'), en, t, still: S.hasLayer('lines') }; });
  check(!prim.gone && !prim.en && prim.still, 'the main Vector layer cannot be deleted, and Delete is off for it');
  check(prim.t === 'The main vector layer can be hidden, not deleted', 'its tooltip says why: ' + prim.t);

  // delete, then undo and redo
  await p.evaluate(() => window.__sungfluence.commitHistory());
  await p.evaluate((dup) => { const S = window.__sungfluence; S.selectLayer(dup); S.quickAdd('rect'); }, dup);
  await wait(p);
  const onDup = await p.evaluate((dup) => window.__sungfluence.doc.objects.filter((o) => o.layer === dup).length, dup);
  check(onDup === 1, 'a shape added while the copy is active goes on the copy');
  await p.evaluate(() => window.__sungfluence.commitHistory());
  await p.evaluate((dup) => window.__sungfluence.deleteLayer(dup), dup);
  let del = await p.evaluate((dup) => { const S = window.__sungfluence; return [S.hasLayer(dup), S.doc.order.includes(dup), S.doc.objects.some((o) => o.layer === dup)]; }, dup);
  check(del.every((v) => !v), 'Delete takes the layer away with its lines and shapes');
  await p.evaluate(() => { const S = window.__sungfluence; S.commitHistory(); S.undo(); });
  del = await p.evaluate((dup) => { const S = window.__sungfluence; return [S.hasLayer(dup), S.vecPaths(dup).length, S.doc.objects.filter((o) => o.layer === dup).length, S.layerName(dup)]; }, dup);
  check(del[0] && del[1] === 1 && del[2] === 1 && del[3] === 'Sky', 'Undo brings it back with its lines, shape and name: ' + del);
  await p.evaluate(() => window.__sungfluence.redo());
  check(!(await p.evaluate((dup) => window.__sungfluence.hasLayer(dup), dup)), 'Redo deletes it again');
  // undo of a reorder, with the eye kept
  await p.evaluate((id) => { const S = window.__sungfluence; S.layerOf(id).visible = false; S.commitHistory(); S.moveLayerTo(id, 99); S.commitHistory(); }, id);
  const ord1 = await p.evaluate(() => window.__sungfluence.doc.order.join(','));
  await p.evaluate(() => window.__sungfluence.undo());
  const ord0 = await p.evaluate((id) => { const S = window.__sungfluence; return [S.doc.order[0], S.layerOf(id).visible]; }, id);
  check(ord1.endsWith(id) && ord0[0] === id && ord0[1] === false, 'Undo puts the order back, and the hidden layer stays hidden');
  await p.evaluate(() => window.__sungfluence.redo());
  check(await p.evaluate(() => window.__sungfluence.doc.order.join(',')) === ord1, 'Redo moves it again');
  await p.evaluate((id) => { const S = window.__sungfluence; S.layerOf(id).visible = true; S.moveLayerTo(id, 0); S.commitHistory(); }, id);
  // undo of an add
  const nBefore = await p.evaluate(() => window.__sungfluence.doc.order.length);
  const added = await p.evaluate(() => { const S = window.__sungfluence; const a = S.addLayer('lines'); S.commitHistory(); S.undo(); return [a, S.hasLayer(a), S.doc.order.length]; });
  check(!added[1] && added[2] === nBefore, 'Undo of Add layer takes it away');
  await p.evaluate(() => window.__sungfluence.redo());
  check(await p.evaluate((a) => window.__sungfluence.hasLayer(a), added[0]), 'Redo adds it back');
  await p.evaluate((a) => { const S = window.__sungfluence; S.deleteLayer(a); S.commitHistory(); }, added[0]);

  // at most 16 layers
  const cap = await p.evaluate(() => {
    const S = window.__sungfluence; const made = [];
    while (S.doc.order.length < S.LAYER_CAP) made.push(S.addLayer('lines', { select: false }));
    const over = S.addLayer('lines');
    const toast = document.getElementById('toast');
    const res = { n: S.doc.order.length, over, toast: !toast.hidden && toast.textContent, cmd: S.COMMANDS.get('layer.add.vector').enabled(), btn: document.querySelector('#stack .stack-add').disabled };
    made.forEach((m) => S.deleteLayer(m));
    return res;
  });
  check(cap.n === 16 && cap.over === null, 'the stack stops at 16 layers');
  check(/16 layers/.test(cap.toast || ''), 'and says so: ' + cap.toast);
  check(!cap.cmd && cap.btn, 'New vector layer and the Add layer button are off when the stack is full');
  await p.evaluate(() => window.__sungfluence.commitHistory());

  // save and open: the project data, then the .sungfluence file
  const snap = () => p.evaluate(() => {
    const S = window.__sungfluence, strip = (list) => list.map((q) => JSON.stringify(Object.assign({}, q, { id: 0, group: q.group == null ? null : 1 })));
    return JSON.stringify({ order: S.doc.order, names: S.doc.order.map(S.layerName), stack: Object.keys(S.doc.stack).map((k) => [k, S.layerOf(k).opacity, S.layerOf(k).blend, strip(S.vecPaths(k))]), objs: S.doc.objects.map((o) => o.layer + ':' + o.type), next: S.doc.nextLayer });
  });
  await p.evaluate((id) => { const S = window.__sungfluence; S.layerOf(id).opacity = 0.7; S.layerOf(id).blend = 'screen'; S.moveLayerTo(id, 2); }, id);
  const s0 = await snap(), px0 = await mid();
  const pd = await p.evaluate(() => { const d = window.__sungfluence.projectData(); return { v: d.v, json: JSON.stringify(d) }; });
  check(pd.v === 6, 'projects are saved as version 6');
  await p.evaluate(() => window.__sungfluence.freshImage());
  check(await p.evaluate(() => Object.keys(window.__sungfluence.doc.stack).length === 0 && window.__sungfluence.doc.order.length === 3), 'a new picture starts with the three main layers only');
  await p.evaluate((j) => window.__sungfluence.openProject(JSON.parse(j)), pd.json); await wait(p);
  const s1 = await snap(), px1 = await mid();
  check(s1 === s0, 'opening the saved project gives the same layers, order and lines');
  // the photo goes through one more JPEG save, so a channel may be off by a step or two
  check(px1.every((v, i) => Math.abs(v - px0[i]) <= 3), 'and the same picture: ' + px1.slice(0, 3) + ' / ' + px0.slice(0, 3));
  const zipOk = await p.evaluate(async () => {
    const S = window.__sungfluence, blob = await S.projectZip();
    S.freshImage();
    return S.openProjectZip(new File([blob], 'stack.sungfluence', { type: 'application/zip' }));
  });
  await wait(p);
  check(zipOk && await snap() === s0, 'the .sungfluence file opens with the same layers, order and lines');

  // exports: the full-size layers for the flat PNG and the layered SVG include the vector layer
  const keys = await p.evaluate(() => new Promise((res) => { const S = window.__sungfluence; S.runJob('export', S.fullLayersGen(null), (r) => res(Object.keys(r.S))); }));
  check(keys.includes(id) && keys.includes('lines'), 'the full-size export draws the extra vector layer too: ' + keys.join(','));
  const partOnly = await p.evaluate(() => new Promise((res) => { const S = window.__sungfluence; S.runJob('export', S.fullLayersGen(['photo', 'lines']), (r) => res(Object.keys(r.S))); }));
  check(partOnly.includes(id) && !partOnly.includes('text'), 'PNG of the photo and vector takes in every vector layer');
  // a hidden extra layer stays out of the exports of the visible layers, and a shown one goes in when its main layer is hidden
  const vis = await p.evaluate((id) => new Promise((res) => {
    const S = window.__sungfluence, L = S.layerOf(id), out = {};
    L.visible = false;
    out.hiddenIn = S.inOnly(['photo', 'lines'], id);
    out.byId = S.inOnly([id], id);
    L.visible = true; S.layerOf('lines').visible = false;
    out.only = S.shownOnly(['photo', 'lines']);
    out.box = S.exporterOpts(S.EXPORTERS.find((x) => x.id === 'png-view')).layer_lines;
    S.layerOf('lines').visible = true; L.visible = false;
    S.runJob('export', S.fullLayersGen(['photo', 'lines']), (r) => { out.keys = Object.keys(r.S); L.visible = true; res(out); });
  }), id);
  check(!vis.hiddenIn && vis.byId, 'a hidden extra layer goes in only when named by its id');
  check(!vis.keys.includes(id), 'the export of the visible layers leaves a hidden vector layer out: ' + vis.keys.join(','));
  check(vis.only.includes(id) && !vis.only.includes('lines') && vis.only.includes('photo'), 'with the main vector hidden, the shown vector layer goes in by id: ' + vis.only.join(','));
  check(vis.box === true, 'the Vector box starts on when any vector layer is shown');
  // clicks pick the object on the top layer, not the newest one
  const hit = await p.evaluate((id) => {
    const S = window.__sungfluence, top = S.doc.order.indexOf(id) < S.doc.order.indexOf('lines') ? id : 'lines', low = top === id ? 'lines' : id;
    const a = S.newObject('rect', { layer: top, x: 10, y: 10, w: 50, h: 50 }), b = S.newObject('rect', { layer: low, x: 0, y: 0, w: 200, h: 200 });
    S.doc.objects.push(a, b);
    const o = S.hitObject(30, 30);
    S.doc.objects = S.doc.objects.filter((q) => q !== a && q !== b);
    return o === a;
  }, id);
  check(hit, 'a click picks the object on the higher layer, even when one below is newer');
  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await p.screenshot({ path: path.join(__dirname, 'out', 'stack.png') });
  await b.close();
  console.log(fails ? fails + ' layer stack checks failed' : 'all layer stack checks passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
