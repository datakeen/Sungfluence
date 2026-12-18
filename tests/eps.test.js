// EPS export: a document with the photo, a Picture layer, an extra Vector layer with a gradient and two text art
// layers. The EPS holds every shown layer in the stack order, letters as outlines from the app's fonts, vector
// paths with a smooth shading, pictures with their clear parts masked, a correct bounding box, CMYK or RGB colors,
// no paper for a transparent background, and an optional TIFF preview. When Ghostscript is installed, the file is
// rendered and compared with the PNG of the visible layers, and the letters of the EPS and of the vector PDF are laid
// on the PNG of the same art: they must sit where it has them, in its weight.
// SPDX-License-Identifier: AGPL-3.0-or-later
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { launch } = require('./browser');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const wait = async (p, ms = 90000) => { const t0 = Date.now(); await p.waitForTimeout(300); while (Date.now() - t0 < ms) { const busy = await p.evaluate(() => Object.keys(window.__sungfluence.jobs).length); if (!busy) break; await p.waitForTimeout(150); } await p.waitForTimeout(400); };
let fails = 0;
const check = (ok, msg, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg + (extra !== undefined ? ' (' + extra + ')' : '')); if (!ok) fails++; };

// Ghostscript under its usual names: Windows, Unix, and the copy that comes with MiKTeX
function findGS() {
  for (const n of ['gswin64c', 'gswin32c', 'gs', 'mgs']) { try { execFileSync(n, ['--version'], { stdio: 'pipe' }); return n; } catch (e) { /* next */ } }
  return null;
}
const GS = findGS();
const render = (f, tag, res) => {
  const png = path.join(OUT, 'eps-' + tag + '.png');
  try { execFileSync(GS, ['-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-dEPSCrop', '-dGraphicsAlphaBits=4', '-dTextAlphaBits=4', '-sDEVICE=png16m', '-r' + (res || 40), '-sOutputFile=' + png, f], { stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return { err: String(e.stderr || e.stdout || e.message) }; }
  return { png: fs.readFileSync(png).toString('base64') };
};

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
  const grab = async (id, opts, tag) => {
    const dl = p.waitForEvent('download', { timeout: 180000 });
    await A(([id, opts]) => { const S = window.__sungfluence, x = S.EXPORTERS.find((e) => e.id === id); S.runExporter(x, Object.assign({}, S.exporterOpts(x), opts || {})); }, [id, opts]);
    const d = await dl; const f = path.join(OUT, 'eps-' + (tag ? tag + '-' : '') + d.suggestedFilename()); await d.saveAs(f); return f;
  };

  // the main text art in rows of a serif, plain ink letters
  await A(() => { const S = window.__sungfluence; S.selectLayer('text'); S.setLayerStyle('rows'); Object.assign(S.curLayer(), { font: 'serif', weight: 400, letterFill: 'ink', text: 'coffee beans' }); S.scheduleText(0); });
  await wait(p);
  // a Picture layer: red on its left half, clear on its right half
  const pic = await A(async () => {
    const S = window.__sungfluence, c = document.createElement('canvas'); c.width = 400; c.height = 200;
    const x = c.getContext('2d'); x.fillStyle = '#ff0000'; x.fillRect(0, 0, 200, 200);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    S.selectLayer('photo');
    return S.addPictureLayerFromFile(new File([blob], 'half.png', { type: 'image/png' }));
  });
  await wait(p);
  // an extra Vector layer: a square with a blue to yellow gradient
  const vec = await A(() => {
    const S = window.__sungfluence, id = S.addLayer('lines'), [w, h] = S.imgSize, n = (x, y) => ({ x, y, ix: 0, iy: 0, ox: 0, oy: 0 });
    S.addPath({ nodes: [n(w * 0.55, h * 0.3), n(w * 0.85, h * 0.3), n(w * 0.85, h * 0.7), n(w * 0.55, h * 0.7)], closed: true, fill: { type: 'linear', angle: 0, stops: [[0, '#2050ff'], [1, '#ffd000']] }, fillOnly: true });
    return id;
  });
  // a second text art layer in a monospaced font
  const t2 = await A(() => window.__sungfluence.addLayer('text'));
  await wait(p);
  await A(() => { const S = window.__sungfluence; S.setLayerStyle('rows'); Object.assign(S.curLayer(), { font: 'mono', weight: 700, letterFill: 'ink', text: 'crema' }); S.scheduleText(0); });
  await wait(p);
  await A(([t2, vec, pic]) => {
    const S = window.__sungfluence;
    S.doc.order = [t2, vec, 'text', pic, 'lines', 'photo'];
    S.doc.photo.visible = true; S.doc.out.transparent = false; S.doc.out.paper = '#ffffff';
    S.compose();
  }, [t2, vec, pic]);
  await wait(p);

  // ---- the Export window: EPS sits with the vector formats and says that it has no transparency ----
  const win = await A(() => {
    const S = window.__sungfluence, ids = S.EXPORTERS.filter((x) => x.group === 'Text art').map((x) => x.id);
    S.openExport('eps');
    const res = { after: ids.indexOf('eps') === ids.indexOf('pdf-cmyk') + 1, svg: ids.includes('svg-art'), note: (document.querySelector('.exp-pane .note') || {}).textContent || '', opts: document.querySelectorAll('.exp-pane .seg, .exp-pane input[type=checkbox]').length };
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    return res;
  });
  check(win.after && win.svg, 'EPS is listed in Text art, after CMYK PDF, vector');
  check(/no transparency/.test(win.note) && /outlines/.test(win.note), 'the Export window says EPS has no transparency and letters become outlines', win.note.slice(0, 90));

  const viewPNG = fs.readFileSync(await grab('png-view')).toString('base64');
  const geom = await A(() => { const g = window.__sungfluence.printGeom(); return { aw: g.aw, ah: g.ah }; });

  // ---- the CMYK EPS ----
  const f1 = await grab('eps', { colors: 'cmyk', preview: false });
  const s1 = fs.readFileSync(f1, 'latin1');
  const pt = 72 / 25.4, bb = /%%BoundingBox: 0 0 (\d+) (\d+)/.exec(s1), hr = /%%HiResBoundingBox: 0 0 ([\d.]+) ([\d.]+)/.exec(s1);
  check(s1.startsWith('%!PS-Adobe-3.0 EPSF-3.0\n') && /%%LanguageLevel: 3/.test(s1) && /%%EOF\n?$/.test(s1), 'the file is an EPSF-3.0 PostScript file of level 3');
  check(bb && +bb[1] === Math.ceil(geom.aw * pt) && +bb[2] === Math.ceil(geom.ah * pt) && hr && Math.abs(hr[1] - geom.aw * pt) < 0.01 && Math.abs(hr[2] - geom.ah * pt) < 0.01, 'the bounding boxes are the print size of the art', bb && bb[0] + ' / ' + (hr && hr[0]));
  check(/[\x80-\xff]/.test(s1) === false, 'the PostScript is plain 7-bit text');
  const glyphDefs = (s1.match(/^\/g\d+_\d+ \{$/gm) || []).length, uses = (s1.match(/ G$/gm) || []).length;
  const famsUsed = new Set((s1.match(/^\/g(\d+)_\d+ \{$/gm) || []).map((m) => m.slice(2, m.indexOf('_'))));
  check(glyphDefs > 10 && uses > 100 && famsUsed.size >= 2 && !/\bshow\b|findfont/.test(s1), 'letters are outlines from two fonts, each glyph defined once', glyphDefs + ' glyphs, ' + uses + ' letters, ' + famsUsed.size + ' fonts');
  check(/\/ShadingType 2 \/ColorSpace \/DeviceCMYK/.test(s1) && / shfill/.test(s1), 'the gradient goes in as a smooth CMYK shading');
  check((s1.match(/ image$/gm) || []).length === 2 && /\/ImageType 3 \/InterleaveType 1/.test(s1), 'the photo and the Picture layer go in as pictures, the Picture layer with its clear parts masked');
  check(/ k$/m.test(s1) && !/ rg$/m.test(s1) && /\/DeviceCMYK setcolorspace/.test(s1), 'colors and pictures are CMYK');
  // the stack order: photo picture, Picture layer, serif letters, gradient, mono letters
  const at = (re) => { const m = re.exec(s1.slice(s1.indexOf('%%Page:'))); return m ? m.index : -1; };
  const page = s1.slice(s1.indexOf('%%Page:'));
  const iPhoto = at(/% layer: Photo/), iPic = at(/\/ImageType 3/), iGrad = at(/shfill/);
  const uses1 = [...page.matchAll(/^\/g(\d+)_\d+ \S+ \S+ \S+ G$/gm)];
  const below = new Set(uses1.filter((m) => m.index < iGrad).map((m) => m[1])), above = new Set(uses1.filter((m) => m.index > iGrad).map((m) => m[1]));
  const firstG = uses1.length ? uses1[0].index : -1;
  check(iPhoto >= 0 && iPhoto < iPic && iPic < firstG && firstG < iGrad && above.size && [...above].every((f) => !below.has(f)), 'the layers are in the stack order: photo, Picture layer, serif letters, gradient, mono letters', [iPhoto, iPic, firstG, iGrad].join(' < ') + ', fonts ' + [...below] + ' then ' + [...above]);
  const compare = (png) => A(async ([png, ref]) => {
    const im = new Image(); im.src = 'data:image/png;base64,' + png; await im.decode();
    const rm = new Image(); rm.src = 'data:image/png;base64,' + ref; await rm.decode();
    const w = 48, h = Math.round(48 * rm.height / rm.width);
    const cut = (src) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
    const a = cut(im), b = cut(rm);
    let d = 0; for (let i = 0; i < a.length; i += 4) d += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    const count = (px, f) => { let n = 0; for (let i = 0; i < px.length; i += 4) if (f(px[i], px[i + 1], px[i + 2])) n++; return n; };
    const red = (r, g, b2) => r > b2 + 60 && r > g + 60, blue = (r, g, b2) => b2 > r + 60;
    return { diff: d / (a.length / 4) / 3, red: [count(a, red), count(b, red)], blue: [count(a, blue), count(b, blue)], ratio: [im.width / im.height, rm.width / rm.height] };
  }, [png, viewPNG]);
  if (!GS) console.log('skip  Ghostscript is not installed: the EPS is checked by its structure only');
  else {
    const r1 = render(f1, 'cmyk');
    check(!r1.err, 'Ghostscript reads the CMYK EPS without errors', (r1.err || '').slice(0, 160));
    if (r1.png) { const c = await compare(r1.png); check(Math.abs(c.ratio[0] - c.ratio[1]) < 0.03 && c.diff < 40, 'the rendered CMYK EPS has the shape of the art and roughly its colors', 'mean difference ' + c.diff.toFixed(1)); }
    // the RGB file shows the screen colors, so it is compared closely
    const f0 = await grab('eps', { colors: 'rgb', preview: false }, 'rgb-paper');
    const r0 = render(f0, 'rgb', 40);
    check(!r0.err, 'Ghostscript reads the RGB EPS without errors', (r0.err || '').slice(0, 160));
    if (r0.png) {
      const c = await compare(r0.png);
      check(c.diff < 15 && c.red[0] > 0.6 * c.red[1] && c.blue[0] > 0.5 * c.blue[1], 'the rendered RGB EPS looks like the PNG of the visible layers', 'mean difference ' + c.diff.toFixed(1) + ', red ' + c.red.join('/') + ', blue ' + c.blue.join('/'));
    }
    render(f0, 'rgb-big', 110);
  }

  // ---- RGB, a transparent background and the preview ----
  await A(() => { const S = window.__sungfluence; S.doc.out.transparent = true; S.compose(); });
  await wait(p);
  const f2 = await grab('eps', { colors: 'rgb', preview: true }, 'rgb');
  const buf = fs.readFileSync(f2);
  const dos = buf.readUInt32LE(0) === 0xC6D3D0C5, psOff = buf.readUInt32LE(4), psLen = buf.readUInt32LE(8), tOff = buf.readUInt32LE(20), tLen = buf.readUInt32LE(24);
  const s2 = dos ? buf.subarray(psOff, psOff + psLen).toString('latin1') : '';
  const tif = dos ? buf.subarray(tOff, tOff + tLen) : Buffer.alloc(0);
  check(dos && psOff === 30 && tOff === psOff + psLen && tOff + tLen === buf.length && s2.startsWith('%!PS-Adobe-3.0 EPSF-3.0'), 'with a preview the file is a DOS EPS: header, PostScript, then a TIFF', dos ? psLen + ' + ' + tLen + ' bytes' : 'no header');
  check(tif.length > 1000 && tif[0] === 0x49 && tif[1] === 0x49 && tif.readUInt16LE(2) === 42 && tif.readUInt32LE(tif.readUInt32LE(4) + 2 + 8) > 50, 'the preview is a TIFF picture of the art', tif.length + ' bytes');
  check(/ rg$/m.test(s2) && !/ k$/m.test(s2) && /\/DeviceRGB/.test(s2), 'the RGB EPS uses screen colors');
  const firstDraw = s2.slice(s2.indexOf('rectclip') + 9).split('\n').find((l) => /rectfill|layer:/.test(l)) || '';
  check(/% layer:/.test(firstDraw), 'a transparent background leaves the paper out', firstDraw.slice(0, 60));
  if (GS) {
    const r2 = render(f2, 'rgb-preview');
    check(!r2.err, 'Ghostscript reads the EPS with a preview without errors', (r2.err || '').slice(0, 160));
  }

  // ---- a layer mask: the vector layer with a mask that shows only its left half goes in as a picture, cut ----
  await A((vec) => { const S = window.__sungfluence, [w] = S.imgSize; S.doc.out.transparent = false; S.addLayerMask(vec); S.gradientLayerMask(vec, 'linear', [w * 0.69, 0, w * 0.71, 0]); S.compose(); }, vec);
  await wait(p);
  const fm = await grab('eps', { colors: 'rgb', preview: false }, 'mask');
  const sm = fs.readFileSync(fm, 'latin1');
  check(!/ shfill/.test(sm) && (sm.match(/\/ImageType 3/g) || []).length === 2, 'a Vector layer with a mask goes in as a picture cut by its mask');
  if (GS) {
    const rm = render(fm, 'mask');
    check(!rm.err, 'Ghostscript reads the masked EPS without errors', (rm.err || '').slice(0, 160));
    if (rm.png) {
      const half = await A(async (png) => {
        const im = new Image(); im.src = 'data:image/png;base64,' + png; await im.decode();
        const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
        // the gradient square spans 55% to 85% across, the mask shows up to 70%: blue on its left, no yellow on its right
        // letters of the text art on top cross the square, so a short column is read: the bluest pixel on the left,
        // the most yellow on the right
        const col = (fx, score) => { let best = null; for (let fy = 0.4; fy <= 0.6; fy += 0.01) { const d = x.getImageData(Math.round(fx * im.width), Math.round(fy * im.height), 1, 1).data, v = [d[0], d[1], d[2]]; if (!best || score(v) > score(best)) best = v; } return best; };
        return { left: col(0.585, (v) => v[2] - v[0]), right: col(0.82, (v) => v[0] + v[1] - 2 * v[2]) };
      }, rm.png);
      check(half.left[2] > half.left[0] + 40 && !(half.right[0] > 180 && half.right[1] > 150 && half.right[2] < 90), 'the mask cuts the layer: blue shows on the left, the yellow end is hidden', JSON.stringify(half));
    }
  }
  await A((vec) => { const S = window.__sungfluence; S.deleteLayerMask(vec); S.compose(); }, vec);

  // ---- letters of a style the fonts do not have go in as a picture, nothing is lost ----
  await A(() => { const S = window.__sungfluence; S.doc.out.transparent = false; S.selectLayer('text'); Object.assign(S.curLayer(), { text: 'قہوہ کافی' }); S.scheduleText(0); });
  await wait(p);
  const f3 = await grab('eps', { colors: 'cmyk', preview: false }, 'urdu');
  const s3 = fs.readFileSync(f3, 'latin1');
  check((s3.match(/ image$/gm) || []).length === 3, 'Urdu letters go in as a picture of their style', (s3.match(/ image$/gm) || []).length + ' pictures');
  if (GS) check(!render(f3, 'urdu').err, 'Ghostscript reads that EPS without errors');

  // ---- the letters sit where the canvas puts them, in the weight it shows: EPS and vector PDF against the PNG ----
  // Thin Inter, thin Oswald (the screen shows 100 as 200) and Special Elite in bold (the screen makes up its bold).
  // Ghostscript draws both files at twice the PNG's scale; the drawings are brought to its size and laid on it.
  if (!GS) console.log('skip  Ghostscript is not installed: where the letters sit is not compared');
  else for (const [font, weight] of [['sans', 100], ['condensed', 100], ['typewriter', 700]]) {
    await A(([font, weight]) => {
      const S = window.__sungfluence; S.selectLayer('text'); S.setLayerStyle('rows');
      Object.assign(S.curLayer(), { font, weight, weightMod: false, sizeMod: false, size: 40, color: 'ink', letterFill: 'ink', upper: false, text: 'Hamburgefonstiv HAMBURG quixotic bowl' });
      S.doc.order.forEach((id) => { if (id !== 'text') S.layerOf(id).visible = false; });
      S.doc.out.transparent = false; S.doc.out.paper = '#ffffff'; S.scheduleText(0); S.compose();
    }, [font, weight]);
    await wait(p);
    const tag = font + '-' + weight, W = 1600, SS = 2;
    const g = await A(() => { const S = window.__sungfluence, g = S.printGeom(); return { aw: g.aw, x: g.x, y: g.y, W: S.out.W, size: S.out.layers[0].items.find((q) => q.t === 'text').size }; });
    const png = fs.readFileSync(await grab('png-art', { size: 'custom', sizeW: String(W) }, tag)).toString('base64');
    const res = W * SS / (g.aw / 25.4);
    const gsPNG = (f, eps) => {
      const o = path.join(OUT, 'eps-letters-' + tag + (eps ? '-eps' : '-pdf') + '.png');
      try { execFileSync(GS, ['-q', '-dSAFER', '-dBATCH', '-dNOPAUSE'].concat(eps ? ['-dEPSCrop'] : [], ['-dGraphicsAlphaBits=4', '-dTextAlphaBits=4', '-sDEVICE=png16m', '-r' + res.toFixed(3), '-sOutputFile=' + o, f]), { stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return null; }
      return fs.readFileSync(o).toString('base64');
    };
    const eps = gsPNG(await grab('eps', { colors: 'rgb', preview: false }, tag), true), pdf = gsPNG(await grab('pdf-print', { picture: false, clear: false }, tag), false);
    if (!eps || !pdf) { check(false, 'Ghostscript draws the EPS and the PDF of ' + tag); continue; }
    const r = await A(async ([eps, pdf, png, g, ss]) => {
      const load = async (s) => { const im = new Image(); im.src = 'data:image/png;base64,' + s; await im.decode(); return im; };
      const ref = await load(png), W = ref.width, H = ref.height;
      const grayOf = (draw) => {
        const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true });
        x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.imageSmoothingQuality = 'high'; draw(x);
        const d = x.getImageData(0, 0, W, H).data, o = new Float32Array(W * H);
        for (let i = 0; i < o.length; i++) o[i] = 1 - (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
        return o;
      };
      const B = grayOf((x) => x.drawImage(ref, 0, 0)), sum = (a) => a.reduce((s, v) => s + v, 0), inkB = sum(B);
      // the shift that lays a drawing best on the PNG over three patches, in whole pixels, then to a fraction of one
      const cs = 240, R = 12, crops = [[0.3, 0.3], [0.6, 0.5], [0.4, 0.7]].map(([fx, fy]) => [Math.round(W * fx - cs / 2), Math.round(H * fy - cs / 2)]);
      const measure = (A1) => {
        const err = (dy, dx) => { let e = 0; for (const [x0, y0] of crops) for (let y = 0; y < cs; y++) { const ra = (y0 + y + dy) * W + x0 + dx, rb = (y0 + y) * W + x0; for (let x = 0; x < cs; x++) { const d = A1[ra + x] - B[rb + x]; e += d * d; } } return e; };
        let best = [Infinity, 0, 0];
        for (let dy = -R; dy <= R; dy++) for (let dx = -2; dx <= 2; dx++) { const e = err(dy, dx); if (e < best[0]) best = [e, dy, dx]; }
        const [e0, by, bx] = best, eu = err(by - 1, bx), ed = err(by + 1, bx), den = eu - 2 * e0 + ed;
        return { dy: by + (den > 0 ? (eu - ed) / (2 * den) : 0), ink: sum(A1) / inkB };
      };
      // the EPS page is the art (its top may hold a sliver from the rounded bounding box); the PDF art sits on a page
      const ie = await load(eps), ip = await load(pdf), k = ss * W / g.aw;
      return { em: g.size * W / g.W,
        eps: measure(grayOf((x) => x.drawImage(ie, 0, ie.height - H * ss, W * ss, H * ss, 0, 0, W, H))),
        pdf: measure(grayOf((x) => x.drawImage(ip, g.x * k, g.y * k, g.aw * k, H * ss, 0, 0, W, H))) };
    }, [eps, pdf, png, g, SS]);
    check(Math.abs(r.eps.dy) < 0.025 * r.em && Math.abs(r.pdf.dy) < 0.025 * r.em, 'EPS and PDF letters in ' + tag + ' sit where the PNG has them', 'shifted ' + (r.eps.dy / r.em).toFixed(3) + ' and ' + (r.pdf.dy / r.em).toFixed(3) + ' of a letter size');
    check(r.eps.ink > 0.85 && r.eps.ink < 1.35 && r.pdf.ink > 0.85 && r.pdf.ink < 1.2, 'and they have the weight of the PNG', 'ink ' + r.eps.ink.toFixed(2) + ' and ' + r.pdf.ink.toFixed(2) + ' of the PNG');
  }

  check(!errs.length, 'no page errors', errs.join(' | ').slice(0, 200));
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
