// Text art layers in the stack: adding one, its own render job, its place in the order, copying, deleting and
// naming it, undo and redo that lay out only the layer that changed, saving and opening, the flat PNG, the views,
// the lock on the main text art only, the plain look of a picture with one of each layer, and no freezing with three.
// Also: Picture layers keep a version of their own, and a selection on another layer opens that layer.
// SPDX-License-Identifier: AGPL-3.0-or-later
const path = require('path');
const fs = require('fs');
const { launch } = require('./browser');
fs.mkdirSync(__dirname + '/out', { recursive: true });
const wait = async (p, ms = 90000) => { const t0 = Date.now(); await p.waitForTimeout(300); while (Date.now() - t0 < ms) { const busy = await p.evaluate(() => Object.keys(window.__sungfluence.jobs).length); if (!busy) break; await p.waitForTimeout(150); } await p.waitForTimeout(400); };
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
  const A = (fn, arg) => p.evaluate(fn, arg);

  // a hash of the artwork canvas, after a fresh compose
  const artHash = () => A(async () => {
    const S = window.__sungfluence; S.compose(); const c = S.canvas;
    const h = await crypto.subtle.digest('SHA-1', c.getContext('2d').getImageData(0, 0, c.width, c.height).data);
    return [...new Uint8Array(h)].map((v) => v.toString(16).padStart(2, '0')).join('');
  });

  // with one of each layer nothing new shows: the Add layer button is one small button, the styles keep their name
  const plain = await A(() => {
    const S = window.__sungfluence; S.selectLayer('text');
    const sec = document.getElementById('sec-layers');
    return { title: sec && sec.querySelector('.sec-t').textContent, lock: !!document.querySelector('#c-ly-locked'), adds: document.querySelectorAll('#stack .stack-add').length, addStyle: sec && sec.querySelector('.mini-btn').textContent };
  });
  check(plain.title === 'Style' && plain.adds === 1 && plain.addStyle === '+ Add style', 'one of each: the styles section says Style, its button Add style, and there is one Add layer button: ' + plain.title);
  const menu = await A(() => {
    document.querySelector('#stack .stack-add').click();
    const m = [...document.querySelectorAll('.dropmenu .mi')].map((b) => [b.querySelector('.lb').firstChild.textContent, (b.querySelector('.mi-note') || {}).textContent || '']);
    window.__sungfluence.runCommand && document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    document.querySelectorAll('.dropmenu').forEach((d) => d.remove());
    return m;
  });
  check(menu.map((x) => x[0]).join(',') === 'Text art,Picture…,Vector' && menu.every((x) => x[1].length > 8), 'Add layer opens a short menu, Text art, Picture and Vector, each with a one-line hint: ' + JSON.stringify(menu));

  // add a text art layer above the active one
  const base = await artHash();
  await A(() => { const S = window.__sungfluence; S.jobLog.length = 0; });
  const id = await A(() => window.__sungfluence.addLayer('text'));
  await wait(p);
  const st = await A((id) => { const S = window.__sungfluence; const r = S.textRT.get(id); return { kind: S.kindOf(id), name: S.layerName(id), cur: S.curTextId(), tab: S.ui.tab, at: S.doc.order.indexOf(id), textAt: S.doc.order.indexOf('text'), applied: S.layerOf(id).applied, styles: S.layerOf(id).layers.length, canvas: !!(r && r.canvas), log: S.jobLog.slice() }; }, id);
  check(/^L\d+$/.test(id || '') && st.kind === 'text' && st.applied && st.styles === 1, 'Add layer > Text art makes an applied text art layer with one style: ' + id);
  check(st.name === 'Text art 2' && st.cur === id && st.tab === 'text', 'it is named Text art 2, active, with the Text art panel open: ' + st.name);
  check(st.at === st.textAt - 1, 'it sits just above the active layer, the main text art');
  check(st.canvas && st.log.includes('text:' + id) && !st.log.includes('text'), 'it renders in its own job (text:' + id + ') and the main text art does not run again: ' + st.log.join(' '));
  const withNew = await artHash();
  check(withNew !== base, 'the new text art layer shows on the artwork');

  // its pixels sit in the order: under the opaque photo it is covered, on top it shows
  const order = await A(async (id) => {
    const S = window.__sungfluence; S.setView('mix');
    const hash = async () => { S.compose(); const c = S.canvas; const h = await crypto.subtle.digest('SHA-1', c.getContext('2d').getImageData(0, 0, c.width, c.height).data); return [...new Uint8Array(h)].join(','); };
    S.layerOf('text').visible = false;
    S.moveLayerTo(id, 99);
    const under = await hash();
    S.layerOf(id).visible = false; const off = await hash(); S.layerOf(id).visible = true;
    S.moveLayerTo(id, 0);
    const top = await hash();
    S.moveLayerTo(id, S.doc.order.indexOf('text'));
    S.layerOf('text').visible = true; S.setView('text');
    return { coveredSame: under === off, topDiffers: top !== off };
  }, id);
  check(order.coveredSame, 'under the photo the text art layer is covered: the canvas is the same as with it hidden');
  check(order.topDiffers, 'on top of the stack its letters show');

  // the lock toggle is for the main text art only
  const locks = await A((id) => { const S = window.__sungfluence; S.ui.open['blend-' + id] = true; S.ui.open['blend-text'] = true; S.selectLayer(id); const extra = !!document.querySelector('#c-ly-locked'); const blend = !!document.getElementById('sec-blend-' + id); S.selectLayer('text'); const main = !!document.querySelector('#c-ly-locked'); S.selectLayer(id); return { extra, main, blend }; }, id);
  check(!locks.extra && locks.main && locks.blend, 'the lock toggle shows only for the main text art; the new layer has its own Layer blending');

  // editing the new layer runs only its job; editing the main one runs only its job
  const editB = await A(async (id) => {
    const S = window.__sungfluence; S.selectLayer(id); S.jobLog.length = 0;
    S.curLayer().seed = 41; S.scheduleText(0);
    await new Promise((r) => setTimeout(r, 60));
    return S.jobLog.slice();
  }, id);
  await wait(p);
  check(editB.includes('text:' + id) && !editB.includes('text'), 'editing the new layer runs its job only, not the main text art: ' + editB.join(' '));
  const editA = await A(async () => {
    const S = window.__sungfluence; S.selectLayer('text'); S.jobLog.length = 0;
    S.curLayer().seed = 43; S.scheduleText(0);
    await new Promise((r) => setTimeout(r, 60));
    return S.jobLog.slice();
  });
  await wait(p);
  check(editA.includes('text') && !editA.some((k) => k.startsWith('text:')), 'editing the main text art runs only its job: ' + editA.join(' '));
  // those edits go into history now, so the next step holds only the new style
  await A(() => window.__sungfluence.commitHistory());

  // the styles inside a text art layer: called Styles only once there is more than one
  const styles = await A((id) => {
    const S = window.__sungfluence; S.selectLayer(id);
    document.querySelector('#sec-layers .mini-btn').click();
    const t2 = document.querySelector('#sec-layers .sec-t').textContent, n2 = S.layerOf(id).layers.length, main = S.doc.text.layers.length;
    return { t2, n2, main };
  }, id);
  await wait(p);
  check(styles.t2 === 'Styles' && styles.n2 === 2 && styles.main === 1, 'a second style goes into the active text art layer, and the section is called Styles: ' + JSON.stringify(styles));

  // undo and redo lay out only the layer that changed
  await A(() => { const S = window.__sungfluence; S.jobLog.length = 0; S.undo(); });
  await wait(p);
  const un = await A((id) => { const S = window.__sungfluence; return { log: S.jobLog.slice(), n: S.layerOf(id).layers.length }; }, id);
  check(un.n === 1 && un.log.includes('text:' + id) && !un.log.includes('text'), 'undo takes the style away and lays out only that text art layer: ' + un.log.filter((k) => k.startsWith('text')).join(' '));
  await A(() => { const S = window.__sungfluence; S.jobLog.length = 0; S.redo(); });
  await wait(p);
  const re = await A((id) => { const S = window.__sungfluence; return { log: S.jobLog.slice(), n: S.layerOf(id).layers.length }; }, id);
  check(re.n === 2 && re.log.includes('text:' + id) && !re.log.includes('text'), 'redo brings it back, again laying out only that layer: ' + re.log.filter((k) => k.startsWith('text')).join(' '));

  // duplicate, rename and delete
  const dup = await A((id) => window.__sungfluence.duplicateStackLayer(id), id);
  await wait(p);
  const ds = await A(([id, dup]) => {
    const S = window.__sungfluence, a = S.layerOf(id), d = S.layerOf(dup), r = S.textRT.get(dup);
    return { kind: S.kindOf(dup), name: S.layerName(dup), above: S.doc.order.indexOf(dup) === S.doc.order.indexOf(id) - 1, modes: d.layers.map((L) => L.mode).join() === a.layers.map((L) => L.mode).join(), ids: d.layers.every((L) => !a.layers.some((q) => q.id === L.id)), canvas: !!(r && r.canvas && r.out) };
  }, [id, dup]);
  check(ds.kind === 'text' && ds.above && ds.modes && ds.ids && ds.canvas, 'Duplicate copies the text art layer just above it, with styles of its own, and renders it: ' + ds.name);
  const ren = await A((id) => { const S = window.__sungfluence; S.renameLayer(id, 'Glow'); return S.layerName(id); }, id);
  check(ren === 'Glow', 'Rename names the text art layer: ' + ren);
  const del = await A((dup) => { const S = window.__sungfluence; const ok = S.deleteLayer(dup); return { ok, gone: !S.hasLayer(dup) && !S.doc.order.includes(dup), rt: S.textRT.has(dup), main: S.deleteLayer('text'), mainThere: S.hasLayer('text') }; }, dup);
  check(del.ok && del.gone && !del.rt, 'Delete takes the copy away, and its runtime with it');
  check(!del.main && del.mainThere, 'the main text art cannot be deleted');
  await wait(p);

  // the views treat every text art layer as one kind
  const views = await A((id) => {
    const S = window.__sungfluence;
    S.setView('photo'); const ph = [S.layerOf('text').visible, S.layerOf(id).visible];
    S.setView('text'); const tx = [S.layerOf('text').visible, S.layerOf(id).visible, S.ui.view];
    return { ph, tx };
  }, id);
  check(!views.ph[0] && !views.ph[1] && views.tx[0] && views.tx[1] && views.tx[2] === 'text', 'Photo hides every text art layer, Text shows them all: ' + JSON.stringify(views));

  // save and open again
  const saved = await A(() => JSON.stringify(window.__sungfluence.projectData()));
  const before = await A((id) => { const S = window.__sungfluence; return { order: S.doc.order.join(), modes: S.layerOf(id).layers.map((L) => L.mode + ':' + L.seed).join(), name: S.layerName(id) }; }, id);
  await A(async (s) => { await window.__sungfluence.openProject(JSON.parse(s)); }, saved);
  await wait(p);
  const after = await A((id) => { const S = window.__sungfluence; const r = S.textRT.get(id); return { order: S.doc.order.join(), modes: S.hasLayer(id) ? S.layerOf(id).layers.map((L) => L.mode + ':' + L.seed).join() : '', name: S.hasLayer(id) ? S.layerName(id) : '', canvas: !!(r && r.canvas), v: S.projectData().v }; }, id);
  check(JSON.parse(saved).v === 6 && after.order === before.order && after.modes === before.modes && after.name === before.name, 'a v6 project keeps the text art layer, its styles, its name and the order: ' + after.order);
  check(after.canvas, 'the reopened text art layer is drawn');

  // the flat PNG of the visible layers matches the screen, text art layers included
  await A(() => window.__sungfluence.setQuality('full')); await wait(p);
  // the main text art is hidden and the new layer is ASCII, which lays out the same at any size, so the full-size
  // letters land where the screen shows them
  await A((id) => { const S = window.__sungfluence, T = S.layerOf(id); T.layers = [T.layers[T.sel]]; T.sel = 0; S.selectLayer(id); S.setLayerStyle('grid'); S.layerOf('text').visible = false; }, id);
  await wait(p);
  const flat = await A((id) => new Promise((res) => {
    const S = window.__sungfluence;
    // halved step by step, so fine letters average out instead of aliasing
    const small = (c) => { let cur = c; while (cur.width > 192) { const t = document.createElement('canvas'); t.width = cur.width >> 1; t.height = cur.height >> 1; const x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, t.width, t.height); cur = t; } const t = document.createElement('canvas'); t.width = 96; t.height = 96; const x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, 96, 96); return x.getImageData(0, 0, 96, 96).data; };
    const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) if ((i & 3) !== 3) s += Math.abs(a[i] - b[i]); return s / (a.length * 0.75); };
    S.compose(); const screen = small(S.canvas);
    const flatOf = (cb) => S.runJob('export', S.fullLayersGen(null), (r) => { const c = document.createElement('canvas'); c.width = r.g.TW; c.height = r.g.TH; S.composeTo(c.getContext('2d'), r.g, r.S, { mixFade: S.ui.view === 'mix', ground: S.doc.out.transparent ? null : 'paper' }); cb(small(c), Object.keys(r.S)); });
    flatOf((withIt, keys) => {
      S.layerOf(id).visible = false;
      flatOf((without) => { S.layerOf(id).visible = true; S.layerOf('text').visible = true; S.compose(); res({ keys, same: diff(withIt, screen), off: diff(without, screen) }); });
    });
  }), id);
  check(flat.keys.includes(id) && !flat.keys.includes('text'), 'the flat export draws the shown text art layer and leaves the hidden one out: ' + flat.keys.join(','));
  check(flat.same < 3 && flat.same * 4 < flat.off, 'the flat PNG matches the screen (difference ' + flat.same.toFixed(2) + ', ' + flat.off.toFixed(2) + ' without the new layer)');
  const svgIds = await A(() => new Promise((res) => {
    const S = window.__sungfluence;
    S.runJob('export', S.fullLayersGen(['text', 'lines']), (r) => {
      const parts = [];
      S.textIds().forEach((id) => { const q = r.groups[id]; if (q) parts.push(S.textArtSVG({ out: q.out, fill: q.fill, groups: [Object.assign({ id }, q), Object.assign({ id }, q)] }, '')); });
      const all = S.textArtSVG({ out: r.out, fill: r.fill, groups: S.textIds().slice().reverse().filter((id) => r.groups[id]).map((id) => Object.assign({ id }, r.groups[id])) }, '');
      const ids = [...all.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
      res({ n: ids.length, unique: new Set(ids).size === ids.length, groups: ids.filter((x) => x === 'text-art' || /^L\d+$/.test(x)) });
    });
  }));
  check(svgIds.unique && svgIds.groups.length === 2, 'the SVG of the text art has one group per text art layer and unique ids: ' + svgIds.groups.join(','));
  await A(() => window.__sungfluence.setQuality('fast')); await wait(p);

  // three text art layers: laying them all out, and the sharp redraw when zoomed in, never freeze the window
  const id3 = await A(() => window.__sungfluence.addLayer('text'));
  await wait(p);
  const lt = await A(async () => {
    const S = window.__sungfluence, L = [];
    const ob = new PerformanceObserver((l) => l.getEntries().forEach((e) => L.push(Math.round(e.duration))));
    ob.observe({ entryTypes: ['longtask'] });
    const idle = () => new Promise((res) => { const t = setInterval(() => { if (!Object.keys(S.jobs).length) { clearInterval(t); res(); } }, 100); });
    S.jobLog.length = 0;
    S.scheduleAllText(0);
    await new Promise((r) => setTimeout(r, 200)); await idle();
    const ran = S.jobLog.filter((k) => k === 'text' || k.startsWith('text:'));
    S.setZoom(2.5); S.compose();
    await new Promise((r) => setTimeout(r, 600)); await idle();
    const crisp = S.jobLog.includes('crisp'), ids = S.crispIds().length;
    S.setZoom('fit');
    await new Promise((r) => setTimeout(r, 300));
    ob.disconnect();
    return { ran, crisp, ids, top: L.sort((a, b) => b - a).slice(0, 3) };
  });
  console.log('     longest tasks with three text art layers (ms):', lt.top.join(', ') || 'none');
  check(new Set(lt.ran).size === 3, 'each of the three text art layers runs in its own job: ' + [...new Set(lt.ran)].join(' '));
  check(lt.crisp && lt.ids === 3, 'zoomed in, the sharp redraw draws all three text art layers');
  check(!lt.top.length || lt.top[0] < 310, 'three text art layers keep the window alive (longest ' + (lt.top[0] || 0) + ' ms, limit 310)');
  await A((id3) => window.__sungfluence.deleteLayer(id3), id3);
  await wait(p);

  // Picture layers: each keeps its own version, so a change on one never draws the other again
  const pics = await A(() => {
    const S = window.__sungfluence, [w, h] = S.imgSize;
    const a = S.addLayer('photo', { select: false }), b2 = S.addLayer('photo', { select: false });
    S.addObject(S.newObject('rect', { layer: a, x: w * 0.1, y: h * 0.1, w: w * 0.2, h: h * 0.2, fill: '#00ff00' }));
    S.compose();
    const v0 = Object.assign({}, S.picVers);
    const o = S.newObject('rect', { layer: b2, x: w * 0.5, y: h * 0.5, w: w * 0.2, h: h * 0.2, fill: '#0000ff' });
    S.addObject(o); S.compose();
    const v1 = Object.assign({}, S.picVers);
    // a selection on the other Picture layer, made while this one's panel is open, opens that layer
    S.selectLayer(a); S.ui.selObjs = [o.id]; S.buildPanel();
    const follows = S.ui.layer === b2 && S.ui.tab === 'photo';
    S.ui.selObjs = []; S.deleteLayer(a); S.deleteLayer(b2);
    return { aSame: v0[a] === v1[a], bUp: v1[b2] > (v0[b2] || 0), follows };
  });
  check(pics.aSame && pics.bUp, 'a new shape on one Picture layer bumps only that layer\'s version: ' + JSON.stringify(pics));
  check(pics.follows, 'selecting a shape on another Picture layer makes that layer the active one');

  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'all text art layer checks passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
