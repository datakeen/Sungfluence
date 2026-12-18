// SPDX-License-Identifier: AGPL-3.0-or-later

/* ---------------- EPS export ----------------
   An EPS file (PostScript level 3) written by hand from the layer stack, like the vector PDF: every shown layer in
   its order, bottom first. Letters become outlines taken from the app's own fonts (the fixed-weight fonts that PDF
   export embeds), Vector layers become paths with real gradients, and the photo and Picture layers go in as
   pictures at the print dpi. Colors are CMYK ink values or RGB. EPS has no transparency, so see-through parts are
   mixed with the paper color (white when the background is transparent), blend modes are left out, and a
   transparent background leaves the paper out. The file is the artwork alone, at its print size, straight. */

/* ---------- TrueType outlines ----------
   A small reader for the parts of a TrueType font that outlines need: the character map, the advance widths and
   the glyph outlines, simple and composite. Quadratic curves become cubic ones, as PostScript draws them. */
function ttfFont(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), T = {};
  const n = dv.getUint16(4);
  for (let i = 0; i < n; i++) { const r = 12 + i * 16; T[String.fromCharCode(u8[r], u8[r + 1], u8[r + 2], u8[r + 3])] = dv.getUint32(r + 8); }
  if (T.glyf === undefined || T.loca === undefined || T.cmap === undefined) throw new Error('This font has no TrueType outlines');
  const upm = dv.getUint16(T.head + 18), locLong = dv.getInt16(T.head + 50) === 1;
  const asc = dv.getInt16(T.hhea + 4), desc = dv.getInt16(T.hhea + 6), nH = dv.getUint16(T.hhea + 34), nG = dv.getUint16(T.maxp + 4);
  // the character map: format 12 (full Unicode) when the font has it, else format 4
  const map = new Map(), subs = dv.getUint16(T.cmap + 2);
  let best = null;
  for (let i = 0; i < subs; i++) {
    const r = T.cmap + 4 + i * 8, pid = dv.getUint16(r), eid = dv.getUint16(r + 2), at = T.cmap + dv.getUint32(r + 4), fmt = dv.getUint16(at);
    if (pid === 3 && eid === 10 && fmt === 12) { best = at; break; }
    if (((pid === 3 && eid === 1) || pid === 0) && (fmt === 4 || fmt === 12) && !best) best = at;
  }
  if (best !== null && dv.getUint16(best) === 4) {
    const seg = dv.getUint16(best + 6) / 2, ends = best + 14, starts = ends + seg * 2 + 2, deltas = starts + seg * 2, ros = deltas + seg * 2;
    for (let s = 0; s < seg; s++) {
      const e = dv.getUint16(ends + s * 2), st = dv.getUint16(starts + s * 2), d = dv.getInt16(deltas + s * 2), ro = dv.getUint16(ros + s * 2);
      for (let c = st; c <= e && c !== 0xFFFF; c++) {
        let gid;
        if (!ro) gid = (c + d) & 0xFFFF;
        else { const gi = dv.getUint16(ros + s * 2 + ro + (c - st) * 2); gid = gi ? (gi + d) & 0xFFFF : 0; }
        if (gid) map.set(c, gid);
      }
    }
  } else if (best !== null) {
    const groups = dv.getUint32(best + 12);
    for (let i = 0; i < groups; i++) {
      const r = best + 16 + i * 12, st = dv.getUint32(r), e = dv.getUint32(r + 4), g0 = dv.getUint32(r + 8);
      for (let c = st; c <= e && c - st < 0x10000; c++) map.set(c, g0 + c - st);
    }
  }
  const loca = (g) => (locLong ? dv.getUint32(T.loca + g * 4) : dv.getUint16(T.loca + g * 2) * 2);
  const f2 = (p) => dv.getInt16(p) / 16384;
  // the contours of a glyph: lists of points { x, y, on } in font units, y up
  const contours = (g, depth) => {
    if (g >= nG || depth > 6) return [];
    const at = T.glyf + loca(g);
    if (loca(g + 1) <= loca(g)) return [];
    const nc = dv.getInt16(at);
    if (nc >= 0) {
      let p = at + 10;
      const ends = [];
      for (let i = 0; i < nc; i++) { ends.push(dv.getUint16(p)); p += 2; }
      const np = nc ? ends[nc - 1] + 1 : 0;
      p += 2 + dv.getUint16(p);
      const fl = [];
      while (fl.length < np) { const f = u8[p++]; fl.push(f); if (f & 8) { let r = u8[p++]; while (r-- > 0 && fl.length < np) fl.push(f); } }
      const xs = [], ys = [];
      let x = 0, y = 0;
      for (const f of fl) { if (f & 2) { const d = u8[p++]; x += f & 16 ? d : -d; } else if (!(f & 16)) { x += dv.getInt16(p); p += 2; } xs.push(x); }
      for (const f of fl) { if (f & 4) { const d = u8[p++]; y += f & 32 ? d : -d; } else if (!(f & 32)) { y += dv.getInt16(p); p += 2; } ys.push(y); }
      const out = [];
      let s = 0;
      for (const e of ends) { const c = []; for (let i = s; i <= e; i++) c.push({ x: xs[i], y: ys[i], on: !!(fl[i] & 1) }); out.push(c); s = e + 1; }
      return out;
    }
    // a composite glyph: parts of other glyphs, moved and scaled (accented letters)
    let p = at + 10, flags;
    const out = [];
    do {
      flags = dv.getUint16(p); const gi = dv.getUint16(p + 2); p += 4;
      let a1, a2;
      if (flags & 1) { a1 = dv.getInt16(p); a2 = dv.getInt16(p + 2); p += 4; } else { a1 = dv.getInt8(p); a2 = dv.getInt8(p + 1); p += 2; }
      let a = 1, b = 0, c = 0, d = 1;
      if (flags & 8) { a = d = f2(p); p += 2; } else if (flags & 0x40) { a = f2(p); d = f2(p + 2); p += 4; } else if (flags & 0x80) { a = f2(p); b = f2(p + 2); c = f2(p + 4); d = f2(p + 6); p += 8; }
      const dx = flags & 2 ? a1 : 0, dy = flags & 2 ? a2 : 0;
      contours(gi, depth + 1).forEach((cc) => out.push(cc.map((q) => ({ x: a * q.x + c * q.y + dx, y: b * q.x + d * q.y + dy, on: q.on }))));
    } while (flags & 0x20);
    return out;
  };
  const r1 = (v) => +v.toFixed(1);
  // a glyph as PostScript path operators (m l c h), in font units
  const path = (g) => {
    const ops = [];
    for (const c of contours(g, 0)) {
      if (c.length < 2) continue;
      let i0 = c.findIndex((q) => q.on), start;
      if (i0 < 0) { start = { x: (c[0].x + c[1].x) / 2, y: (c[0].y + c[1].y) / 2, on: true }; i0 = 0; } else start = c[i0];
      ops.push(r1(start.x) + ' ' + r1(start.y) + ' m');
      let cur = start, ctl = null;
      const quad = (q, e) => ops.push([cur.x + 2 / 3 * (q.x - cur.x), cur.y + 2 / 3 * (q.y - cur.y), e.x + 2 / 3 * (q.x - e.x), e.y + 2 / 3 * (q.y - e.y), e.x, e.y].map(r1).join(' ') + ' c');
      for (let k = 1; k <= c.length; k++) {
        const q = k === c.length && start !== c[i0] ? start : c[(i0 + k) % c.length];
        if (q.on) { if (ctl) quad(ctl, q); else if (q.x !== cur.x || q.y !== cur.y) ops.push(r1(q.x) + ' ' + r1(q.y) + ' l'); cur = q; ctl = null; }
        else if (ctl) { const mid = { x: (ctl.x + q.x) / 2, y: (ctl.y + q.y) / 2 }; quad(ctl, mid); cur = mid; ctl = q; }
        else ctl = q;
      }
      if (ctl) quad(ctl, start);
      ops.push('h');
    }
    return ops;
  };
  return {
    upm, asc, desc,
    glyph: (code) => map.get(code) || 0,
    advance: (g) => dv.getUint16(T.hmtx + 4 * Math.min(g, nH - 1)),
    path
  };
}
/* the app's fonts as outlines. Returns a picker: (family key, weight) -> { id, w, font }, or null for a family it
   does not have (Urdu and Arabic, which go in as a picture), or null itself when the fonts cannot load. w is the
   weight of the face: the one the screen draws for that weight (pdfWeightOf). */
