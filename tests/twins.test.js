// Text twins you can steer, Unicode bold and italic from the marks, and the Characters tab of the Text library.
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
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.abort());
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(require('url').pathToFileURL(path.resolve(__dirname, '../src/index.html')).href); await p.waitForTimeout(2000);
  await p.evaluate(() => window.__sungfluence.useSample('coffee')); await wait(p);
  await p.evaluate(() => window.__sungfluence.applyTextArt()); await wait(p);
  // the preview text for a set of options, as the Export window and the Copy button give it
  const twin = (opts) => p.evaluate((opts) => { const S = window.__sungfluence, x = S.EXPORTERS.find((e) => e.id === 'txt-plain'); return S.twinPreview(Object.assign({}, S.exporterOpts(x), opts)); }, opts);
  const only = (t, re) => t.replace(/\s/g, '').length > 0 && Array.from(t.replace(/\s/g, '')).every((ch) => re.test(ch));

  // character choices
  let t = await twin({ cols: 60, chars: 'letters' });
  check(only(t, /[A-Za-z]/), 'Letters: English letters only');
  t = await twin({ cols: 60, chars: 'digits' });
  check(only(t, /[0-9]/), 'Digits: digits only');
  t = await twin({ cols: 60, chars: 'one', one: '#', blank: false });
  check(only(t, /#/) && t.split('\n').length > 10, 'One character: only # (' + t.split('\n').length + ' rows)');
  t = await twin({ cols: 60, chars: 'one', one: '@', blank: true });
  check(only(t, /@/) && /\s/.test(t), 'One character with spaces for white areas: @ and spaces');
  const a = await twin({ cols: 60, chars: 'ramp', invert: false }), b2 = await twin({ cols: 60, chars: 'ramp', invert: true });
  check(a && b2 && a !== b2, 'Invert changes the text');

  // the art's own words, with the marks read
  await p.evaluate(() => { const S = window.__sungfluence; const L = S.curLayer(); L.text = L.words = 'I **love** *coffee* today'; S.scheduleText(0); }); await wait(p);
  t = await twin({ cols: 80, chars: 'words', uni: false, blank: true });
  check(t.includes('Ilovecoffeetoday') && !/\*/.test(t), 'The words of the art, in order, with the marks taken out');
  t = await twin({ cols: 80, chars: 'words', uni: true, blank: true });
  check(t.includes('I𝐥𝐨𝐯𝐞𝑐𝑜𝑓𝑓𝑒𝑒today'), 'Unicode bold and italic for the marked words');
  t = await twin({ cols: 80, chars: 'az', own: 'go **far**', uni: true });
  check(t.includes('go𝐟𝐚𝐫'), 'A to Z with a text of your own reads the marks too');
  const shown = await p.evaluate(() => {
    const S = window.__sungfluence, x = S.EXPORTERS.find((e) => e.id === 'txt-plain'), uni = x.opts.find((c) => c.key === 'uni');
    return { marks: uni.show({ chars: 'words' }), ramp: uni.show({ chars: 'ramp' }), plain: uni.show({ chars: 'az', own: 'no marks here' }) };
  });
  check(shown.marks && !shown.ramp && !shown.plain, 'the Unicode switch shows only when the text has bold or italic marks');
  await p.evaluate(() => { window.__sungfluence.curLayer().emph = false; });
  t = await twin({ cols: 80, chars: 'words', uni: true, blank: true });
  check(t.includes('I**love**') && !t.includes('𝐥'), 'with Marks change the words off, the marks stay as characters');
  await p.evaluate(() => { delete window.__sungfluence.curLayer().emph; });

  // SVG for README files: each run of text is as wide as its cells. A Unicode bold or italic letter takes two units
  // of a JavaScript string but one cell, and runs measured by the string came out twice as wide and overlapped.
  const runs = await p.evaluate(() => {
    const S = window.__sungfluence, C = window.Sungfluence, x = S.EXPORTERS.find((e) => e.id === 'txt-svg');
    const o = Object.assign({}, S.exporterOpts(x), { cols: 80, chars: 'words', uni: true, blank: true, invert: false });
    const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' }), out = [];
    for (const color of [true, false]) {
      for (const m of C.gridSVG(S.twinGrid({ out: S.out }, o), color).matchAll(/textLength="([\d.]+)">([^<]*)<\/text>/g)) {
        const t = m[2].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
        out.push({ w: +m[1], cells: Array.from(seg.segment(t)).length, uni: /[\u{1D400}-\u{1D7FF}]/u.test(t) });
      }
    }
    return out;
  });
  const wrongRuns = runs.filter((r) => Math.abs(r.w - r.cells * 7.2) > 0.06);
  check(runs.some((r) => r.uni) && !wrongRuns.length, 'SVG for README files: every run is as wide as its cells, with Unicode bold and italic too (' + runs.length + ' runs, ' + wrongRuns.length + ' wrong)');

  // Invert with the words in order: the letters move to the paper and the art is left empty, so Invert swaps the
  // cells with letters and the empty ones, on light and on dark paper. It used to fill nearly every cell.
  const swap = (groups) => p.evaluate((half) => {
    const S = window.__sungfluence, x = S.EXPORTERS.find((e) => e.id === 'txt-plain'), o = S.out;
    // half: the art cut into its left and right halves, laid as two text art layers
    const part = (left) => Object.assign({}, o, { layers: o.layers.map((L) => Object.assign({}, L, { items: L.items.filter((it) => (it.x < o.W / 2) === left) })) });
    const r = half ? { groups: [{ out: part(true) }, { out: part(false) }] } : { out: o };
    const cells = (inv) => S.twinGrid(r, Object.assign({}, S.exporterOpts(x), { cols: 80, chars: 'words', uni: false, blank: true, invert: inv })).grid.flat().map((q) => q.ch !== ' ');
    const off = cells(false), on = cells(true);
    return { n: off.length, off: off.filter(Boolean).length, on: on.filter(Boolean).length, both: off.filter((v, i) => v && on[i]).length };
  }, groups);
  // In color, the inverted letters sit on the paper, so they take the plain text color of the file. In the paper
  // color of their cells they vanished, and the HTML and SVG pages came out empty.
  const colored = () => p.evaluate(() => {
    const S = window.__sungfluence, C = window.Sungfluence, x = S.EXPORTERS.find((e) => e.id === 'txt-html');
    const o = Object.assign({}, S.exporterOpts(x), { cols: 80, chars: 'words', uni: false, blank: true, color: true });
    const on = S.twinGrid({ out: S.out }, Object.assign({}, o, { invert: true })), off = S.twinGrid({ out: S.out }, Object.assign({}, o, { invert: false }));
    const letters = on.grid.flat().filter((q) => q.ch.trim()), count = (s, re) => (s.match(re) || []).length;
    return { n: letters.length, plain: letters.filter((q) => q.plain).length, html: count(C.gridHTML(on, true, 'x'), /<span/g), svg: count(C.gridSVG(on, true), /<text[^>]* fill=/g),
      ansi: count(C.gridANSI(on, 256), /\u001b\[38;/g), htmlOff: count(C.gridHTML(off, true, 'x'), /<span/g) };
  });
  for (const paper of ['#ffffff', '#1b1b1d']) {
    await p.evaluate((pp) => { const S = window.__sungfluence; S.doc.out.paper = pp; S.scheduleText(0); }, paper); await wait(p);
    const g = await swap(false);
    check(g.off > 0 && g.on > 0 && !g.both && g.off + g.on === g.n, 'Invert with the words in order on paper ' + paper + ': the letters move to the empty cells (' + g.off + ' letters, ' + g.on + ' inverted, of ' + g.n + ' cells)');
    const c = await colored();
    check(c.n > 0 && c.plain === c.n && !c.html && !c.svg && !c.ansi && c.htmlOff > 0, 'and in color they are written in the text color of HTML, SVG and the terminal, not in the paper color (' + c.plain + ' of ' + c.n + ' letters; not inverted, ' + c.htmlOff + ' colored runs)');
  }
  const g2 = await swap(true);
  check(g2.off > 0 && g2.on > 0 && !g2.both && g2.off + g2.on === g2.n, 'and with two text art layers laid together (' + g2.off + ' letters, ' + g2.on + ' inverted, of ' + g2.n + ' cells)');
  await p.evaluate(() => { const S = window.__sungfluence; S.doc.out.paper = '#ffffff'; S.scheduleText(0); }); await wait(p);
  // the file holds what the preview shows
  const dl = p.waitForEvent('download', { timeout: 120000 });
  await p.evaluate(() => { const S = window.__sungfluence, x = S.EXPORTERS.find((e) => e.id === 'txt-plain'); S.runExporter(x, Object.assign(S.exporterOpts(x), { cols: 80, chars: 'words', uni: true })); });
  const d = await dl; const f = path.join(__dirname, 'out', 'tw-' + d.suggestedFilename()); await d.saveAs(f);
  check(fs.readFileSync(f, 'utf8').includes('𝐥𝐨𝐯𝐞'), 'the plain text file has the Unicode bold letters');
  // the preview and Copy the text read the same full-size letters as the file, once they are worked out, so the
  // words in order start in the same places on every row
  const full = await p.evaluate(() => new Promise((res) => { const S = window.__sungfluence, x = S.EXPORTERS.find((e) => e.id === 'txt-plain'), o = Object.assign(S.exporterOpts(x), { cols: 80, chars: 'words', uni: true }); const w = { alive: () => true, then: () => res(S.twinPreview(o)) }; const t0 = S.twinPreview(o, w); setTimeout(() => res(S.twinPreview(o)), 60000); if (t0 !== S.twinPreview(o)) res(t0); }));
  check(full + '\n' === fs.readFileSync(f, 'utf8'), 'the preview, from the full-size letters, is the text of the file');

  // the Export window: buttons for the characters, More for the rest, and a preview that follows them
  await p.evaluate(() => { const S = window.__sungfluence, x = S.EXPORTERS.find((e) => e.id === 'txt-plain'); Object.assign(S.exporterOpts(x), { chars: 'ramp', uni: false, cols: 60 }); S.openExport('txt-plain'); });
  await p.waitForTimeout(400);
  const seg = await p.evaluate(() => [...document.querySelectorAll('.exp-pane .seg button')].map((x) => x.textContent));
  check(['Keyboard', 'Letters', 'Digits', 'One character', 'Your own'].every((n) => seg.includes(n)) && !!(await p.$('.exp-pane .seg-more')), 'Characters are buttons, with More for the rest: ' + seg.join(', '));
  await p.evaluate(() => [...document.querySelectorAll('.exp-pane .seg button')].find((x) => x.textContent === 'Digits').click()); await p.waitForTimeout(300);
  check(only(await p.$eval('.exp-pre', (n) => n.textContent), /[0-9]/), 'clicking Digits updates the preview at once');
  await p.evaluate(() => [...document.querySelectorAll('.exp-pane .seg button')].find((x) => x.textContent === 'One character').click()); await p.waitForTimeout(300);
  await p.fill('.exp-pane input[id$="-one"]', '%'); await p.waitForTimeout(700);
  check(only(await p.$eval('.exp-pre', (n) => n.textContent), /%/), 'typing one character updates the preview');
  await p.selectOption('.exp-pane .seg-more', 'words'); await p.waitForTimeout(400);
  const uniSw = await p.$('.exp-pane input[id$="-uni"]');
  check(!!uniSw, 'The words of the art from More, and the Unicode switch appears for marked text');
  if (uniSw) { await uniSw.click(); await p.waitForTimeout(400); }
  check((await p.$eval('.exp-pre', (n) => n.textContent)).includes('𝐥𝐨𝐯𝐞'), 'the switch turns the preview bold');
  await p.screenshot({ path: __dirname + '/out/twins-export.png' });
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);

  // Text library, Characters tab: chips, All in order, Chosen
  await p.evaluate(() => { const S = window.__sungfluence; S.libState.checked.chars = new Set(['Capital letters', 'Digits']); S.libState.charMode = 'mix'; S.libState.picked = []; S.openLibrary({ obj: S.curLayer(), key: 'text', kind: 'glyphs', label: 'test' }); });
  await p.waitForTimeout(300);
  const chips = await p.$$eval('#library .char-chip', (n) => n.length);
  check(chips === 36, 'each ticked set shows as chips (' + chips + ')');
  await p.evaluate(() => [...document.querySelectorAll('#library .char-mode button')].find((x) => x.textContent === 'All in order').click()); await p.waitForTimeout(200);
  check(await p.$eval('#libPreview', (n) => n.textContent) === 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', 'All in order writes every character, set after set');
  for (const ch of ['Z', '7', 'A']) await p.evaluate((ch) => [...document.querySelectorAll('#library .char-chip')].find((x) => x.textContent === ch).click(), ch);
  await p.waitForTimeout(200);
  const st = await p.evaluate(() => ({ pv: document.getElementById('libPreview').textContent, mode: window.__sungfluence.libState.charMode, on: document.querySelectorAll('#library .char-chip[aria-pressed="true"]').length, label: [...document.querySelectorAll('#library .char-mode button')].map((x) => x.textContent).join('|') }));
  check(st.pv === 'Z7A' && st.mode === 'pick' && st.on === 3 && /Chosen \(3\)/.test(st.label), 'clicking chips chooses them in order: ' + st.pv);
  await p.screenshot({ path: __dirname + '/out/twins-library.png' });
  await p.evaluate(() => [...document.querySelectorAll('#library .char-chip')].find((x) => x.textContent === '7').click()); await p.waitForTimeout(200);
  check(await p.$eval('#libPreview', (n) => n.textContent) === 'ZA', 'clicking a chosen chip lets it go');
  await p.evaluate(() => [...document.querySelectorAll('#library button')].find((x) => /^Use/.test(x.textContent)).click()); await wait(p);
  check(await p.evaluate(() => window.__sungfluence.curLayer().text) === 'ZA', 'Use puts the chosen characters into the text');
  await p.evaluate(() => { const S = window.__sungfluence; S.libState.charMode = 'mix'; S.libState.picked = []; });

  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
