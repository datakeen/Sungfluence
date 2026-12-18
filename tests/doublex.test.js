// Double exposure: a text art layer reads two pictures, the one its letters are laid out from (Shape from) and the
// one shown in them (Colors from), the main photo or a Picture layer. Reads from shows only once there is a Picture
// layer. Shape from another picture lays the letters out again; Colors from another picture only colors them again.
// Deleting the picture falls back to the photo, the references are saved and opened again, the flat PNG matches the
// screen, the Double exposure preset is one undo step, and the work stays in short steps.
// SPDX-License-Identifier: AGPL-3.0-or-later
const path = require('path');
const fs = require('fs');
const { launch } = require('./browser');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const wait = async (p, ms = 90000) => { const t0 = Date.now(); await p.waitForTimeout(300); while (Date.now() - t0 < ms) { const busy = await p.evaluate(() => Object.keys(window.__sungfluence.jobs).length); if (!busy) break; await p.waitForTimeout(150); } await p.waitForTimeout(300); };
let fails = 0;
const check = (ok, msg, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg + (extra !== undefined ? ' (' + extra + ')' : '')); if (!ok) fails++; };
const b64 = (f) => 'data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64');

(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, reducedMotion: 'reduce' });
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.abort());
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(require('url').pathToFileURL(path.resolve(__dirname, '../src/index.html')).href); await p.waitForTimeout(2000);
  const A = (fn, arg) => p.evaluate(fn, arg);
  await A(() => { const S = window.__sungfluence; S.prefs.reveal = 'none'; S.useSample('cat'); }); await wait(p);
  await A(() => window.__sungfluence.applyTextArt()); await wait(p);
  // the laid out letters of the main text art: where each one stands, and the drawn picture
  const layout = () => A(() => { const o = window.__sungfluence.out; return o.layers.map((l) => l.items.map((it) => Math.round(it.x) + ',' + Math.round(it.y) + (it.s || '')).join(';')).join('|'); });
  const colors = () => A(() => window.__sungfluence.out.layers.map((l) => l.items.map((it) => it.fill).join(',')).join('|'));
  const pixels = () => A(() => { const c = window.__sungfluence.textCanvas; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) | 0; return h; });

  // one picture only: the panel shows nothing new (no Reads from, no Double exposure button); the Text art menu
  // command asks for a second picture
  let ui0 = await A(() => { const S = window.__sungfluence; S.selectLayer('text'); return { reads: !!document.getElementById('reads-from'), btn: !!document.getElementById('doublex-btn'), cmd: S.COMMANDS.get('type.doubleExposure').enabled() }; });
  check(!ui0.reads && !ui0.btn && ui0.cmd, 'with one picture there is no Reads from and no Double exposure button; the menu command is on');
  await A(() => window.__sungfluence.COMMANDS.get('type.doubleExposure').run()); await p.waitForTimeout(300);
  const ask = await A(() => ({ open: !document.getElementById('dlgScrim').hidden, title: document.getElementById('dlgTitle').textContent, pick: [...document.querySelectorAll('#dlg button')].some((b) => /Choose a picture/.test(b.textContent)) }));
  check(ask.open && /second picture/.test(ask.title) && ask.pick, 'without a second picture it offers to place one: ' + ask.title);
  await A(() => { document.getElementById('dlgScrim').hidden = true; });

  // a second picture on a Picture layer
  const B = await A(async (u) => { const S = window.__sungfluence, blob = await (await fetch(u)).blob(); S.selectLayer('photo'); return S.addPictureLayerFromFile(new File([blob], 'coffee.jpg', { type: 'image/jpeg' })); }, b64(path.join(__dirname, '../app/samples/02-coffee.jpg')));
  await wait(p);
  check(/^L\d+$/.test(B || ''), 'a Picture layer holds the second picture: ' + B);
  ui0 = await A(() => { const S = window.__sungfluence; S.selectLayer('text'); const r = document.getElementById('reads-from'); return { reads: !!r, shape: !!document.getElementById('rf-shape'), fill: !!document.getElementById('rf-fill'), opts: r ? [...r.querySelectorAll('#rf-shape option')].map((o) => o.textContent) : [], colorImage: S.doc.text.layers.some((L) => L.color === 'image') }; });
  check(ui0.reads && ui0.shape && ui0.opts.length === 2 && ui0.opts[0] === 'Photo', 'Reads from shows with two pictures, Photo first: ' + ui0.opts.join(', '));
  check(ui0.fill === ui0.colorImage, 'Colors from shows when a style uses photo colors');
  const plain = { layout: await layout(), colors: await colors(), stats: await A(() => window.__sungfluence.out.layers.map((l) => l.items.length).join()) };

  // timing: the reading of the picture and the new layout stay in short steps
  await A(() => { window.__lt = []; window.__ob = new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(Math.round(e.duration)))); window.__ob.observe({ entryTypes: ['longtask'] }); });
  // Shape from the coffee picture lays the letters out from it
  const t0 = Date.now();
  await A((B) => { const S = window.__sungfluence; S.jobLog.length = 0; S.setTextReads('text', 'shape', B); }, B);
  await wait(p);
  const firstMs = Date.now() - t0;
  const lt = await A(() => { window.__ob.disconnect(); return window.__lt.sort((a, b) => b - a); });
  const sh = await A((B) => { const S = window.__sungfluence; return { reads: S.shapeIdOf(S.doc.text), jobs: S.jobLog.slice(), src: !!S.layerSrc(B), same: S.layerSrc(B) && S.layerSrc(B).w === S.src.w && S.layerSrc(B).h === S.src.h }; }, B);
  check(sh.reads === B && sh.jobs.includes('src:' + B) && sh.src && sh.same, 'Shape from reads the Picture layer in a job of its own, at the size of the photo copy: ' + sh.jobs.join(','));
  check((await layout()) !== plain.layout, 'the letters are laid out from the other picture');
  check(!lt.length || lt[0] < 310, 'no step over the 310 ms limit while the picture is read and laid out', lt.slice(0, 3).join(',') || 'none over 50 ms');
  check(!lt.length || lt.filter((v) => v >= 220).length <= 1, 'at most one step over 220 ms (the first layout of the new shape)', lt.slice(0, 3).join(','));
  console.log('     first layout from the other picture took ' + firstMs + ' ms in all');
  // the shape back on the photo gives the same letters as before
  await A(() => window.__sungfluence.setTextReads('text', 'shape', 'photo')); await wait(p);
  check((await layout()) === plain.layout, 'Shape from Photo again gives the first layout back');

  // Colors from the coffee picture: new colors, the same layout, no new layout
  const out0 = await A(() => { window.__out0 = window.__sungfluence.out; const C = window.Sungfluence; window.__renders = 0; if (!window.__rg) { window.__rg = C.renderGen; C.renderGen = function (...a) { const S = window.__sungfluence; if (a[0] && a[0].w === S.src.w && a[0].h === S.src.h) window.__renders++; return window.__rg.apply(this, a); }; } return true; });
  const px0 = await pixels();
  await A(() => { const S = window.__sungfluence; S.curLayer().color = 'image'; }); // photo colors on, so the colors read the picture
  await A((B) => window.__sungfluence.setTextReads('text', 'fill', B), B); await wait(p);
  const fl = await A(() => ({ renders: window.__renders, same: window.__sungfluence.out === window.__out0, fill: window.__sungfluence.fillIdOf(window.__sungfluence.doc.text) }));
  check(out0 && fl.fill !== 'photo' && fl.renders === 0 && fl.same, 'Colors from draws the letters again without laying them out (' + fl.renders + ' layouts)');
  check((await layout()) === plain.layout && (await colors()) !== plain.colors, 'the letters stand where they stood and take new colors');
  check((await pixels()) !== px0, 'the drawn letters change');
  await A(() => window.__sungfluence.setTextReads('text', 'fill', 'photo')); await wait(p);
  check((await colors()) === plain.colors && (await A(() => window.__renders)) === 0, 'Colors from Photo again brings the first colors back, still without a new layout');
  await A(() => { window.Sungfluence.renderGen = window.__rg; delete window.__rg; });

  // letter fill shows the Picture layer
  const fillPic = await A((B) => { const S = window.__sungfluence; S.setTextReads('text', 'fill', B); const a = S.fillBase(S.doc.text); S.setTextReads('text', 'fill', 'photo'); const c = S.fillBase(S.doc.text); return { a: !!a, differ: a !== c, w: a && a.width, kw: S.photoCanvas && S.photoCanvas.width }; }, B);
  check(fillPic.a && fillPic.differ, 'the letter fill is the Picture layer when Colors from reads it');
  await wait(p);

  // the lock is only for text art that reads the photo
  await A((B) => window.__sungfluence.setTextReads('text', 'shape', B), B); await wait(p);
  const lk = await A(() => { const S = window.__sungfluence; S.lockText(true); const locked = S.doc.text.locked; S.selectLayer('text'); S.ui.open['blend-text'] = true; S.buildPanel(); const i = document.querySelector('#c-ly-locked'); return { locked, disabled: i ? i.disabled : null, cmd: S.COMMANDS.get('layer.lock').enabled() }; });
  check(!lk.locked && lk.disabled === true && !lk.cmd, 'text art that reads a Picture layer cannot be locked, and the lock is greyed out');

  // save and open again keeps the references
  const saved = await A(() => JSON.stringify(window.__sungfluence.projectData()));
  await A(async (s) => { await window.__sungfluence.openProject(JSON.parse(s)); }, saved); await wait(p);
  const re = await A((B) => { const S = window.__sungfluence; return { shape: S.shapeIdOf(S.doc.text), raw: S.doc.text.shapeFrom, kind: S.kindOf(B) }; }, B);
  check(re.shape === B && re.raw === B && re.kind === 'photo', 'a saved project opens with Shape from on the Picture layer');
  // a file that names a layer that is not there reads the photo
  const broken = JSON.parse(saved); broken.text.shapeFrom = 'L99'; broken.text.fillFrom = 'L98';
  await A(async (s) => { await window.__sungfluence.openProject(JSON.parse(s)); }, JSON.stringify(broken)); await wait(p);
  const br = await A(() => { const S = window.__sungfluence; return { shape: S.shapeIdOf(S.doc.text), fill: S.fillIdOf(S.doc.text), raw: 'shapeFrom' in S.doc.text || 'fillFrom' in S.doc.text, drawn: !!S.textCanvas }; });
  check(br.shape === 'photo' && br.fill === 'photo' && !br.raw && br.drawn, 'references to a missing layer fall back to the photo when a file opens');
  await A(async (s) => { await window.__sungfluence.openProject(JSON.parse(s)); }, saved); await wait(p);

  // deleting the picture falls back to the photo; undo brings both back
  await A((B) => { const S = window.__sungfluence; S.setTextReads('text', 'fill', B); }, B); await wait(p);
  await A((B) => { const S = window.__sungfluence; S.deleteLayer(B); }, B); await wait(p);
  const del = await A((B) => { const S = window.__sungfluence; return { has: S.hasLayer(B), shape: S.shapeIdOf(S.doc.text), fill: S.fillIdOf(S.doc.text), raw: 'shapeFrom' in S.doc.text || 'fillFrom' in S.doc.text }; }, B);
  check(!del.has && del.shape === 'photo' && del.fill === 'photo' && !del.raw, 'deleting the Picture layer sends Shape from and Colors from back to the photo');
  check((await layout()) === plain.layout, 'the letters are laid out from the photo again');
  await A(() => window.__sungfluence.undo()); await wait(p);
  const un = await A((B) => { const S = window.__sungfluence; return { has: S.hasLayer(B), shape: S.shapeIdOf(S.doc.text), fill: S.fillIdOf(S.doc.text) }; }, B);
  check(un.has && un.shape === B && un.fill === B, 'Undo brings the Picture layer back with both references');
  await A(() => { const S = window.__sungfluence; S.setTextReads('text', 'shape', 'photo'); S.setTextReads('text', 'fill', 'photo'); }); await wait(p);

  // the Double exposure preset: one undo step
  const h0 = await A(() => { const S = window.__sungfluence; S.commitHistory(); return { n: S.hist.length, doc: S.docOf() }; });
  const dx = await A(() => window.__sungfluence.doubleExposure()); await wait(p);
  const st = await A((B) => { const S = window.__sungfluence, T = S.doc.text, L = T.layers[0], P = S.layerOf(B); return { n: S.hist.length, shape: S.shapeIdOf(T), fill: S.fillIdOf(T), mode: L.mode, letterFill: L.letterFill, blend: P.blend, op: P.opacity, mask: !!S.maskOf(B) && S.maskOf(B).on, above: S.doc.order.indexOf(B) === S.doc.order.indexOf('photo') - 1, textTop: S.doc.order.indexOf('text') < S.doc.order.indexOf(B), photo: S.doc.photo.visible, drawn: !!S.textCanvas }; }, B);
  check(dx === true && st.shape === 'photo' && st.fill === B, 'Double exposure: the cat shapes the letters and the coffee shows in them');
  check(st.mode === 'cloud' && st.letterFill === 'photo', 'it gives a Word cloud whose letters show the picture');
  check(st.blend === 'screen' && Math.abs(st.op - 0.6) < 0.05 && st.mask && st.above && st.textTop && st.photo, 'the coffee sits just above the photo in Screen at 60% with a mask, under the letters');
  check(st.n === h0.n + 1, 'the preset is one undo step (' + (st.n - h0.n) + ')');
  // the mask fades: it shows in the middle and less at the corner
  const mk = await A((B) => { const S = window.__sungfluence, c = S.lmCanvas.get(B), x = c.getContext('2d'); return [x.getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3], x.getImageData(1, 1, 1, 1).data[3]]; }, B);
  check(mk[0] > 200 && mk[1] < mk[0] - 100, 'the mask is a soft radial gradient: ' + mk.join(' / '));
  // the look, saved for a person to judge
  const shot = async (name) => { const g = await A(() => { const S = window.__sungfluence; S.setZoom('fit'); S.compose(); return S.canvas.toDataURL('image/png'); }); fs.writeFileSync(path.join(OUT, name), Buffer.from(g.split(',')[1], 'base64')); };
  await shot('doublex-cat-coffee.png');

  // one undo takes the whole preset away, redo brings it back
  await A(() => window.__sungfluence.undo()); await wait(p);
  const u1 = await A((B) => { const S = window.__sungfluence, P = S.layerOf(B); return { doc: S.docOf(), fill: S.fillIdOf(S.doc.text), blend: P.blend, mask: !!S.maskOf(B) }; }, B);
  check(u1.doc === h0.doc && u1.fill === 'photo' && u1.blend !== 'screen' && !u1.mask, 'one Undo takes the whole preset away');
  await A(() => window.__sungfluence.redo()); await wait(p);
  const r1 = await A((B) => { const S = window.__sungfluence; return { fill: S.fillIdOf(S.doc.text), blend: S.layerOf(B).blend, mask: !!S.maskOf(B) }; }, B);
  check(r1.fill === B && r1.blend === 'screen' && r1.mask, 'Redo brings it back');

  // the flat PNG of the visible layers matches the screen
  // in styles that lay out the same at any size: Text portrait, whose letters show the picture, and ASCII in
  // photo colors, which take the colors of the picture
  await A(() => window.__sungfluence.setQuality('full')); await wait(p);
  for (const [mode, over] of [['rows', { letterFill: 'photo' }], ['grid', { color: 'image', letterFill: 'ink' }]]) {
  await A(([mode, over]) => { const S = window.__sungfluence; S.selectLayer('text'); S.setLayerStyle(mode); Object.assign(S.curLayer(), over); S.scheduleText(0, 'text'); }, [mode, over]); await wait(p);
  const flat = await A(() => new Promise((res) => {
    const S = window.__sungfluence;
    const small = (c) => { let cur = c; while (cur.width > 192) { const t = document.createElement('canvas'); t.width = cur.width >> 1; t.height = cur.height >> 1; const x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, t.width, t.height); cur = t; } const t = document.createElement('canvas'); t.width = 96; t.height = 96; const x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, 96, 96); return x.getImageData(0, 0, 96, 96).data; };
    const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) if ((i & 3) !== 3) s += Math.abs(a[i] - b[i]); return s / (a.length * 0.75); };
    S.compose(); const screen = small(S.canvas);
    const flatOf = (cb) => S.runJob('export', S.fullLayersGen(null), (r) => { const c = document.createElement('canvas'); c.width = r.g.TW; c.height = r.g.TH; S.composeTo(c.getContext('2d'), r.g, r.S, { mixFade: S.ui.view === 'mix', ground: S.doc.out.transparent ? null : 'paper' }); cb(small(c), c); });
    flatOf((withIt, c) => {
      window.__flat = c.toDataURL('image/png'); window.__screen = S.canvas.toDataURL('image/png');
      // the same art with the letters showing the photo: a flat PNG that missed the picture would look like this
      const T = S.doc.text, f0 = T.fillFrom; delete T.fillFrom;
      flatOf((other) => { T.fillFrom = f0; S.compose(); res({ same: diff(withIt, screen), off: diff(other, screen) }); });
    });
  }));
  for (const [k, n] of [['__flat', 'doublex-flat-' + mode + '.png'], ['__screen', 'doublex-screen-' + mode + '.png']]) fs.writeFileSync(path.join(OUT, n), Buffer.from((await A((k) => window[k], k)).split(',')[1], 'base64'));
  check(flat.same < 3 && flat.same * 2 < flat.off, mode + ': the flat PNG matches the screen (difference ' + flat.same.toFixed(2) + ', ' + flat.off.toFixed(2) + ' with the letters reading the photo)');
  }
  await A(() => window.__sungfluence.setQuality('fast')); await wait(p);

  // the other way round: the coffee as the photo and the cat as the picture. The cat still shapes the letters.
  await A(() => { const S = window.__sungfluence; S.useSample('coffee'); }); await wait(p);
  await A(() => window.__sungfluence.applyTextArt()); await wait(p);
  const B2 = await A(async (u) => { const S = window.__sungfluence, blob = await (await fetch(u)).blob(); S.selectLayer('photo'); return S.addPictureLayerFromFile(new File([blob], 'cat.jpg', { type: 'image/jpeg' })); }, b64(path.join(__dirname, '../app/samples/01-cat.jpg')));
  await wait(p);
  await A(() => window.__sungfluence.doubleExposure()); await wait(p);
  const sw = await A((B) => { const S = window.__sungfluence, T = S.doc.text; return { shape: S.shapeIdOf(T), fill: S.fillIdOf(T), over: S.layerOf('photo').blend, overAbove: S.doc.order.indexOf('photo') === S.doc.order.indexOf(B) - 1, textTop: S.doc.order.indexOf('text') < S.doc.order.indexOf('photo'), words: String(T.layers[0].words).split('\n').slice(0, 2).join(' ') }; }, B2);
  check(sw.shape === B2 && sw.fill === 'photo', 'with the cat on a Picture layer, the cat (the clearer subject) shapes the letters and the photo shows in them');
  check(sw.over === 'screen' && sw.overAbove && sw.textTop, 'the photo then goes in Screen just above the cat, under the letters');
  check(sw.words === 'espresso crema', 'the coffee sample keeps the words of its own Coffee set, as Apply text art gives them', sw.words);
  await shot('doublex-coffee-cat.png');

  // a portrait test image with the coffee
  await A(async (u) => { const S = window.__sungfluence; await S.loadImageURL(u, 'portrait.jpg'); S.freshImage(); }, b64(path.join(__dirname, 'images/portrait.jpg'))); await wait(p);
  await A(() => window.__sungfluence.applyTextArt()); await wait(p);
  await A(async (u) => { const S = window.__sungfluence, blob = await (await fetch(u)).blob(); S.selectLayer('photo'); return S.addPictureLayerFromFile(new File([blob], 'coffee.jpg', { type: 'image/jpeg' })); }, b64(path.join(__dirname, '../app/samples/02-coffee.jpg')));
  await wait(p);
  await A(() => window.__sungfluence.doubleExposure()); await wait(p);
  check(await A(() => window.__sungfluence.shapeIdOf(window.__sungfluence.doc.text) === 'photo'), 'on a portrait the face shapes the letters');
  await shot('doublex-portrait-coffee.png');

  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails ? fails + ' check(s) failed' : 'All double exposure checks passed');
  process.exit(fails ? 1 : 0);
})();
