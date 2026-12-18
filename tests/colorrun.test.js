// Colors by place on the page: a palette or Duotone running left to right, top to bottom or from the middle out.
// Across the tones, the Shadows ink and the last color of a set go to the dark parts on light, dark and transparent paper.
// On dark paper, Ink then Duotone keeps two colors the right way round and Ink again gives the ink back, also with a
// new paper in between. A chosen second ink survives save and reopen and a new style, and an older file on dark
// paper keeps its look.
// SPDX-License-Identifier: AGPL-3.0-or-later
const { launch } = require('./browser');
const path = require('path');
require('fs').mkdirSync(__dirname + '/out', { recursive: true });
const wait = async (p, ms = 90000) => { const t0 = Date.now(); await p.waitForTimeout(250); while (Date.now() - t0 < ms) { const busy = await p.evaluate(() => Object.keys(window.__sungfluence.jobs).length); if (!busy) break; await p.waitForTimeout(80); } await p.waitForTimeout(200); };
let fails = 0;
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) fails++; };
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 }, colorScheme: 'light' });
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.abort());
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(require('url').pathToFileURL(path.resolve(__dirname, '../src/index.html')).href); await p.waitForTimeout(2200);
  const A = (fn, arg) => p.evaluate(fn, arg);
  await A(() => { window.__sungfluence.prefs.reveal = 'none'; });
  const use = async (sample, mode, over) => {
    if (sample) { await A((s) => window.__sungfluence.useSample(s), sample); await p.waitForTimeout(1300); await wait(p); }
    await A(([m, o]) => { const S = window.__sungfluence; if (!S.doc.text.applied) S.applyTextArt(); if (m) S.usePluginStyle(m); Object.assign(S.curLayer(), o);
      // white paper, so the pale colors of a palette are the ones that would not show
      S.doc.out.paper = '#ffffff'; S.ui.tab = 'text'; S.buildPanel(); S.scheduleText(0); }, [mode, over]);
    await wait(p);
  };
  // colors of the letters by place: mean color per band, and how far colors in one narrow band stray
  const bands = (axis) => A((axis) => {
    const S = window.__sungfluence, W = S.out.W, H = S.out.H;
    const t = S.out.layers[0].items.filter((i) => i.t === 'text' && /^#[0-9a-f]{6}$/i.test(i.fill || ''));
    const rgb = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
    const pos = (i) => axis === 'x' ? i.x / W : axis === 'y' ? i.y / H : Math.hypot(i.x / W - 0.5, i.y / H - 0.5) / Math.SQRT1_2;
    const B = [[], [], [], [], []];
    let stray = 0;
    const thin = t.filter((i) => Math.abs(pos(i) - 0.5) < 0.004);
    if (thin.length > 1) { const c0 = rgb(thin[0].fill); thin.forEach((i) => { const c = rgb(i.fill); stray = Math.max(stray, ...c.map((v, k) => Math.abs(v - c0[k]))); }); }
    t.forEach((i) => B[Math.min(4, Math.max(0, Math.floor(pos(i) * 5)))].push(rgb(i.fill)));
    const mean = B.map((l) => l.length ? [0, 1, 2].map((k) => Math.round(l.reduce((s, c) => s + c[k], 0) / l.length)) : null);
    return { n: t.length, mean, stray, thin: thin.length, colors: new Set(t.map((i) => i.fill)).size, minContrast: Math.min(...t.map((i) => window.Sungfluence.contrastRatio(i.fill, S.out.paper))), paper: S.out.paper };
  }, axis);
  const dist = (a, b) => Math.max(...a.map((v, k) => Math.abs(v - b[k])));

  await use('face', 'rows', { color: 'palette', palette: 'Ink and gold', paletteColors: null, paletteFlip: false, colorRun: 'tone', colorFit: 'off', size: 18 });
  const tone = await bands('x');
  await use(null, null, { colorRun: 'x' });
  const lr = await bands('x');
  check(lr.thin > 3 && lr.stray < 12, 'Left to right: letters in the same narrow column share one color (they stray by ' + lr.stray + ', ' + lr.thin + ' letters)');
  check(tone.stray > 40, 'across the tones they did not (' + tone.stray + ')');
  check(dist(lr.mean[0], lr.mean[4]) > 60, 'the left and the right of the page get different colors: rgb(' + lr.mean[0] + ') to rgb(' + lr.mean[4] + ')');
  check(lr.paper === '#ffffff' && lr.minContrast >= 1.5, 'the pale first color of Ink and gold is left out on white paper, so every letter shows (lowest contrast ' + lr.minContrast.toFixed(2) + ' on ' + lr.paper + ')');
  check(Math.abs(lr.n - tone.n) <= tone.n * 0.002, 'the layout of the letters does not change, only their colors (' + tone.n + ' and ' + lr.n + ' letters)');
  await p.locator('#art').screenshot({ path: __dirname + '/out/cr0-face-x.png' });

  await use(null, null, { colorRun: 'y' });
  const tb = await bands('y');
  check(tb.stray < 12 && dist(tb.mean[0], tb.mean[4]) > 60, 'Top to bottom: one color per row band, top and bottom differ (rgb(' + tb.mean[0] + ') to rgb(' + tb.mean[4] + '))');
  await use(null, null, { colorRun: 'radial', palette: 'Sunset' });
  const rd = await bands('radial');
  check(rd.mean[0] && rd.mean[3] && dist(rd.mean[0], rd.mean[3]) > 50, 'From the middle out: the middle and the edges differ (rgb(' + rd.mean[0] + ') to rgb(' + rd.mean[3] + '))');
  await p.locator('#art').screenshot({ path: __dirname + '/out/cr1-face-radial.png' });

  // the panel: one list under the palette, and the note says where the colors go
  const ui = await A(() => {
    const S = window.__sungfluence; S.ui.tab = 'text'; S.ui.open.color = true; S.buildPanel();
    const sel = document.getElementById('c-cr-colorRun');
    const note = [...document.querySelectorAll('#panel .note')].map((n) => n.textContent).find((t) => /first color/i.test(t)) || '';
    return { sel: !!sel && sel.value, opts: sel ? [...sel.options].map((o) => o.textContent) : [], note };
  });
  check(ui.sel === 'radial' && ui.opts.join('|') === 'Across the tones|Left to right|Top to bottom|From the middle out', 'the palette offers Colors run: ' + ui.opts.join(', '));
  check(/middle.*edges/.test(ui.note), 'and its note says where the first and last colors go: "' + ui.note + '"');

  // Duotone: the first color where the run starts, the second where it ends, and the pickers say so
  await use('cat', 'rows', { color: 'duotone', inkColor: '#1d3557', inkColor2: '#e63946', colorRun: 'x', colorFit: 'off', size: 16 });
  const duo = await bands('x');
  const lab = await A(() => { const S = window.__sungfluence; S.ui.tab = 'text'; S.buildPanel(); return [...document.querySelectorAll('#panel .ink-pick .lab, #panel .ink-pick span')].map((n) => n.textContent.trim()).filter((t) => /^(Left|Right|Shadows|Highlights)$/.test(t)); });
  check(dist(duo.mean[0], [0x1d, 0x35, 0x57]) < 50 && dist(duo.mean[4], [0xe6, 0x39, 0x46]) < 50, 'Duotone left to right runs from the first color to the second (rgb(' + duo.mean[0] + ') to rgb(' + duo.mean[4] + '))');
  check(lab.includes('Left') && lab.includes('Right') && !lab.includes('Shadows'), 'its two colors are called Left and Right: ' + lab.join(', '));
  await p.locator('#art').screenshot({ path: __dirname + '/out/cr2-cat-duo-x.png' });

  // Across the tones, on any paper: the Shadows ink and the last color of a set go to the dark parts of the photo,
  // the Highlights ink and the first color to the bright parts. On dark paper they used to swap, a face in negative.
  const rgbOf = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
  const gap = (c, h) => Math.hypot(...c.map((v, k) => v - rgbOf(h)[k]));
  // the mean letter color over the darkest and over the brightest fifth of the photo, and the inks the panel shows
  const measure = () => A(() => {
    const S = window.__sungfluence, W = S.out.W, H = S.out.H, src = S.src;
    const t = S.out.layers[0].items.filter((i) => i.t === 'text' && /^#[0-9a-f]{6}$/i.test(i.fill || ''));
    const lum = t.map((i) => src.lum[Math.min(src.h - 1, Math.max(0, Math.floor(i.y / H * src.h))) * src.w + Math.min(src.w - 1, Math.max(0, Math.floor(i.x / W * src.w)))]);
    const ord = t.map((q, k) => k).sort((a, b) => lum[a] - lum[b]), n5 = Math.floor(ord.length / 5);
    const mean = (ks) => [1, 3, 5].map((q) => Math.round(ks.reduce((s, k) => s + parseInt(t[k].fill.slice(q, q + 2), 16), 0) / ks.length));
    return { n: t.length, dark: mean(ord.slice(0, n5)), bright: mean(ord.slice(-n5)), ink1: (document.getElementById('c-inkColor') || {}).value, ink2: (document.getElementById('c-inkColor2') || {}).value };
  });
  // the same on this paper
  const tonesOn = async (paper, transparent) => {
    await A(([pp, tr]) => { const S = window.__sungfluence; S.doc.out.paper = pp; S.doc.out.transparent = tr; S.ui.tab = 'text'; S.buildPanel(); S.scheduleText(0); }, [paper, transparent]);
    await wait(p);
    return measure();
  };
  const spread = (e) => Math.round(Math.hypot(...e.dark.map((v, k) => v - e.bright[k])));
  const goesTo = (e, darkHex, brightHex) => gap(e.dark, darkHex) < gap(e.dark, brightHex) && gap(e.bright, brightHex) < gap(e.bright, darkHex);
  await use('face', 'rows', { color: 'duotone', inkColor: '#4a2c1a', inkColor2: '#ffe7b8', colorRun: 'tone', colorFit: 'off', size: 16 });
  for (const [paper, tr] of [['#ffffff', false], ['#1b130e', false], ['#1b130e', true], ['#ffffff', true]]) {
    const e = await tonesOn(paper, tr);
    check(e.n > 500 && goesTo(e, '#4a2c1a', '#ffe7b8'), 'Duotone on ' + (tr ? 'transparent ' : '') + 'paper ' + paper + ': the Shadows ink on the dark parts (rgb(' + e.dark + ')), the Highlights ink on the bright parts (rgb(' + e.bright + '))');
    if (paper === '#1b130e' && !tr) await p.locator('#art').screenshot({ path: __dirname + '/out/cr5-face-duo-dark.png' });
  }
  // inks not chosen follow the paper: on dark paper a deep orange for Shadows and a warm white for Highlights, so
  // the picture stays the right way round, and the panel shows the inks the letters really get
  await A(() => Object.assign(window.__sungfluence.curLayer(), { inkColor: null, inkColor2: null }));
  const dd = await tonesOn('#1b130e', false);
  check(goesTo(dd, '#d9732e', '#f2efe6') && dd.ink1 === '#d9732e' && dd.ink2 === '#f2efe6', 'Duotone inks not chosen, on dark paper: Shadows ' + dd.ink1 + ' on the dark parts, Highlights ' + dd.ink2 + ' on the bright parts');
  const dl = await tonesOn('#ffffff', false);
  check(goesTo(dl, '#111111', '#d9732e') && dl.ink1 === '#111111' && dl.ink2 === '#d9732e', 'and on white paper: Shadows ' + dl.ink1 + ', Highlights ' + dl.ink2 + ', as before');
  // a light Shadows ink chosen on dark paper: Highlights takes the orange, so the picture keeps two colors
  await A(() => Object.assign(window.__sungfluence.curLayer(), { inkColor: '#f2efe6', inkColor2: null }));
  const lc = await tonesOn('#1b130e', false);
  check(lc.ink1 === '#f2efe6' && lc.ink2 === '#d9732e' && spread(lc) > 40, 'a cream Shadows ink on dark paper gets an orange Highlights ink, not a second cream (' + lc.ink2 + ', the two ends ' + spread(lc) + ' apart)');
  // a set of colors runs from the first color on the lightest parts to the last on the darkest, on dark paper too
  await A(() => Object.assign(window.__sungfluence.curLayer(), { color: 'palette', palette: 'Mono warm', paletteColors: null, paletteFlip: false, colorFit: 'off' }));
  const pd = await tonesOn('#1b130e', false);
  check(goesTo(pd, '#241f1a', '#faf6f0'), 'Palette on dark paper: the last color on the dark parts (rgb(' + pd.dark + ')), the first on the bright parts (rgb(' + pd.bright + '))');
  await tonesOn('#ffffff', false);

  // Ink, then Duotone, on dark paper, with clicks: the Relief look gives a cream ink on warm black. The ink the layer
  // had becomes the Highlights ink and Shadows takes the orange, so the face has two colors the right way round. It
  // used to become Shadows, next to a Highlights ink of the same cream: one color. Back in Ink, it is the ink again.
  await A(() => { const S = window.__sungfluence; S.applyRecipe(S.RECIPES.find((q) => q.name === 'Relief')); S.ui.tab = 'text'; S.buildPanel(); });
  await wait(p);
  const duoBtn = () => p.locator('#panel button', { hasText: /^Duotone$/ }).first();
  await duoBtn().click(); await wait(p);
  const rv = await measure();
  check(rv.ink1 === '#d9732e' && rv.ink2 === '#f2efe6' && goesTo(rv, '#d9732e', '#f2efe6') && spread(rv) > 60, 'the Relief look, then Duotone: Shadows ' + rv.ink1 + ' on the dark parts (rgb(' + rv.dark + ')), Highlights ' + rv.ink2 + ' on the bright parts (rgb(' + rv.bright + '))');
  await p.locator('#art').screenshot({ path: __dirname + '/out/cr6-relief-duo.png' });
  await p.locator('#panel button', { hasText: /^Ink$/ }).first().click(); await wait(p);
  const back = await A(() => [window.__sungfluence.curLayer().inkColor, (document.getElementById('c-inkColor') || {}).value]);
  check(back[0] === '#f2efe6' && back[1] === '#f2efe6', 'and back to Ink, the ink is the cream again (' + back.join(', ') + ')');
  // the White ink on warm black, then Duotone: white highlights and orange shadows, not a washed out face
  await p.locator('#panel button[aria-label="Ink #ffffff"]').first().click(); await wait(p);
  await duoBtn().click(); await wait(p);
  const wv = await measure();
  check(wv.ink1 === '#d9732e' && wv.ink2 === '#ffffff' && goesTo(wv, '#d9732e', '#ffffff') && spread(wv) > 60, 'the White ink on warm black, then Duotone: Shadows ' + wv.ink1 + ', Highlights ' + wv.ink2 + ', the two ends ' + spread(wv) + ' apart');
  // a new style starts in its own Color, and the ink Duotone moved to Highlights is its ink again
  const sw = await A(() => { const S = window.__sungfluence; S.setLayerStyle('flow'); const L = S.curLayer(); const r = [L.mode, L.color, L.inkColor]; S.setLayerStyle('relief'); return r; });
  await wait(p);
  check(sw[0] === 'flow' && sw[1] !== 'duotone' && sw[2] === '#ffffff', 'and a new style from there writes in the White ink (' + sw.join(', ') + ')');
  // Rust and Navy are darker than the orange: Shadows takes near black, so the shadows stay darker than the
  // highlights, and back in Ink each ink is as it was
  const lumOf = (c) => c.reduce((s, v, k) => s + [0.2126, 0.7152, 0.0722][k] * Math.pow(v / 255, 2.2), 0);
  for (const ink of ['#c8553d', '#14213d']) {
    await p.locator('#panel button', { hasText: /^Ink$/ }).first().click(); await wait(p);
    await p.locator('#panel button[aria-label="Ink ' + ink + '"]').first().click(); await wait(p);
    await duoBtn().click(); await wait(p);
    const e = await measure();
    await p.locator('#panel button', { hasText: /^Ink$/ }).first().click(); await wait(p);
    const again = await A(() => window.__sungfluence.curLayer().inkColor);
    check(e.ink1 === '#111111' && e.ink2 === ink && lumOf(e.dark) <= lumOf(e.bright) * 1.02 && spread(e) > 15 && again === ink, 'the ink ' + ink + ' on warm black, then Duotone: Shadows ' + e.ink1 + ' (rgb(' + e.dark + ')), Highlights ' + e.ink2 + ' (rgb(' + e.bright + ')); back in Ink: ' + again);
  }
  // Gold is close to the orange, and Fit brings the two closer: Shadows takes near black, so the face has two colors
  await p.locator('#panel button[aria-label="Ink #e8a33d"]').first().click(); await wait(p);
  await duoBtn().click(); await wait(p);
  const gv = await measure();
  check(gv.ink1 === '#111111' && gv.ink2 === '#e8a33d' && lumOf(gv.dark) < lumOf(gv.bright) && spread(gv) > 40, 'the Gold ink on warm black, then Duotone: Shadows ' + gv.ink1 + ' (rgb(' + gv.dark + ')), Highlights ' + gv.ink2 + ' (rgb(' + gv.bright + ')), the two ends ' + spread(gv) + ' apart');
  // A new paper between going into Duotone and coming out of it. The ink still comes back as it was, and Duotone
  // puts both inks back where they were. The Relief look on warm black, Duotone, White paper, Ink, Warm black paper,
  // Duotone: it used to end with the cream as Shadows, a face in negative.
  const inkBtn = () => p.locator('#panel button', { hasText: /^Ink$/ }).first();
  const paperBtn = (name) => p.locator('#panel button[aria-label="' + name + ' paper"]').first();
  await A(() => { const S = window.__sungfluence; S.applyRecipe(S.RECIPES.find((q) => q.name === 'Relief')); S.ui.tab = 'text'; S.buildPanel(); });
  await wait(p);
  await duoBtn().click(); await wait(p);
  await paperBtn('White').click(); await wait(p);
  await inkBtn().click(); await wait(p);
  const pa1 = await A(() => window.__sungfluence.curLayer().inkColor);
  await paperBtn('Warm black').click(); await wait(p);
  await duoBtn().click(); await wait(p);
  const pa2 = await measure();
  check(pa1 === '#f2efe6' && pa2.ink1 === '#d9732e' && pa2.ink2 === '#f2efe6' && goesTo(pa2, '#d9732e', '#f2efe6') && lumOf(pa2.dark) < lumOf(pa2.bright), 'the Relief look, Duotone, White paper, Ink (' + pa1 + '), Warm black paper, Duotone: Shadows ' + pa2.ink1 + ' (rgb(' + pa2.dark + ')), Highlights ' + pa2.ink2 + ' (rgb(' + pa2.bright + '))');
  await p.locator('#art').screenshot({ path: __dirname + '/out/cr7-relief-trip.png' });
  // White paper, the Navy ink, Duotone, Warm black paper, Ink, White paper, Duotone: Ink keeps the navy, and Duotone
  // gives navy shadows and orange highlights again. It used to give a cream ink, then near black and navy.
  await A(() => { const S = window.__sungfluence; S.usePluginStyle('rows'); const L = S.curLayer(); Object.assign(L, { color: 'ink', inkColor: null, inkColor2: null, colorRun: 'tone', size: 16 }); delete L.inkInHighlights; S.buildPanel(); S.scheduleText(0); });
  await paperBtn('White').click(); await wait(p);
  await p.locator('#panel button[aria-label="Ink #14213d"]').first().click(); await wait(p);
  await duoBtn().click(); await wait(p);
  await paperBtn('Warm black').click(); await wait(p);
  await inkBtn().click(); await wait(p);
  const pb1 = await A(() => window.__sungfluence.curLayer().inkColor);
  await paperBtn('White').click(); await wait(p);
  await duoBtn().click(); await wait(p);
  const pb2 = await measure();
  check(pb1 === '#14213d' && pb2.ink1 === '#14213d' && pb2.ink2 === '#d9732e' && goesTo(pb2, '#14213d', '#d9732e') && spread(pb2) > 60, 'White paper, the Navy ink, Duotone, Warm black paper, Ink (' + pb1 + '), White paper, Duotone: Shadows ' + pb2.ink1 + ', Highlights ' + pb2.ink2 + ', the two ends ' + spread(pb2) + ' apart');
  // two inks chosen on dark paper come back where they were on white paper too
  await paperBtn('Warm black').click(); await wait(p);
  await inkBtn().click(); await wait(p);
  await p.locator('#panel button[aria-label="Ink #f2efe6"]').first().click(); await wait(p);
  await duoBtn().click(); await wait(p);
  await p.locator('#panel button[aria-label="Shadows #14213d"]').first().click(); await wait(p);
  await inkBtn().click(); await wait(p);
  const pc1 = await A(() => window.__sungfluence.curLayer().inkColor);
  await paperBtn('White').click(); await wait(p);
  await duoBtn().click(); await wait(p);
  const pc2 = await measure();
  check(pc1 === '#f2efe6' && pc2.ink1 === '#14213d' && pc2.ink2 === '#f2efe6' && lumOf(pc2.dark) < lumOf(pc2.bright), 'on warm black, the Cream ink, Duotone, Shadows navy, Ink (' + pc1 + '), White paper, Duotone: Shadows ' + pc2.ink1 + ', Highlights ' + pc2.ink2);
  await paperBtn('Warm black').click(); await wait(p);

  // A Highlights ink chosen as #d9732e stays through save and reopen, and through a new style. Only older files,
  // where every style carried #d9732e as the default second ink, read it as not chosen. On dark paper an older file
  // keeps its look: its first ink was drawn on the bright parts, so it comes in as Highlights, and a set of colors
  // keeps its old order.
  const kept = [];
  for (const older of [false, true]) {
    const data = await A((o) => {
      const S = window.__sungfluence;
      Object.assign(S.curLayer(), { color: 'duotone', colorRun: 'tone', inkColor: '#4a90ff', inkColor2: '#d9732e' });
      const d = JSON.parse(JSON.stringify(S.projectData()));
      if (o) delete d.inks;
      return d;
    }, older);
    await A(async (d) => { await window.__sungfluence.openProject(d); }, data);
    await wait(p);
    kept.push(Object.assign(await measure(), await A(() => { const L = window.__sungfluence.curLayer(); return { a: L.inkColor, b: L.inkColor2 }; })));
  }
  check(kept[0].a === '#4a90ff' && kept[0].b === '#d9732e', 'a Highlights ink of #d9732e stays after save and reopen (' + kept[0].a + ', ' + kept[0].b + ')');
  check(kept[1].a === null && kept[1].b === '#4a90ff' && goesTo(kept[1], '#d9732e', '#4a90ff'), 'an older file on dark paper keeps its look: its blue first ink on the bright parts (rgb(' + kept[1].bright + ')) is the Highlights ink now, and its old default second ink follows the paper (' + kept[1].a + ', ' + kept[1].b + ')');
  const flips = [];
  for (const older of [false, true]) {
    const data = await A((o) => {
      const S = window.__sungfluence;
      Object.assign(S.curLayer(), { color: 'palette', colorRun: 'tone', palette: 'Mono warm', paletteColors: null, paletteFlip: false });
      const d = JSON.parse(JSON.stringify(S.projectData()));
      if (o) delete d.inks;
      return d;
    }, older);
    flips.push(await A(async (d) => { const S = window.__sungfluence; await S.openProject(d); return S.curLayer().paletteFlip; }, data));
    await wait(p);
  }
  check(flips[0] === false && flips[1] === true, 'and a set of colors in an older file on dark paper keeps its old order (Reverse: ' + flips.join(', ') + ')');
  const styled = await A(() => {
    // a layer that went into Duotone on white paper: its ink is the Shadows ink
    const S = window.__sungfluence; S.doc.out.paper = '#ffffff';
    Object.assign(S.curLayer(), { color: 'duotone', colorRun: 'tone', inkColor: '#4a90ff', inkColor2: '#d9732e', inkInHighlights: false });
    S.setLayerStyle('flow'); const L = S.curLayer(); return [L.mode, L.inkColor, L.inkColor2];
  });
  await wait(p);
  check(styled[0] === 'flow' && styled[1] === '#4a90ff' && styled[2] === '#d9732e', 'a Highlights ink of #d9732e stays through a new style too (' + styled.join(', ') + ')');

  // the other samples, for the eye
  await use('coffee', 'halftone', { color: 'palette', palette: 'Sunset', paletteColors: null, colorRun: 'x' });
  await p.locator('#art').screenshot({ path: __dirname + '/out/cr3-coffee-x.png' });
  await use('rocket', 'mosaic', { color: 'palette', palette: 'Heat', paletteColors: null, colorRun: 'y' });
  const rk = await bands('y');
  check(rk.n > 20 && rk.colors > 3, 'Word mosaic on the rocket takes the run too (' + rk.colors + ' colors)');
  await p.locator('#art').screenshot({ path: __dirname + '/out/cr4-rocket-y.png' });

  // Across the tones is unchanged
  await use(null, null, { colorRun: 'tone' });
  check(await A(() => { const S = window.__sungfluence; return S.curLayer().colorRun === 'tone' && S.out.layers[0].items.length > 0; }), 'Across the tones still works as before');

  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' color run checks failed' : 'all color run checks passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
