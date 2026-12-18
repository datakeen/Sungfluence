// Word cloud: an outline around each word and a size gradient from the photo and the shape at once.
// The outline is a thin line behind every word (but the smallest), in a shade of the word or one color, and it
// goes into the canvas, the SVG and the PDF. "Toward the middle and the strong tones" mixes the two size
// gradients with one slider, whose ends give the same words as the two gradients it mixes.
// SPDX-License-Identifier: AGPL-3.0-or-later
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { launch } = require('./browser');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const wait = async (p, ms = 90000) => { const t0 = Date.now(); await p.waitForTimeout(300); while (Date.now() - t0 < ms) { const busy = await p.evaluate(() => Object.keys(window.__sungfluence.jobs).length); if (!busy) break; await p.waitForTimeout(80); } await p.waitForTimeout(250); };
let fails = 0;
const check = (ok, msg, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg + (extra !== undefined ? '  (' + extra + ')' : '')); if (!ok) fails++; };
// the inflated streams of a PDF, joined
const pdfText = (f) => {
  const buf = fs.readFileSync(f), s = buf.toString('latin1'), parts = [];
  const re = /stream\r?\n/g; let m;
  while ((m = re.exec(s))) {
    const end = s.indexOf('endstream', m.index); if (end < 0) break;
    try { parts.push(zlib.inflateSync(buf.subarray(m.index + m[0].length, end)).toString('latin1')); } catch (e) { parts.push(buf.subarray(m.index + m[0].length, end).toString('latin1')); }
    re.lastIndex = end + 9;
  }
  return parts.join('\n');
};

