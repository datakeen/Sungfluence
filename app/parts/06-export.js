/* ===================== Part 6a: export formats, the Export window, project files ===================== */
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Every output format is one entry in EXPORTERS: an id, a group, a title, the options it offers and a run(options) function.
// The Export window, the Export menu and the command palette are all made from this one list.
// registerExporter() adds a format; later, plugins will be able to add their own the same way.
//
// Nothing here runs at load time except plain definitions, because this part loads before 06-io.js.

/* ---------------- small helpers ---------------- */
const b64ToBytes = (b64) => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
const dataURLParts = (u) => { const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(u || ''); return m ? { type: m[1], b64: m[2] ? m[3] : btoa(unescape(m[3])) } : null; };
const extOf = (type) => ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/gif': 'gif' })[type] || 'bin';
// a file size, rounded to two figures: an estimate is only that close
function aboutBytes(n) {
  const k = n / 1e3, r = k >= 100 ? Math.round(k / 10) * 10 : Math.max(1, Math.round(k));
  return n > 1e6 || r >= 1000 ? 'about ' + (n / 1e6).toFixed(n > 1e7 ? 0 : 1) + ' MB' : 'about ' + r + ' KB';
}

/* ---------------- the recipe that travels with a file (O5) ----------------
   The look only: styles, text, colors, paper and photo adjustments. Never the photo, never a crop. */
function recipeData() {
  const o = doc.out, ph = Object.assign({}, doc.photo); delete ph.crop; delete ph.ratio; delete ph.liquify; delete ph.exactSize;
  return { app: 'sungfluence', kind: 'recipe', v: 1, inks: 2,
    text: (() => { const T = curText(); return { source: T.source, sel: T.sel, flipX: !!T.flipX, flipY: !!T.flipY, layers: T.layers.map((L) => { const c = Object.assign({}, L); delete c.id; return c; }) }; })(),
    out: { paper: o.paper, transparent: o.transparent, margin: o.margin, colorModel: o.colorModel, printedOn: o.printedOn || 'auto' }, photo: ph };
}
function applySavedRecipe(r, fileName, file) {
  if (!r || r.kind !== 'recipe' || !r.text || !Array.isArray(r.text.layers)) return false;
  const layers = r.text.layers.filter((L) => MODES[L.mode]).map((L) => savedLayer(L, !(r.inks >= 2), (r.out && r.out.paper) || doc.out.paper));
  if (!layers.length) return false;
  commitHistory(); revealSoon();
  // the look goes on the text art layer the panel works on
  const T = curText();
  T.layers = layers.concat(T.layers.filter((L) => L.mode === 'paths' && T.source === 'both'));
  T.sel = clamp(r.text.sel || 0, 0, layers.length - 1);
  T.flipX = !!r.text.flipX; T.flipY = !!r.text.flipY;
  if (r.text.source && r.text.source !== 'lines') T.source = r.text.source === 'both' && !doc.lines.paths.length ? 'photo' : r.text.source;
  Object.assign(doc.out, { printedOn: 'auto' }, r.out || {});
  if (r.photo) { const crop = doc.photo.crop, ratio = doc.photo.ratio, liquify = doc.photo.liquify, exactSize = doc.photo.exactSize; doc.photo = migratePhoto(Object.assign({}, PHOTO_DEFAULTS, r.photo, { crop, ratio, liquify, exactSize })); rebuildBase(); rebuildPhotoView(); }
  T.applied = true;
  buildAll(); if (ui.view === 'photo') setView('text'); else compose();
  // the paper and the photo settings came with the look, and every text art layer reads them
  scheduleAllText(0); queueHistory();
  toast('Applied the look saved in ' + (fileName || 'that file'), file ? { label: 'Open as a picture', fn: () => { undo(); loadFile(file, true); } } : { label: 'Undo', fn: undo });
  return true;
}

/* PNG: the recipe sits in an iTXt chunk named "sungfluence", just before the end of the file */
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bytes) { let c = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
async function pngWithRecipe(blob, rec) {
  const src = new Uint8Array(await blob.arrayBuffer());
  const text = new TextEncoder().encode(JSON.stringify(rec));
  const key = new TextEncoder().encode('sungfluence');
  const data = new Uint8Array(key.length + 5 + text.length);
  data.set(key, 0); // keyword, then: null, compression flag, method, empty language, empty translated keyword
  data.set(text, key.length + 5);
  const type = new TextEncoder().encode('iTXt');
  const chunk = new Uint8Array(12 + data.length), dv = new DataView(chunk.buffer);
  dv.setUint32(0, data.length); chunk.set(type, 4); chunk.set(data, 8);
  const crcIn = new Uint8Array(4 + data.length); crcIn.set(type, 0); crcIn.set(data, 4);
  dv.setUint32(8 + data.length, crc32(crcIn));
  // find IEND and put the chunk in front of it
  let p = 8;
  while (p < src.length) {
    const len = new DataView(src.buffer, src.byteOffset + p).getUint32(0);
    const t = String.fromCharCode(src[p + 4], src[p + 5], src[p + 6], src[p + 7]);
    if (t === 'IEND') break;
    p += 12 + len;
  }
  const outB = new Uint8Array(src.length + chunk.length);
  outB.set(src.subarray(0, p), 0); outB.set(chunk, p); outB.set(src.subarray(p), p + chunk.length);
  return new Blob([outB], { type: 'image/png' });
}
/* PNG: a pHYs chunk right after the header says the dpi, so photo editors and print shops see the print size */
async function pngWithDpi(blob, dpi) {
  const src = new Uint8Array(await blob.arrayBuffer());
  if (!(dpi > 0) || src.length < 33) return blob;
  const type = new TextEncoder().encode('pHYs'), ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21), dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9); chunk.set(type, 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1;
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  const p = 33; // signature (8) and IHDR (25)
  const outB = new Uint8Array(src.length + 21);
  outB.set(src.subarray(0, p), 0); outB.set(chunk, p); outB.set(src.subarray(p), p + 21);
  return new Blob([outB], { type: 'image/png' });
}
function recipeFromPNG(buf) {
  const u = new Uint8Array(buf);
  if (u.length < 8 || u[0] !== 0x89 || u[1] !== 0x50) return null;
  let p = 8;
  while (p + 8 <= u.length) {
    const len = new DataView(u.buffer, u.byteOffset + p).getUint32(0);
    const t = String.fromCharCode(u[p + 4], u[p + 5], u[p + 6], u[p + 7]);
    if (t === 'iTXt' || t === 'tEXt') {
      const d = u.subarray(p + 8, p + 8 + len);
      const z = d.indexOf(0);
      if (new TextDecoder().decode(d.subarray(0, z)) === 'sungfluence') {
        let q = z + 1;
        if (t === 'iTXt') { q += 2; q = d.indexOf(0, q) + 1; q = d.indexOf(0, q) + 1; }
        try { return JSON.parse(new TextDecoder().decode(d.subarray(q))); } catch (e) { return null; }
      }
    }
    if (t === 'IEND') break;
    p += 12 + len;
  }
  return null;
}
/* SVG: the recipe sits in <metadata>, as JSON */
function svgWithRecipe(svg, rec) {
  const m = '<metadata id="sungfluence-recipe"><![CDATA[' + JSON.stringify(rec).replace(/]]>/g, ']]]]><![CDATA[>') + ']]></metadata>';
  return svg.replace(/(<svg\b[^>]*>)/, (s) => s + '\n' + m);
}
function recipeFromSVG(text) {
  const m = /<metadata id="sungfluence-recipe"><!\[CDATA\[([\s\S]*?)\]\]><\/metadata>/.exec(text);
  if (!m) return null;
  try { return JSON.parse(m[1].replace(/]]]]><!\[CDATA\[>/g, ']]>')); } catch (e) { return null; }
}
/* looks inside a dropped PNG or SVG for a saved look */
async function recipeInFile(file) {
  try {
    if (/svg/.test(file.type) || /\.svg$/i.test(file.name)) return recipeFromSVG(await file.text());
    if (/png/.test(file.type) || /\.png$/i.test(file.name)) return recipeFromPNG(await file.arrayBuffer());
  } catch (e) { /* not readable: open it as a picture */ }
  return null;
}

/* ---------------- project file, version 5: one .sungfluence zip ----------------
   project.json holds the settings; the photo, image objects and a preview are separate files inside.
   layers: which of photo, lines (vector) and text to keep. */
