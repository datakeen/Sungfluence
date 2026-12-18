// Canvas size and placing pictures on the artboard: the size you type reaches the exports, a new picture asks
// before it replaces a sized artboard, and a placed picture shows and becomes text art, edge to edge.
// SPDX-License-Identifier: AGPL-3.0-or-later
const path = require('path');
const fs = require('fs');
const { launch } = require('./browser');
fs.mkdirSync(__dirname + '/out', { recursive: true });
const wait = async (p, ms = 60000) => { const t0 = Date.now(); await p.waitForTimeout(300); while (Date.now() - t0 < ms) { const busy = await p.evaluate(() => Object.keys(window.__sungfluence.jobs).length); if (!busy) break; await p.waitForTimeout(150); } await p.waitForTimeout(300); };
let fails = 0;
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) fails++; };

(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', acceptDownloads: true });
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.abort());
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(require('url').pathToFileURL(path.resolve(__dirname, '../src/index.html')).href); await p.waitForTimeout(2000);
  const dialog = () => p.evaluate(() => document.getElementById('dlgScrim').hidden ? '' : document.getElementById('dlg').innerText);
  const press = (label) => p.evaluate((l) => [...document.querySelectorAll('#dlg button')].find((b) => b.textContent === l).click(), label);

  // an ordinary photo: a sample opens at once
  await p.evaluate(() => window.__sungfluence.useSample('coffee')); await wait(p);
  check(!(await dialog()), 'a sample opens at once over an ordinary photo');
  await p.evaluate(() => window.__sungfluence.applyTextArt('cloud')); await wait(p);
  // how much of the outer border of the artboard holds letters (0 to 1), read from the canvas in the Text view
  const border = () => p.evaluate(() => {
    const c = window.__sungfluence.canvas, x = c.getContext('2d'), w = c.width, h = c.height, d = x.getImageData(0, 0, w, h).data;
    const bg = [d[0], d[1], d[2]]; let ink = 0, n = 0;
    for (let y = 0; y < h; y += 3) for (let xx = 0; xx < w; xx += 3) {
      if (xx > w * 0.12 && xx < w * 0.88 && y > h * 0.12 && y < h * 0.88) continue;
      const i = (y * w + xx) * 4; n++;
      if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 60) ink++;
    }
    return ink / n;
  });
  // the notes that pop up, in order, so a later note cannot hide an earlier one from the test
  await p.evaluate(() => { window.__toasts = []; new MutationObserver(() => { const t = document.getElementById('toast'); if (!t.hidden) window.__toasts.push(t.textContent); }).observe(document.getElementById('toast'), { childList: true, subtree: true, characterData: true, attributes: true }); });

  // Canvas size 3500 x 3500 with a clear new area. On white paper White and Paper color are the same color, yet
  // only the choice made shows as pressed; the paper is white while the dialog opens
  const paperWhite = () => p.evaluate(() => { const o = window.__sungfluence.doc.out, was = o.paper; o.paper = '#ffffff'; return was; });
  const paperBack = (c) => p.evaluate((c) => { window.__sungfluence.doc.out.paper = c; }, c);
  const paper0 = await paperWhite();
  await p.evaluate(() => window.__sungfluence.runCommand('image.canvas')); await p.waitForTimeout(300);
  const pressed = (seg) => p.evaluate((s) => [...document.querySelectorAll(s + ' button')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent).join('+'), seg);
  const pick = (seg, t) => p.evaluate(([s, t]) => [...document.querySelectorAll(s + ' button')].find((b) => b.textContent === t).click(), [seg, t]);
  const area = '#dlg .seg[aria-label="New area"]', areas = [await pressed(area)];
  for (const t of ['White', 'Paper color', 'Clear']) { await pick(area, t); areas.push(await pressed(area)); }
  await paperBack(paper0);
  check(areas.join() === 'Clear,White,Paper color,Clear', 'Canvas size on white paper: only the new area picked shows as pressed (' + areas.join(', ') + ')');
  await p.evaluate(() => { for (const i of document.querySelectorAll('#dlg .num input')) { i.value = '3500'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); } });
  await press('Change canvas size'); await wait(p);
  const sized = await p.evaluate(() => { const S = window.__sungfluence, g = S.artGeom(1); return { w: S.doc.out.width, g: [g.TW, g.TH], toast: window.__toasts.join(' | ') }; });
  await p.evaluate(() => window.__sungfluence.setView('text')); await wait(p);
  const small = await border();
  check(sized.w === 3500 && sized.g.join() === '3500,3500', 'Canvas size 3500 × 3500: exports come out at ' + sized.g.join(' × ') + ' px');
  check(/Canvas is 3500 × 3500 px\. Exports come out at 3500 × 3500 px/.test(sized.toast), 'and a note says so: ' + sized.toast);

  // a new picture asks first
  await p.evaluate(() => window.__sungfluence.useSample('coffee')); await p.waitForTimeout(400);
  const ask = await dialog();
  check(/Your artboard is 3500 × 3500 px/.test(ask) && /Place on this artboard/.test(ask) && /Open as a new picture/.test(ask), 'a new picture asks: place it on the 3500 px artboard, or open it on its own');
  await press('Place on this artboard'); await wait(p); await p.waitForTimeout(1500); await wait(p);
  const placed = await p.evaluate(() => {
    const S = window.__sungfluence, o = S.doc.objects[S.doc.objects.length - 1], [iw, ih] = S.imgSize, s = S.src;
    const keepAt = (x, y) => (s.keep ? s.keep[Math.round(y * (s.h - 1)) * s.w + Math.round(x * (s.w - 1))] : 1);
    return { o: o && { layer: o.layer, fit: Math.abs(o.w - iw) < 2 && Math.abs(o.h - ih) < 2 && Math.abs(o.x) < 2 }, corner: keepAt(0.03, 0.03), photo: S.doc.photo.visible, toast: document.getElementById('toast').textContent };
  });
  check(placed.o && placed.o.layer === 'photo' && placed.o.fit, 'the picture sits on the Photo layer, fitted to the artboard');
  check(placed.corner > 0.9 && placed.photo, 'the clear border under it is no longer left out, and the photo shows');
  await p.evaluate(() => window.__sungfluence.setView('text')); await wait(p); await p.waitForTimeout(800); await wait(p);
  const big = await border();
  check(small < 0.02 && big > 0.05, 'text art now reaches the edges of the artboard: letters cover ' + Math.round(big * 100) + '% of the border, against ' + Math.round(small * 100) + '% before');
  await p.screenshot({ path: __dirname + '/out/ab1-placed.png' });
  await p.evaluate(() => window.__sungfluence.undo()); await wait(p);
  check(await p.evaluate(() => window.__sungfluence.doc.objects.length === 0), 'one undo takes the placed picture away');

  // a picture added with Image… on the Vector layer shows, and one click moves it into text art
  // the Vector layer is the active one (the picture placed above made Photo active, and new objects follow the active row)
  await p.evaluate(() => { const S = window.__sungfluence; S.selectLayer('lines'); S.setView('text'); S.doc.lines.visible = false; });
  await p.setInputFiles('body > input[type=file][accept="image/*"]', __dirname + '/images/portrait.jpg'); await p.waitForTimeout(1500); await wait(p);
  const vec = await p.evaluate(() => { const S = window.__sungfluence, o = S.doc.objects[S.doc.objects.length - 1]; return { layer: o && o.layer, shown: S.doc.lines.visible, toast: document.getElementById('toast').textContent }; });
  check(vec.layer === 'lines' && vec.shown && /Use it in text art/.test(vec.toast), 'Image… places on the Vector layer, turns that layer on, and offers to use it in text art');

  // Open as a new picture replaces the artboard, as before
  await p.evaluate(() => window.__sungfluence.useSample('cat')); await p.waitForTimeout(400);
  await press('Open as a new picture'); await wait(p);
  check(await p.evaluate(() => window.__sungfluence.doc.fileName === 'cat.jpg' && window.__sungfluence.doc.objects.length === 0), 'Open as a new picture starts fresh with that picture');
  await p.evaluate(() => window.__sungfluence.useSample('coffee')); await p.waitForTimeout(400);
  check(!(await dialog()), 'and after that, samples open at once again');

  // a blank artboard grows in its own color: no clear border that counts as removed
  await p.evaluate(() => window.__sungfluence.createArtboard({ w: 2000, h: 2000, unit: 'px', bg: '#ffffff', name: 'Square' })); await p.waitForTimeout(400);
  if (await dialog()) await press('Open as a new picture');
  await wait(p);
  await p.evaluate(() => window.__sungfluence.runCommand('image.canvas')); await p.waitForTimeout(300);
  await p.evaluate(() => { for (const i of document.querySelectorAll('#dlg .num input')) { i.value = '3500'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); } });
  await press('Change canvas size'); await wait(p);
  const grown = await p.evaluate(() => { const S = window.__sungfluence; return { rem: S.hasRemoval, blank: S.doc.blank, w: S.doc.out.width }; });
  check(!grown.rem && grown.blank && grown.blank.w === 3500 && grown.w === 3500, 'Canvas size on a white artboard grows it in white, with nothing marked removed');

  // sums in number boxes, and linked width and height
  const sums = await p.evaluate(() => ['360/6', '1600*2', '1200+40', '(3+1)*25', '1600*50%', 'abc'].map((s) => window.__sungfluence.calcNumber(s)));
  check(sums.slice(0, 5).join() === '60,3200,1240,100,800' && Number.isNaN(sums[5]), 'number boxes work out sums: ' + sums.join(', '));
  await p.evaluate(() => { const S = window.__sungfluence; S.ui.tab = 'output'; S.buildPanel(); });
  const ew = p.locator('#panel label.num', { hasText: 'Exact width' }).locator('input');
  await ew.fill('1000*2'); await ew.press('Enter'); await wait(p);
  check(await p.evaluate(() => window.__sungfluence.doc.out.width) === 2000, 'typing 1000*2 in Exact width gives 2000');
  await p.evaluate(() => window.__sungfluence.runCommand('image.canvas')); await p.waitForTimeout(300);
  const linked = await p.evaluate(() => {
    const [w, h] = [...document.querySelectorAll('#dlg .num input')], lk = document.querySelector('#dlg .link-btn');
    const on = lk.getAttribute('aria-pressed');
    w.value = String(+w.value * 2); w.dispatchEvent(new Event('change'));
    return { on, w: +w.value, h: +h.value };
  });
  check(linked.on === 'true' && linked.w === linked.h, 'Canvas size links width and height: doubling the width doubled the height (' + linked.w + ' × ' + linked.h + ')');
  await p.keyboard.press('Escape');

  // the Artboard tool: the box past the picture adds space, the export scale stays
  await p.evaluate(() => window.__sungfluence.useSample('coffee')); await p.waitForTimeout(400);
  if (await dialog()) await press('Open as a new picture');
  await wait(p);
  const before = await p.evaluate(() => { const S = window.__sungfluence, g = S.artGeom(1); return [g.TW, g.TH]; });
  const paper1 = await paperWhite();
  await p.evaluate(() => window.__sungfluence.runCommand('image.artboard')); await p.waitForTimeout(400);
  const bar = await p.evaluate(() => ({ tool: window.__sungfluence.ui.tool, apply: [...document.querySelectorAll('#optbar button')].some((b) => b.textContent === 'Apply'), link: !!document.querySelector('#optbar .link-btn') }));
  check(bar.tool === 'artboard' && bar.apply && bar.link, 'the Artboard tool opens with its bar: shapes, linked size, Apply');
  const space = '#optbar .seg[aria-label="Color of new space"]', spaces = [await pressed(space)];
  for (const t of ['White', 'Paper', 'Clear']) { await pick(space, t); spaces.push(await pressed(space)); }
  await paperBack(paper1);
  check(spaces.join() === 'Clear,White,Paper,Clear', 'the bar on white paper: only the new space picked shows as pressed (' + spaces.join(', ') + ')');
  await p.screenshot({ path: __dirname + '/out/ab2-tool.png' });
  // a trim with a clear background has no new space to leave clear: nothing on the photo counts as removed
  await p.evaluate(() => { const S = window.__sungfluence; S.ui.boardNew = 'transparent'; S.ui.cropDraft = { x: 0, y: 0.1, w: 0.9, h: 0.8 }; S.boardApply(); }); await wait(p);
  const trimmed = await p.evaluate(() => ({ rem: window.__sungfluence.hasRemovalNow, row: document.getElementById('stack').textContent }));
  check(!trimmed.rem && !/areas removed/.test(trimmed.row), 'a trim with a clear background removes nothing, and the Photo row does not say "areas removed"');
  await p.evaluate(() => window.__sungfluence.undo()); await wait(p);
  // a quarter more on the right, by the box
  await p.evaluate(() => { const S = window.__sungfluence; S.ui.cropDraft = { x: 0, y: 0, w: 1.25, h: 1 }; S.boardApply(); }); await wait(p);
  const after = await p.evaluate(() => { const S = window.__sungfluence, g = S.artGeom(1); return [g.TW, g.TH, S.ui.tool]; });
  check(Math.abs(after[0] - before[0] * 1.25) <= 2 && after[1] === before[1] && after[2] === 'hand', 'dragging the right edge out adds a quarter: ' + before.join(' × ') + ' to ' + after.slice(0, 2).join(' × '));
  // fit the artboard back to the picture
  await p.evaluate(() => window.__sungfluence.runCommand('image.fitBoard')); await wait(p);
  const fitted = await p.evaluate(() => { const S = window.__sungfluence, g = S.artGeom(1); return [g.TW, g.TH]; });
  check(Math.abs(fitted[0] - before[0]) <= before[0] * 0.02 && Math.abs(fitted[1] - before[1]) <= 4, 'Fit artboard to picture trims the new space away: ' + fitted.join(' × '));
  // a placed picture, fitted and then filling the artboard
  await p.evaluate(() => { const S = window.__sungfluence; S.ui.cropDraft = { x: -0.25, y: 0, w: 1.5, h: 1 }; S.boardApply(); }); await wait(p);
  await p.setInputFiles('body > input[type=file][accept="image/*"]', __dirname + '/images/portrait.jpg'); await p.waitForTimeout(1500); await wait(p);
  const fitPic = async (how) => { await p.evaluate((h) => { const S = window.__sungfluence; S.fitPictureToBoard(h); }, how); await wait(p); return p.evaluate(() => { const S = window.__sungfluence, o = S.doc.objects[S.doc.objects.length - 1], [iw, ih] = S.imgSize; return { fitW: Math.abs(o.w - iw) < 2 || Math.abs(o.h - ih) < 2, inside: o.w <= iw + 1 && o.h <= ih + 1, covers: o.w >= iw - 1 && o.h >= ih - 1 }; }); };
  const fit = await fitPic('fit'), fill = await fitPic('fill');
  check(fit.fitW && fit.inside, 'Fit picture to artboard: as large as fits, all of it inside');
  check(fill.covers, 'Fill artboard with picture: it covers the whole artboard');

  // Canvas size with odd sizes, wide and tall: every place that shows the size, and the saved files, agree on it
  const canvasSize = async (w, h, area) => {
    await p.evaluate(() => window.__sungfluence.runCommand('image.canvas')); await p.waitForTimeout(300);
    await p.evaluate(([w, h, area]) => {
      const lk = document.querySelector('#dlg .link-btn'); if (lk.getAttribute('aria-pressed') === 'true') lk.click();
      const [a, c] = document.querySelectorAll('#dlg .num input'); a.value = String(w); a.dispatchEvent(new Event('change')); c.value = String(h); c.dispatchEvent(new Event('change'));
      if (area) [...document.querySelectorAll('#dlg .seg[aria-label="New area"] button')].find((q) => q.textContent === area).click();
    }, [w, h, area || '']);
    await press('Change canvas size'); await wait(p);
  };
  const pngSize = async (o) => {
    const dl = p.waitForEvent('download', { timeout: 180000 });
    await p.evaluate((o) => { const S = window.__sungfluence, x = S.EXPORTERS.find((e) => e.id === 'png-art'); S.runExporter(x, Object.assign(S.exporterOpts(x), { recipe: false }, o)); }, o);
    const f = __dirname + '/out/ab-size.png'; await (await dl).saveAs(f); const buf = fs.readFileSync(f);
    return buf.readUInt32BE(16) + 'x' + buf.readUInt32BE(20);
  };
  for (const [w, h, custom] of [[4501, 1501, 1000], [1333, 4001, 500]]) {
    await p.evaluate(() => window.__sungfluence.useSample('coffee')); await p.waitForTimeout(400);
    if (await dialog()) await press('Open as a new picture');
    await wait(p);
    await p.evaluate(() => { window.__toasts = []; });
    await canvasSize(w, h);
    const said = await p.evaluate(() => {
      const S = window.__sungfluence, g = S.artGeom(1), z = (o) => { const e = S.exportSize(o); return e.w + 'x' + e.h; };
      S.ui.tab = 'output'; S.buildPanel();
      return { g: g.TW + 'x' + g.TH, toast: window.__toasts.join(' | '), note: (document.getElementById('artHeightNote') || {}).textContent || '', x1: z({ size: 'art' }), x2: z({ size: '2' }) };
    });
    const typed = await p.evaluate((c) => { const e = window.__sungfluence.exportSize({ size: 'custom', sizeW: String(c) }); return e.w + 'x' + e.h; }, custom);
    await p.evaluate(() => window.__sungfluence.runCommand('image.artboard')); await p.waitForTimeout(400);
    const barSize = await p.evaluate(() => [...document.querySelectorAll('#optbar .num input')].map((i) => i.value).join('x'));
    await p.evaluate(() => window.__sungfluence.setTool('hand')); await p.waitForTimeout(200);
    await p.evaluate(() => window.__sungfluence.runCommand('image.canvas')); await p.waitForTimeout(300);
    const again = await p.evaluate(() => [...document.querySelectorAll('#dlg .num input')].map((i) => i.value).join('x'));
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    // the saved files: text art in plain rows, quick to draw at any size
    await p.evaluate(() => { const S = window.__sungfluence; if (!S.doc.text.applied) S.applyTextArt(); S.usePluginStyle('rows'); S.scheduleText(0); }); await wait(p);
    const want = w + 'x' + h;
    check(said.g === want && said.x1 === want && barSize === want && again === want && said.toast.includes(w + ' × ' + h + ' px. Exports come out at ' + w + ' × ' + h + ' px') && said.note.startsWith('Height ' + h + ' px'),
      'Canvas size ' + w + ' × ' + h + ': the artboard, the note, the Output panel, the Export window, the Artboard bar and the dialog all say ' + want + ' (' + [said.g, said.x1, barSize, again].join(', ') + ')');
    check(said.x2 === (2 * w) + 'x' + (2 * h) && typed === custom + 'x' + Math.round(h * custom / w), 'and at 2 times and at a width of ' + custom + ': ' + said.x2 + ', ' + typed);
    if (w > h) {
      const art = await pngSize({ size: 'art' });
      check(art === want, 'the PNG saved at the artboard size is ' + art);
    }
    const small = await pngSize({ size: 'custom', sizeW: String(custom) });
    check(small === typed, 'the PNG saved at a width of ' + custom + ' is ' + small + ', as the Export window says');
  }

  // Fill artboard with picture on a wide artboard with a clear border: the border comes back under the picture,
  // into the photo and the text art, and one undo takes back both. On a board this big, Canvas size, Place on this
  // artboard and Fill keep the window free (the rule in DEVELOPMENT.md: aim for 220 ms)
  await p.evaluate(() => window.__sungfluence.useSample('coffee')); await p.waitForTimeout(400);
  if (await dialog()) await press('Open as a new picture');
  await wait(p);
  await p.evaluate(() => { const S = window.__sungfluence; if (!S.doc.text.applied) S.applyTextArt(); S.usePluginStyle('rows'); S.scheduleText(0); }); await wait(p);
  const longest = async (fn) => {
    await p.evaluate(() => { window.__lt = []; window.__ltOb = new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(Math.round(e.duration)))); window.__ltOb.observe({ type: 'longtask' }); });
    await fn();
    return p.evaluate(() => { window.__ltOb.disconnect(); return Math.max(0, ...window.__lt); });
  };
  const slow = [await longest(() => canvasSize(4500, 1500))];
  await p.evaluate(() => window.__sungfluence.useSample('coffee')); await p.waitForTimeout(400);
  slow.push(await longest(async () => { await press('Place on this artboard'); await p.waitForTimeout(1500); await wait(p); }));
  const sides = () => p.evaluate(() => {
    const S = window.__sungfluence, s = S.src, o = S.doc.objects[S.doc.objects.length - 1], [iw, ih] = S.imgSize;
    const keepAt = (x, y) => (s.keep ? s.keep[Math.round(y * (s.h - 1)) * s.w + Math.round(x * (s.w - 1))] : 1);
    const W = S.out.W, t = S.out.layers.flatMap((L) => L.items).filter((i) => i.t === 'text');
    return { rem: S.hasRemoval, left: keepAt(0.05, 0.5), right: keepAt(0.95, 0.5), sides: t.filter((i) => i.x < W / 6 || i.x > W * 5 / 6).length / Math.max(1, t.length), covers: o.w >= iw - 1 && o.h >= ih - 1 };
  });
  const onlyFit = await sides();
  slow.push(await longest(async () => { await p.evaluate(() => window.__sungfluence.runCommand('image.fillPicture')); await wait(p); }));
  check(Math.max(...slow) <= 220, 'Canvas size 4500 × 1500, Place on this artboard and Fill artboard with picture keep the window free: the longest tasks take ' + slow.join(', ') + ' ms');
  await p.evaluate(() => window.__sungfluence.setView('text')); await wait(p); await p.waitForTimeout(600); await wait(p);
  const filled = await sides();
  await p.locator('#frame').screenshot({ path: __dirname + '/out/ab3-fill.png' });
  check(onlyFit.rem && onlyFit.left < 0.1 && onlyFit.right < 0.1 && onlyFit.sides < 0.02, 'a picture placed on a wide artboard leaves the clear border on its sides out');
  check(filled.covers && !filled.rem && filled.left > 0.9 && filled.right > 0.9 && filled.sides > 0.2, 'Fill artboard with picture brings that border back: text art reaches both sides (' + Math.round(filled.sides * 100) + '% of the letters there)');
  await p.evaluate(() => window.__sungfluence.undo()); await wait(p);
  const undone = await sides();
  check(undone.rem && undone.left < 0.1 && !undone.covers, 'one undo takes back both the fill and the border');

  // the fill is kept in the project file: opened again, the border stays under the picture, and the picture stays
  // where it was (the photo of a project opens at the size Canvas size keeps, so it lines up again)
  await p.evaluate(() => window.__sungfluence.redo()); await wait(p);
  const place = () => p.evaluate(() => { const S = window.__sungfluence, o = S.doc.objects[S.doc.objects.length - 1], [iw, ih] = S.imgSize; return [o.x / iw, o.y / ih, o.w / iw, o.h / ih].map((v) => v.toFixed(3)).join(); });
  const at = await place();
  await p.evaluate(async () => { const S = window.__sungfluence; await S.openProjectZip(await S.projectZip()); }); await wait(p);
  await p.evaluate(() => window.__sungfluence.setView('text')); await wait(p); await p.waitForTimeout(600); await wait(p);
  const reopened = await sides(), at2 = await place();
  check(!reopened.rem && reopened.left > 0.9 && reopened.right > 0.9 && reopened.sides > 0.2 && at2 === at, 'saved and opened again, the filled picture keeps the border and its place (' + Math.round(reopened.sides * 100) + '% of the letters on the sides; ' + at2 + ')');
  // Fit picture to artboard after Fill: the border is clear again, as before the fill
  await p.evaluate(() => window.__sungfluence.runCommand('image.fitPicture')); await wait(p); await p.waitForTimeout(600); await wait(p);
  const fitAfter = await sides();
  check(fitAfter.rem && fitAfter.left < 0.1 && fitAfter.right < 0.1 && fitAfter.sides < 0.02, 'Fit picture to artboard after Fill leaves the clear border clear, with no letters there');
  // a filled picture moved to the right uncovers the border on the left, which is clear again; moved back, it fills it
  await p.evaluate(() => window.__sungfluence.runCommand('image.fillPicture')); await wait(p);
  await p.evaluate(() => { const S = window.__sungfluence; S.setView('photo'); S.setTool('select'); }); await wait(p);
  const pt = (fx) => p.evaluate((fx) => { const S = window.__sungfluence, [iw, ih] = S.imgSize; return S.toScreen(iw * fx, ih * 0.5); }, fx);
  const drag = async (from, to) => { const a = await pt(from), c = await pt(to); await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(a[0] + 10, a[1], { steps: 3 }); await p.mouse.move(...c, { steps: 8 }); await p.mouse.up(); await wait(p); };
  await drag(0.5, 0.75);
  const moved = await sides();
  await drag(0.75, 0.5);
  const back = await sides();
  check(moved.rem && moved.left < 0.1 && moved.right > 0.9 && !back.rem && back.left > 0.9 && back.right > 0.9, 'a filled picture moved off the left side leaves the border there clear, and moved back it fills it again');
  // more space in white after Fill: only the new space is white. The old border stays clear under the picture, so
  // Fit picture to artboard leaves it clear again, and it is kept clear in the project file
  await p.evaluate(() => window.__sungfluence.setView('text')); await wait(p);
  await canvasSize(5400, 1500, 'White');
  await p.evaluate(() => window.__sungfluence.runCommand('image.fitPicture')); await wait(p); await p.waitForTimeout(600); await wait(p);
  const band = () => p.evaluate(() => { const s = window.__sungfluence.src; const at = (x) => (s.keep ? s.keep[Math.round(0.5 * (s.h - 1)) * s.w + Math.round(x * (s.w - 1))] : 1); return [0.03, 0.2, 0.8, 0.97].map((x) => +at(x).toFixed(2)); });
  const white = await band();
  await p.evaluate(async () => { const S = window.__sungfluence; await S.openProjectZip(await S.projectZip()); }); await wait(p); await p.waitForTimeout(600); await wait(p);
  const white2 = await band();
  check(white[0] > 0.9 && white[3] > 0.9 && white[1] < 0.1 && white[2] < 0.1 && white2.join() === white.join(), 'Canvas size with White after Fill: the new space is white, and Fit picture to artboard leaves the old border clear, also when opened again (keep ' + white.join(', ') + ')');

  // a clear blank artboard filled by a picture: after a reload (the last session comes back) the picture and the
  // text art are still there, not an empty board
  await p.evaluate(() => window.__sungfluence.createArtboard({ w: 3000, h: 1000, unit: 'px', bg: 'transparent', name: 'Clear', dpi: 300, cell: 24 })); await wait(p);
  await p.evaluate(() => window.__sungfluence.useSample('cat')); await p.waitForTimeout(500);
  await press('Place on this artboard'); await p.waitForTimeout(1500); await wait(p);
  await p.evaluate(() => { const S = window.__sungfluence; S.applyTextArt(); S.usePluginStyle('rows'); }); await wait(p);
  await p.evaluate(() => window.__sungfluence.runCommand('image.fillPicture')); await wait(p);
  const letters = () => p.evaluate(() => { const S = window.__sungfluence; return { n: S.out ? S.out.layers.flatMap((L) => L.items).filter((i) => i.t === 'text').length : 0, objs: S.doc.objects.length, rem: S.hasRemoval }; });
  const blankFilled = await letters();
  await p.waitForTimeout(2500);
  await p.reload(); await p.waitForTimeout(3000); await wait(p);
  const blankBack = await letters();
  check(blankFilled.n > 500 && !blankFilled.rem && blankBack.objs === 1 && !blankBack.rem && blankBack.n > blankFilled.n * 0.9, 'a clear artboard filled by a picture comes back after a reload with its picture and text art (' + blankFilled.n + ' letters, then ' + blankBack.n + ')');
  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' artboard checks failed' : 'all artboard checks passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