(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, reducedMotion: 'reduce' });
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.abort());
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(require('url').pathToFileURL(path.resolve(__dirname, '../src/index.html')).href); await p.waitForTimeout(2000); await wait(p);
  const A = (fn, arg) => p.evaluate(fn, arg);
  await A(() => { window.__sungfluence.prefs.reveal = 'none'; });
  await A(() => { const S = window.__sungfluence; S.doc.text.applied = false; S.applyTextArt(); }); await wait(p);
  const set = async (o) => { await A((o) => { const S = window.__sungfluence; Object.assign(S.curLayer(), o); S.scheduleText(0); }, o); await wait(p); };
  const layout = () => A(() => window.__sungfluence.out.layers[0].items.filter((i) => i.t === 'text').map((i) => [i.s, Math.round(i.x), Math.round(i.y), +i.size.toFixed(2)].join()).join('|'));
  check(await A(() => window.__sungfluence.curLayer().mode) === 'cloud', 'the coffee sample starts as a Word cloud');

  // ---- size gradient from the photo and the shape at once ----
  await set({ gradient: 'center', gradientAmount: 0.8 }); const center = await layout();
  await set({ gradient: 'dark' }); const tones = await layout();
  await set({ gradient: 'mix', gradientMix: 1 }); const mix1 = await layout();
  await set({ gradientMix: 0 }); const mix0 = await layout();
  await set({ gradientMix: 0.5 }); const mixHalf = await layout();
  check(mix1 === center, 'the mix at 1 gives the same words as Toward the middle');
  check(mix0 === tones, 'the mix at 0 gives the same words as the parts with the most ink');
  check(mixHalf !== center && mixHalf !== tones && mixHalf.length > 0, 'the mix in between gives a layout of its own');
  // where the biggest words land: between the two, on average
  const bigAt = () => A(() => {
    const S = window.__sungfluence, o = S.out, t = o.layers[0].items.filter((i) => i.t === 'text').sort((a, b) => b.size - a.size).slice(0, 12);
    const ink = t.reduce((a, i) => a + S.baseSrc.lum[Math.min(S.baseSrc.h - 1, Math.floor(i.y / o.H * S.baseSrc.h)) * S.baseSrc.w + Math.min(S.baseSrc.w - 1, Math.floor(i.x / o.W * S.baseSrc.w))], 0) / t.length;
    return +ink.toFixed(3);
  });
  await set({ gradient: 'mix', gradientMix: 0, gradientAmount: 1 }); const lumTone = await bigAt();
  await set({ gradientMix: 1 }); const lumShape = await bigAt();
  check(lumTone >= lumShape - 0.02, 'at 0 the biggest words sit on the brightest parts of the lit cup, at 1 they move to the middle of the shape', lumTone + ' vs ' + lumShape);

  // the panel: the choice, and its slider only when the mix is picked, folded under More Word cloud settings
  await A(() => { window.__sungfluence.buildPanel(); });
  let ui = await A(() => ({ opt: !!document.querySelector('#c-gradient option[value="mix"]'), slider: !!document.getElementById('c-gradientMix'), inMore: !!document.getElementById('c-gradientMix') && !!document.getElementById('c-gradientMix').closest('details') }));
  check(ui.opt && ui.slider && ui.inMore, 'Bigger words offers the mix, with its slider under More Word cloud settings', JSON.stringify(ui));
  const noteIn = await A(() => { const n = [...document.querySelectorAll('#controls .note')].find((x) => /At 0 the sizes follow/.test(x.textContent)); return n ? !!n.closest('details') : null; });
  check(noteIn === true, 'the note for the mix sits with its slider under More Word cloud settings', String(noteIn));
  await set({ gradient: 'light', gradientAmount: 0.6 }); await A(() => { window.__sungfluence.buildPanel(); });
  check(!(await A(() => !!document.getElementById('c-gradientMix'))), 'the slider hides for the other choices');

  // ---- an outline around each word ----
  const before = await layout();
  ui = await A(() => ({ line: !!document.getElementById('c-wordLine'), inMore: !!(document.getElementById('c-wordLine') || { closest: () => null }).closest('details'), from: !!document.getElementById('c-wordLineFrom-l') }));
  check(ui.line && ui.inMore && !ui.from, 'Outline around each word sits under More Word cloud settings, its color choice hidden while it is off', JSON.stringify(ui));
  const svg0 = await A(() => window.Sungfluence.toSVG(window.__sungfluence.out, ''));
  check(!/word-outline/.test(svg0), 'no outline group while the outline is off');
  await set({ wordLine: 1 });
  check(await layout() === before, 'a thin outline fits in the gap: the words stay where they were');
  await A(() => { window.__sungfluence.buildPanel(); });
  check(await A(() => !!document.getElementById('c-wordLineFrom-l') && !document.querySelector('[aria-label="Word outline color"]')), 'with an outline the color choice shows; one color of its own only when picked');
  await set({ wordLine: 2 });
  const r = await A(() => {
    const S = window.__sungfluence, o = S.out, L = o.layers[0], C = window.Sungfluence;
    const words = L.items.filter((i) => i.t === 'text'), big = words.filter((i) => i.size >= 6 * L.wordLine);
    const lum = (h) => { const c = C.parseColor(h); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const ring = C.ringOf(L, big[0]);
    const svg = C.toSVG(o, '');
    const grp = (/<g id="layer-1-cloud-word-outline"[^>]*>([\s\S]*?)<\/g>/.exec(svg) || [])[1] || '';
    // the canvas: the outline adds pixels around the words
    const draw = (w) => { const c = document.createElement('canvas'); c.width = o.W; c.height = o.H; const lw = L.wordLine; L.wordLine = w; C.draw(c.getContext('2d'), o, 1); L.wordLine = lw; const d = c.getContext('2d').getImageData(0, 0, o.W, o.H).data; return d; };
    const a = draw(0), bb = draw(L.wordLine);
    let diff = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - bb[i]) + Math.abs(a[i + 1] - bb[i + 1]) + Math.abs(a[i + 2] - bb[i + 2]) > 30) diff++;
    return { n: words.length, big: big.length, small: words.length - big.length, rings: (grp.match(/<text /g) || []).length, round: /stroke-linejoin="round"/.test(grp), width: (/stroke-width="([\d.]+)"/.exec(grp) || [])[1], lighter: lum(ring.fill) > lum(big[0].fill), under: svg.indexOf('word-outline') < svg.indexOf('id="layer-1-cloud"'), diff, smallRing: words.some((i) => i.size < 6 * L.wordLine && C.ringOf(L, i)), w: L.wordLine };
  });
  check(r.rings === r.big && r.big > 50, 'the SVG has one outline per word, in a group of its own', r.rings + ' outlines, ' + r.big + ' words big enough');
  check(r.small > 0 && !r.smallRing, 'the smallest words stay plain, so they do not turn into blots', r.small + ' plain');
  check(r.round && Math.abs(+r.width - 2 * r.w) < 0.02 && r.under, 'the line has round corners, twice its width behind the word, and lies under the words', r.width);
  check(r.lighter, 'from each word: on dark paper the line is a lighter shade of its word');
  check(r.diff > 2000, 'the canvas draws the outline', r.diff + ' pixels changed');
  await p.locator('#art').screenshot({ path: OUT + '/cloudline-word.png' });

  await set({ wordLineFrom: 'color', wordLineColor: '#e4572e' });
  await A(() => { window.__sungfluence.buildPanel(); });
  const own = await A(() => { const S = window.__sungfluence, L = S.out.layers[0]; return { c: L.wordLineColor, svg: window.Sungfluence.toSVG(S.out, ''), picker: !!document.querySelector('[aria-label="Word outline color"]') }; });
  const grp = (/<g id="layer-1-cloud-word-outline"[^>]*>([\s\S]*?)<\/g>/.exec(own.svg) || [])[1] || '';
  const strokes = new Set((grp.match(/stroke="(#[0-9a-f]{6})"/gi) || []));
  check(own.picker && strokes.size === 1 && grp.includes('stroke="' + own.c + '"'), 'one color: every outline takes the chosen color, fitted to the paper', own.c);
  await p.locator('#art').screenshot({ path: OUT + '/cloudline-color.png' });

  // a wide outline widens the gap, so the lines of neighbors do not run together
  await set({ wordLine: 6 });
  const wide = await A(() => window.__sungfluence.out.layers[0].items.filter((i) => i.t === 'text').length);
  check(wide < r.n, 'a wide outline makes room for itself, with fewer words', wide + ' against ' + r.n);
  await set({ wordLine: 2 });

  // the PDF: each outline as stroked letters with round joins, in the chosen color, before the words
  const dl = p.waitForEvent('download', { timeout: 180000 });
  await A(() => { const S = window.__sungfluence, x = S.EXPORTERS.find((e) => e.id === 'pdf-print'); S.runExporter(x, Object.assign({}, S.exporterOpts(x), { picture: false })); });
  const d = await dl; const f = path.join(OUT, 'cloudline-' + d.suggestedFilename()); await d.saveAs(f);
  const pdf = pdfText(f);
  const tr = (pdf.match(/\b1 Tr\b/g) || []).length;
  check(tr >= r.big * 0.9 && /\b1 j\b/.test(pdf), 'the PDF draws the outlines as stroked letters with round joins', tr + ' stroked runs');
  check(pdf.indexOf('1 Tr') < pdf.lastIndexOf('0 Tr'), 'the PDF draws the outlines before the words');

  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails ? fails + ' check(s) failed' : 'all word outline and size mix checks passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