const epsFonts = new Map();
/* whether this copy of the app has the fonts for outlines. The single-file build leaves them out to stay small. */
const epsHasFonts = () => !!(window.SUNGFLUENCE_PDF_FONTS || VENDOR.pdfFonts) && typeof DecompressionStream !== 'undefined';
async function epsFontsReady() {
  const data = await pdfFontsReady();
  if (!data || typeof DecompressionStream === 'undefined') return null;
  return async (fam, weight) => {
    const stem = PDF_FAMILY[fam]; if (!stem) return null;
    const w = pdfWeightOf(pdfWeights(data, stem), weight);
    if (!w) return null;
    const id = stem + '-' + w;
    if (!epsFonts.has(id)) {
      try { epsFonts.set(id, { id, w, font: ttfFont(await woffToTTF(b64bytes(data[stem + '-latin-' + w]))) }); } catch (e) { epsFonts.set(id, null); }
    }
    return epsFonts.get(id);
  };
}

/* ---------- pictures in PostScript ---------- */
/* bytes as ASCII85 text in lines of 76 characters, ending with ~>, a band at a time */
function* a85Gen(u8) {
  // lines are joined into pieces of 4096 now and then, so the last join is short
  const out = [], pieces = [], n = u8.length;
  let line = '', t0 = performance.now();
  for (let i = 0; i < n; i += 4) {
    const left = Math.min(4, n - i);
    let v = ((u8[i] << 24) | ((left > 1 ? u8[i + 1] : 0) << 16) | ((left > 2 ? u8[i + 2] : 0) << 8) | (left > 3 ? u8[i + 3] : 0)) >>> 0;
    let s;
    if (left === 4 && v === 0) s = 'z';
    else {
      const d = [0, 0, 0, 0, 0];
      for (let j = 4; j >= 0; j--) { d[j] = v % 85; v = Math.floor(v / 85); }
      s = String.fromCharCode(d[0] + 33, d[1] + 33, d[2] + 33, d[3] + 33, d[4] + 33).slice(0, left + 1);
    }
    line += s;
    if (line.length >= 76) { out.push(line); line = ''; if (out.length === 4096) { pieces.push(out.join('\n')); out.length = 0; } }
    if ((i & 0x3FFC) === 0 && performance.now() - t0 > 12) { yield { stage: 'Writing the EPS file', p: i / n }; t0 = performance.now(); }
  }
  out.push(line + '~>');
  pieces.push(out.join('\n'));
  return pieces.join('\n');
}
/* The pixels of a picture for the EPS: each one mixed with the background by its own clearness times a (the
   layer's opacity), as EPS cannot see through. mask: one byte before each pixel, 255 where the picture shows;
   left out when every pixel shows. cmyk: the colors as ink values. */
