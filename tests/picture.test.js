// Picture layers: a layer of placed pictures, clipped to the artboard. Adding one with a picture, its order,
// opacity and blend, Duplicate as picture of the main photo, copying and deleting, undo and redo, saving and
// opening, the exports, the Select tool, and text art that stays the same.
// SPDX-License-Identifier: AGPL-3.0-or-later
const path = require('path');
const fs = require('fs');
const { launch } = require('./browser');
fs.mkdirSync(__dirname + '/out', { recursive: true });
const wait = async (p, ms = 90000) => { const t0 = Date.now(); await p.waitForTimeout(300); while (Date.now() - t0 < ms) { const busy = await p.evaluate(() => Object.keys(window.__sungfluence.jobs).length); if (!busy) break; await p.waitForTimeout(150); } await p.waitForTimeout(300); };
let fails = 0;
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) fails++; };
const isRed = (px) => px[0] > 235 && px[1] < 25 && px[2] < 25;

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

  const textPrint = () => p.evaluate(async () => {
    const S = window.__sungfluence, c = S.textCanvas;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const h = await crypto.subtle.digest('SHA-1', d);
    return S.out.layers.map((l) => l.items.length).join(',') + ':' + [...new Uint8Array(h)].map((v) => v.toString(16).padStart(2, '0')).join('');
  });
  const at = (fx, fy) => p.evaluate(([fx, fy]) => { const S = window.__sungfluence; S.compose(); const c = S.canvas; return Array.from(c.getContext('2d').getImageData(Math.round(c.width * fx), Math.round(c.height * fy), 1, 1).data); }, [fx, fy]);
  const mid = () => at(0.5, 0.5);
  // the share of pure red pixels in the middle of the artwork
  const redShare = () => p.evaluate(() => {
    const S = window.__sungfluence; S.compose(); const c = S.canvas, w = c.width >> 2, h = c.height >> 2;
    const d = c.getContext('2d').getImageData(w * 1.5, h * 1.5, w, h).data; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 235 && d[i + 1] < 25 && d[i + 2] < 25) n++;
    return n / (d.length / 4);
  });
  const text0 = await textPrint();
  await p.evaluate(() => { window.__srcRef = window.__sungfluence.src; });

  // Add layer > Picture with a red picture, twice as wide as it is tall
  const id = await p.evaluate(async () => {
    const S = window.__sungfluence, c = document.createElement('canvas'); c.width = 400; c.height = 200;
    const x = c.getContext('2d'); x.fillStyle = '#ff0000'; x.fillRect(0, 0, 400, 200);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    S.setView('photo'); S.selectLayer('photo');
    return S.addPictureLayerFromFile(new File([blob], 'red.png', { type: 'image/png' }));
  });
  await wait(p);
  check(/^L\d+$/.test(id || ''), 'Add layer > Picture makes a new layer: ' + id);
  const st = await p.evaluate((id) => {
    const S = window.__sungfluence, objs = S.objsOn(id);
    return { kind: S.kindOf(id), pic: S.isPictureLayer(id), name: S.layerName(id), active: S.ui.layer, tab: S.ui.tab, above: S.doc.order.indexOf(id) === S.doc.order.indexOf('photo') - 1,
      n: objs.length, type: objs[0] && objs[0].type, panel: document.getElementById('panel').textContent, sub: document.querySelector('#stack .stack-row[data-id="' + id + '"] small').textContent,
      menu: S.COMMANDS.get('layer.add.picture').enabled() };
  }, id);
  check(st.kind === 'photo' && st.pic && st.name === 'Picture 1', 'it is a Picture layer named Picture 1: ' + st.name);
  check(st.above, 'it goes above the active layer');
  check(st.active === id && st.tab === 'photo', 'it is active, with the Photo panel open');
  check(st.n === 1 && st.type === 'image', 'the picture is on it');
  check(/Adjust colors and crop on the main Photo layer/.test(st.panel) && /Fit to artboard/.test(st.panel) && /Layer blending/.test(st.panel), 'the Photo panel shows the small Picture layer panel');
  check(!/Remove background/.test(st.panel), 'and not the photo edits of the main photo');
  check(st.sub === '1 picture', 'its row says what is on it: ' + st.sub);
  check(st.menu, 'Layer > New layer > Picture layer is on');
  check(await p.evaluate(() => window.__sungfluence.src === window.__srcRef), 'a picture on a Picture layer does not make the photo read again');

  // on top it shows; under the photo it is covered
  await p.evaluate((id) => window.__sungfluence.moveLayerTo(id, 0), id);
  check(isRed(await mid()), 'on top of the stack the picture shows: ' + (await mid()).slice(0, 3));
  await p.evaluate((id) => window.__sungfluence.moveLayerTo(id, 99), id);
  check(!isRed(await mid()), 'under the photo it is covered: ' + (await mid()).slice(0, 3));
  await p.evaluate((id) => window.__sungfluence.moveLayerTo(id, 0), id);

  // clipped to the artboard: with a margin, a picture larger than the artboard stops at its edge
  await p.evaluate((id) => {
    const S = window.__sungfluence; S.doc.out.margin = 0.08;
    S.fitPictureToBoard('fill', id);
    const o = S.objsOn(id)[0], k = 1.4; o.x -= o.w * (k - 1) / 2; o.y -= o.h * (k - 1) / 2; o.w *= k; o.h *= k;
    S.rebuildPhotoView(); S.compose();
  }, id);
  await wait(p);
  const clip = await p.evaluate(() => {
    const S = window.__sungfluence; S.compose(); const c = S.canvas, g = S.artGeom(), x = c.getContext('2d');
    const px = (a, b) => Array.from(x.getImageData(Math.round(a), Math.round(b), 1, 1).data);
    return { m: g.m, left: px(g.m / 2, g.TH / 2), top: px(g.TW / 2, g.m / 2), right: px(g.TW - g.m / 2, g.TH / 2), inL: px(g.m + 2, g.TH / 2), inT: px(g.TW / 2, g.m + 2), paper: S.doc.out.paper };
  });
  check(clip.m > 4, 'the artboard has a margin of ' + clip.m + ' px');
  const paper = [1, 3, 5].map((i) => parseInt(clip.paper.slice(i, i + 2), 16));
  check([clip.left, clip.top, clip.right].every((q) => q.slice(0, 3).every((v, i) => Math.abs(v - paper[i]) <= 2)), 'in the margin just outside the artboard there is paper (' + clip.paper + '), not picture: ' + [clip.left, clip.top, clip.right].map((q) => q.slice(0, 3)).join(' / '));
  check(isRed(clip.inL) && isRed(clip.inT), 'just inside the artboard the picture shows: ' + clip.inL.slice(0, 3) + ' / ' + clip.inT.slice(0, 3));
  await p.evaluate((id) => { const S = window.__sungfluence; S.doc.out.margin = 0; S.fitPictureToBoard('fit', id); S.rebuildPhotoView(); S.compose(); }, id);
  await wait(p);

  // opacity and blend
  await p.evaluate((id) => { window.__sungfluence.layerOf(id).opacity = 0.5; }, id);
  const half = await mid();
  check(half[0] > 120 && !(half[1] < 25 && half[2] < 25), 'at 50% opacity the photo shows through: ' + half.slice(0, 3));
  await p.evaluate((id) => { const S = window.__sungfluence; S.layerOf(id).opacity = 1; S.layerOf(id).blend = 'screen'; }, id);
  const scr = await mid();
  check(scr[0] > 240 && (scr[1] > 25 || scr[2] > 25), 'Screen lets the photo under it show: ' + scr.slice(0, 3));
  await p.evaluate((id) => { window.__sungfluence.layerOf(id).blend = 'normal'; }, id);

  // order against the text art: the letters cover part of the picture only when they are above it
  await p.evaluate(() => window.__sungfluence.setView('mix')); await wait(p);
  const topShare = await redShare();
  await p.evaluate((id) => { const S = window.__sungfluence; S.moveLayerTo(id, S.doc.order.indexOf('text') + 1); }, id);
  const underShare = await redShare();
  check(topShare > 0.9 && underShare < topShare - 0.02, 'above the text art the picture covers the letters, below it the letters show on it: ' + topShare.toFixed(3) + ' / ' + underShare.toFixed(3));
  await p.evaluate((id) => { const S = window.__sungfluence; S.moveLayerTo(id, 0); S.setView('photo'); }, id);

  // the Select tool picks the picture, makes its layer active, and moves it
  await p.evaluate(() => { const S = window.__sungfluence; S.selectLayer('lines'); S.ui.selObjs = []; S.setTool('select'); S.zoomTo('fit'); });
  await p.waitForTimeout(300);
  const box = await p.locator('#art').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const x0 = await p.evaluate((id) => window.__sungfluence.objsOn(id)[0].x, id);
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 30, cy + 10, { steps: 4 }); await p.mouse.up();
  await wait(p);
  const sel = await p.evaluate((id) => { const S = window.__sungfluence, o = S.objsOn(id)[0]; return { layer: S.ui.layer, tab: S.ui.tab, sel: S.ui.selObjs.includes(o.id), x: o.x, panel: document.getElementById('panel').textContent }; }, id);
  check(sel.sel && sel.layer === id && sel.tab === 'photo', 'a click with the Select tool picks the picture and makes its layer active');
  check(sel.x > x0 + 5, 'dragging moves it: ' + Math.round(x0) + ' to ' + Math.round(sel.x));
  check(/Selected: Picture/.test(sel.panel) && /Adjust colors and crop on the main Photo layer/.test(sel.panel), 'the Picture layer panel shows the selected picture');
  check(await p.evaluate(() => window.__sungfluence.src === window.__srcRef), 'moving it does not make the photo read again');
  const onLayer = await p.evaluate((id) => {
    const S = window.__sungfluence, opts = [...document.querySelectorAll('#panel select')].flatMap((s) => [...s.options].map((o) => o.value));
    S.moveObjectsToLayer('lines'); const a = S.objsOn('lines').length;
    S.moveObjectsToLayer(id); const b2 = S.objsOn(id).length;
    return { listed: opts.includes(id), a, b: b2, same: S.src === window.__srcRef };
  }, id);
  check(onLayer.listed, 'the On layer list names the Picture layer');
  check(onLayer.a === 1 && onLayer.b === 1 && onLayer.same, 'On layer moves the picture to the Vector layer and back, without reading the photo again');
  await p.evaluate((id) => { const S = window.__sungfluence; S.fitPictureToBoard('fit', id); S.ui.selObjs = []; S.setTool('hand'); }, id);
  await wait(p);
  check(await textPrint() === text0, 'a Picture layer leaves the text art exactly as it was');

  // duplicate a Picture layer, delete it, undo and redo
  await p.evaluate(() => window.__sungfluence.commitHistory());
  const dup = await p.evaluate((id) => window.__sungfluence.duplicateStackLayer(id), id);
  const ds = await p.evaluate(([id, dup]) => { const S = window.__sungfluence, a = S.objsOn(id)[0], c = S.objsOn(dup)[0]; return { kind: S.kindOf(dup), n: S.objsOn(dup).length, newId: a.id !== c.id, asset: a.asset === c.asset, above: S.doc.order.indexOf(dup) === S.doc.order.indexOf(id) - 1, name: S.layerName(dup), active: S.ui.layer }; }, [id, dup]);
  check(ds.kind === 'photo' && ds.n === 1 && ds.newId && ds.asset && ds.above && ds.active === dup, 'Duplicate copies a Picture layer with its picture (new id), just above, and makes the copy active');
  check(ds.name === 'Picture 2', 'the copy is named Picture 2: ' + ds.name);
  await p.evaluate(() => window.__sungfluence.commitHistory());
  await p.evaluate((dup) => window.__sungfluence.deleteLayer(dup), dup);
  let del = await p.evaluate((dup) => { const S = window.__sungfluence; return [S.hasLayer(dup), S.doc.objects.some((o) => o.layer === dup)]; }, dup);
  check(del.every((v) => !v), 'Delete takes the Picture layer away with its picture');
  await p.evaluate(() => { const S = window.__sungfluence; S.commitHistory(); S.undo(); });
  await wait(p);
  del = await p.evaluate((dup) => { const S = window.__sungfluence; return [S.hasLayer(dup), S.objsOn(dup).length, S.layerName(dup), S.kindOf(dup)]; }, dup);
  check(del[0] && del[1] === 1 && del[2] === 'Picture 2' && del[3] === 'photo', 'Undo brings it back with its picture: ' + del);
  await p.evaluate(() => window.__sungfluence.redo());
  check(!(await p.evaluate((dup) => window.__sungfluence.hasLayer(dup), dup)), 'Redo deletes it again');
  // undo of the add itself
  const addUndo = await p.evaluate(async () => {
    const S = window.__sungfluence, c = document.createElement('canvas'); c.width = 50; c.height = 50; c.getContext('2d').fillRect(0, 0, 50, 50);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    S.commitHistory();
    const a = await S.addPictureLayerFromFile(new File([blob], 'b.png', { type: 'image/png' }));
    S.commitHistory(); S.undo();
    const gone = !S.hasLayer(a) && !S.doc.objects.some((o) => o.layer === a);
    S.redo();
    const back = S.hasLayer(a) && S.objsOn(a).length === 1;
    S.deleteLayer(a); S.commitHistory();
    return { gone, back };
  });
  check(addUndo.gone && addUndo.back, 'one Undo takes away a new Picture layer and its picture; Redo brings both back');

  // Duplicate as picture: the main photo as it looks now, on a Picture layer just above it
  const photoPx = await p.evaluate((id) => { const S = window.__sungfluence; S.layerOf(id).visible = false; S.buildStack(); return null; }, id);
  void photoPx;
  const pA = await at(0.37, 0.41);
  const n0 = await p.evaluate(() => window.__sungfluence.doc.order.length);
  const cp = await p.evaluate(() => window.__sungfluence.duplicateStackLayer('photo'));
  await wait(p);
  const cs = await p.evaluate((cp) => {
    const S = window.__sungfluence, o = S.objsOn(cp)[0], [iw, ih] = S.imgSize;
    return { kind: S.kindOf(cp), name: S.layerName(cp), n: S.doc.order.length, above: S.doc.order.indexOf(cp) === S.doc.order.indexOf('photo') - 1, objs: S.objsOn(cp).length,
      cover: o && Math.abs(o.x) < 1 && Math.abs(o.y) < 1 && Math.abs(o.w - iw) < 1 && Math.abs(o.h - ih) < 1, active: S.ui.layer, label: (() => { S.selectLayer('photo'); return S.COMMANDS.get('layer.duplicate').enabled(); })() };
  }, cp);
  check(cs.kind === 'photo' && cs.name === 'Photo copy' && cs.n === n0 + 1, 'Duplicate on the main photo makes a Picture layer named Photo copy');
  check(cs.above && cs.objs === 1 && cs.cover, 'it sits just above the photo, with one picture that covers the artboard');
  check(cs.label, 'Duplicate is on for the main photo');
  await p.evaluate(() => { const S = window.__sungfluence; S.doc.photo.visible = false; S.buildStack(); });
  await p.waitForTimeout(500);
  const pB = await at(0.37, 0.41);
  check(pB.slice(0, 3).every((v, i) => Math.abs(v - pA[i]) <= 8), 'the copy looks like the photo: ' + pB.slice(0, 3) + ' / ' + pA.slice(0, 3));
  await p.evaluate((id) => { const S = window.__sungfluence; S.doc.photo.visible = true; S.layerOf(id).visible = true; S.buildStack(); S.compose(); S.commitHistory(); }, id);
  check(await textPrint() === text0, 'Duplicate as picture leaves the text art as it was');

  // the stack list scrolls with many layers and keeps the active row in view
  const scroll = await p.evaluate(() => {
    const S = window.__sungfluence, made = [];
    while (S.doc.order.length < S.LAYER_CAP) made.push(S.addLayer('lines', { select: false }));
    const last = S.doc.order[S.doc.order.length - 1];
    S.selectLayer(last);
    const list = document.querySelector('#stack .stack-list'), row = list.querySelector('.stack-row[data-id="' + last + '"]');
    const lr = list.getBoundingClientRect(), rr = row.getBoundingClientRect();
    const res = { scrolls: list.scrollHeight > list.clientHeight, inView: rr.top >= lr.top - 1 && rr.bottom <= lr.bottom + 1, tall: lr.height, dupOff: !S.COMMANDS.get('layer.duplicate').enabled() };
    made.forEach((m) => S.deleteLayer(m));
    S.commitHistory();
    return res;
  });
  check(scroll.scrolls && scroll.tall < 400, 'with 16 layers the stack scrolls inside a list ' + Math.round(scroll.tall) + ' px tall');
  check(scroll.inView, 'the active row stays in view');
  check(scroll.dupOff, 'Duplicate is off when the stack is full');

  // the text art made again with Picture layers in the stack is the same
  await p.evaluate(() => window.__sungfluence.scheduleText(0)); await wait(p);
  check(await textPrint() === text0, 'text art made again with Picture layers in the stack is unchanged');

  // exports: the full-size layers, the flat PNG and the layered SVG
  const keys = await p.evaluate(() => new Promise((res) => { const S = window.__sungfluence; S.runJob('export', S.fullLayersGen(null), (r) => res(Object.keys(r.S))); }));
  check(keys.includes(id) && keys.includes(cp), 'the full-size export draws the Picture layers: ' + keys.join(','));
  const part = await p.evaluate(() => new Promise((res) => { const S = window.__sungfluence; S.runJob('export', S.fullLayersGen(['photo', 'lines']), (r) => res(Object.keys(r.S))); }));
  check(part.includes(id) && !part.includes('text'), 'PNG of the photo and vector takes in the Picture layers');
  const grab = async (xid) => {
    const dl = p.waitForEvent('download', { timeout: 120000 });
    await p.evaluate((xid) => { const S = window.__sungfluence, x = S.EXPORTERS.find((e) => e.id === xid); S.runExporter(x, S.exporterOpts(x)); }, xid);
    const d = await dl; const f = path.join(__dirname, 'out', 'picture-' + d.suggestedFilename()); await d.saveAs(f); return f;
  };
  const flat = await p.evaluate(async () => {
    const S = window.__sungfluence;
    const r = await new Promise((res) => S.runJob('export', S.fullLayersGen(null), res));
    const c = document.createElement('canvas'); c.width = r.g.TW; c.height = r.g.TH;
    S.composeTo(c.getContext('2d'), r.g, r.S, { ground: 'paper' });
    return Array.from(c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data);
  });
  check(isRed(flat), 'the flat PNG of the visible layers has the picture on top: ' + flat.slice(0, 3));
  await p.evaluate(() => window.__sungfluence.setView('mix'));
  const svg = fs.readFileSync(await grab('svg-view'), 'utf8');
  await p.evaluate(() => window.__sungfluence.setView('photo'));
  const gi = (g) => svg.indexOf('<g id="' + g + '"');
  check(gi(id) > 0 && gi(cp) > 0 && /<clipPath id="clip-L\d+"><rect/.test(svg), 'the layered SVG has a clipped group for each Picture layer');
  check(gi('photo') < gi(cp) && gi(cp) < gi('text-art') && gi('text-art') < gi(id), 'in the order of the stack: ' + [gi('photo'), gi(cp), gi('text-art'), gi(id)].join(' < '));
  check(new Set((svg.match(/<g id="[^"]+"/g) || [])).size === (svg.match(/<g id="[^"]+"/g) || []).length, 'the group ids are unique');

  // save and open
  const snap = () => p.evaluate(() => {
    const S = window.__sungfluence;
    return JSON.stringify({ order: S.doc.order, names: S.doc.order.map(S.layerName), kinds: S.doc.order.map(S.kindOf), stack: Object.keys(S.doc.stack).map((k) => [k, S.layerOf(k).opacity, S.layerOf(k).blend]), objs: S.doc.objects.map((o) => o.layer + ':' + o.type + ':' + Math.round(o.x) + ',' + Math.round(o.w)), next: S.doc.nextLayer });
  });
  await p.evaluate((id) => { const S = window.__sungfluence; S.layerOf(id).opacity = 0.8; S.layerOf(id).blend = 'multiply'; S.compose(); S.commitHistory(); }, id);
  const s0 = await snap(), px0 = await mid();
  const pd = await p.evaluate(() => { const d = window.__sungfluence.projectData(); return { v: d.v, json: JSON.stringify(d), assets: Object.keys(d.assets).length }; });
  check(pd.v === 6 && pd.assets >= 2, 'the project keeps the pictures of the Picture layers: ' + pd.assets + ' pictures');
  await p.evaluate(() => window.__sungfluence.freshImage());
  await p.evaluate((j) => window.__sungfluence.openProject(JSON.parse(j)), pd.json); await wait(p);
  await p.waitForTimeout(500);
  const s1 = await snap(), px1 = await mid();
  check(s1 === s0, 'opening the saved project gives the same Picture layers, order and pictures');
  check(px1.every((v, i) => Math.abs(v - px0[i]) <= 4), 'and the same picture: ' + px1.slice(0, 3) + ' / ' + px0.slice(0, 3));
  const zipOk = await p.evaluate(async () => {
    const S = window.__sungfluence, blob = await S.projectZip();
    S.freshImage();
    return S.openProjectZip(new File([blob], 'pictures.sungfluence', { type: 'application/zip' }));
  });
  await wait(p); await p.waitForTimeout(500);
  check(zipOk && await snap() === s0, 'the .sungfluence file opens with the same Picture layers');
  const pz = await mid();
  check(pz.every((v, i) => Math.abs(v - px0[i]) <= 4), 'and shows the same: ' + pz.slice(0, 3));
  const noPhoto = await p.evaluate(async (id) => {
    const S = window.__sungfluence, blob = await S.projectZip({ photo: false });
    const z = await window.JSZip.loadAsync(blob), j = JSON.parse(await z.file('project.json').async('string'));
    return { stack: Object.values(j.stack).some((L) => L.kind === 'photo'), order: j.order.includes(id), objs: j.objects.some((o) => o.layer === id) };
  }, id);
  check(!noPhoto.stack && !noPhoto.order && !noPhoto.objs, 'a project saved without the photo kind leaves out the Picture layers too');

  // a picture placed on the Photo layer stays selected, and the tabs say Photo. A click on a layer's row then makes
  // that layer the active one and opens its panel, with the tabs to match, and a new layer goes above it
  const rows = await p.evaluate(async ([id, cp]) => {
    const S = window.__sungfluence, out = {};
    const look = () => ({ layer: S.ui.layer, tab: S.ui.tab, tabs: [...document.querySelectorAll('#tabs button')].filter((x) => x.getAttribute('aria-pressed') === 'true').map((x) => x.textContent).join(),
      cur: [...document.querySelectorAll('#stack .stack-row[aria-current=true]')].map((r) => r.dataset.id).join(), sel: S.selectedObjs().map((o) => o.layer).join(), head: (document.querySelector('#panel .sec-t') || {}).textContent });
    const click = (lid) => { document.querySelector('#stack .stack-row[data-id="' + lid + '"] button.nm').click(); return look(); };
    const c = document.createElement('canvas'); c.width = 200; c.height = 100; c.getContext('2d').fillRect(0, 0, 200, 100);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    S.selectLayer('lines'); S.setTool('text');
    const o = await S.placeImageFile(new File([blob], 'black.png', { type: 'image/png' }), { layer: 'photo' });
    out.placed = look();
    out.copy = click(cp);
    const n = S.addLayer('lines'); out.above = S.doc.order.indexOf(n) === S.doc.order.indexOf(cp) - 1; S.deleteLayer(n);
    S.ui.selObjs = [o.id]; S.buildPanel();
    out.red = click(id);
    S.ui.selObjs = [o.id]; S.buildPanel();
    out.vector = click('lines');
    out.oid = o.id;
    return out;
  }, [id, cp]);
  check(rows.placed.tab === 'photo' && rows.placed.tabs === 'Photo' && rows.placed.sel === 'photo', 'a picture placed on the Photo layer stays selected, with the Photo tab on: ' + JSON.stringify(rows.placed));
  check(rows.copy.layer === cp && rows.copy.tab === 'photo' && rows.copy.tabs === 'Photo' && rows.copy.cur === cp && rows.copy.head === 'On this layer' && rows.above, 'with it selected, a click on a Picture layer row opens that layer, and Add layer goes above it: ' + JSON.stringify(rows.copy) + ' above ' + rows.above);
  check(rows.red.layer === id && rows.red.cur === id && rows.red.head === 'On this layer', 'so does a click on another Picture layer row: ' + JSON.stringify(rows.red));
  check(rows.vector.layer === 'lines' && rows.vector.tab === 'lines' && rows.vector.tabs === 'Vector' && rows.vector.cur === 'lines' && !rows.vector.sel, 'and a click on the Vector row opens Vector, leaving the picture: ' + JSON.stringify(rows.vector));
  // with a second Vector layer open, a click with the Select tool on that picture shows the Photo panel and tab
  const pickAt = await p.evaluate(([id, cp, oid]) => {
    const S = window.__sungfluence; S.doc.stack[id].visible = false; S.doc.stack[cp].visible = false; S.compose();
    S.selectLayer(S.addLayer('lines')); S.setTool('select');
    const o = S.doc.objects.find((q) => q.id === oid), c = document.getElementById('art').getBoundingClientRect(), [w, h] = S.imgSize;
    return [c.left + (o.x + o.w / 2) / w * c.width, c.top + (o.y + o.h / 2) / h * c.height, S.ui.tab];
  }, [id, cp, rows.oid]);
  await p.mouse.click(pickAt[0], pickAt[1]); await p.waitForTimeout(300);
  const picked = await p.evaluate(([id, cp]) => {
    const S = window.__sungfluence, out = { layer: S.ui.layer, tab: S.ui.tab, tabs: [...document.querySelectorAll('#tabs button[aria-pressed=true]')].map((x) => x.textContent).join(), sel: S.selectedObjs().map((o) => o.layer).join(), head: (document.querySelector('#panel .sec-t') || {}).textContent };
    // the Photo row is the active one now, so a new shape goes there, and Put on says so
    const v2 = S.doc.order.find((q) => S.kindOf(q) === 'lines' && q !== 'lines');
    S.setTool('shape');
    out.put = [...document.querySelectorAll('#optbar [aria-pressed=true]')].map((x) => x.textContent).join('|');
    S.quickAdd('rect');
    const n = S.doc.objects[S.doc.objects.length - 1];
    Object.assign(out, { newOn: n.layer, cur: [...document.querySelectorAll('#stack .stack-row[aria-current=true]')].map((r) => r.dataset.id).join() });
    S.doc.objects = S.doc.objects.filter((q) => q !== n); S.deleteLayer(v2); S.setTool('select');
    S.doc.stack[id].visible = true; S.doc.stack[cp].visible = true; S.ui.selObjs = []; S.compose(); S.buildPanel();
    return out;
  }, [id, cp]);
  check(pickAt[2] === 'lines' && picked.sel === 'photo' && picked.layer === 'photo' && picked.tab === 'photo' && picked.tabs === 'Photo' && /^Selected/.test(picked.head), 'from the Vector panel, a click with the Select tool on a picture on the Photo layer shows the Photo panel and tab: ' + JSON.stringify(picked));
  check(picked.cur === 'photo' && picked.newOn === 'photo' && /\|Photo\|/.test('|' + picked.put + '|'), 'then the Photo row is the active one, a new shape goes on it, and Put on says Photo: ' + [picked.cur, picked.newOn, picked.put].join(', '));

  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await p.screenshot({ path: path.join(__dirname, 'out', 'picture.png') });
  await b.close();
  console.log(fails ? fails + ' Picture layer checks failed' : 'all Picture layer checks passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