const PROJECT_EXT = '.sungfluence';
async function projectZip(layers) {
  layers = Object.assign({ photo: true, lines: true, text: true }, layers || {});
  const JSZip = await zipReady();
  const z = new JSZip();
  const p = JSON.parse(JSON.stringify(projectData()));
  p.v = 6; p.layers = layers;
  if (!layers.photo) {
    const c = mk(iw, ih), x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, iw, ih);
    p.image = c.toDataURL('image/png'); p.photo = Object.assign({}, PHOTO_DEFAULTS, { crop: doc.photo.crop, ratio: doc.photo.ratio, exactSize: doc.photo.exactSize }); p.mask = null; p.blank = p.blank || { bg: '#ffffff' };
    // leaving out the photo kind leaves out every Picture layer too
    const gone = new Set(Object.keys(p.stack || {}).filter((k) => p.stack[k].kind === 'photo'));
    p.objects = p.objects.filter((q) => !isPhotoObj(q) && !gone.has(q.layer));
    gone.forEach((k) => { delete p.stack[k]; });
    p.order = p.order.filter((k) => !gone.has(k));
    gone.add('photo');
    gone.forEach((k) => { if (p.layerMasks) delete p.layerMasks[k]; });
  }
  if (!layers.lines) {
    // leaving out the vector kind leaves out every vector layer
    const gone = new Set(Object.keys(p.stack || {}).filter((k) => p.stack[k].kind === 'lines').concat('lines'));
    p.lines.paths = []; p.objects = p.objects.filter((q) => !gone.has(q.layer));
    gone.forEach((k) => { if (k !== 'lines') delete p.stack[k]; if (p.layerMasks) delete p.layerMasks[k]; });
    delete p.lines.mask;
    p.order = p.order.filter((k) => k === 'lines' || !gone.has(k));
  }
  if (!layers.text) {
    // leaving out the text art kind leaves out every text art layer; the main one starts over
    const gone = new Set(Object.keys(p.stack || {}).filter((k) => p.stack[k].kind === 'text').concat('text'));
    p.text.layers = [newLayer('rows')]; p.text.applied = false;
    gone.forEach((k) => { if (k !== 'text') delete p.stack[k]; if (p.layerMasks) delete p.layerMasks[k]; });
    delete p.text.mask;
    p.order = p.order.filter((k) => k === 'text' || !gone.has(k));
  }
  const im = dataURLParts(p.image);
  if (im) { const name = 'image.' + extOf(im.type); z.file(name, im.b64, { base64: true }); p.image = name; }
  const used = {};
  Object.entries(p.assets || {}).forEach(([id, url]) => {
    if (!p.objects.some((q) => q.asset === id)) return;
    const a = dataURLParts(url);
    if (a) { const name = 'assets/' + id + '.' + extOf(a.type); z.file(name, a.b64, { base64: true }); used[id] = name; } else used[id] = url;
  });
  p.assets = used;
  z.file('project.json', JSON.stringify(p, null, 1));
  try { const t = mk(320, Math.max(1, Math.round(320 * canvas.height / canvas.width))); t.getContext('2d').drawImage(canvas, 0, 0, t.width, t.height); z.file('preview.png', (await toBlob(t, 'image/png')) || '', {}); } catch (e) { /* no preview */ }
  z.file('README.txt', 'A SungFluence project. Open it in SungFluence with File, Open.\nproject.json holds the settings; the pictures are stored next to it.\n');
  return z.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/zip' });
}
async function saveProjectFile(layers) {
  if (!origImg) return;
  try { await saveFile(baseName() + PROJECT_EXT, await projectZip(layers)); }
  catch (e) { toast('The project could not be saved. ' + (e && e.message ? e.message : '')); }
}
async function openProjectZip(file) {
  try {
    const JSZip = await zipReady();
    const z = await JSZip.loadAsync(file);
    const pj = z.file('project.json');
    if (!pj) throw new Error('no project.json');
    const p = JSON.parse(await pj.async('string'));
    const asData = async (name) => {
      const f = z.file(name); if (!f) return null;
      const ext = name.split('.').pop().toLowerCase();
      return 'data:' + ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', gif: 'image/gif' }[ext] || 'application/octet-stream') + ';base64,' + await f.async('base64');
    };
    if (p.image && !/^data:/.test(p.image)) p.image = await asData(p.image);
    for (const [id, v] of Object.entries(p.assets || {})) if (v && !/^data:/.test(v)) p.assets[id] = await asData(v);
    return openProject(p);
  } catch (e) { toast('That project file could not be opened.'); return false; }
}

/* ---------------- text twins and code outputs ---------------- */
const TEXT_DEF = { cols: 80, chars: 'ramp', own: '', one: '#', uni: false, aspect: 2, blank: true, invert: false, color: true, depth: 256, lang: 'js', form: 'string', name: 'art', prog: 'mytool', page: 'a4', landscape: false, shades: 64, cell: 10, levels: 6, blankPaper: true, tint: 'true', fillToo: false, ink: '#1f4e79', blankCells: true };
/* The characters a text twin is written in. The common ones are buttons; the rest wait under More. */
const CHAR_MAIN = [['ramp', 'Keyboard'], ['blocks', 'Blocks'], ['braille', 'Braille'], ['letters', 'Letters'], ['digits', 'Digits'], ['one', 'One character'], ['own', 'Your own']];
const CHAR_MORE = [['words', 'The words of the art, in order'], ['az', 'The letters A to Z, in order'], ['symbols', 'ASCII symbols only']];
const CHAR_CHOICES = CHAR_MAIN.concat(CHAR_MORE);
const CHAR_TIPS = { ramp: 'Keyboard characters from light to dark, such as . : + # @', blocks: 'Shade blocks ░▒▓█', braille: 'Braille dots, for the finest detail', letters: 'English letters only, A to Z and a to z', digits: 'Digits 0 to 9 only', one: 'One character, such as #, where there is ink', own: 'Characters you type, sorted from light to dark' };
/* the art writes its own text, or the A to Z, letter after letter: these read the marks for bold and italic */
const seqChars = (o) => o.chars === 'words' || o.chars === 'az';
const TEXT_OPTS = [
  SEL('cols', 'Width in characters', [[40, '40'], [60, '60'], [80, '80 (classic terminal)'], [100, '100'], [120, '120'], [160, '160']]),
  S('chars', 'Characters', CHAR_MAIN, { more: CHAR_MORE, tips: CHAR_TIPS }),
  { key: 'one', label: 'The character', type: 'text', show: (o) => o.chars === 'one' },
  { key: 'own', label: 'Your characters, in any order', type: 'text', show: (o) => o.chars === 'own' },
  { key: 'own', label: 'Text to repeat (empty for A to Z)', type: 'text', show: (o) => o.chars === 'az' },
  { type: 'note', key: 'wordsNote', text: 'The text of the text art, letter after letter, where there is ink.', show: (o) => o.chars === 'words' },
  T('uni', 'Bold and italic marks as Unicode letters', { show: (o) => seqChars(o) && twinHasMarks(o) }),
  { type: 'note', key: 'uniNote', text: 'Words marked **bold** or *italic* come out as 𝐛𝐨𝐥𝐝 and 𝑖𝑡𝑎𝑙𝑖𝑐 letters that paste anywhere.', more: 'Some fonts draw these letters a little wider, so a row may shift. Screen readers may spell them out.', show: (o) => seqChars(o) && o.uni && twinHasMarks(o) },
  SEL('aspect', 'Cell shape of the font it will be read in', [[2, 'Terminals and code editors (2 : 1)'], [1.8, 'Notepad and most text boxes (1.8 : 1)'], [1.6, 'Wide fonts (1.6 : 1)'], [1, 'Square cells (1 : 1)']]),
  T('blank', 'Spaces for white areas'),
  T('invert', 'Invert (swap ink and paper)')
];
/* The text the art is written with: every style of the text art layers in the export, top first, marks and all.
   Word lists lose their ": 5" weights. Empty when no style has text of its own. */