function* epsPixelsGen(px, n, a, bg, cmyk) {
  const comps = cmyk ? 4 : 3, mask = px.clear, step = comps + (mask ? 1 : 0), out = new Uint8Array(n * step);
  const B = bg.map((v) => v * 255);
  let t0 = performance.now();
  for (let i = 0; i < n; i++) {
    const al = px.a[i] / 255, t = al * a, o = i * step;
    let r = B[0] + (px.rgb[i * 3] - B[0]) * t, g = B[1] + (px.rgb[i * 3 + 1] - B[1]) * t, b = B[2] + (px.rgb[i * 3 + 2] - B[2]) * t;
    let j = o;
    // a pixel shows when it has any ink; its soft edge is already mixed with the background
    if (mask) out[j++] = px.a[i] > 6 ? 255 : 0;
    if (cmyk) {
      r /= 255; g /= 255; b /= 255;
      const k = 1 - Math.max(r, g, b);
      if (k >= 0.999) { out[j] = out[j + 1] = out[j + 2] = 0; out[j + 3] = 255; }
      else { out[j] = Math.round(255 * (1 - r - k) / (1 - k)); out[j + 1] = Math.round(255 * (1 - g - k) / (1 - k)); out[j + 2] = Math.round(255 * (1 - b - k) / (1 - k)); out[j + 3] = Math.round(255 * k); }
    } else { out[j] = Math.round(r); out[j + 1] = Math.round(g); out[j + 2] = Math.round(b); }
    if ((i & 0x3FFF) === 0 && performance.now() - t0 > 12) { yield { stage: 'Preparing a picture for the EPS', p: i / n }; t0 = performance.now(); }
  }
  return out;
}
/* A canvas as a PostScript picture, placed at x, y, w, h in the art's own units. A picture with clear parts goes
   in as a masked image (ImageType 3), so what is under it still shows there. */
async function epsImage(c, x, y, w, h, a, bg, cmyk) {
  const W = c.width, H = c.height;
  const px = await exportJobDone(rgbaSplitGen(c));
  const data = await exportJobDone(epsPixelsGen(px, W * H, a, bg, cmyk));
  const z = await deflateBytes(data);
  const text = await exportJobDone(a85Gen(z || data));
  const f = '/DataSource currentfile /ASCII85Decode filter' + (z ? ' /FlateDecode filter' : '');
  const im = '/Width ' + W + ' /Height ' + H + ' /BitsPerComponent 8 /ImageMatrix [' + W + ' 0 0 ' + H + ' 0 0]';
  const dec = cmyk ? '[0 1 0 1 0 1 0 1]' : '[0 1 0 1 0 1]';
  const head = ['gsave ' + epsN(x) + ' ' + epsN(y) + ' translate ' + epsN(w) + ' ' + epsN(h) + ' scale', (cmyk ? '/DeviceCMYK' : '/DeviceRGB') + ' setcolorspace'];
  if (px.clear) head.push('<< /ImageType 3 /InterleaveType 1', '/MaskDict << /ImageType 1 ' + im + ' /Decode [1 0] >>', '/DataDict << /ImageType 1 ' + im + ' /Decode ' + dec + ' ' + f + ' >>', '>> image');
  else head.push('<< /ImageType 1 ' + im + ' /Decode ' + dec + ' ' + f + ' >> image');
  return head.join('\n') + '\n' + text + '\ngrestore';
}
const epsN = (v) => String(Math.abs(v) < 0.005 ? 0 : +v.toFixed(2));
/* a scale factor, to six significant digits */
const epsP = (v) => String(+(+v).toPrecision(6));
const epsN4 = (v) => String(Math.abs(v) < 0.00005 ? 0 : +v.toFixed(4));
/* a small TIFF of the art for the preview that Word and older Windows apps show: RGB, uncompressed */
function epsPreviewTIFF(c) {
  const W = c.width, H = c.height, d = c.getContext('2d').getImageData(0, 0, W, H).data, n = W * H, tags = 11;
  const ifd = 8, extra = ifd + 2 + tags * 12 + 4, bits = extra, img = bits + 6 + ((bits + 6) & 1), size = img + n * 3;
  const out = new Uint8Array(size), v = new DataView(out.buffer);
  out.set([0x49, 0x49]); v.setUint16(2, 42, true); v.setUint32(4, ifd, true);
  [8, 8, 8].forEach((b, i) => v.setUint16(bits + i * 2, b, true));
  // the art is on white: no clear parts in a preview
  for (let i = 0; i < n; i++) { const al = d[i * 4 + 3] / 255; for (let j = 0; j < 3; j++) out[img + i * 3 + j] = Math.round(255 + (d[i * 4 + j] - 255) * al); }
  let p = ifd; v.setUint16(p, tags, true); p += 2;
  const tag = (id, type, count, value) => { v.setUint16(p, id, true); v.setUint16(p + 2, type, true); v.setUint32(p + 4, count, true); if (type === 3 && count === 1) v.setUint16(p + 8, value, true); else v.setUint32(p + 8, value, true); p += 12; };
  tag(256, 4, 1, W); tag(257, 4, 1, H); tag(258, 3, 3, bits); tag(259, 3, 1, 1); tag(262, 3, 1, 2);
  tag(273, 4, 1, img); tag(277, 3, 1, 3); tag(278, 4, 1, H); tag(279, 4, 1, n * 3); tag(284, 3, 1, 1); tag(296, 3, 1, 1);
  v.setUint32(p, 0, true);
  return out;
}
/* the size of the text art drawn for the preview: about 800 px on the long side */
const epsPreviewScale = (o) => Math.min(1, 800 / Math.max(o.W, o.H));

