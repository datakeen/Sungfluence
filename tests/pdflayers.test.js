// Every export follows the layer stack. A document with the photo, a Picture layer, an extra Vector layer and two
// text art layers: the vector PDFs hold the layers in the stack order (a picture for the photo and the Picture
// layer, paths for the vector layer, live letters in the app's fonts for each text art layer), the blend of a layer
// goes into the PDF, a rendered page looks like the screen, and the text twins take characters from both text art
// layers. The Export window no longer says that a format draws one text art layer. The letters keep the weight the
// screen shows.
// SPDX-License-Identifier: AGPL-3.0-or-later
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const { launch } = require('./browser');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const wait = async (p, ms = 90000) => { const t0 = Date.now(); await p.waitForTimeout(300); while (Date.now() - t0 < ms) { const busy = await p.evaluate(() => Object.keys(window.__sungfluence.jobs).length); if (!busy) break; await p.waitForTimeout(150); } await p.waitForTimeout(400); };
let fails = 0;
const check = (ok, msg, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg + (extra !== undefined ? ' (' + extra + ')' : '')); if (!ok) fails++; };

// the objects and inflated streams of a PDF. page: the page content with each layer group (/SFGn Do) written out
// in place after its Do; raw: the page content as it is.
function readPDF(f) {
  const buf = fs.readFileSync(f), s = buf.toString('latin1'), streams = [], byObj = {};
  const re = /stream\r?\n/g; let m;
  while ((m = re.exec(s))) {
    const end = s.indexOf('endstream', m.index); let t;
    if (end < 0) break;
    try { t = zlib.inflateSync(buf.subarray(m.index + m[0].length, end)).toString('latin1'); } catch (e) { t = buf.subarray(m.index + m[0].length, end).toString('latin1'); }
    streams.push(t);
    const objs = [...s.slice(Math.max(0, m.index - 4000), m.index).matchAll(/(\d+) 0 obj/g)];
    if (objs.length) byObj[objs[objs.length - 1][1]] = t;
    re.lastIndex = end + 9;
  }
  const ref = (name) => { const r = new RegExp('/' + name + ' (\\d+) 0 R').exec(s); return r ? r[1] : null; };
  const cm = /\/Contents (\d+) 0 R/.exec(s), raw = cm ? byObj[cm[1]] || '' : '';
  const expand = (t, depth) => (depth > 3 ? t : t.replace(/\/(SFG\d+) Do/g, (all, n) => all + '\n' + expand(byObj[ref(n)] || '', depth + 1)));
  const font = (res) => { const r = ref(res); if (!r) return ''; const at = s.indexOf('\n' + r + ' 0 obj'); const b = /\/BaseFont\s*\/([^\s/>]+)/.exec(s.slice(at, at + 600)); return b ? b[1] : ''; };
  // the opacity a graphics state sets
  const gsOpacity = (name) => { const r = ref(name); if (!r) return null; const at = s.indexOf('\n' + r + ' 0 obj'); const o = /\/ca ([\d.]+)/.exec(s.slice(at, at + 300)); return o ? +o[1] : null; };
  return { s, raw, page: expand(raw, 0), group: (n) => byObj[ref(n)] || '', font, gsOpacity, images: (s.match(/\/Subtype \/Image/g) || []).length };
}