function artWords() {
  const seen = new Set(), out = [];
  exportTextIds().forEach((id) => activeLayers(layerOf(id)).slice().reverse().forEach((L) => {
    const M = MODES[L.mode]; if (!M) return;
    const keys = (M.controls || []).concat(M.more || []).map((c) => c && c.key);
    let t = '';
    if (keys.includes('words') && typeof L.words === 'string') t = L.words.split(/[\n,]+/).map((w) => w.replace(/\s*[:：]\s*\d+(?:\.\d+)?\s*$/, '').trim()).filter(Boolean).join(' ');
    else if (keys.includes('text') && typeof L.text === 'string' && L.mode !== 'halftone') t = L.text;
    t = t.trim();
    // with Marks change the words off, the marks are ordinary characters: escape them so they stay
    if (L.emph === false) t = t.replace(/[*_^~[#>\\]/g, (m) => '\\' + m);
    if (t && !seen.has(t)) { seen.add(t); out.push(t); }
  }));
  return out.join(' ');
}
/* the text a text twin writes in reading order, before the marks are read */
const twinText = (o) => (o.chars === 'words' ? artWords() || 'SUNGFLUENCE' : o.chars === 'az' ? o.own || '' : '');
function twinHasMarks(o) {
  const m = C.parseEmph(twinText(o)).marks;
  return !!(m && m.some((e) => e && (e.b || e.i || e.q)));
}
/* Unicode mathematical letters for a mark: bold, italic or both. Letters that have none stay as they are. */
const MARK_STYLE = (e) => (!e ? null : e.b && (e.i || e.q) ? 'boldItalic' : e.b ? 'bold' : e.i || e.q ? 'italic' : null);
/* The characters in reading order, with the marks taken out, or turned into Unicode bold and italic with o.uni */
function twinSeq(o) {
  const src = twinText(o);
  if (!src) return undefined;
  const { plain, marks } = C.parseEmph(src);
  const seq = [];
  // one cell per letter as it is seen: an accent or a vowel mark stays on its letter. The marks are counted in
  // code points, so i moves on by the length of each letter.
  let i = 0;
  graphemes(plain).forEach((g) => {
    const at = i; i += Array.from(g).length;
    if (!g.trim()) return;
    const st = o.uni && marks ? MARK_STYLE(marks[at]) : null;
    if (!st) { seq.push(g); return; }
    const base = Array.from(g)[0];
    seq.push(styleOne(base, TYPE_STYLE[st]) + g.slice(base.length));
  });
  return seq.length ? seq : undefined;
}
function textOpt(o) {
  const chars = o.chars === 'own' ? (o.own || ' .#') : o.chars === 'one' ? (graphemes(String(o.one || '#').trim())[0] || '#') : o.chars === 'words' ? 'az' : o.chars;
  return { chars, aspect: +o.aspect || 2, blank: o.blank !== false, invert: !!o.invert, text: o.chars === 'az' && o.own ? o.own : undefined, seq: seqChars(o) ? twinSeq(o) : undefined };
}
/* The characters of every text art layer an export draws, as one grid. Each layer gets a grid of its own, and they
   are laid together in the stack order: a character of a higher layer wins where it has ink, and its blank cells
   let the layer below show. r.groups is bottom first; without it, r.out alone. */
function twinGrid(r, o) {
  const qs = (r.groups && r.groups.length ? r.groups : [{ out: r.out }]).filter((q) => q.out);
  const opt = textOpt(o);
  // a layer with a mask on reads as paper where its mask hides it
  const maskFor = (q) => (q.id && maskOn(q.id) ? layerMaskFor(q.id, Object.assign({}, artGeom(1), { TW: q.out.W, TH: q.out.H }), true) : null);
  return mergeGrids(qs.map((q) => C.textGrid(q.out, +o.cols || 80, Object.assign({}, opt, { mask: maskFor(q) }))), opt);
}
/* grids bottom first, laid together into one */
function mergeGrids(grids, opt) {
  if (grids.length < 2) return grids[0];
  // a cell lets the layer below show where its layer has no ink. Inverted, the paper of a layer reads as full
  // ink, so there its paper is what lets the layer below show, or it would cover every layer below it. The
  // letters in order (az) sit on the paper when inverted, so there a letter is what lets the layer below show.
  const inv = (q) => (opt.chars === 'az' && opt.blank !== false ? q.ch !== ' ' : q.ink > 0.82);
  const blank = (q) => (opt.invert ? inv(q) : opt.blank === false ? q.ink < 0.18 : q.ch === ' ' || q.ch === '⠀');
  const G = Object.assign({}, grids[0], { grid: grids[0].grid.map((row) => row.slice()) });
  for (const top of grids.slice(1)) {
    top.grid.forEach((row, y) => { const to = G.grid[y]; if (to) row.forEach((q, x) => { if (x < to.length && !blank(q)) to[x] = q; }); });
  }
  // the letters A to Z run on in reading order across the layers, as in one layer
  if (opt.chars === 'az') {
    const seq = opt.seq && opt.seq.length ? opt.seq : graphemes(opt.text || 'ABCDEFGHIJKLMNOPQRSTUVWXYZ').filter((ch) => ch.trim());
    let k = 0;
    if (seq.length) G.grid = G.grid.map((row) => row.map((q) => (q.ch === ' ' ? q : Object.assign({}, q, { ch: seq[k++ % seq.length] }))));
  }
  return G;
}
const twinLines = (r, o) => C.gridLines(twinGrid(r, o));
/* the text art layers of an export, top first */
const topFirst = (r) => (r.groups && r.groups.length ? r.groups.slice().reverse() : [{ out: r.out }]).filter((q) => q.out);
/* the styles of every text art layer an export draws */
const exportStyles = () => exportTextIds().flatMap((id) => activeLayers(layerOf(id)));
const rowsFor = (o) => { const g = artGeom(1); return Math.max(1, Math.round((+o.cols || 80) * g.H / g.W / (+o.aspect || 2))); };
/* code: the art as a string or a comment block in a programming language */
const LANGS = [['js', 'JavaScript'], ['ts', 'TypeScript'], ['py', 'Python'], ['c', 'C'], ['cpp', 'C++'], ['cs', 'C#'], ['java', 'Java'], ['go', 'Go'], ['rs', 'Rust'], ['sh', 'Shell (bash)'], ['ps1', 'PowerShell'], ['rb', 'Ruby'], ['php', 'PHP'], ['lua', 'Lua'], ['sql', 'SQL'], ['html', 'HTML comment']];
const LANG_EXT = { js: 'js', ts: 'ts', py: 'py', c: 'c', cpp: 'cpp', cs: 'cs', java: 'java', go: 'go', rs: 'rs', sh: 'sh', ps1: 'ps1', rb: 'rb', php: 'php', lua: 'lua', sql: 'sql', html: 'html' };
const qstr = (s) => JSON.stringify(s); // a double-quoted string with escapes that these languages all read
function codeFor(lines, lang, form, name) {
  name = (name || 'art').replace(/[^A-Za-z0-9_]/g, '_').replace(/^(\d)/, '_$1') || 'art';
  const N = lines.length;
  if (form === 'comment') {
    const hash = ['py', 'sh', 'rb', 'ps1'].includes(lang);
    if (lang === 'sql' || lang === 'lua') return lines.map((l) => '-- ' + l).join('\n') + '\n';
    if (lang === 'html') return '<!--\n' + lines.map((l) => l.replace(/--/g, '- -')).join('\n') + '\n-->\n';
    if (hash) return lines.map((l) => ('# ' + l).replace(/\s+$/, '')).join('\n') + '\n';
    return '/*\n' + lines.map((l) => (' * ' + l.replace(/\*\//g, '* /')).replace(/\s+$/, '')).join('\n') + '\n */\n';
  }
  const arr = lines.map(qstr);
  switch (lang) {
    case 'js': return 'const ' + name + ' = [\n  ' + arr.join(',\n  ') + '\n].join("\\n");\n\nconsole.log(' + name + ');\n';
    case 'ts': return 'export const ' + name + ': string = [\n  ' + arr.join(',\n  ') + '\n].join("\\n");\n';
    case 'py': return name + ' = "\\n".join([\n    ' + arr.join(',\n    ') + ',\n])\n\nif __name__ == "__main__":\n    print(' + name + ')\n';
    case 'c': return '#include <stdio.h>\n\nstatic const char *' + name + '[] = {\n  ' + arr.join(',\n  ') + '\n};\n\nint main(void) {\n  for (int i = 0; i < ' + N + '; i++) puts(' + name + '[i]);\n  return 0;\n}\n';
    case 'cpp': return '#include <iostream>\n\nstatic const char *' + name + '[] = {\n  ' + arr.join(',\n  ') + '\n};\n\nint main() {\n  for (auto line : ' + name + ') std::cout << line << "\\n";\n}\n';
    case 'cs': return 'static class Art\n{\n    public static readonly string[] Lines =\n    {\n        ' + arr.join(',\n        ') + '\n    };\n\n    static void Main() { foreach (var l in Lines) System.Console.WriteLine(l); }\n}\n';
    case 'java': return 'public class Art {\n    static final String[] LINES = {\n        ' + arr.join(',\n        ') + '\n    };\n\n    public static void main(String[] args) {\n        for (String l : LINES) System.out.println(l);\n    }\n}\n';
    case 'go': return 'package main\n\nimport (\n\t"fmt"\n\t"strings"\n)\n\nvar ' + name + ' = strings.Join([]string{\n\t' + arr.join(',\n\t') + ',\n}, "\\n")\n\nfunc main() { fmt.Println(' + name + ') }\n';
    case 'rs': return 'const ' + name.toUpperCase() + ': &[&str] = &[\n    ' + arr.join(',\n    ') + ',\n];\n\nfn main() {\n    for l in ' + name.toUpperCase() + ' { println!("{}", l); }\n}\n';
    case 'sh': return "#!/usr/bin/env bash\ncat <<'SUNGFLUENCE_ART'\n" + lines.join('\n') + '\nSUNGFLUENCE_ART\n';
    case 'ps1': return "$" + name + " = @'\n" + lines.join('\n') + "\n'@\nWrite-Output $" + name + '\n';
    case 'rb': return name.toUpperCase() + " = <<~'ART'\n" + lines.map((l) => '  ' + l).join('\n') + '\nART\n\nputs ' + name.toUpperCase() + '\n';
    case 'php': return "<?php\n$" + name + " = <<<'ART'\n" + lines.join('\n') + "\nART;\necho $" + name + ', PHP_EOL;\n';
    case 'lua': return 'local ' + name + ' = table.concat({\n  ' + arr.join(',\n  ') + '\n}, "\\n")\nprint(' + name + ')\n';
    case 'sql': return "SELECT '" + lines.map((l) => l.replace(/'/g, "''")).join("' || CHAR(10) || '") + "' AS " + name + ';\n';
    case 'html': return '<pre aria-label="Text art">' + lines.map((l) => l.replace(/&/g, '&amp;').replace(/</g, '&lt;')).join('\n') + '</pre>\n';
  }
  return lines.join('\n') + '\n';
}
/* a shell script whose --help starts with the art */
function helpHeader(lines, prog) {
  prog = (prog || 'mytool').replace(/[^A-Za-z0-9._-]/g, '') || 'mytool';
  return "#!/usr/bin/env bash\n# " + prog + ": replace this with what your tool does.\n\nusage() {\n  cat <<'SUNGFLUENCE_ART'\n" + lines.join('\n') +
    '\nSUNGFLUENCE_ART\n  cat <<EOF\n\nUsage: ' + prog + ' [options] <file>\n\nOptions:\n  -h, --help     Show this help and exit\n  -v, --version  Show the version and exit\nEOF\n}\n\ncase "${1:-}" in\n  -h|--help) usage; exit 0 ;;\n  -v|--version) echo "' + prog + ' 1.0"; exit 0 ;;\nesac\n\nusage\n';
}

/* ---------------- the list of formats ----------------
   group: where it sits in the window and menu. needs: 'text' when text art must be applied first.
   layers: true when the user picks which layers go in. opts: controls (R, T, S, SEL from 01-data.js).
   info(o): the size line in the window. run(o): makes and saves the file. */
const RECIPE_OPT = T('recipe', 'Keep the style settings inside the file (never the photo)');
/* The size of a picture export, chosen in the Export window: the artboard, a multiple of it, a common width,
   or a width of your own. The height follows the shape. Very large sizes are capped at 12000 px a side. */
const EXPORT_MAX = 12000;
const SIZE_OPTS = [
  SEL('size', 'Size', [['art', 'The artboard'], ['2', '2 times the artboard'], ['4', '4 times the artboard'], ['1080', '1080 px wide (Instagram)'], ['1920', '1920 px wide (HD)'], ['3840', '3840 px wide (4K)'], ['custom', 'A width of your own']]),
  { key: 'sizeW', label: 'Width in pixels', type: 'text', show: (o) => o.size === 'custom' }
];
function exportSize(o) {
  const g = artGeom(1), v = (o && o.size) || 'art';
  let w = v === 'art' ? g.TW : v === '2' || v === '4' ? g.TW * +v : v === 'custom' ? (parseInt(o.sizeW, 10) || g.TW) : +v;
  w = Math.max(16, Math.round(w));
  // the height worked out the way the export draws it (fullGen): the artboard height at the same scale
  const hOf = (x) => Math.round(g.TH * (x / g.TW));
  let h = hOf(w);
  const capped = Math.max(w, h) > EXPORT_MAX;
  if (capped) { w = Math.max(16, Math.floor(w * EXPORT_MAX / Math.max(w, h))); h = hOf(w); }
  return { w, h, scale: w / g.TW, capped };
}
/* the size line of a picture of the text art: its pixels, then about how big the file will be, once that is worked
   out (fmt and when as for fileEstimate) */
const sizeInfo = (o, fmt, when) => { const z = exportSize(o); return z.w + ' × ' + z.h + ' px' + estText(Object.assign({ ground: groundOf() }, fmt), z, when, recipeBytes(o)) + (z.capped ? '. Kept to ' + EXPORT_MAX + ' px on the long side, the most that exports safely' : ''); };
/* TIFF, written here: 8-bit RGBA, Deflate with the horizontal predictor, the dpi inside, in strips of 64 rows.
   Strips are read and packed one at a time, so a large picture never needs all its pixels at once. */
const TIFF_ROWS = 64;
/* one strip: h rows of W pixels (RGBA bytes d), each byte minus the one a pixel before it, packed by Deflate */
async function tiffStrip(d, W, h) {
  const u = new Uint8Array(d.length);
  for (let r = 0; r < h; r++) {
    const o = r * W * 4;
    for (let i = 0; i < 4; i++) u[o + i] = d[o + i];
    for (let i = 4; i < W * 4; i++) u[o + i] = (d[o + i] - d[o + i - 4]) & 255;
  }
  return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
}
async function tiffBlob(canvas, dpi) {
  const W = canvas.width, H = canvas.height, ROWS = TIFF_ROWS, x = canvas.getContext('2d', { willReadFrequently: true });
  const strips = [];
  for (let y = 0; y < H; y += ROWS) { const h = Math.min(ROWS, H - y); strips.push(await tiffStrip(x.getImageData(0, y, W, h).data, W, h)); }
  const soft = new TextEncoder().encode('SungFluence\0');
  let off = 8; const stripOff = strips.map((s) => { const at = off; off += s.length + (s.length & 1); return at; });
  const extra = off; // the values that do not fit in a tag: bits, strip offsets and counts, resolutions, software
  const n = strips.length, extraLen = 8 + 4 * n * 2 + 16 + soft.length + 1;
  const tags = 16, ifd = extra + extraLen + ((extra + extraLen) & 1), size = ifd + 2 + tags * 12 + 4;
  const out = new Uint8Array(size), v = new DataView(out.buffer);
  out.set([0x49, 0x49]); v.setUint16(2, 42, true); v.setUint32(4, ifd, true);
  strips.forEach((s, i) => out.set(s, stripOff[i]));
  const bitsAt = extra, offsAt = bitsAt + 8, cntAt = offsAt + 4 * n, xresAt = cntAt + 4 * n, yresAt = xresAt + 8, softAt = yresAt + 8;
  [8, 8, 8, 8].forEach((b, i) => v.setUint16(bitsAt + i * 2, b, true));
  strips.forEach((s, i) => { v.setUint32(offsAt + 4 * i, stripOff[i], true); v.setUint32(cntAt + 4 * i, s.length, true); });
  const res = Math.max(1, Math.round(dpi || 300));
  [xresAt, yresAt].forEach((a) => { v.setUint32(a, res, true); v.setUint32(a + 4, 1, true); });
  out.set(soft, softAt);
  let p = ifd; v.setUint16(p, tags, true); p += 2;
  const tag = (id, type, count, value) => { v.setUint16(p, id, true); v.setUint16(p + 2, type, true); v.setUint32(p + 4, count, true); if (type === 3 && count === 1) v.setUint16(p + 8, value, true); else v.setUint32(p + 8, value, true); p += 12; };
  tag(256, 4, 1, W); tag(257, 4, 1, H); tag(258, 3, 4, bitsAt); tag(259, 3, 1, 8); tag(262, 3, 1, 2);
  tag(273, 4, n, n === 1 ? stripOff[0] : offsAt); tag(277, 3, 1, 4); tag(278, 4, 1, ROWS);
  tag(279, 4, n, n === 1 ? strips[0].length : cntAt); tag(282, 5, 1, xresAt); tag(283, 5, 1, yresAt); tag(284, 3, 1, 1);
  tag(296, 3, 1, 2); tag(305, 2, soft.length, softAt); tag(317, 3, 1, 2); tag(338, 3, 1, 2);
  v.setUint32(p, 0, true);
  return new Blob([out], { type: 'image/tiff' });
}

/* ---------------- how big a picture file will be ----------------
   A file's size depends on what is in it: flat paper packs to almost nothing, while the edges of the letters and
   the detail of a photo take most of the bytes. So the estimate draws bands across the art at the size of the file,
   from the letters already laid out for the screen, packs them with the encoder the export uses, and scales the
   bytes by the share of the rows the bands hold. It waits for other work, runs in short slices, and the size line
   shows it when it is ready.
   fmt: type ('image/png', 'image/jpeg', 'image/webp' or 'tiff') and q, the quality; view: the layers of a picture of
   the visible layers (as opt.only), or none for the text art alone; ground: 'paper', or null for a clear background. */
const EST_PX = 1.5e6, EST_BANDS = 8;
const estDone = new Map();
let estRun = null, estSeq = 0;
const estIds = new WeakMap();
const estId = (v) => { if (!v) return 0; if (!estIds.has(v)) estIds.set(v, ++estSeq); return estIds.get(v); };
// the text art layers the file draws, with their letters laid out for the screen
const estTextIds = (view) => (view ? textIds().filter((id) => inOnly(view, id)) : exportTextIds()).filter((id) => { const T = layerOf(id), r = textRT.get(id); return T && T.applied && activeLayers(T).length && r && r.out; });
// what the estimate depends on; the letters count by their layout, which is new each time they are drawn again
function estKey(fmt, z) {
  const ids = estTextIds(fmt.view), lay = (id) => { const L = layerOf(id); return id + (L.visible ? '' : '-') + (L.opacity ?? 1) + (L.blend || '') + (maskOn(id) ? 'm' : ''); };
  return [fmt.type, fmt.q, z.w, z.h, fmt.ground ? doc.out.paper : 'clear', ids.map((id) => lay(id) + ':' + estId(textRT.get(id).out)).join(','),
    fmt.view ? fmt.view.join(',') + '|' + doc.order.map(lay).join(',') + '|' + estId(photoKept) + '|' + vecVer + '|' + objVer : ''].join('|');
}
/* the bands of the art at the size of the file, one under the other; a small picture is drawn whole */
function* estSampleGen(fmt, z) {
  const g = artGeom(), s = z.w / g.TW, whole = z.w * z.h <= EST_PX, n = whole ? 1 : EST_BANDS;
  const bh = whole ? z.h : clamp(Math.round(EST_PX / n / z.w), 8, Math.floor(z.h / n)), ids = estTextIds(fmt.view);
  // the bands are drawn in memory, not by the graphics card: the drawing then happens in the slices, instead of all
  // at once when the encoder reads the pixels back
  const cpu = (w, h) => { const q = mk(w, h); q.getContext('2d', { willReadFrequently: true }); return q; };
  const c = cpu(z.w, bh * n), cx = c.getContext('2d'), band = cpu(z.w, bh), bx = band.getContext('2d');
  const piece = new Map(ids.map((id) => [id, cpu(z.w, bh)]));
  const S0 = fmt.view ? vecLayersInto({ photo: photoKept, lines: vectorCanvas(g) }, g) : {};
  for (let i = 0; i < n; i++) {
    // the bands spread evenly from top to bottom; v is a band in the art's pixels on screen
    const v = { x: 0, y: whole ? 0 : ((i + 0.5) * z.h / n - bh / 2) / s, s, cw: z.w, ch: bh }, S = Object.assign({}, S0);
    for (const id of ids) {
      const p = piece.get(id);
      yield* C.drawGen(p.getContext('2d'), textRT.get(id).out, s, Object.assign({ noPaper: true, view: v }, fillOpts(fillBase(layerOf(id)))));
      S[id] = p;
    }
    S.viewSized = new Set(ids);
    composeTo(bx, g, S, { view: v, only: fmt.view || ids, ground: fmt.ground });
    cx.drawImage(band, 0, i * bh);
    yield { stage: 'Working out the file size', p: (i + 1) / n };
  }
  return c;
}
/* the bytes of the bands in the format, packed as the export packs them */
async function estBytes(c, fmt) {
  if (fmt.type !== 'tiff') { const b = await toBlob(c, fmt.type, fmt.q); return b ? b.size : 0; }
  const x = c.getContext('2d', { willReadFrequently: true });
  let n = 0;
  for (let y = 0; y < c.height; y += TIFF_ROWS) { const h = Math.min(TIFF_ROWS, c.height - y); n += (await tiffStrip(x.getImageData(0, y, c.width, h).data, c.width, h)).length; }
  return n;
}
/* About how many bytes a file of size z (w, h in pixels) will take, or null while that is worked out. when: the
   window that asks, { alive(), then() }: then() runs once the estimate is ready, while alive() is true. */
function fileEstimate(fmt, z, when) {
  const key = estKey(fmt, z);
  if (estDone.has(key)) return estDone.get(key);
  if (!when) return null;
  if (estRun && estRun.key === key) { estRun.when = when; return null; }
  if (estRun) estRun.stop = true;
  const run = estRun = { key, when, stop: false };
  const end = () => { run.stop = true; if (estRun === run) estRun = null; };
  let gen = null;
  const step = () => {
    if (run.stop) return;
    if (!run.when.alive()) { end(); return; }
    // after the other work: a new background draws the letters again first
    if (Object.keys(jobs).length) { setTimeout(step, 150); return; }
    if (!gen) {
      // the art changed while this waited: the window asks again
      if (estKey(fmt, z) !== key) { end(); run.when.then(); return; }
      gen = estSampleGen(fmt, z);
    }
    const t0 = performance.now();
    let r;
    try { do r = gen.next(); while (!r.done && performance.now() - t0 < 10); } catch (e) { end(); return; }
    if (!r.done) { setTimeout(step, 0); return; }
    // the packing starts in a task of its own, so it never adds to the last slice of drawing
    const c = r.value;
    setTimeout(() => {
      if (run.stop) return;
      estBytes(c, fmt).then((b) => {
        if (run.stop) return;
        end();
        if (estKey(fmt, z) === key) estDone.set(key, Math.round(b * z.h / c.height) + (fmt.type === 'tiff' ? 300 + 8 * Math.ceil(z.h / TIFF_ROWS) : 0));
        if (run.when.alive()) run.when.then();
      }, end);
    }, 0);
  };
  setTimeout(step, 60);
  return null;
}
/* the size line's estimate: ', about 3.4 MB', or '' until it is ready. extra: bytes the file adds, such as the
   look saved inside it */
function estText(fmt, z, when, extra) {
  if (!fmt.view && !anyTextApplied()) return '';
  const n = fileEstimate(fmt, z, when);
  return n ? ', ' + aboutBytes(n + (extra || 0)) : '';
}
const recipeBytes = (o) => (o && o.recipe ? JSON.stringify(recipeData()).length + 40 : 0);
const groundOf = () => (doc.out.transparent ? null : 'paper');
/* The fonts for an HTML page of the art: the same fixed-weight fonts PDF export embeds, as @font-face rules. Only
   the faces the letters use go in (outs: the laid-out art of each layer), each the one the screen shows for its
   weight, so the page stays small. */
async function htmlFontFaces(outs) {
  const data = await pdfFontsReady(); if (!data) return '';
  const FAM = { inter: 'Inter', oswald: 'Oswald', 'playfair-display': 'Playfair Display', 'jetbrains-mono': 'JetBrains Mono', 'special-elite': 'Special Elite' };
  const used = new Set();
  outs.forEach((o) => o && o.layers.forEach((L) => L.items.forEach((it) => {
    const stem = it.t === 'text' && PDF_FAMILY[it.font || 'sans'], w = stem && pdfWeightOf(pdfWeights(data, stem), it.weight);
    if (w) used.add(stem + '-latin-' + w);
  })));
  return [...used].map((k) => { const m = k.match(/^(.*)-latin-(\d+)$/); return m && FAM[m[1]] && data[k] ? "@font-face{font-family:'" + FAM[m[1]] + "';font-weight:" + m[2] + ';src:url(data:font/woff;base64,' + data[k] + ") format('woff')}" : ''; }).join('\n');
}
/* The text twin reads the letters the file is made from: the text art laid out again at full size, as an export
   does. The screen's letters come from a smaller copy of the photo, so a letter near the faintest that shows can be
   in one and not in the other. The words in order fill the cells that have ink, so that one cell would move every
   word after it. The full-size letters are worked out after the Export window shows, in short slices, as the file
   size is; until then the preview shows the letters on screen. when: as for fileEstimate. */
let twinRun = null, twinDone = null;
const twinKey = () => exportTextIds().map((id) => { const L = layerOf(id), r = textRT.get(id); return id + (L.visible ? '' : '-') + (maskOn(id) ? 'm' : '') + ':' + estId(r && r.out); }).join(',');
function twinFull(when) {
  const key = twinKey();
  if (twinDone && twinDone.key === key) return twinDone.res;
  if (!when) return null;
  if (twinRun && twinRun.key === key) { twinRun.whens.push(when); return null; }
  if (twinRun) twinRun.stop = true;
  const run = twinRun = { key, whens: [when], stop: false };
  const alive = () => run.whens.some((w) => w.alive());
  const end = () => { run.stop = true; if (twinRun === run) twinRun = null; };
  const tell = () => run.whens.forEach((w) => { if (w.alive()) w.then(); });
  let gen = null;
  const step = () => {
    if (run.stop) return;
    if (!alive()) { end(); return; }
    // after the other work: the letters on screen are drawn again first
    if (Object.keys(jobs).length) { setTimeout(step, 150); return; }
    if (!gen) {
      if (twinKey() !== key) { end(); tell(); return; }
      gen = exportTextGen(null);
    }
    const t0 = performance.now();
    let r;
    try { do r = gen.next(); while (!r.done && performance.now() - t0 < 10); } catch (e) { end(); tell(); return; }
    if (!r.done) { setTimeout(step, 0); return; }
    end();
    if (twinKey() === key) twinDone = { key, res: r.value };
    tell();
  };
  setTimeout(step, 60);
  return null;
}
/* the full-size letters, once they are worked out (for Copy the text, when it is clicked before they are) */
const twinFullSoon = () => new Promise((res) => { if (twinFull()) res(); else twinFull({ alive: () => true, then: res }); });
/* the text twin of the art: every text art layer an export draws, laid together as in the file. From the full-size
   letters once they are ready (when starts that), or else from the letters on screen. */
function twinPreview(o, when) {
  const full = twinFull(when);
  if (full) { try { return C.gridLines(twinGrid(full, o)).join('\n'); } catch (e) { /* the screen's letters below */ } }
  // each layer keeps its id, so its mask applies here as it does in the file
  const groups = exportTextIds().slice().reverse().map((id) => { const r = textRT.get(id); return r && r.out ? { id, out: r.out } : null; }).filter(Boolean);
  if (!groups.length) return '';
  try { return C.gridLines(twinGrid({ groups }, o)).join('\n'); } catch (e) { return ''; }
}
/* A PDF is read on white pages and printed on paper, so with a transparent background it still gets the paper
   color by default: the letters were colored for that paper, and on white they would look wrong. */
const PDF_CLEAR_OPT = Object.assign(T('clear', 'Leave the background clear (PDF viewers then show the art on white)'), { show: () => doc.out.transparent });
const pdfClear = (o) => doc.out.transparent && !!(o && o.clear);
/* PDF for print is vector by default; this keeps the old picture of the screen, effects and all */
const PDF_PICTURE_OPT = T('picture', 'As a picture at the chosen dpi (exactly as on screen; pixels show when you zoom in far)');
/* one entry per kind of layer; the option keys layer_photo, layer_lines and layer_text stand for the kind */
const LAYER_IDS = Object.entries(LAYER_KINDS).map(([k, K]) => [k, K.name]);
const layerList = (o) => LAYER_IDS.map(([id]) => id).filter((id) => o['layer_' + id]);
const EXPORTERS = [];
function registerExporter(x) {
  const i = EXPORTERS.findIndex((e) => e.id === x.id);
  if (i >= 0) EXPORTERS[i] = x; else EXPORTERS.push(x);
  return x;
}
/* The Vector layer exports have nothing to draw: why, in words, or '' when there is something */
/* the vector layers the Vector layer exports draw: the main one, and the others that are shown */
const vecExportIds = () => doc.order.filter((id) => kindOf(id) === 'lines' && inOnly(['lines'], id));
const allVecPaths = () => vecExportIds().flatMap(vecPaths);
const allVecObjs = () => { const ids = vecExportIds(); return doc.objects.filter((o) => ids.includes(o.layer) && !o.hidden); };
function vectorEmpty() {
  if (pathUnits(allVecPaths()).length || allVecObjs().length) return '';
  return allVecPaths().length ? 'Your lines only guide text: they have no stroke or fill to draw. Select a line and turn on Draw this line as a stroke in the Vector panel.'
    : 'The Vector layer is empty. Draw or trace lines, or add shapes, first.';
}
const GROUPS = ['Picture', 'Text art', 'Text twins', 'Code', 'Project'];
/* The Export window lists these first, under Most used, and not again in their own group */
const MOST_USED = ['png-art', 'png-print', 'pdf-print', 'svg-art'];
/* before any text art, the picture of the visible layers is the one format that works, so it leads the list */
const mostUsed = () => anyTextApplied() ? MOST_USED : ['png-view'].concat(MOST_USED);
[
  { id: 'png-view', group: 'Picture', title: 'PNG of the visible layers', hint: 'What you see: photo, vector and text art together', always: true, layers: true, opts: [RECIPE_OPT],
    sub: () => 'Every shown layer in its order, at the size of the artboard',
    info: (o, when) => { const g = artGeom(1), only = shownOnly(layerList(o)); return g.TW + ' × ' + g.TH + ' px' + (only.length ? estText({ type: 'image/png', view: only, ground: groundOf() }, { w: g.TW, h: g.TH }, when, recipeBytes(o)) : ''); },
    run: (o) => flatPNG(o && o.layers ? o.layers : null, '-view', { recipe: o && o.recipe }) },
  { id: 'jpg-view', group: 'Picture', title: 'JPG of the visible layers', hint: 'The same, as a smaller file. No transparency', always: true, layers: true, opts: [SEL('quality', 'Quality', [[0.92, 'High'], [0.85, 'Good, smaller file'], [0.75, 'Small file']])],
    sub: () => 'A smaller file for sharing. JPG has no transparency: the background gets the ' + (doc.out.mock === 'shirt' ? 'T-shirt' : 'paper') + ' color',
    info: (o, when) => { const g = artGeom(1), only = shownOnly(layerList(o)); return g.TW + ' × ' + g.TH + ' px' + (only.length ? estText({ type: 'image/jpeg', q: +o.quality || 0.92, view: only, ground: 'paper' }, { w: g.TW, h: g.TH }, when) : '') + ', background ' + doc.out.paper; },
    run: (o) => flatPNG(o && o.layers ? o.layers : null, '-view', { jpg: (o && +o.quality) || 0.92, ground: 'paper' }) },
  { id: 'svg-view', group: 'Picture', title: 'SVG of the visible layers', hint: 'Every layer, with the letters still editable', always: true, layers: true, opts: [RECIPE_OPT],
    sub: () => 'Photo as a picture, vector shapes and live text art letters',
    info: () => { const g = artGeom(1); return g.TW + ' × ' + g.TH + ' px, letters stay editable'; },
    run: (o) => fullSVG(o && o.layers, o && o.recipe) },
  { id: 'png-photo-vector', group: 'Picture', title: 'PNG of the photo and vector', hint: 'The photo with your shapes and lines, no text art', always: true, sub: () => 'The photo layer with shapes and lines, no text art',
    info: () => { const g = artGeom(1); return g.TW + ' × ' + g.TH + ' px'; }, run: () => flatPNG(['photo', 'lines'], '-photo-vector') },
  { id: 'svg-vector', group: 'Picture', title: 'SVG of the vector layer', hint: 'Your lines and shapes, to edit in design apps', always: true, sub: () => 'Lines drawn as strokes, shapes, text and images',
    info: () => { const vp = allVecPaths(), n = pathUnits(vp).length + allVecObjs().length, guides = vp.length && !pathUnits(vp).length;
      // nothing to draw: the window says why below, in the same words as PNG of the vector layer
      return n ? n + (n === 1 ? ' shape or line' : ' shapes and lines') + ' to draw' + (guides ? '. Lines without a stroke only guide text, so they stay out' : '') : ''; },
    // an empty layer would give an empty file, so the window dims Export and says why
    empty: vectorEmpty,
    run: () => (vectorEmpty() ? toast(vectorEmpty()) : saveFile(baseName() + '-vector.svg', vectorSVG())) },
  { id: 'png-vector', group: 'Picture', title: 'PNG of the vector layer', hint: 'Only your lines and shapes, on a clear background', always: true, sub: () => 'Transparent background',
    info: () => { const g = artGeom(1); return g.TW + ' × ' + g.TH + ' px, transparent'; }, empty: vectorEmpty,
    run: () => (vectorEmpty() ? toast(vectorEmpty()) : flatPNG(['lines'], '-vector', { ground: null, ignoreOpacity: true })) },
  { id: 'png-photo', group: 'Picture', title: 'PNG of the edited photo', hint: 'The photo alone, with your edits and crop', always: true, sub: () => 'Adjustments, effects, crop and photo objects, transparent where removed',
    info: () => { const cr = cropRect(); return Math.round(cr.w * iw) + ' × ' + Math.round(cr.h * ih) + ' px'; }, run: () => photoCutout() },

  { id: 'png-print', group: 'Text art', title: 'PNG for print', hint: 'The text art at the pixel size your print needs', opts: [RECIPE_OPT],
    sub: () => 'The text art at the print size chosen under Print in the Output panel' + (doc.out.transparent ? ', transparent' : ''),
    info: (o, when) => {
      const g = printGeom(), g1 = artGeom(1), s = printScaleFor({ W: g1.TW, H: g1.TH });
      return g.needPx.toLocaleString() + ' × ' + g.needH.toLocaleString() + ' px, ' + g.name + ' at ' + g.realDpi + ' dpi' + estText({ type: 'image/png', ground: groundOf() }, { w: Math.round(g1.TW * s), h: Math.round(g1.TH * s) }, when, recipeBytes(o));
    },
    run: (o) => runExport(printScaleFor, async (r) => saveFile(baseName() + '-' + printTag() + '.png', await withRecipePNG(await pngWithDpi(await toBlob(r.canvas, 'image/png'), printGeom().realDpi), o))) },
  { id: 'png-art', group: 'Text art', title: 'PNG, any size', hint: 'The text art alone, at the size you choose. Best for sharing and the web', opts: SIZE_OPTS.concat([RECIPE_OPT]), bg: true,
    sub: () => 'The text art alone, at the size you choose below. It keeps a transparent background. For a print size in dpi, use PNG for print',
    info: (o, when) => sizeInfo(o, { type: 'image/png' }, when),
    run: (o) => runExport(() => exportSize(o).scale, async (r) => saveFile(baseName() + '.png', await withRecipePNG(await toBlob(r.canvas, 'image/png'), o))) },
  { id: 'webp-art', group: 'Text art', title: 'WebP', hint: 'Smaller than PNG and keeps transparency. Good for the web', opts: SIZE_OPTS.concat([SEL('quality', 'Quality', [[0.95, 'High'], [0.85, 'Good, smaller file'], [0.75, 'Small file']])]), bg: true,
    sub: () => 'The text art alone, as a WebP picture: much smaller than PNG, with transparency kept. Websites and most apps open it',
    info: (o, when) => sizeInfo(o, { type: 'image/webp', q: +o.quality || 0.95 }, when),
    run: (o) => runExport(() => exportSize(o).scale, async (r) => { const b = await toBlob(r.canvas, 'image/webp', +o.quality || 0.95); if (!b || b.type !== 'image/webp') throw new Error('This browser cannot write WebP.'); return saveFile(baseName() + '.webp', b); }) },
  { id: 'tiff-art', group: 'Text art', title: 'TIFF', hint: 'For print shops and photo editors, with transparency', opts: SIZE_OPTS, bg: true,
    sub: () => 'The text art alone, as a TIFF with transparency and the dpi from the Print section (' + doc.out.dpi + ' dpi) inside, packed without loss',
    info: (o, when) => sizeInfo(o, { type: 'tiff' }, when),
    run: (o) => runExport(() => exportSize(o).scale, async (r) => saveFile(baseName() + '.tif', await tiffBlob(r.canvas, doc.out.dpi))) },
  { id: 'html-art', group: 'Text art', title: 'HTML page, as on screen', hint: 'The art in a web page, with letters you can select and copy', bg: true,
    sub: () => 'The text art as it looks, in a web page that works offline: live letters in the app\'s fonts that you can select, copy and search. It scales to any window',
    info: () => (out ? out.layers.reduce((n, L) => n + L.items.length, 0).toLocaleString() + ' letters and words' : 'Live letters'),
    run: () => runExport(null, async (r) => {
      // every text art layer that is shown, in its order, as on screen
      const svg = textArtSVG(r, '').replace(/<svg\b([^>]*)>/, (m, a) => '<svg' + a.replace(/\swidth="[^"]*"/, ' width="100%"').replace(/\sheight="[^"]*"/, '') + '>');
      const paper = doc.out.transparent ? 'transparent' : doc.out.paper;
      const page = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + (doc.fileName || 'Text art').replace(/[<&]/g, '') + ' · SungFluence</title>\n<style>\n' + await htmlFontFaces(r.groups && r.groups.length ? r.groups.map((q) => q.out) : [r.out]) +
        '\nhtml,body{margin:0;min-height:100%;background:' + (doc.out.transparent ? '#ffffff' : paper) + '}body{display:flex;align-items:center;justify-content:center;min-height:100vh;padding:2vmin;box-sizing:border-box}svg{display:block;max-width:100%;max-height:96vh;height:auto}\n</style>\n</head>\n<body>\n' + svg + '\n</body>\n</html>\n';
      return saveFile(baseName() + '.html', page);
    }) },
  { id: 'svg-art', group: 'Text art', title: 'SVG with live text', hint: 'Letters stay editable in design apps', opts: [RECIPE_OPT], sub: () => 'Editable letters for Illustrator, Inkscape or Figma',
    info: () => { const outs = textIds().filter((id) => textShown(id)).map((id) => rtOf(id) && rtOf(id).out).filter(Boolean); return outs.length ? outs.reduce((n, o2) => n + o2.layers.reduce((m, L) => m + L.items.length, 0), 0).toLocaleString() + ' letters and shapes' : 'Editable letters'; },
    run: (o) => runExport(null, async (r) => { const s = textArtSVG(r, FONT_IMPORT); return saveFile(baseName() + '.svg', o && o.recipe ? svgWithRecipe(s, recipeData()) : s); }) },
  { id: 'pdf-print', group: 'Text art', title: 'PDF for print', hint: 'A page ready to print, at your print size', opts: [PDF_PICTURE_OPT, PDF_CLEAR_OPT],
    sub: (o) => (o && o.picture) ? printGeom().name + ' page, the artwork as a picture at ' + printGeom().realDpi + ' dpi, exactly as on screen. It shows pixels when you zoom in far.' : printGeom().name + ' page with every shown layer in its order, and live letters in the app\'s own fonts: sharp at any zoom, and the text can be selected. Letters filled with the photo, and Urdu or Arabic, go in as a picture at ' + printGeom().realDpi + ' dpi.', info: () => { const g = printGeom(); return g.name + ' ' + (g.land ? 'landscape' : 'portrait') + ', ' + g.realDpi + ' dpi' + (g.rot ? ', art turned ' + g.rot + '°' : ''); },
    run: (o) => (!o || !o.picture) ? runExport(null, (r) => cmykPDF(Object.assign({}, r.out, { transparent: pdfClear(o) }), r.fill, { rgb: true, groups: r.groups }), null, pdfFillScale) : runExport(printScaleFor, async (r) => {
      const jsPDF = await jsPDFReady(); const g = printGeom(), clear = pdfClear(o);
      // every layer that is shown, in its order, as on screen
      r = Object.assign({}, r, { canvas: await exportJobDone(layersPictureGen(r)) });
      // a transparent background that goes into the PDF with its paper: the paper goes under the art first
      if (!clear && doc.out.transparent) { const pc0 = mk(r.canvas.width, r.canvas.height), x0 = pc0.getContext('2d'); x0.fillStyle = r.out.paper; x0.fillRect(0, 0, pc0.width, pc0.height); x0.drawImage(r.canvas, 0, 0); r = Object.assign({}, r, { canvas: pc0 }); }
      const pdf = new jsPDF({ orientation: g.land ? 'landscape' : 'portrait', unit: 'mm', format: [g.pw, g.ph].sort((a, b) => a - b), compress: true });
      if (g.rot) {
        // turned art: draw the whole page as one picture, at the chosen dpi or as close as fits
        const ppm = Math.min(doc.out.dpi / 25.4, 12000 / Math.max(g.pw, g.ph));
        const pc = mk(Math.round(g.pw * ppm), Math.round(g.ph * ppm)), x = pc.getContext('2d');
        if (!clear) { x.fillStyle = r.out.paper; x.fillRect(0, 0, pc.width, pc.height); }
        x.translate(pc.width / 2, pc.height / 2); x.rotate(g.rot * Math.PI / 180);
        x.imageSmoothingQuality = 'high';
        x.drawImage(r.canvas, -g.aw * ppm / 2, -g.ah * ppm / 2, g.aw * ppm, g.ah * ppm);
        await pdfAddCanvas(pdf, pc, !clear, 0, 0, g.pw, g.ph);
      } else if (!clear) { pdf.setFillColor(r.out.paper); pdf.rect(0, 0, g.pw, g.ph, 'F'); await pdfAddCanvas(pdf, r.canvas, true, g.x, g.y, g.aw, g.ah); }
      else await pdfAddCanvas(pdf, r.canvas, false, g.x, g.y, g.aw, g.ah);
      await saveFile(baseName() + '-' + printTag() + '.pdf', pdf.output('blob'));
    }, { noPaper: true }) },
  { id: 'pdf-cmyk', group: 'Text art', title: 'CMYK PDF, vector', hint: 'Live letters in print inks, for print shops', opts: [PDF_CLEAR_OPT], sub: () => 'Live letters with CMYK ink values, ' + printGeom().name, info: () => printGeom().name + ' page, live letters' + (printGeom().rot ? ', art turned ' + printGeom().rot + '°' : ''), run: (o) => runExport(null, (r) => cmykPDF(Object.assign({}, r.out, { transparent: pdfClear(o) }), r.fill, { groups: r.groups }), null, pdfFillScale) },
  { id: 'eps', group: 'Text art', title: 'EPS', hint: 'For print shops and older design apps', opts: [S('colors', 'Colors', [['cmyk', 'CMYK inks'], ['rgb', 'RGB']]), T('preview', 'Add a preview picture, for Word and older Windows apps')],
    sub: () => 'Every shown layer in its order, at the print size: ' + (epsHasFonts() ? 'letters as outlines in the app\'s own fonts' : 'letters as pictures, as this copy of the app has no fonts for outlines') + ', vector layers as paths, the photo and Picture layers as pictures at ' + printGeom().realDpi + ' dpi. EPS has no transparency: see-through parts are mixed with the ' + (doc.out.transparent ? 'white page' : 'paper color') + ' and blend modes are left out.' + (doc.out.transparent ? ' The background is transparent, so the file has no paper.' : ''),
    info: (o) => { const g = printGeom(); return Math.round(g.aw) + ' × ' + Math.round(g.ah) + ' mm, ' + (o && o.colors === 'rgb' ? 'RGB' : 'CMYK') + ', letters as ' + (epsHasFonts() ? 'outlines' : 'pictures') + (g.rot ? ', art kept straight' : ''); },
    run: (o) => runExport(o && o.preview ? epsPreviewScale : null, (r) => epsExport(r, o), o && o.preview ? { noPaper: true } : null, pdfFillScale) },
  { id: 'cmyk-plates', group: 'Text art', title: 'CMYK plates', hint: 'Four ink separations, for screen print', sub: () => 'Four PNG separations in one .zip, for screen print', info: () => 'Four PNG files in a .zip',
    run: () => runExport((o) => Math.min(printScaleFor(o), 4000 / Math.max(o.W, o.H)), (r) => separations(r.canvas)) },

  { id: 'txt-plain', group: 'Text twins', title: 'Plain text', hint: 'Characters to paste anywhere', preview: true, sub: () => 'Any style as characters you can paste anywhere', opts: TEXT_OPTS,
    info: (o) => (+o.cols) + ' × ' + rowsFor(o) + ' characters',
    run: (o) => runExport(null, (r) => saveFile(baseName() + '-' + (o.chars === 'braille' ? 'braille' : 'text') + '.txt', twinLines(r, o).join('\n') + '\n')) },
  { id: 'txt-md', group: 'Text twins', title: 'Markdown', hint: 'In a code block, for README files and chats', preview: true, sub: () => 'Text art inside a code block, for README files and chats', opts: TEXT_OPTS,
    info: (o) => (+o.cols) + ' × ' + rowsFor(o) + ' characters in a code block',
    run: (o) => runExport(null, (r) => saveFile(baseName() + '.md', '```text\n' + twinLines(r, o).join('\n').replace(/```/g, '`\u200b``') + '\n```\n')) },
  { id: 'txt-html', group: 'Text twins', title: 'HTML, plain text', hint: 'The characters in a tidy web page', preview: true, sub: () => 'The art as characters in a web page, sized to the window, in their colors or plain. For the art as it looks, use HTML page, as on screen', opts: TEXT_OPTS.concat([T('color', 'Keep the colors')]),
    info: (o) => (+o.cols) + ' × ' + rowsFor(o) + ' characters' + (o.color ? ', in color' : ''),
    run: (o) => runExport(null, (r) => saveFile(baseName() + '.html', C.gridHTML(twinGrid(r, o), o.color, doc.fileName))) },
  { id: 'txt-ansi', group: 'Text twins', title: 'Terminal colors', hint: 'Colored text for a terminal', sub: () => 'Any style as colored text for a terminal (cat the file)', opts: TEXT_OPTS.concat([S('depth', 'Colors', [[16, '16'], [256, '256'], ['full', 'Full color']])]),
    info: (o) => (+o.cols) + ' × ' + rowsFor(o) + ' characters, ' + (o.depth === 'full' ? 'full color' : o.depth + ' colors'),
    run: (o) => runExport(null, (r) => saveFile(baseName() + '-ansi' + (o.depth === 'full' ? '-full' : o.depth) + '.txt', C.gridANSI(twinGrid(r, o), o.depth) + '\n')) },
  { id: 'txt-svg', group: 'Text twins', title: 'SVG for README files', hint: 'Text rows that GitHub shows as a picture', sub: () => 'Text rows in a small SVG that GitHub and GitLab show as a picture', opts: TEXT_OPTS.concat([T('color', 'Keep the colors')]),
    info: (o) => (+o.cols) + ' × ' + rowsFor(o) + ' characters, no fonts or scripts',
    run: (o) => runExport(null, (r) => saveFile(baseName() + '-readme.svg', C.gridSVG(twinGrid(r, o), o.color))) },
  { id: 'txt-grid', group: 'Text twins', title: 'Grid text, exact', hint: 'ASCII or Braille, character for character', sub: () => 'The exact characters of an ASCII or Braille layer', when: () => exportStyles().some((L) => L.mode === 'grid' || L.mode === 'unicode'),
    info: () => 'The characters exactly as placed',
    // the grids of every text art layer, top first, one after another
    run: () => runExport(null, (r) => saveFile(baseName() + '-grid.txt', topFirst(r).flatMap((q) => q.out.layers.filter((L) => L.text).map((L) => L.text)).join('\n\n'))) },
  { id: 'txt-ansi-grid', group: 'Text twins', title: 'Color terminal text, exact', hint: 'ASCII with 16 colors, letter for letter', sub: () => 'ASCII layer with 16-color codes, letter for letter', when: () => exportStyles().some((L) => L.mode === 'grid'),
    info: () => '16 colors, letter for letter', run: () => runExport(null, (r) => { const t = topFirst(r).map((q) => C.toANSI(q.out)).filter(Boolean).join('\n\n'); if (t) return saveFile(baseName() + '-ansi.txt', t); }) },

  { id: 'code', group: 'Code', title: 'Code', hint: 'A string or a comment in your language', sub: () => 'The art as a string or a comment block in a programming language',
    opts: [SEL('lang', 'Language', LANGS), S('form', 'As', [['string', 'A string'], ['comment', 'A comment block']]), { key: 'name', label: 'Name of the string', type: 'text', show: (o) => o.form === 'string' }].concat(TEXT_OPTS),
    info: (o) => (+o.cols) + ' × ' + rowsFor(o) + ' characters, ' + (LANGS.find((l) => l[0] === o.lang) || ['', ''])[1],
    run: (o) => runExport(null, (r) => saveFile(baseName() + (o.form === 'comment' ? '-comment' : '') + '.' + LANG_EXT[o.lang], codeFor(twinLines(r, o), o.lang, o.form, o.name))) },
  { id: 'help-header', group: 'Code', title: '--help header', hint: 'A shell script that starts with the art', sub: () => 'A shell script whose --help starts with the art', opts: [{ key: 'prog', label: 'Name of the tool', type: 'text' }].concat(TEXT_OPTS),
    info: (o) => (+o.cols) + ' × ' + rowsFor(o) + ' characters, then the usage text',
    run: (o) => runExport(null, (r) => saveFile((o.prog || 'mytool').replace(/[^A-Za-z0-9._-]/g, '') + '-help.sh', helpHeader(twinLines(r, o), o.prog))) },
  { id: 'motd', group: 'Code', title: 'Login message', hint: 'A motd file for a server', sub: () => 'A motd file that a server shows when someone signs in', opts: TEXT_OPTS.concat([Object.assign(S('depth', 'Colors', [['none', 'None'], [16, '16'], [256, '256']]), { def: 'none' })]),
    info: (o) => (+o.cols) + ' × ' + rowsFor(o) + ' characters' + (o.depth === 'none' ? '' : ', with color codes') + '. The file is named motd: on Linux, copy it to /etc/motd',
    // a file with no extension, sent as plain bytes so the browser does not add .txt
    run: (o) => runExport(null, (r) => saveFile('motd', new Blob([(o.depth === 'none' || !o.depth ? twinLines(r, o).join('\n') : C.gridANSI(twinGrid(r, o), o.depth)) + '\n'], { type: 'application/octet-stream' }))) },

  { id: 'project', group: 'Project', title: 'Save project', hint: 'Everything, to open and edit again', always: true, layers: true, sub: () => 'One ' + PROJECT_EXT + ' file with the photo, removed areas, lines, objects, layers and settings (' + MOD + ' S)',
    info: (o) => { const L = layerList(o); return L.length ? 'Keeps ' + L.map((id) => LAYER_IDS.find((x) => x[0] === id)[1].toLowerCase()).join(', ') : 'Choose at least one layer'; },
    run: (o) => saveProjectFile(o && o.layers ? { photo: o.layers.includes('photo'), lines: o.layers.includes('lines'), text: o.layers.includes('text') } : null) },
  { id: 'open', group: 'Project', title: 'Open project', hint: 'Pick a saved project', always: true, noWindow: true, sub: () => 'Pick a ' + PROJECT_EXT + ' or .json file saved from SungFluence', run: () => $('fileInput').click() }
].forEach(registerExporter);

async function withRecipePNG(blob, o) { return o && o.recipe ? pngWithRecipe(blob, recipeData()) : blob; }

/* The Export menu and the command palette still read EXPORTS: headings, then formats. */
const EXPORTS = [];
function refreshExportsList() {
  EXPORTS.length = 0;
  GROUPS.forEach((g) => {
    const list = EXPORTERS.filter((x) => x.group === g);
    if (!list.length) return;
    EXPORTS.push({ head: g });
    list.forEach((x) => EXPORTS.push(x));
  });
  EXPORTERS.filter((x) => !GROUPS.includes(x.group)).forEach((x) => EXPORTS.push(x));
}
refreshExportsList();

/* ---------------- the Export window ---------------- */
const EXPORT_KEY = 'sungfluence-export';
let expState = null;
function exportState() {
  if (expState) return expState;
  // picked: the person chose a format. Until then the window opens on the default, which follows the text art
  expState = { id: null, picked: false, opts: {} };
  try {
    const s = JSON.parse(localStorage.getItem(EXPORT_KEY) || 'null');
    if (s && s.opts) expState.opts = s.opts;
    if (s && s.picked && s.id) { expState.id = s.id; expState.picked = true; }
  } catch (e) { /* storage blocked */ }
  return expState;
}
function saveExportState() { try { localStorage.setItem(EXPORT_KEY, JSON.stringify(expState)); } catch (e) { /* storage blocked */ } }
function exporterOpts(x) {
  const st = exportState();
  const o = st.opts[x.id] || (st.opts[x.id] = {});
  (x.opts || []).forEach((c) => { if (o[c.key] === undefined) o[c.key] = c.def !== undefined ? c.def : c.key in TEXT_DEF ? TEXT_DEF[c.key] : (c.key === 'recipe' ? false : c.type === 'toggle' ? false : c.options ? c.options[0][0] : ''); });
  if (x.layers) LAYER_IDS.forEach(([id]) => { if (o['layer_' + id] === undefined || !o.layersTouched) o['layer_' + id] = x.id === 'project' ? true : kindShown(id); });
  return o;
}
const exporterReady = (x) => !!origImg && (x.always || anyTextApplied()) && (!x.when || x.when()) && !(x.empty && x.empty());
/* Background choices inside the Export window: transparent, the paper swatches and the suggested color.
   They change the document's background, as in the Background section, so the letter colors follow. */
// the Color code fold, opened or closed by hand: it stays so until the background changes or the window closes
let expCodeHand = null;
function exportBgRow(redraw) {
  const o = doc.out, box = el('div', 'exp-bg'); box.appendChild(el('span', 'lab', 'Background'));
  const row = el('div', 'swatches'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Background of the file');
  const pick = (hex) => { o.transparent = !hex; if (hex) o.paper = hex; expCodeHand = null; inkForPaper(); compose(); queueHistory(); scheduleAllText(0); buildPanel(); redraw(); };
  const tb = el('button', 'sw sw-clear'); tb.type = 'button'; tb.title = 'Transparent'; tb.setAttribute('aria-label', 'Transparent background'); tb.setAttribute('aria-pressed', String(!!o.transparent)); tb.onclick = () => pick(null);
  row.appendChild(tb);
  PAPERS.forEach(([h, n]) => { const b = el('button', 'sw'); b.type = 'button'; b.style.background = h; b.title = n; b.setAttribute('aria-label', n + ' paper'); b.setAttribute('aria-pressed', String(!o.transparent && o.paper.toLowerCase() === h)); b.onclick = () => pick(h); row.appendChild(b); });
  const sg = suggestedPaper();
  if (sg) { const b = el('button', 'sw sw-suggest'); b.type = 'button'; b.style.background = sg.hex; b.title = 'Suggested: ' + sg.why; b.setAttribute('aria-label', 'Suggested paper, ' + sg.why); b.setAttribute('aria-pressed', String(!o.transparent && o.paper.toLowerCase() === sg.hex)); b.onclick = () => pick(sg.hex); row.appendChild(b); }
  // the color code is for an exact color: folded, and open when the paper is a color of its own. Transparent has
  // no color, so its box is empty, ready for a code.
  const own = !o.transparent && !PAPERS.some(([h]) => o.paper.toLowerCase() === h) && !(sg && o.paper.toLowerCase() === sg.hex);
  const cd = el('details', 'more exp-code'); cd.open = expCodeHand ?? own;
  const cs = el('summary'); cs.innerHTML = CHEV; cs.appendChild(document.createTextNode('Color code'));
  // a click on the fold's name opens or closes it by hand (the click comes before the fold changes)
  cs.onclick = () => { expCodeHand = !cd.open; };
  const ci = el('div', 'inner'); ci.appendChild(colorCodeRow(o.transparent ? '' : o.paper, (h) => pick(h)));
  cd.append(cs, ci);
  box.append(row, cd);
  box.appendChild(el('span', 'note', o.transparent ? 'Transparent: PNG, WebP, TIFF and SVG keep it clear. The letters are colored for ' + paperClass() + ' paper (Printed on, in the Background section).' : 'The file gets this background, and the letter colors fit it.'));
  return box;
}
function runExporter(x, o) {
  if (!origImg) return;
  if (!x.always && !anyTextApplied()) { toast('Apply text art first, or export the photo itself.'); return; }
  const opts = Object.assign({}, o || {});
  if (x.layers && o) {
    opts.layers = layerList(o); if (!opts.layers.length) { toast('Choose at least one layer.'); return; }
    // the project keeps whole kinds; the picture exports take the layers of each kind that are shown
    if (x.id !== 'project') opts.layers = shownOnly(opts.layers);
  }
  x.run(opts);
}
function openExport(id) {
  if (!origImg) return;
  closeMenu();
  const st = exportState();
  expCodeHand = null; estDone.clear();
  if (id) { st.id = id; st.picked = true; }
  else if (!st.picked) st.id = anyTextApplied() ? 'png-art' : 'png-view';
  if (!EXPORTERS.some((x) => x.id === st.id && !x.noWindow)) st.id = 'png-view';
  openDialog('Export', (body, d) => {
    d.classList.add('export-dlg');
    const wrapEl = el('div', 'exp'), list = el('div', 'exp-list'), pane = el('div', 'exp-pane');
    list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Formats');
    wrapEl.append(list, pane); body.appendChild(wrapEl);
    const drawList = () => {
      const top = list.scrollTop;
      list.replaceChildren();
      const shown = (x) => !x.noWindow && (!x.when || x.when());
      const mu = mostUsed();
      const groups = [['Most used', mu.map((id) => EXPORTERS.find((x) => x.id === id)).filter((x) => x && shown(x))]];
      GROUPS.concat(EXPORTERS.map((x) => x.group).filter((g) => !GROUPS.includes(g))).filter((g, i, a) => a.indexOf(g) === i)
        .forEach((g) => groups.push([g, EXPORTERS.filter((x) => x.group === g && shown(x) && !mu.includes(x.id))]));
      // the most used formats first; the others wait behind More formats, which stays open once opened, or
      // while a format from them is chosen
      const rest = groups.slice(1).reduce((n, [, items]) => n + items.length, 0);
      const all = ui.expAll || !mu.includes(st.id);
      groups.forEach(([g, items], gi) => {
        if (!items.length) return;
        if (gi > 0 && !all) return;
        list.appendChild(el('div', 'exp-g', g));
        items.forEach((x) => {
          const b = el('button', 'exp-item'); b.type = 'button'; b.setAttribute('role', 'option');
          b.appendChild(el('span', 'exp-name', x.title));
          // a one-line hint, so the PNG choices can be told apart
          if (x.hint) b.appendChild(el('small', 'exp-hint', x.hint));
          b.setAttribute('aria-selected', String(x.id === st.id)); b.dataset.id = x.id;
          if (!exporterReady(x)) b.classList.add('off');
          b.onclick = () => { st.id = x.id; st.picked = true; saveExportState(); drawList(); drawPane(); };
          list.appendChild(b);
        });
        if (gi === 0 && rest) {
          const t = el('button', 'exp-toggle'); t.type = 'button'; t.id = 'expAll';
          t.setAttribute('aria-expanded', String(all));
          t.innerHTML = CHEV; t.appendChild(document.createTextNode(all ? 'Fewer formats' : 'More formats (' + rest + ')'));
          t.title = all ? 'Show only the most used formats' : 'Picture, text art, text and code formats, and the project file';
          t.hidden = all && !mu.includes(st.id);
          t.onclick = () => { ui.expAll = !all; drawList(); if (ui.expAll) list.scrollBy({ top: 120, behavior: 'smooth' }); };
          list.appendChild(t);
        }
      });
      // while more formats sit below: a fade and a button that scrolls to them
      const more = el('button', 'exp-more'); more.type = 'button'; more.tabIndex = -1; more.setAttribute('aria-hidden', 'true');
      more.innerHTML = '<span>More formats</span>' + CHEV;
      more.onclick = () => list.scrollBy({ top: list.clientHeight * 0.7, behavior: 'smooth' });
      list.appendChild(more);
      list.scrollTop = top;
      cue();
    };
    const cue = () => list.classList.toggle('more-below', list.scrollTop + list.clientHeight < list.scrollHeight - 30);
    list.addEventListener('scroll', cue, { passive: true });
    const drawPane = () => {
      const x = EXPORTERS.find((e) => e.id === st.id) || EXPORTERS[0];
      const o = exporterOpts(x);
      const fm = focusMark(pane);
      pane.replaceChildren();
      pane.appendChild(el('h3', 'exp-t', x.title));
      pane.appendChild(el('p', 'note', x.sub(o)));
      const info = el('p', 'exp-info'); info.setAttribute('aria-live', 'polite');
      // the size of a picture file is worked out after the window shows: the line fills in when it is ready
      const when = { alive: () => info.isConnected && !$('dlgScrim').hidden, then: () => refresh() };
      let refresh = () => { try { info.textContent = x.info ? x.info(o, when) : ''; } catch (e) { info.textContent = ''; } };
      const changed = (dl) => { saveExportState(); if (dl === 0) drawPane(); else refresh(); };
      if (x.layers) {
        const s = el('div', 'exp-layers'); s.appendChild(el('span', 'lab', 'Layers to include'));
        LAYER_IDS.forEach(([id, label]) => {
          const n = makeControl(o, T('layer_' + id, label, { idp: 'ex-' }), () => { o.layersTouched = true; changed(); });
          if (n) s.appendChild(n);
        });
        pane.appendChild(s);
      }
      (x.opts || []).forEach((c) => { const n = makeControl(o, Object.assign({}, c, { idp: 'ex-' + x.id + '-', rebuild: () => drawPane() }), changed); if (n) pane.appendChild(n); });
      // the background, for picture exports: the same swatches as the Background section
      if (x.bg) pane.appendChild(exportBgRow(drawPane));
      // text twins: what the file will hold, from the art on screen, with a button to copy it
      if (x.preview) {
        const txt = twinPreview(o, when);
        if (txt) {
          const pre = el('pre', 'exp-pre'); pre.textContent = txt.split('\n').slice(0, 60).join('\n'); pre.setAttribute('aria-label', 'Preview of the text');
          // the same text as the file: the full-size letters, waited for if they are not ready yet
          const cp = optBtn('Copy the text', async () => { try { await twinFullSoon(); await navigator.clipboard.writeText(twinPreview(o)); toast('Copied. Paste it anywhere.'); } catch (e) { toast('Copying is blocked here. Export the file instead.'); } });
          pane.append(pre, cp);
          const upd = refresh; refresh = () => { upd(); pre.textContent = twinPreview(o, when).split('\n').slice(0, 60).join('\n'); };
        }
      }
      pane.appendChild(info); refresh();
      const ready = exporterReady(x);
      if (!ready) pane.appendChild(el('p', 'note exp-why', (x.empty && x.empty()) || (anyTextApplied() || x.always ? 'This format needs a different style.' : 'Apply text art first to use this format.')));
      const row = el('div', 'row2 exp-go');
      const go = optBtn('Export', () => { closeDialog(); runExporter(x, o); }, true, !ready); go.id = 'expGo';
      row.append(optBtn('Cancel', closeDialog), go);
      pane.appendChild(row);
      focusBack(pane, fm);
    };
    drawList(); drawPane();
    setTimeout(() => { const b = list.querySelector('[aria-selected="true"]'); if (b) { b.scrollIntoView({ block: 'nearest' }); b.focus(); } cue(); }, 0);
  }, true);
}