/* ---------- the EPS file ----------
   r: the text art from the export job (runExport), with r.groups. o: the Export window options (colors, preview). */
async function epsExport(r, o) {
  o = o || {};
  const cmyk = o.colors !== 'rgb';
  const groups = (r.groups && r.groups.length ? r.groups : [{ id: exportLeadId(), out: r.out, fill: r.fill }]).filter((q) => q && q.out);
  const byId = new Map(groups.map((q) => [q.id, q]));
  const g = printGeom(), g1 = artGeom(1), TW = g1.TW, TH = g1.TH, PT = 72 / 25.4;
  const Wpt = g.aw * PT, Hpt = g.ah * PT;
  const lead = r.out, clear = !!doc.out.transparent;
  const paper = (lead && (lead.paperOriginal || lead.paper)) || doc.out.paper;
  // what see-through parts are mixed with: the paper, or white for a transparent background
  const bg = clear ? [1, 1, 1] : C.parseColor(paper).slice(0, 3);
  const fontFor = await epsFontsReady();
  const body = [], put = (s) => body.push(s);
  const glyphs = new Map();  // font id + glyph -> { name, ops }
  const fontIds = new Map();
  let skipped = 0, blended = 0, asPictures = 0;
  const f3 = (v) => String(+clamp(v, 0, 1).toFixed(3));
  const inks = (rgb) => {
    if (!cmyk) return rgb;
    const q = C.rgbToCmyk(rgb[0], rgb[1], rgb[2]), t = Math.max(0, (q[3] - 0.5) / 0.5);
    // a rich black, as in the CMYK PDF: some cyan, magenta and yellow under the black ink
    if (t > 0) { q[0] = Math.max(q[0], 0.6 * t); q[1] = Math.max(q[1], 0.4 * t); q[2] = Math.max(q[2], 0.4 * t); }
    return q;
  };
  const mixed = (c, a) => { const p = C.parseColor(c), t = clamp(a * (p[3] ?? 1), 0, 1); return [0, 1, 2].map((i) => bg[i] + (p[i] - bg[i]) * t); };
  let curInk = '';
  const setInk = (c, a) => { const s = inks(mixed(c, a)).map(f3).join(' ') + (cmyk ? ' k' : ' rg'); if (s !== curInk) { put(s); curInk = s; } };
  const glyphName = (F, gid) => {
    const key = F.id + ':' + gid;
    let q = glyphs.get(key);
    if (!q) {
      if (!fontIds.has(F.id)) fontIds.set(F.id, fontIds.size);
      q = { name: 'g' + fontIds.get(F.id) + '_' + gid, ops: F.font.path(gid) };
      glyphs.set(key, q);
    }
    return q.ops.length ? q.name : null;
  };

  /* one text art layer as outlines. ga: the layer's own opacity, mixed into each letter. */
  const letters = async (q, ga) => {
    const lo = q.out, s0 = TW / lo.W;
    put('gsave ' + epsP(s0) + ' dup scale');
    // a mirrored text art layer is a true mirror, as on screen
    if (lo.flipX || lo.flipY) put('[' + (lo.flipX ? -1 : 1) + ' 0 0 ' + (lo.flipY ? -1 : 1) + ' ' + (lo.flipX ? epsN(lo.W) : 0) + ' ' + (lo.flipY ? epsN(lo.H) : 0) + '] concat');
    const srcFill = (it) => (lo.colorModel === 'cmyk' && it.fillOriginal) ? it.fillOriginal : it.fill;
    for (const L of lo.layers) {
      // the font of each piece, and whether the fonts have every letter of this style
      const fonts = new Map();
      let fits = !!fontFor;
      if (fits) for (const it of L.items) {
        if (it.t !== 'text') continue;
        const F = await fontFor(it.font, it.weight);
        if (!F) { fits = false; break; }
        fonts.set(it, F);
        for (const ch of Array.from(String(it.s))) {
          const cp = ch.codePointAt(0);
          if ((cp >= 0x2800 && cp <= 0x28FF) || '▀█░▒▓'.includes(ch) || /\s/.test(ch) || F.font.glyph(cp)) continue;
          fits = false; break;
        }
        if (!fits) break;
      }
      // letters filled with the photo, and letters the fonts do not have (Urdu, Arabic, emoji): the style as a
      // picture at print resolution, so nothing is lost
      if (!fits || (q.fill && C.fillOn(L))) {
        const s = pdfFillScale(lo), c = mk(Math.round(lo.W * s), Math.round(lo.H * s));
        await exportJobDone(C.drawGen(c.getContext('2d'), Object.assign({}, lo, { layers: [L], flipX: false, flipY: false }), s, { noPaper: true, fillImage: q.fill }));
        put(await epsImage(c, 0, 0, lo.W, lo.H, ga, bg, cmyk)); curInk = '';
        if (!fontFor) asPictures++;
        continue;
      }
      const passes = (L.wordLine > 0 ? ['ring'] : []).concat((L.effect === 'shadow' || L.effect === 'riso') ? ['under', 'main'] : ['main']);
      for (const pass of passes) {
        let mode = '';
        // fill, a line around the letters (line: the Outline effect, ring: the outline around each word), or bold:
        // the bold the screen makes up for a family with no bold face, the letter and a line around it
        const setMode = (m, w) => {
          const s = m === 'fill' ? '/OP {fill} def' : m === 'bold' ? '/OP {gsave fill grestore stroke} def ' + epsN4(w) + ' setlinewidth 0 setlinejoin 4 setmiterlimit'
            : '/OP {stroke} def ' + epsN4(w) + ' setlinewidth ' + (m === 'ring' ? 1 : 0) + ' setlinejoin 10 setmiterlimit';
          if (s !== mode) { put(s); mode = s; }
        };
        for (const it of L.items) {
          if (pass !== 'main' && it.t === 'rect') continue;
          const u = pass === 'under' ? C.underOf(L, it) : null, ring = pass === 'ring' ? C.ringOf(L, it) : null;
          if (pass === 'ring' && !ring) continue;
          const color = ring ? ring.fill : u ? u.fill : srcFill(it);
          const la = ga * (L.opacity ?? 1) * (it.a ?? 1) * (u ? u.a : 1);
          const off = u ? u.off : 0;
          if (it.t === 'rect') { setInk(color, la); put(epsN(it.x) + ' ' + epsN(it.y) + ' ' + epsN(it.w) + ' ' + epsN(it.h) + ' rectfill'); continue; }
          const outline = ring ? true : pass === 'main' && C.outlineOn(L, it), F = fonts.get(it);
          if (outline) setMode(ring ? 'ring' : 'line', ring ? ring.w : Math.max(0.35, C.outlineWidth(it)));
          else if (F && madeUpBold(F.w, it.weight)) setMode('bold', madeUpBoldW(it.size));
          else setMode('fill');
          piece(it, fonts.get(it), off, color, la, !!outline);
        }
      }
    }
    put('grestore'); curInk = '';
  };
  /* One piece of text, placed as the canvas places it (drawItem in the engine): mirrored in place, in a fixed
     column width, turned, or plain. y is the middle line of the letters, as on the canvas (see run). */
  const piece = (it, F, off, color, la, outline) => {
    const x = it.x + off, y = it.y + off, chars = Array.from(String(it.s));
    // the color is set before gsave, so it is the color again after grestore
    setInk(color, la);
    const ink0 = curInk;
    if (it.mir) {
      const cx = (it.mirX ?? it.x) + off;
      put('gsave ' + epsN(cx) + ' ' + epsN(y) + ' translate' + (it.rot ? ' ' + epsN4(it.rot * 180 / Math.PI) + ' rotate' : '') + ' -1 1 scale');
      if (it.mono) chars.forEach((ch, i) => { if (ch !== ' ' && ch !== '⠀') run(F, [ch], cx - off - (it.x + i * it.mono + it.mono / 2), 0, it, 'center', color, la, outline, it.mono); });
      else run(F, Array.from(C.mirDraw(it.s)), 0, 0, it, 'center', color, la, outline);
      put('grestore'); curInk = ink0;
      return;
    }
    if (it.mono) { chars.forEach((ch, i) => { if (ch !== ' ' && ch !== '⠀') run(F, [ch], x + i * it.mono, y, it, it.align, color, la, outline, it.mono); }); return; }
    if (it.rot) { put('gsave ' + epsN(x) + ' ' + epsN(y) + ' translate ' + epsN4(it.rot * 180 / Math.PI) + ' rotate'); run(F, chars, 0, 0, it, it.align, color, la, outline); put('grestore'); curInk = ink0; return; }
    run(F, chars, x, y, it, it.align, color, la, outline);
  };
  /* letters in a row from x (or centered on x), their middle on y: they sit on their baseline, as far below y as
     the canvas puts it for that font (C.midline). Braille dots and block shades are drawn as shapes, as in the PDF,
     so they need no font. */
  let shear = 0;
  const run = (F, chars, x, y, it, align, color, la, outline, colW) => {
    const size = it.size, s = size / F.font.upm;
    const adv = (ch) => { const cp = ch.codePointAt(0); if (cp >= 0x2800 && cp <= 0x28FF) return colW || size * 0.6; if ('▀█░▒▓'.includes(ch)) return colW || size * 0.6; const gi = F.font.glyph(cp); return gi ? F.font.advance(gi) * s : size * 0.25; };
    let px = x;
    if (align === 'center') px -= chars.reduce((w, ch) => w + adv(ch), 0) / 2;
    const base = y + C.midline(it.font, it.weight) * size;
    const sh = it.italic ? EPS_ITALIC : 0;
    if (sh !== shear) { put('/SH ' + epsN4(sh) + ' def'); shear = sh; }
    for (const ch of chars) {
      const cp = ch.codePointAt(0), w = adv(ch);
      if (cp >= 0x2800 && cp <= 0x28FF) {
        const bits = cp - 0x2800, cw = colW || size * 0.6;
        setInk(color, la);
        for (const [dx, dy, b] of [[0, 0, 1], [0, 1, 2], [0, 2, 4], [1, 0, 8], [1, 1, 16], [1, 2, 32], [0, 3, 64], [1, 3, 128]]) if (bits & b) put(epsN(px + (dx + 0.5) * cw / 2) + ' ' + epsN(y - size / 2 + (dy + 0.5) * size / 4) + ' ' + epsN(cw * 0.17) + ' D');
      } else if ('▀█░▒▓'.includes(ch)) {
        setInk(color, la * (({ '░': 0.25, '▒': 0.5, '▓': 0.75 })[ch] || 1));
        put(epsN(px) + ' ' + epsN(y - size / 2) + ' ' + epsN(colW || size * 0.6) + ' ' + epsN(ch === '▀' ? size / 2 : size) + ' rectfill');
      } else {
        const gi = F.font.glyph(cp), name = gi ? glyphName(F, gi) : null;
        if (name) { setInk(color, la); put('/' + name + ' ' + epsN(px) + ' ' + epsN(base) + ' ' + epsP(s) + ' G'); }
        else if (!/\s/.test(ch) && !gi) skipped++;
      }
      px += w;
    }
  };

  /* a Vector layer: paths as PostScript paths, a gradient as a real smooth shading inside the shape. Text and
     pictures on the layer go in as one picture at print size. fade: the layer's opacity. */
  const vector = async (id, fade) => {
    const M = imgTransform(g1), X = (x) => epsN(M[0] * x + M[4]), Y = (y) => epsN(M[3] * y + M[5]);
    const trace = (unit) => {
      const ops = [];
      unit.forEach((p) => {
        const N = p.nodes; if (!N || N.length < 2) return;
        ops.push(X(N[0].x) + ' ' + Y(N[0].y) + ' m');
        const segs = p.closed ? N.length : N.length - 1;
        for (let i = 0; i < segs; i++) {
          const a = N[i], b = N[(i + 1) % N.length];
          ops.push(X(a.x + (a.ox || 0)) + ' ' + Y(a.y + (a.oy || 0)) + ' ' + X(b.x + (b.ix || 0)) + ' ' + Y(b.y + (b.iy || 0)) + ' ' + X(b.x) + ' ' + Y(b.y) + ' c');
        }
        if (p.closed) ops.push('h');
      });
      return ops.join('\n');
    };
    const comps = (c, a) => '[' + inks(mixed(c, a)).map(f3).join(' ') + ']';
    for (const unit of pathUnits(vecPaths(id))) {
      const lead = unit[0], fp = unit.find(pathFillShown), op = (lead.opacity ?? 1) * fade, eo = unitRule(lead) === 'evenodd';
      if (fp) {
        const f = fp.fill;
        if (typeof f === 'string') { setInk(f, op); put('newpath\n' + trace(unit) + (eo ? '\neofill' : '\nfill')); }
        else {
          const b = pathsBounds(unit), G = gradGeom(f, b);
          let st = fillStops(f).map(([t, c]) => [clamp(+t || 0, 0, 1), c]).sort((p, q) => p[0] - q[0]);
          if (st[0][0] > 0) st.unshift([0, st[0][1]]);
          if (st[st.length - 1][0] < 1) st.push([1, st[st.length - 1][1]]);
          if (st.length < 2) st = [[0, st[0][1]], [1, st[0][1]]];
          const one = (p, q) => '<< /FunctionType 2 /Domain [0 1] /C0 ' + comps(p[1], op) + ' /C1 ' + comps(q[1], op) + ' /N 1 >>';
          let fn;
          if (st.length === 2) fn = one(st[0], st[1]);
          else {
            // the stops in between become the bounds of a stitched function; equal stops are nudged apart
            const bounds = [];
            for (let i = 1; i < st.length - 1; i++) bounds.push(Math.min(1, Math.max(st[i][0], (bounds[i - 2] ?? 0) + 1e-4)));
            fn = '<< /FunctionType 3 /Domain [0 1] /Functions [' + st.slice(1).map((q, i) => one(st[i], q)).join(' ') + '] /Bounds [' + bounds.map(epsN4).join(' ') + '] /Encode [' + st.slice(1).map(() => '0 1').join(' ') + '] >>';
          }
          const sh = f.type === 'radial'
            ? '<< /ShadingType 3 /ColorSpace ' + (cmyk ? '/DeviceCMYK' : '/DeviceRGB') + ' /Coords [' + X(G.cx) + ' ' + Y(G.cy) + ' 0 ' + X(G.cx) + ' ' + Y(G.cy) + ' ' + epsN(G.r * M[0]) + '] /Extend [true true] /Function ' + fn + ' >>'
            : '<< /ShadingType 2 /ColorSpace ' + (cmyk ? '/DeviceCMYK' : '/DeviceRGB') + ' /Coords [' + X(G.x1) + ' ' + Y(G.y1) + ' ' + X(G.x2) + ' ' + Y(G.y2) + '] /Extend [true true] /Function ' + fn + ' >>';
          put('gsave newpath\n' + trace(unit) + (eo ? '\neoclip' : '\nclip') + ' newpath\n' + sh + ' shfill\ngrestore');
          curInk = '';
        }
      }
      if (lead.stroke) {
        setInk(lead.stroke, op);
        put('newpath\n' + trace(unit) + '\n' + epsN4((lead.sw || lead.width || 4) * M[0]) + ' setlinewidth 1 setlinecap 1 setlinejoin stroke');
      }
    }
    const objs = objsOn(id).filter((q) => !q.hidden);
    if (objs.length) {
      const s = Math.min(g.needPx / TW, 4000 / TW, 4000 / TH, 3), c = mk(Math.round(TW * s), Math.round(TH * s)), x = c.getContext('2d');
      x.setTransform(M[0] * s, 0, 0, M[3] * s, M[4] * s, M[5] * s);
      objs.forEach((q) => drawObject(x, q));
      put(await epsImage(c, 0, 0, TW, TH, fade, bg, cmyk)); curInk = '';
    }
  };
  /* the photo or a Picture layer as a picture at the print dpi, cut at the edge of the artboard. With a layer
     mask on, the mask cuts the picture too. */
  const picture = async (id, a) => {
    const need = g.needPx / TW;
    let c;
    if (id === 'photo') {
      const cr = cropRect(), own = Math.max(cr.w * iw / g1.W, cr.h * ih / g1.H);
      c = await exportJobDone(fillBaseGen({ W: TW, H: TH, margin: g1.m }, Math.max(0.05, Math.min(need, own)), null));
    } else {
      const s = Math.max(0.05, Math.min(need, 6000 / Math.max(TW, TH))), gs = artGeom(s), full = pictureCanvas(id, gs, s);
      c = mk(gs.W, gs.H); c.getContext('2d').drawImage(full, -gs.m, -gs.m);
    }
    if (maskOn(id)) masked(c, id, g1.m, g1.m, g1.W, g1.H);
    put(await epsImage(c, g1.m, g1.m, g1.W, g1.H, a, bg, cmyk)); curInk = '';
  };
  // a layer mask over the part of the art a canvas covers (x, y, w, h in art units): the canvas keeps what shows
  const masked = (c, id, x, y, w, h) => {
    const mc = layerMaskFor(id, g1, true); if (!mc) return c;
    const cx = c.getContext('2d');
    cx.globalCompositeOperation = 'destination-in'; cx.drawImage(mc, x, y, w, h, 0, 0, c.width, c.height); cx.globalCompositeOperation = 'source-over';
    return c;
  };
  /* a Vector or text art layer with a layer mask: the layer as a picture at print size, cut by its mask */
  const maskedLayer = async (id, kind, a) => {
    let c;
    if (kind === 'lines') { const s = Math.min(g.needPx / TW, 6000 / Math.max(TW, TH)); c = vectorCanvas(artGeom(s), s, id); }
    else {
      const q = byId.get(id), lo = q.out, s = pdfFillScale(lo) * lo.W / TW;
      c = mk(Math.round(TW * s), Math.round(TH * s));
      await exportJobDone(C.drawGen(c.getContext('2d'), Object.assign({}, lo, { transparent: true }), c.width / lo.W, { noPaper: true, fillImage: q.fill }));
    }
    masked(c, id, 0, 0, TW, TH);
    put(await epsImage(c, 0, 0, TW, TH, a, bg, cmyk)); curInk = '';
  };

  // the paper, unless the background is transparent
  if (!clear) { setInk(paper, 1); put('0 0 ' + epsN(TW) + ' ' + epsN(TH) + ' rectfill'); }
  // the layers, bottom first. A text art layer goes in when the export job made it; the others follow their eye.
  // In Mix view a photo layer under the topmost text art is faded, as on screen.
  const shown = (id) => (kindOf(id) === 'text' ? byId.has(id) : !!layerOf(id).visible);
  for (let i = doc.order.length - 1; i >= 0; i--) {
    const id = doc.order[i], kind = kindOf(id), L = layerOf(id);
    if (!shown(id)) continue;
    if (kind === 'lines' && !vecDrawn(id)) continue;
    if (kind === 'photo' && id !== 'photo' && !objsOn(id).some((q) => !q.hidden)) continue;
    const a = (L.opacity ?? 1) * (kind === 'photo' && ui.view === 'mix' && mixFadeFor(id, shown) ? doc.out.mixPhoto : 1);
    if (L.blend && L.blend !== 'normal') blended++;
    put('% layer: ' + String(L.name || LAYER_KINDS[kind].name).replace(/[^\x20-\x7E]/g, '?'));
    if (kind === 'photo') await picture(id, a);
    else if (maskOn(id)) await maskedLayer(id, kind, a);
    else if (kind === 'lines') await vector(id, a);
    else await letters(byId.get(id), a);
  }

  // the glyphs the letters use, each once, as procedures
  const defs = [];
  glyphs.forEach((q) => { if (q.ops.length) defs.push('/' + q.name + ' {\n' + q.ops.join('\n') + '\n} def'); });
  const title = (doc.fileName || 'SungFluence art').replace(/[^\x20-\x7E]/g, '?').replace(/[()\\]/g, '');
  const ver = window.SUNGFLUENCE_VERSION || '';
  const ps = [
    '%!PS-Adobe-3.0 EPSF-3.0',
    '%%BoundingBox: 0 0 ' + Math.ceil(Wpt - 1e-6) + ' ' + Math.ceil(Hpt - 1e-6),
    '%%HiResBoundingBox: 0 0 ' + Wpt.toFixed(3) + ' ' + Hpt.toFixed(3),
    '%%Creator: SungFluence' + (ver ? ' ' + ver : ''),
    '%%Title: (' + title + ')',
    '%%CreationDate: (' + new Date().toISOString().slice(0, 19).replace('T', ' ') + ')',
    '%%LanguageLevel: 3',
    '%%DocumentData: Clean7Bit',
    '%%Pages: 1',
    '%%EndComments',
    '%%BeginProlog',
    '/SFdict 64 dict def',
    'SFdict begin',
    '/m /moveto load def /l /lineto load def /c /curveto load def /h /closepath load def',
    '/rg /setrgbcolor load def /k /setcmykcolor load def',
    '/SH 0 def /OP {fill} def',
    '% glyph x y scale G: one letter, its baseline at x y',
    '/G { matrix currentmatrix 5 1 roll 3 1 roll translate dup neg scale SH 0 ne { [1 0 SH 1 0 0] concat } if load exec setmatrix OP } bind def',
    '% x y r D: one Braille dot',
    '/D { newpath 0 360 arc fill } bind def',
    '% the letters of the app\'s own fonts, in font units',
    defs.join('\n'),
    'end',
    '%%EndProlog',
    '%%Page: 1 1',
    'save',
    'SFdict begin',
    // the art's own units, y down, on a page of its print size
    '0 ' + epsN4(Hpt) + ' translate ' + epsP(Wpt / TW) + ' ' + epsP(-Hpt / TH) + ' scale',
    '0 0 ' + epsN(TW) + ' ' + epsN(TH) + ' rectclip',
    body.join('\n'),
    'end',
    'restore',
    'showpage',
    '%%Trailer',
    '%%EOF',
    ''
  ].join('\n');
  let file = ps;
  if (o.preview && r.canvas) {
    // a DOS EPS: a short binary header, the PostScript, then a TIFF picture that Windows apps show
    const pc = await exportJobDone(layersPictureGen(r));
    const tif = epsPreviewTIFF(pc), text = new TextEncoder().encode(ps), head = new Uint8Array(30), v = new DataView(head.buffer);
    head.set([0xC5, 0xD0, 0xD3, 0xC6]);
    v.setUint32(4, 30, true); v.setUint32(8, text.length, true); v.setUint32(12, 0, true); v.setUint32(16, 0, true);
    v.setUint32(20, 30 + text.length, true); v.setUint32(24, tif.length, true); v.setUint16(28, 0xFFFF, true);
    file = new Blob([head, text, tif], { type: 'application/postscript' });
  } else file = new Blob([ps], { type: 'application/postscript' });
  await saveFile(baseName() + '-' + printTag() + (cmyk ? '-cmyk' : '') + '.eps', file);
  if (asPictures) toast('The fonts for outlines are not in this copy of the app, so the letters are in this EPS as pictures. Use the installed app or the web version for outlines.');
  if (skipped) toast(skipped.toLocaleString() + ' letters were not in the fonts and are not in this EPS. Use the SVG or the PDF for print for those.');
  if (blended) toast('EPS has no blend modes, so ' + (blended === 1 ? 'one layer is' : blended + ' layers are') + ' drawn normally.');
}
const EPS_ITALIC = Math.tan(12 * Math.PI / 180);
