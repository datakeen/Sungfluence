// Export sizes, WebP, TIFF, the HTML page of the art, text previews with Copy, the background row in the Export
// window with its Color code fold, the file size the window works out, color codes and the suggested paper.
// SPDX-License-Identifier: AGPL-3.0-or-later
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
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
  const grab = async (id, opts) => {
    const dl = p.waitForEvent('download', { timeout: 120000 });
    await p.evaluate(([id, opts]) => { const S = window.__sungfluence, x = S.EXPORTERS.find((e) => e.id === id); S.runExporter(x, Object.assign(S.exporterOpts(x), opts || {})); }, [id, opts]);
    const d = await dl; const f = path.join(__dirname, 'out', 'xp-' + d.suggestedFilename()); await d.saveAs(f); return f;
  };
  const tw = await p.evaluate(() => window.__sungfluence.artGeom(1).TW);

  // sizes
  let f = await grab('png-art', { size: '2' });
  let buf = fs.readFileSync(f);
  check(buf.readUInt32BE(16) === tw * 2, 'PNG at 2 times the artboard is ' + buf.readUInt32BE(16) + ' px wide (artboard ' + tw + ')');
  f = await grab('png-art', { size: 'custom', sizeW: '1234' });
  check(fs.readFileSync(f).readUInt32BE(16) === 1234, 'PNG at a width of your own: 1234 px');
  const capped = await p.evaluate(() => { const S = window.__sungfluence, x = S.EXPORTERS.find((e) => e.id === 'png-art'); return x.info({ size: 'custom', sizeW: '50000' }); });
  check(/^12000 × /.test(capped) && /Kept to 12000/.test(capped), 'a huge width is kept to 12000 px, and says so');

  // WebP
  f = await grab('webp-art', { size: '1080', quality: 0.85 });
  buf = fs.readFileSync(f);
  check(buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP', 'WebP is a real WebP file (' + Math.round(buf.length / 1024) + ' KB)');

  // TIFF: parse the header and the first strip
  await p.evaluate(() => { const S = window.__sungfluence; S.doc.out.transparent = true; S.doc.out.dpi = 300; });
  f = await grab('tiff-art', { size: '1080' });
  buf = fs.readFileSync(f);
  const ifd = buf.readUInt32LE(4), n = buf.readUInt16LE(ifd), tags = {};
  for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; tags[buf.readUInt16LE(e)] = { type: buf.readUInt16LE(e + 2), count: buf.readUInt32LE(e + 4), v: buf.readUInt32LE(e + 8) }; }
  const W = tags[256].v, H = tags[257].v, nStrips = tags[273].count;
  const off0 = nStrips === 1 ? tags[273].v : buf.readUInt32LE(tags[273].v), len0 = nStrips === 1 ? tags[279].v : buf.readUInt32LE(tags[279].v);
  let rows = null; try { rows = zlib.inflateSync(buf.subarray(off0, off0 + len0)); } catch (e) { rows = null; }
  const xres = buf.readUInt32LE(tags[282].v) / buf.readUInt32LE(tags[282].v + 4);
  check(buf.toString('latin1', 0, 2) === 'II' && buf.readUInt16LE(2) === 42 && W === 1080, 'TIFF header and size are right: ' + W + ' × ' + H);
  check(tags[277].v === 4 && tags[338].v === 2 && tags[259].v === 8 && tags[317].v === 2, 'TIFF: RGBA with transparency, Deflate, predictor');
  check(rows && rows.length === Math.min(64, H) * W * 4, 'TIFF: the first strip unpacks to whole rows');
  check(Math.round(xres) === 300, 'TIFF: 300 dpi inside');
  await p.evaluate(() => { window.__sungfluence.doc.out.transparent = false; });

  // HTML page of the art
  f = await grab('html-art');
  let t = fs.readFileSync(f, 'utf8');
  check(/^<!doctype html>/.test(t) && /<svg[^>]*width="100%"/.test(t) && /<text\b/.test(t), 'HTML page, as on screen: live SVG letters that scale');
  check(/@font-face\{font-family:'Inter'/.test(t) && !/fonts\.googleapis/.test(t), 'and it carries its fonts, so it works offline');
  f = await grab('txt-html', { cols: 60, color: true });
  t = fs.readFileSync(f, 'utf8');
  check(/<meta name="viewport"/.test(t) && /calc\(96vw/.test(t) && /<span style="color:#/.test(t), 'HTML, plain text: sized to the window, in color');

  // the Export window: preview and Copy for text twins, background row for pictures
  await p.evaluate(() => window.__sungfluence.runCommand('file.export')); await p.waitForTimeout(300);
  // Plain text sits under More formats, past the four most used
  if (await p.$('#expAll[aria-expanded="false"]')) await p.click('#expAll');
  await p.click('.exp-item[data-id="txt-plain"]'); await p.waitForTimeout(300);
  const pv = await p.evaluate(() => { const pre = document.querySelector('.exp-pre'); return { lines: pre ? pre.textContent.split('\n').length : 0, copy: [...document.querySelectorAll('.exp-pane button, #dlg button')].some((b) => b.textContent === 'Copy the text') }; });
  check(pv.lines > 10 && pv.copy, 'Plain text shows a preview (' + pv.lines + ' lines) and a Copy button');
  await p.click('.exp-item[data-id="png-art"]'); await p.waitForTimeout(300);
  const bg = await p.evaluate(() => { const r = document.querySelector('.exp-bg'); return r ? { n: r.querySelectorAll('.sw').length, labels: [...r.querySelectorAll('.sw')].map((b) => b.getAttribute('aria-label')).join('|') } : null; });
  check(bg && /Transparent/.test(bg.labels) && /Warm black/.test(bg.labels) && /Dark coal/.test(bg.labels) && /Off-white/.test(bg.labels) && /Suggested/.test(bg.labels), 'PNG shows the Background row: transparent, the swatches and a suggested color');
  await p.click('.exp-bg button[aria-label="Dark coal paper"]'); await wait(p);
  check(await p.evaluate(() => window.__sungfluence.doc.out.paper === '#2b2b2b' && !window.__sungfluence.doc.out.transparent), 'a swatch in the Export window sets the background');
  await p.screenshot({ path: __dirname + '/out/xp-window.png' });
  // the Color code fold follows the background: closed for a swatch, open for a color of your own, empty for
  // Transparent, and a fold opened by hand is not remembered
  const fold = () => p.evaluate(() => { const d = document.querySelector('.exp-code'), i = d && d.querySelector('input.field'); return d ? { open: d.open, val: i ? i.value : null } : {}; });
  check((await fold()).open === false, 'with a swatch picked, the Color code fold is closed');
  await p.click('.exp-code > summary'); await p.waitForTimeout(150);
  check((await fold()).open === true, 'the fold opens by hand');
  await p.click('.exp-bg button[aria-label="Warm black paper"]'); await wait(p);
  check((await fold()).open === false, 'picking another swatch closes it again');
  await p.click('.exp-code > summary'); await p.waitForTimeout(150);
  await p.locator('.exp-code input.field').fill('#3a5f7d'); await p.locator('.exp-code input.field').press('Enter'); await wait(p);
  let fd = await fold();
  check(fd.open === true && fd.val === '#3a5f7d', 'a color of your own keeps it open, with its code: ' + JSON.stringify(fd));
  await p.click('.exp-bg button[aria-label="Transparent background"]'); await wait(p);
  fd = await fold();
  check(fd.open === false && fd.val === '', 'Transparent closes it, and its Color code box is empty: ' + JSON.stringify(fd));
  await p.click('.exp-code > summary'); await p.waitForTimeout(150);
  await p.screenshot({ path: __dirname + '/out/xp-window-clear.png' });
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await p.evaluate(() => window.__sungfluence.openExport('png-art')); await p.waitForTimeout(300);
  check((await fold()).open === false, 'the fold opened by hand is closed when the window opens again');
  await p.click('.exp-bg button[aria-label="Dark coal paper"]'); await wait(p);

  // the size line: the pixels at once, then about how big the file will be, worked out from the art itself, and
  // worked out again when the size changes
  const sizeLine = () => p.evaluate(() => (document.querySelector('.exp-info') || {}).textContent || '');
  const aboutRe = /about ([\d.]+) (KB|MB)/, bytesOf = (s) => { const m = aboutRe.exec(s); return m ? +m[1] * (m[2] === 'MB' ? 1e6 : 1e3) : 0; };
  const sized = async () => { const t0 = Date.now(); let s = ''; while (Date.now() - t0 < 60000 && !aboutRe.test(s = await sizeLine())) await p.waitForTimeout(100); return s; };
  const firstLine = await sizeLine();
  const est1 = await sized();
  check(/^\d+ × \d+ px/.test(firstLine) && aboutRe.test(est1), 'the size line shows the pixels at once, then the file size: ' + firstLine + ' / ' + est1);
  await p.selectOption('#c-ex-png-art-size', '2'); await p.waitForTimeout(100);
  const twoLine = await sizeLine();
  const est2 = await sized();
  check(twoLine.startsWith(tw * 2 + ' × ') && bytesOf(est2) > bytesOf(est1), 'a new size works the file size out again: ' + est2);
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  // against the real file: close, for the paper and for a transparent background
  for (const clear of [false, true]) {
    await p.evaluate((clear) => { const S = window.__sungfluence; S.doc.out.transparent = clear; S.scheduleAllText(0); }, clear); await wait(p);
    const est = await p.evaluate(() => new Promise((res) => {
      const S = window.__sungfluence, x = S.EXPORTERS.find((e) => e.id === 'png-art'), o = S.exporterOpts(x);
      const when = { alive: () => true, then: () => res(x.info(o, when)) };
      const line = x.info(o, when); if (/about/.test(line)) res(line);
      setTimeout(() => res(''), 60000);
    }));
    const real = fs.statSync(await grab('png-art')).size, r = bytesOf(est) / real;
    check(r > 0.75 && r < 1.33, 'the estimate is close to the real PNG' + (clear ? ', transparent' : '') + ': ' + est + ', real ' + Math.round(real / 1e3) + ' KB');
  }
  await p.evaluate(() => { const S = window.__sungfluence; S.doc.out.transparent = false; S.scheduleAllText(0); }); await wait(p);

  // color codes
  const codes = await p.evaluate(() => { const S = window.__sungfluence; return ['#15120f', '21, 18, 15', 'rgb(21 18 15)', 'hsl(30, 17%, 7%)', 'cmyk(0, 14, 29, 92)', 'f00', 'nonsense'].map((c) => S.parseColorCode(c)); });
  check(codes[0] === '#15120f' && codes[1] === '#15120f' && codes[2] === '#15120f' && codes[5] === '#ff0000' && codes[6] === null, 'color codes in HEX and RGB read exactly: ' + codes.join(' '));
  const near = (h, r, g, bb) => { const n = parseInt(h.slice(1), 16); return Math.abs((n >> 16) - r) + Math.abs((n >> 8 & 255) - g) + Math.abs((n & 255) - bb) < 12; };
  check(near(codes[3], 21, 18, 15) && near(codes[4], 21, 18, 15), 'HSL and CMYK codes land on the same color: ' + codes[3] + ' ' + codes[4]);
  await p.evaluate(() => { const S = window.__sungfluence; S.ui.tab = 'output'; S.buildPanel(); });
  await p.click('#paperMore > summary');
  const cc = p.locator('#sec-paper .color-code input.field');
  await cc.fill('cmyk(0, 30, 60, 10)'); await cc.press('Enter'); await wait(p);
  check(await p.evaluate(() => /^#e/.test(window.__sungfluence.doc.out.paper)), 'typing a CMYK code in the Background section sets the paper: ' + await p.evaluate(() => window.__sungfluence.doc.out.paper));
  const sg = await p.evaluate(() => window.__sungfluence.suggestedPaper());
  check(sg && /^#[0-9a-f]{6}$/.test(sg.hex) && /from the photo/.test(sg.why), 'the suggested paper has a reason: ' + (sg && sg.why));

  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' export checks failed' : 'all export checks passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