(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, reducedMotion: 'reduce' });
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.abort());
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(require('url').pathToFileURL(path.resolve(__dirname, '../src/index.html')).href); await p.waitForTimeout(2000);
  await p.evaluate(() => window.__sungfluence.useSample('coffee')); await wait(p);
  await p.evaluate(() => window.__sungfluence.applyTextArt()); await wait(p);
  const A = (fn, arg) => p.evaluate(fn, arg);
  const grab = async (id, opts) => {
    const dl = p.waitForEvent('download', { timeout: 180000 });
    await A(([id, opts]) => { const S = window.__sungfluence, x = S.EXPORTERS.find((e) => e.id === id); S.runExporter(x, Object.assign({}, S.exporterOpts(x), opts || {})); }, [id, opts]);
    const d = await dl; const f = path.join(OUT, 'pdflayers-' + d.suggestedFilename()); await d.saveAs(f); return f;
  };

  // the main text art in rows of a serif, with plain ink letters
  await A(() => { const S = window.__sungfluence; S.selectLayer('text'); S.setLayerStyle('rows'); Object.assign(S.curLayer(), { font: 'serif', weight: 400, letterFill: 'ink', text: 'coffee beans' }); S.scheduleText(0); });
  await wait(p);
  // a Picture layer: red on its left half, clear on its right half, at 60%
  const pic = await A(async () => {
    const S = window.__sungfluence, c = document.createElement('canvas'); c.width = 400; c.height = 200;
    const x = c.getContext('2d'); x.fillStyle = '#ff0000'; x.fillRect(0, 0, 200, 200);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    S.selectLayer('photo');
    const id = await S.addPictureLayerFromFile(new File([blob], 'half.png', { type: 'image/png' }));
    S.layerOf(id).opacity = 0.6;
    return id;
  });
  await wait(p);
  // an extra Vector layer with a blue square, blended with Multiply
  const vec = await A(() => {
    const S = window.__sungfluence, id = S.addLayer('lines'), [w, h] = S.imgSize, n = (x, y) => ({ x, y, ix: 0, iy: 0, ox: 0, oy: 0 });
    S.addPath({ nodes: [n(w * 0.55, h * 0.3), n(w * 0.85, h * 0.3), n(w * 0.85, h * 0.7), n(w * 0.55, h * 0.7)], closed: true, fill: '#2050ff', fillOnly: true });
    S.layerOf(id).blend = 'multiply';
    return id;
  });
  // a second text art layer in a monospaced font
  const t2 = await A(() => window.__sungfluence.addLayer('text'));
  await wait(p);
  await A(() => { const S = window.__sungfluence; S.setLayerStyle('rows'); Object.assign(S.curLayer(), { font: 'mono', weight: 400, letterFill: 'ink', text: 'crema' }); S.scheduleText(0); });
  await wait(p);
  // the order, top first: text 2, vector 2, text, picture, vector, photo; the photo shown, the paper white
  await A(([t2, vec, pic]) => {
    const S = window.__sungfluence;
    S.doc.order = [t2, vec, 'text', pic, 'lines', 'photo'];
    S.doc.photo.visible = true; S.doc.out.transparent = false; S.doc.out.paper = '#ffffff';
    S.compose();
  }, [t2, vec, pic]);
  await wait(p);
  const setup = await A(([t2, vec, pic]) => { const S = window.__sungfluence; return { kinds: S.doc.order.map(S.kindOf).join(','), shown: S.exportTextIds().join(','), fill: [S.layerOf('text'), S.layerOf(t2)].some((T) => S.activeLayers(T).some(window.Sungfluence.fillOn)), objs: S.objsOn(pic).length, paths: S.vecPaths(vec).length }; }, [t2, vec, pic]);
  check(setup.kinds === 'text,lines,text,photo,lines,photo' && setup.shown === t2 + ',text' && !setup.fill && setup.objs === 1 && setup.paths === 1, 'the document has a Picture layer, an extra Vector layer and two text art layers', JSON.stringify(setup));

  // ---- the Export window says nothing about one text art layer any more ----
  const win = await A(() => {
    const S = window.__sungfluence, res = {};
    for (const id of ['pdf-print', 'pdf-cmyk', 'txt-plain', 'code']) { S.openExport(id); res[id] = !!document.querySelector('.exp-one-text'); }
    const pre = document.querySelector('.exp-pre');
    S.openExport('txt-plain');
    const pre2 = document.querySelector('.exp-pre'), x = S.EXPORTERS.find((e) => e.id === 'txt-plain');
    res.pre = pre2 ? pre2.textContent : '';
    res.want = S.twinPreview(S.exporterOpts(x)).split('\n').slice(0, 60).join('\n');
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    return res;
  });
  check(!win['pdf-print'] && !win['pdf-cmyk'] && !win['txt-plain'] && !win.code, 'no format says it draws one text art layer', JSON.stringify(win).slice(0, 80));
  check(win.pre.trim().length > 100 && win.pre === win.want, 'the text preview shows every text art layer laid together', win.pre.length + ' characters');

  // the PNG of the visible layers, the reference the rendered PDF pages are compared with
  const viewPNG = fs.readFileSync(await grab('png-view')).toString('base64');

  // ---- PDF for print: the layers in the stack order ----
  const f1 = await grab('pdf-print', { picture: false });
  const P = readPDF(f1), c = P.page;
  const dos = [...c.matchAll(/\/(?:I|SFI)\d+ Do/g)].map((m) => m.index);
  const tfs = [...c.matchAll(/\/(F\d+) [\d.]+ Tf/g)].map((m) => ({ at: m.index, f: m[1] }));
  // a style may use a few weights of its font: the letters are told apart by family
  const fam = (f) => (/Playfair/i.test(P.font(f)) ? 'serif' : /JetBrains/i.test(P.font(f)) ? 'mono' : P.font(f));
  const fams = [...new Set(tfs.map((t) => fam(t.f)))];
  const aLast = Math.max(...tfs.filter((t) => fam(t.f) === 'serif').map((t) => t.at)), bFirst = Math.min(...tfs.filter((t) => fam(t.f) === 'mono').map((t) => t.at));
  const curve = c.indexOf(' c\n', aLast);
  check(P.images >= 2 && dos.length === 2, 'an image for the photo and one for the Picture layer', P.images + ' images, ' + dos.length + ' drawn');
  check(fams.join() === 'serif,mono' && aLast < bFirst, 'each text art layer has live letters in its own embedded font, the lower one first', fams.join(', '));
  check(dos.length === 2 && dos[1] < tfs[0].at, 'the photo and the Picture layer come before the letters of the main text art', dos.join(',') + ' < ' + tfs[0].at);
  check(curve > aLast && curve < bFirst, 'the vector square sits between the two text art layers', aLast + ' < ' + curve + ' < ' + bFirst);
  check(/\/SFBMMultiply gs\n\/SFG\d+ Do/.test(P.raw) && /\/BM \/Multiply/.test(P.s), 'the Multiply blend of the vector layer goes on its group, so the layer blends as one');
  // each layer is one isolated transparency group: its opacity and blend apply once to the whole layer, as on screen
  const groups = [...P.raw.matchAll(/\/SFG\d+ Do/g)].length;
  check(groups === 5 && /\/Group << \/S \/Transparency \/I true >>/.test(P.s) && !/\bBT\b/.test(P.raw), 'each shown layer goes into the page as a group of its own', groups + ' groups');
  const picG = [...P.raw.matchAll(/\/(GS\d+) gs\n\/(SFG\d+) Do/g)].find((m) => /\/SFI\d+ Do/.test(P.group(m[2])));
  const innerOp = picG ? [...P.group(picG[2]).matchAll(/\/(GS\d+) gs/g)].map((m) => P.gsOpacity(m[1])) : [];
  check(picG && Math.abs(P.gsOpacity(picG[1]) - 0.6) < 0.01 && innerOp.every((v) => v === 1), 'the Picture layer takes its 60% opacity once, on its group', picG ? picG[1] + ' = ' + P.gsOpacity(picG[1]) + ', inside ' + innerOp.join(' ') : 'no group');
  // a picture with clear parts goes in with a soft mask that the app packed itself, not as PNG bytes jsPDF unpacks
  check(/\/SMask \d+ 0 R/.test(P.s) && /\/SFI\d+ Do/.test(P.page), 'the Picture layer goes in with its clear parts as a soft mask');

  // ---- the page, rendered, looks like the screen ----
  const render = (f, tag) => {
    const prefix = path.join(OUT, 'pdflayers-' + tag);
    try { execFileSync('pdftoppm', ['-png', '-r', '30', '-singlefile', f, prefix], { stdio: ['ignore', 'ignore', 'pipe'] }); } catch (e) { return { err: String(e.stderr || e.message) }; }
    return { png: fs.readFileSync(prefix + '.png').toString('base64') };
  };
  const compare = (png) => A(async ([png, ref]) => {
    const S = window.__sungfluence, g = S.printGeom();
    const im = new Image(); im.src = 'data:image/png;base64,' + png; await im.decode();
    const ppm = im.width / g.pw, w = 48, h = Math.round(48 * g.ah / g.aw);
    const cut = (draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; draw(x); return x.getImageData(0, 0, w, h).data; };
    const a = cut((x) => x.drawImage(im, g.x * ppm, g.y * ppm, g.aw * ppm, g.ah * ppm, 0, 0, w, h));
    // the PNG of the visible layers: the screen composite at full size
    const rm = new Image(); rm.src = 'data:image/png;base64,' + ref; await rm.decode();
    const b = cut((x) => x.drawImage(rm, 0, 0, w, h));
    let d = 0; for (let i = 0; i < a.length; i += 4) d += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    // the red Picture layer shows on the left of the page, the blue square on the right
    const red = (px) => { let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i] > px[i + 2] + 60 && px[i] > px[i + 1] + 60) n++; return n; };
    return { diff: d / (a.length / 4) / 3, redPdf: red(a), redScreen: red(b) };
  }, [png, viewPNG]);
  const r1 = render(f1, 'vector');
  if (r1.err && /ENOENT/.test(r1.err)) console.log('skip  pdftoppm is not installed: the rendered page is not compared');
  else {
    check(!r1.err, 'pdftoppm reads the PDF without errors', (r1.err || '').slice(0, 80));
    if (r1.png) {
      const cmp = await compare(r1.png);
      check(cmp.diff < 15 && cmp.redPdf > 0.5 * cmp.redScreen, 'the rendered PDF page looks like the PNG of the visible layers', 'mean difference ' + cmp.diff.toFixed(1) + ', red ' + cmp.redPdf + ' / ' + cmp.redScreen);
    }
  }

  // ---- CMYK PDF: the same layers, in CMYK inks ----
  const P2 = readPDF(await grab('pdf-cmyk'));
  const fonts2 = [...new Set([...P2.page.matchAll(/\/(F\d+) [\d.]+ Tf/g)].map((m) => P2.font(m[1]).replace(/-\d+$/, '')))];
  check(P2.images >= 2 && fonts2.length === 2 && / k\n/.test(P2.page), 'the CMYK PDF holds both pictures and both text art layers, in CMYK', P2.images + ' images, ' + fonts2.length + ' fonts');

  // ---- PDF for print as a picture: every layer composited ----
  const f3 = await grab('pdf-print', { picture: true });
  const r3 = render(f3, 'picture');
  if (r3.png) {
    const cmp = await compare(r3.png);
    check(cmp.diff < 15 && cmp.redPdf > 0.5 * cmp.redScreen, 'PDF for print as a picture draws every layer, as on screen', 'mean difference ' + cmp.diff.toFixed(1) + ', red ' + cmp.redPdf + ' / ' + cmp.redScreen);
  }

  // ---- text twins: characters from both text art layers ----
  const tw = await A((t2) => {
    const S = window.__sungfluence, x = S.EXPORTERS.find((e) => e.id === 'txt-plain'), o = S.exporterOpts(x);
    const half = (out, left) => Object.assign({}, out, { layers: out.layers.map((L) => Object.assign({}, L, { items: L.items.filter((it) => (it.x < out.W / 2) === left) })) });
    const A0 = half(S.textRT.get('text').out, false), B0 = half(S.textRT.get(t2).out, true);
    const lines = (r) => window.Sungfluence.gridLines(S.twinGrid(r, o));
    const both = lines({ groups: [{ out: A0 }, { out: B0 }] }), a = lines({ out: A0 }), bb = lines({ out: B0 });
    const cols = +o.cols, L = (s) => s.padEnd(cols).slice(0, cols / 2 - 2), R = (s) => s.padEnd(cols).slice(cols / 2 + 2);
    const ink = (arr) => arr.join('').replace(/\s/g, '').length;
    return { leftFromB: both.every((s, i) => L(s) === L(bb[i])), rightFromA: both.every((s, i) => R(s) === R(a[i])), inkL: ink(both.map(L)), inkR: ink(both.map(R)) };
  }, t2);
  check(tw.leftFromB && tw.rightFromA && tw.inkL > 20 && tw.inkR > 20, 'the text twin lays both text art layers together: each shows where it has ink', JSON.stringify(tw));
  // the plain text file changes when the upper text art layer is hidden
  const both = fs.readFileSync(await grab('txt-plain'), 'utf8');
  await A((t2) => { const S = window.__sungfluence; S.layerOf(t2).visible = false; S.compose(); }, t2);
  const one = fs.readFileSync(await grab('txt-plain'), 'utf8');
  check(both !== one && both.replace(/\s/g, '').length >= one.replace(/\s/g, '').length, 'the plain text file takes characters from both shown text art layers', both.replace(/\s/g, '').length + ' / ' + one.replace(/\s/g, '').length + ' characters');
  // a hidden text art layer stays out of the PDF
  const P4 = readPDF(await grab('pdf-print', { picture: false }));
  const fonts4 = [...new Set([...P4.page.matchAll(/\/(F\d+) [\d.]+ Tf/g)].map((m) => P4.font(m[1]).replace(/-\d+$/, '')))];
  check(fonts4.join() === 'playfair-display', 'a hidden text art layer stays out of the PDF', fonts4.join(', '));
  // the letters keep their weight: the PDF embeds the face the screen shows for it, and makes up a bold where the
  // screen does (Special Elite has no bold face)
  const faces = [];
  for (const [font, weight] of [['sans', 100], ['condensed', 100], ['serif', 300], ['typewriter', 700]]) {
    await A(([font, weight]) => { const S = window.__sungfluence; S.selectLayer('text'); Object.assign(S.curLayer(), { font, weight, weightMod: false, letterFill: 'ink' }); S.scheduleText(0); }, [font, weight]);
    await wait(p);
    const P5 = readPDF(await grab('pdf-print', { picture: false }));
    faces.push([...new Set([...P5.page.matchAll(/\/(F\d+) [\d.]+ Tf/g)].map((m) => P5.font(m[1])))].join('+') + (/^2 Tr$/m.test(P5.page) ? ' made bold' : ''));
  }
  check(faces.join(', ') === 'inter-100, oswald-200, playfair-display-400, special-elite-400 made bold', 'each weight gets the face the screen shows for it', faces.join(', '));

  check(!errs.length, 'no page errors', errs.join(' | ').slice(0, 200));
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
