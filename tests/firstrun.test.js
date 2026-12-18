// First run: a new user at 1440 x 900 opens the app, applies the first look, changes the style and the words,
// and exports a PNG; then once more with a photo of their own. Each step shows a clear first choice, and the
// finer settings wait in folds that open where they are used: More color settings, Color code and printed on,
// the hand tools of Remove background, the rarer Word cloud shapes, and More formats in the Export window.
// SPDX-License-Identifier: AGPL-3.0-or-later
const { launch } = require('./browser');
const path = require('path');
const fs = require('fs');
fs.mkdirSync(__dirname + '/out', { recursive: true });
const wait = async (p, ms = 90000) => { const t0 = Date.now(); await p.waitForTimeout(250); while (Date.now() - t0 < ms) { const busy = await p.evaluate(() => Object.keys(window.__sungfluence.jobs).length); if (!busy) break; await p.waitForTimeout(50); } await p.waitForTimeout(150); };
let fails = 0;
const check = (ok, msg, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg + (extra !== undefined ? '  (' + extra + ')' : '')); if (!ok) fails++; };
const shot = (p, n) => p.screenshot({ path: path.join(__dirname, 'out', 'firstrun-' + n + '.png') });

(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', acceptDownloads: true });
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.abort());
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(require('url').pathToFileURL(path.resolve(__dirname, '../src/index.html')).href);
  await p.waitForTimeout(2000); await wait(p);
  const A = (fn, arg) => p.evaluate(fn, arg);

  // ---- open: the coffee and one card with one main button ----
  const open = await A(() => { const c = document.getElementById('cta'); return { shown: c && !c.hidden, main: [...c.querySelectorAll('.btn-primary')].map((q) => q.textContent), sample: window.__sungfluence.doc.sample }; });
  check(open.shown && open.main.join() === 'Apply text art' && open.sample === 'coffee', 'the app opens on the coffee with one main button: Apply text art', open.main.join());
  await shot(p, '1-open');

  // ---- the Photo panel: Remove background shows its two buttons, the hand tools wait in a fold ----
  const bg = await A(() => { const d = document.getElementById('bgByHand'); return { has: !!d, open: d && d.open, tol: !!document.getElementById('c-bg-tol'), name: d && d.querySelector('summary').textContent }; });
  check(bg.has && !bg.open && bg.tol, 'Select by hand, tolerance and edge wait in a fold under Remove background', bg.name);
  await A(() => window.__sungfluence.setTool('wand')); await p.waitForTimeout(200);
  await A(() => { window.__sungfluence.ui.tab = 'photo'; window.__sungfluence.buildPanel(); });
  check(await A(() => document.getElementById('bgByHand').open), 'the fold opens by itself while the Wand is in use');
  await A(() => { window.__sungfluence.setTool('hand'); window.__sungfluence.ui.open.bgByHand = false; });

  // ---- the first look ----
  await p.click('#cta .btn-primary'); await wait(p); await p.waitForTimeout(1500); await wait(p);
  const look = await A(() => {
    const S = window.__sungfluence, L = S.curLayer();
    const seg = document.querySelector('[aria-labelledby="c-maskSource-l"]');
    return {
      mode: L.mode, colorMore: !!document.getElementById('colorMore') && !document.getElementById('colorMore').open,
      fitInside: !!document.querySelector('#colorMore .fit-ctl'), limitInside: !!document.querySelector('#colorMore #c-limitColors-l'),
      paperMore: !!document.getElementById('paperMore') && !document.getElementById('paperMore').open,
      codeInside: !!document.querySelector('#paperMore .color-code'), poInside: !!document.querySelector('#paperMore #printedOn'),
      list: document.getElementById('layers').hidden, note: (document.querySelector('#sec-layers .one-style') || {}).textContent || '',
      shapes: seg ? [...seg.querySelectorAll('button')].map((q) => q.textContent) : [], more: !!document.getElementById('c-maskSource-more')
    };
  });
  check(look.mode === 'cloud', 'Apply text art starts the Word cloud', look.mode);
  check(look.colorMore && look.fitInside && look.limitInside, 'Color shows the color modes; Fit colors and Limit to inks wait under More color settings');
  check(look.paperMore && look.codeInside && look.poInside, 'Background shows the swatches; the color code and Printed on wait in a fold');
  check(look.list && /Add a style/.test(look.note), 'with one style the list stays hidden and a line says what Add style does', look.note);
  check(look.shapes.join() === 'Photo,Subject,Word,Heart' && look.more, 'Word cloud offers four shapes as buttons and the rest under More', look.shapes.join());
  const toastText = await (async () => { for (let i = 0; i < 40; i++) { const t = await A(() => { const t = document.getElementById('toast'); return t && !t.hidden ? t.textContent : ''; }); if (/getting started/.test(t)) return t; await p.waitForTimeout(250); } return ''; })();
  check(/getting started guide/.test(toastText) && /Open it/.test(toastText), 'after the first look a hint points to the getting started guide', toastText);
  await shot(p, '2-firstlook');

  // a rarer shape from the More list, and back
  await p.selectOption('#c-maskSource-more', 'circle'); await wait(p);
  check(await A(() => window.__sungfluence.curLayer().maskSource === 'circle' && document.getElementById('c-maskSource-more').classList.contains('on')), 'a shape from More is used and the list shows it');
  await p.click('[aria-labelledby="c-maskSource-l"] button:has-text("Photo")'); await wait(p);

  // the folds say when something inside them is on, and open where they are linked from
  await A(() => { const S = window.__sungfluence; S.curLayer().limitColors = 3; S.buildPanel(); });
  check(await A(() => /More color settings \(on\)/.test(document.querySelector('#colorMore summary').textContent)), 'More color settings says (on) while the inks are limited');
  await A(() => { const S = window.__sungfluence; S.curLayer().limitColors = 0; S.buildPanel(); });
  await p.click('#paperChip'); await p.waitForTimeout(300);
  check(await A(() => document.getElementById('paperMore').open && !!document.querySelector('#paperMore #printedOn [aria-pressed="true"]')), 'the note under the picture opens the fold with Printed on');
  await A(() => { const S = window.__sungfluence; S.setPrintedOn('dark'); });
  check(await A(() => /\(dark\)/.test(document.querySelector('#paperMore summary').textContent)), 'the fold name shows Printed on set by hand');
  await A(() => { const S = window.__sungfluence; S.setPrintedOn('auto'); S.ui.open.paperMore = false; S.buildPanel(); });

  // ---- change the style and the words ----
  await p.click('#tiles button:has-text("Text portrait")'); await wait(p);
  check(await A(() => window.__sungfluence.curLayer().mode === 'rows'), 'a click on a tile changes the style');
  const box = p.locator('#sec-words textarea, #sec-words input[type=text]').first();
  await box.fill('coffee morning warm'); await p.waitForTimeout(500); await wait(p);
  check(await A(() => /coffee morning warm/.test(window.__sungfluence.curLayer().text)), 'typing in the box changes the words');
  await shot(p, '3-words');

  // ---- export: four formats first, the rest one click away ----
  await p.click('#exportBtn'); await p.waitForTimeout(400);
  const win = await A(() => ({ items: [...document.querySelectorAll('.exp-item')].map((x) => x.dataset.id), more: (document.getElementById('expAll') || {}).textContent || '', code: document.querySelector('.exp-code') && !document.querySelector('.exp-code').open }));
  check(win.items.join() === 'png-art,png-print,pdf-print,svg-art' && /^More formats \(\d+\)$/.test(win.more), 'the Export window opens on the four most used formats, with More formats under them', win.more);
  check(win.code, 'the color code in the Export window is folded');
  await shot(p, '4-export');
  await p.click('#expAll'); await p.waitForTimeout(200);
  const all = await A(() => ({ n: document.querySelectorAll('.exp-item').length, t: document.getElementById('expAll').textContent }));
  check(all.n >= 18 && all.t === 'Fewer formats', 'More formats shows every format', all.n);
  await p.click('#expAll'); await p.waitForTimeout(200);
  check(await A(() => document.querySelectorAll('.exp-item').length === 4), 'Fewer formats folds them away again');
  await p.click('.exp-item[data-id="png-art"]'); await p.waitForTimeout(200);
  const dl = p.waitForEvent('download', { timeout: 60000 });
  await p.click('#expGo');
  const d = await dl; const f = path.join(__dirname, 'out', 'firstrun-' + d.suggestedFilename()); await d.saveAs(f);
  const buf = fs.readFileSync(f);
  check(buf.slice(1, 4).toString() === 'PNG' && buf.readUInt32BE(16) === 1600, 'the PNG is saved at the artboard width', buf.readUInt32BE(16) + ' px');

  // ---- once more with a photo of your own ----
  await p.setInputFiles('#fileInput', path.resolve(__dirname, 'images/portrait.jpg'));
  await p.waitForTimeout(1500); await wait(p);
  if (await A(() => !document.getElementById('dlgScrim').hidden)) await A(() => { const q = [...document.querySelectorAll('#dlg button')].find((x) => /new picture/i.test(x.textContent)); if (q) q.click(); });
  await wait(p); await p.waitForTimeout(800);
  const own = await A(() => { const S = window.__sungfluence, c = document.getElementById('cta'); return { cta: c && !c.hidden, applied: S.curText().applied, mode: S.curLayer().mode }; });
  if (own.cta) { await p.click('#cta .btn-primary'); await wait(p); await p.waitForTimeout(1000); await wait(p); }
  const own2 = await A(() => ({ applied: window.__sungfluence.curText().applied, color: !!document.getElementById('colorMore'), paper: !!document.getElementById('paperMore') }));
  check(own2.applied && own2.color && own2.paper, 'a photo of your own gets the same first look and the same folds', JSON.stringify(own));
  await shot(p, '5-own-photo');

  // ---- the help matches what a new user sees ----
  const gs = fs.readFileSync(path.join(__dirname, '../docs/help/getting-started.md'), 'utf8');
  check(/Apply text art/.test(gs) && /More formats/.test(gs) && /More color settings/.test(gs) && /Color code, printed on/.test(gs), 'Getting started names Apply text art and the folds a new user meets');
  await A(() => window.__sungfluence.openHelp('getting-started')); await p.waitForTimeout(600);
  const help = await A(() => { const h = document.getElementById('dlg'); return h ? h.innerText : ''; });
  check(/Getting started/.test(help) && /More formats/.test(help), 'the hint opens the getting started page, and it shows the new text');

  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' first run checks failed' : 'all first run checks passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
