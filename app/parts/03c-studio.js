/* ===================== Part 3c: crop, compare, image transforms, artboards, settings ===================== */

/* ---------------- dialogs ---------------- */
function openDialog(title, build, wide) {
  const sc = $('dlgScrim'), d = $('dlg');
  d.replaceChildren(); d.className = 'dialog' + (wide ? ' wide' : '');
  const head = el('div', 'sheet-h'); const h2 = el('h2', null, title); h2.id = 'dlgTitle';
  const close = el('button', 'btn btn-quiet', 'Close'); close.type = 'button'; close.onclick = closeDialog;
  head.append(h2, close);
  const body = el('div', 'dlg-body');
  d.append(head, body);
  build(body, d);
  sc.hidden = false;
  const f = body.querySelector('button, input, select'); if (f) f.focus();
}
function closeDialog() { $('dlgScrim').hidden = true; }
$('dlgScrim').addEventListener('click', (e) => { if (e.target === $('dlgScrim')) closeDialog(); });
/* Sums in number boxes, as in design apps: "360/6" gives 60, "1600*2" 3200, "1200+40", "(3+1)*25", "50%" 0.5 of
   nothing, so % only works as "1600*50%". x and × multiply too. Returns NaN for anything else. */
function calcNumber(str) {
  const s = String(str == null ? '' : str).replace(/,/g, '.').replace(/[x×]/gi, '*').replace(/÷/g, '/').replace(/\s+/g, '');
  if (!s || /[^0-9.+\-*/()%]/.test(s)) return NaN;
  let i = 0;
  const num = () => { const m = /^\d*\.?\d+(?:e[+-]?\d+)?|^\d+\./.exec(s.slice(i)); if (!m) throw 0; i += m[0].length; let v = parseFloat(m[0]); if (s[i] === '%') { i++; v /= 100; } return v; };
  const atom = () => { if (s[i] === '-') { i++; return -atom(); } if (s[i] === '+') { i++; return atom(); } if (s[i] === '(') { i++; const v = sum(); if (s[i] !== ')') throw 0; i++; return v; } return num(); };
  const prod = () => { let v = atom(); while (s[i] === '*' || s[i] === '/') { const op = s[i++], r = atom(); v = op === '*' ? v * r : v / r; } return v; };
  const sum = () => { let v = prod(); while (s[i] === '+' || s[i] === '-') { const op = s[i++], r = prod(); v = op === '+' ? v + r : v - r; } return v; };
  try { const v = sum(); return i === s.length && isFinite(v) ? v : NaN; } catch (e) { return NaN; }
}
const plainNumber = (s) => /^\s*-?\d*\.?\d+\s*$/.test(String(s));
/* Arrow keys in a number box: one step up or down, ten with Shift */
function numberKeys(i, step, done) {
  i.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const v = calcNumber(i.value); if (!isFinite(v)) return;
    e.preventDefault();
    const st = (+step || 1) * (e.shiftKey ? 10 : 1);
    i.value = String(+(v + (e.key === 'ArrowUp' ? st : -st)).toFixed(4)); done();
  });
}
function numInput(label, val, onchange, opt) {
  opt = opt || {};
  const w = el('label', 'num'); w.append(el('span', null, label));
  // a text box, so a sum such as 360/6 can be typed; Enter or leaving the box works it out
  const i = el('input'); i.type = 'text'; i.inputMode = 'decimal'; i.spellcheck = false; i.value = val;
  i.title = 'A number, or a sum such as 360/6, 1600*2 or 1200+40';
  // while typing, only values inside the limits count, so clearing the box to type 800 never jumps to the minimum;
  // leaving the box (or Enter) brings an out-of-range value back inside. With opt.commit, the value counts only then.
  const inRange = (v) => (opt.min === undefined || v >= opt.min) && (opt.max === undefined || v <= opt.max);
  i.oninput = () => { if (!opt.commit && plainNumber(i.value) && inRange(+i.value)) onchange(+i.value); };
  i.onchange = () => {
    let v = calcNumber(i.value);
    if (!isFinite(v)) { i.classList.add('bad'); return; }
    i.classList.remove('bad');
    if (opt.min !== undefined) v = Math.max(opt.min, v);
    if (opt.max !== undefined) v = Math.min(opt.max, v);
    v = +v.toFixed(4);
    if (String(v) !== i.value) i.value = v;
    onchange(v);
  };
  numberKeys(i, opt.step === 'any' ? 1 : opt.step, () => i.onchange());
  w.appendChild(i);
  if (opt.unit) w.appendChild(el('small', null, opt.unit));
  return w;
}

/* Width and height with a link between them: linked, changing one changes the other in proportion, as in design
   apps. st holds w, h and link; digits is how many decimals a linked value keeps. */
const LINK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>';
function sizeBoxes(st, after, opt) {
  opt = opt || {};
  if (st.link === undefined) st.link = true;
  let ratio = st.w / Math.max(1e-6, st.h);
  const r = (v) => +v.toFixed(opt.digits || 0);
  const box = (n) => n.querySelector('input');
  const wB = numInput('Width', st.w, (v) => { st.w = v; if (st.link) { st.h = Math.max(opt.min || 1, r(v / ratio)); box(hB).value = st.h; } after(); }, { min: opt.min, unit: opt.unit, commit: opt.commit });
  const hB = numInput('Height', st.h, (v) => { st.h = v; if (st.link) { st.w = Math.max(opt.min || 1, r(v * ratio)); box(wB).value = st.w; } after(); }, { min: opt.min, unit: opt.unit, commit: opt.commit });
  const lk = el('button', 'link-btn'); lk.type = 'button'; lk.innerHTML = LINK_ICON;
  const sync = () => { lk.setAttribute('aria-pressed', String(!!st.link)); lk.title = st.link ? 'Linked: width and height change together. Click to unlink' : 'Click to link width and height, so they change together'; lk.setAttribute('aria-label', 'Link width and height'); };
  lk.onclick = () => { st.link = !st.link; ratio = st.w / Math.max(1e-6, st.h); sync(); };
  sync();
  // a new shape (a preset, a new unit) starts a new ratio
  const reset = () => { ratio = st.w / Math.max(1e-6, st.h); };
  return { nodes: [wB, lk, hB], reset };
}

/* ---------------- crop ---------------- */
const isFull = (r) => r.x < 0.0005 && r.y < 0.0005 && r.w > 0.9995 && r.h > 0.9995;
function cropRatioValue(name) {
  if (!name || name === 'free') return null;
  if (name === 'original') { const [pw, ph] = picSize(); return pw / ph; }
  if (name === 'custom') return Math.max(0.01, ui.cropCustom[0]) / Math.max(0.01, ui.cropCustom[1]);
  const [a, b] = name.split(':').map(Number); return a / b;
}
/* the largest box of a pixel ratio inside the photo, centered near (cx, cy). Ratios are in the picture's own pixels
   (picSize), so a shape picked for a picture with an exact size typed for it comes out exact. */
function ratioBox(ratio, cx, cy) {
  const [pw, ph] = picSize(), rn = ratio * ph / pw;
  let w = 1, h = 1;
  if (rn < 1) w = rn; else h = 1 / rn;
  return { x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - h / 2, 0, 1 - h), w, h };
}
function cropStart() {
  if (ui.cropDraft || !origImg) return;
  ui.cropDraft = Object.assign({}, doc.photo.crop || FULL());
  const rv = cropRatioValue(doc.photo.ratio);
  if (rv && !doc.photo.crop) ui.cropDraft = ratioBox(rv, 0.5, 0.5);
  rebuildPhotoSoon(true); buildOptbar();
  if (ui.tab === 'photo') buildPanel();
}
function cropCancel() {
  if (!ui.cropDraft) return;
  ui.cropDraft = null;
  rebuildPhotoSoon(true);
  if (ui.tab === 'photo') buildPanel();
}
function cropApply() {
  const d = ui.cropDraft; if (!d) return;
  ui.cropDraft = null;
  doc.photo.crop = isFull(d) ? null : { x: +d.x.toFixed(5), y: +d.y.toFixed(5), w: +d.w.toFixed(5), h: +d.h.toFixed(5) };
  if (ui.tool === 'crop') setTool('hand');
  photoChanged('crop');
  ui.zoom = 'fit'; layoutStage();
  if (ui.tab === 'photo') buildPanel();
  toast('Cropped', { label: 'Undo', fn: undo });
}
function cropReset() { if (ui.cropDraft) { ui.cropDraft = FULL(); doc.photo.ratio = 'free'; drawOverlay(); buildOptbar(); } else { doc.photo.crop = null; photoChanged('crop'); buildPanel(); } }
function setCropRatio(v) {
  doc.photo.ratio = v;
  const rv = cropRatioValue(v);
  if (!ui.cropDraft) { setTool('crop'); return; }
  if (rv) { const d = ui.cropDraft; ui.cropDraft = ratioBox(rv, d.x + d.w / 2, d.y + d.h / 2); }
  drawOverlay(); buildOptbar();
  if (ui.tab === 'photo') buildPanel();
}
function cropBoxArt(g) { const d = ui.cropDraft; const [x0, y0] = img2art(d.x * iw, d.y * ih, g), [x1, y1] = img2art((d.x + d.w) * iw, (d.y + d.h) * ih, g); return { x0, y0, x1, y1 }; }
function cropHandles(g) {
  const b = cropBoxArt(g), mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2;
  return [[-1, -1, b.x0, b.y0], [0, -1, mx, b.y0], [1, -1, b.x1, b.y0], [1, 0, b.x1, my], [1, 1, b.x1, b.y1], [0, 1, mx, b.y1], [-1, 1, b.x0, b.y1], [-1, 0, b.x0, my]].map(([hx, hy, ax, ay]) => ({ hx, hy, ax, ay }));
}
function cropHit(p) {
  const g = artGeom(), tol = 11 / p.k;
  const h = cropHandles(g).find((q) => Math.hypot(q.ax - p.ax, q.ay - p.ay) < tol);
  if (h) return h;
  const b = cropBoxArt(g);
  return p.ax > b.x0 && p.ax < b.x1 && p.ay > b.y0 && p.ay < b.y1 ? 'inside' : null;
}
function cropCursor(p) {
  const h = cropHit(p);
  if (h === 'inside') return 'move';
  if (h) return h.hx * h.hy > 0 ? 'nwse-resize' : h.hx * h.hy < 0 ? 'nesw-resize' : h.hx ? 'ew-resize' : 'ns-resize';
  return 'crosshair';
}
/* The Artboard tool uses the crop box, but the box may go past the picture: up to two picture widths on each side */
const cropLo = () => (ui.tool === 'artboard' ? -2 : 0), cropHi = () => (ui.tool === 'artboard' ? 3 : 1);
function cropDown(p, ix, iy) {
  const nx = clamp(ix / iw, cropLo(), cropHi()), ny = clamp(iy / ih, cropLo(), cropHi()), h = cropHit(p), orig = Object.assign({}, ui.cropDraft);
  if (h === 'inside') drag = { kind: 'cropMove', start: [nx, ny], orig };
  else if (h) drag = { kind: 'cropHandle', hx: h.hx, hy: h.hy, orig };
  else drag = { kind: 'cropNew', start: [nx, ny], orig };
}
function cropMove(ix, iy, e) {
  const lo = cropLo(), hi = cropHi(), d = drag, o = d.orig, nx = clamp(ix / iw, lo, hi), ny = clamp(iy / ih, lo, hi);
  if (d.kind === 'cropMove') { ui.cropDraft = { x: clamp(o.x + nx - d.start[0], lo, hi - o.w), y: clamp(o.y + ny - d.start[1], lo, hi - o.h), w: o.w, h: o.h }; drawOverlay(); if (ui.tool === 'artboard') boardBarInfo(); return; }
  const [pw, ph] = picSize(), ratio = (ui.tool === 'artboard' ? boardRatioValue() : cropRatioValue(doc.photo.ratio)) || (e.shiftKey ? (o.w * pw) / (o.h * ph) : null);
  const rn = ratio ? ratio * ph / pw : null, min = 0.01;
  let L = o.x, R = o.x + o.w, T = o.y, B = o.y + o.h, hx = d.hx, hy = d.hy;
  if (d.kind === 'cropNew') { hx = nx >= d.start[0] ? 1 : -1; hy = ny >= d.start[1] ? 1 : -1; L = R = d.start[0]; T = B = d.start[1]; }
  if (hx === -1) L = Math.min(nx, R - min); if (hx === 1) R = Math.max(nx, L + min);
  if (hy === -1) T = Math.min(ny, B - min); if (hy === 1) B = Math.max(ny, T + min);
  if (rn) {
    let w = R - L, h = B - T;
    if (hx && hy) { if (w / h > rn) w = h * rn; else h = w / rn; if (hx < 0) L = R - w; else R = L + w; if (hy < 0) T = B - h; else B = T + h; }
    else if (hx) { h = w / rn; const cy = (o.y + o.y + o.h) / 2; T = cy - h / 2; B = cy + h / 2; }
    else if (hy) { w = h * rn; const cx = (o.x + o.x + o.w) / 2; L = cx - w / 2; R = cx + w / 2; }
    if (L < lo - 1e-6 || T < lo - 1e-6 || R > hi + 1e-6 || B > hi + 1e-6) return;
  }
  ui.cropDraft = { x: clamp(L, lo, hi), y: clamp(T, lo, hi), w: clamp(R, lo, hi) - clamp(L, lo, hi), h: clamp(B, lo, hi) - clamp(T, lo, hi) };
  drawOverlay();
  if (ui.tool === 'artboard') boardBarInfo();
}
function cropOverlay(g, k) {
  if (ui.tool === 'artboard') return boardOverlay(g, k);
  const b = cropBoxArt(g), s = 9 / k, w = b.x1 - b.x0, h = b.y1 - b.y0, d = ui.cropDraft;
  const parts = ['<path d="M0 0H' + g.TW + 'V' + g.TH + 'H0Z M' + b.x0 + ' ' + b.y0 + 'V' + b.y1 + 'H' + b.x1 + 'V' + b.y0 + 'Z" fill="rgba(0,0,0,.55)" fill-rule="evenodd"/>'];
  for (let i = 1; i < 3; i++) parts.push('<line x1="' + (b.x0 + w * i / 3) + '" y1="' + b.y0 + '" x2="' + (b.x0 + w * i / 3) + '" y2="' + b.y1 + '" stroke="#fff" stroke-opacity=".45" stroke-width="1" vector-effect="non-scaling-stroke"/><line x1="' + b.x0 + '" y1="' + (b.y0 + h * i / 3) + '" x2="' + b.x1 + '" y2="' + (b.y0 + h * i / 3) + '" stroke="#fff" stroke-opacity=".45" stroke-width="1" vector-effect="non-scaling-stroke"/>');
  parts.push('<rect x="' + b.x0 + '" y="' + b.y0 + '" width="' + w + '" height="' + h + '" fill="none" stroke="#fff" stroke-width="1.6" vector-effect="non-scaling-stroke"/>');
  cropHandles(g).forEach((q) => parts.push('<rect x="' + (q.ax - s / 2) + '" y="' + (q.ay - s / 2) + '" width="' + s + '" height="' + s + '" fill="#fff" stroke="#111" stroke-width="1" vector-effect="non-scaling-stroke"/>'));
  const [pw, ph] = picSize(), label = Math.round(d.w * pw) + ' × ' + Math.round(d.h * ph) + ' px';
  parts.push('<text x="' + (b.x0 + 6 / k) + '" y="' + (b.y0 + 18 / k) + '" font-size="' + (12 / k) + '" fill="#fff" stroke="#000" stroke-opacity=".5" stroke-width="' + (3 / k) + '" paint-order="stroke" font-family="system-ui, sans-serif">' + label + '</text>');
  return parts.join('');
}
/* ---------------- the Artboard tool ----------------
   Drag the edges of the artboard out to add space, or in to trim it, like Crop but past the picture. Apply bakes
   the new size into the picture; the export scale stays, so the art keeps its size and only the space changes.
   Width and height can also be typed, in the pixels the exports come out at: either the art scales with them
   (the export size), or space is added or trimmed around the middle. */
const sameHex = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const BOARD_RATIOS = [['free', 'Free'], ['1:1', 'Square'], ['4:5', '4:5'], ['3:2', '3:2'], ['16:9', '16:9'], ['9:16', '9:16'], ['a', 'A4 / A3']];
function boardRatioValue() { const r = ui.boardRatio || 'free'; if (r === 'free') return null; if (r === 'a') return 210 / 297; const [a, b] = r.split(':').map(Number); return a / b; }
// pixels the exports come out at, per pixel of the picture's own size (picSize)
const boardScale = () => artGeom(1).TW / (cropRect().w * picSize()[0]);
function boardStart() {
  if (!origImg) return;
  const cr = cropRect();
  ui.cropDraft = { x: cr.x, y: cr.y, w: cr.w, h: cr.h };
  // the new space: 'transparent', '#ffffff' or 'paper' for the paper color, kept by name so only the choice made
  // shows as pressed when the paper is white. A blank artboard grows in its own color.
  if (!ui.boardNew) { const bg = doc.blank ? doc.blank.bg : 'transparent'; ui.boardNew = bg === 'transparent' || sameHex(bg, '#ffffff') ? bg.toLowerCase() : sameHex(bg, doc.out.paper) ? 'paper' : bg; }
  // room around the artboard, so its edges can be dragged out
  zoomTo('fit'); setTimeout(() => { setZoom(displayZoom() * 0.72); drawOverlay(); }, 0);
  buildOptbar(); drawOverlay();
}
function boardCancel() { if (!ui.cropDraft) return; ui.cropDraft = null; drawOverlay(); }
function boardChanged() { const d = ui.cropDraft, cr = cropRect(); return !!d && (Math.abs(d.x - cr.x) > 1e-4 || Math.abs(d.y - cr.y) > 1e-4 || Math.abs(d.w - cr.w) > 1e-4 || Math.abs(d.h - cr.h) > 1e-4); }
/* bakes a new artboard: the region r of the picture (in picture units, past its edges where it grows) */
function bakeBoard(r, bg, quiet) {
  const cr = cropRect(), g0 = artGeom(1), [pw, ph] = picSize();
  const nw = Math.max(16, Math.round(r.w * iw)), nh = Math.max(16, Math.round(r.h * ih));
  const tw = clamp(Math.round(g0.TW * r.w / cr.w), 200, 12000);
  // the new picture keeps its exact size in the old one's own pixels, so a size typed in the bar comes out exact
  bakeImage([1, 0, 0, 1, -r.x * iw, -r.y * ih], nw, nh, { bg, size: [r.w * pw, r.h * ph] });
  doc.photo.crop = null;
  doc.out.width = tw; boardSized = true;
  const g = artGeom(1);
  if (doc.blank) doc.blank = Object.assign({}, doc.blank, { w: g.TW, h: g.TH });
  rebuildPhotoView(); compose(); scheduleAllText(0); queueHistory();
  ui.zoom = 'fit'; layoutStage(); buildPanel();
  if (!quiet) toast('Artboard is ' + g.TW + ' × ' + g.TH + ' px', { label: 'Undo', fn: undo });
}
function boardApply() {
  const d = ui.cropDraft; if (!d) return;
  ui.cropDraft = null;
  if (ui.tool === 'artboard') setTool('hand');
  if (Math.abs(d.x - cropRect().x) < 1e-4 && Math.abs(d.y - cropRect().y) < 1e-4 && Math.abs(d.w - cropRect().w) < 1e-4 && Math.abs(d.h - cropRect().h) < 1e-4) { drawOverlay(); return; }
  bakeBoard(d, ui.boardNew === 'paper' ? doc.out.paper : ui.boardNew || 'transparent');
}
function boardOverlay(g, k) {
  const b = cropBoxArt(g), s = 9 / k, w = b.x1 - b.x0, h = b.y1 - b.y0, d = ui.cropDraft, sc = boardScale(), [pw, ph] = picSize();
  const ax0 = g.m, ay0 = g.m, ax1 = g.m + g.W, ay1 = g.m + g.H;
  // what changes: trimmed parts and new space, tinted; the new edge as a white line with handles
  const parts = ['<path d="M' + ax0 + ' ' + ay0 + 'H' + ax1 + 'V' + ay1 + 'H' + ax0 + 'Z M' + b.x0 + ' ' + b.y0 + 'H' + b.x1 + 'V' + b.y1 + 'H' + b.x0 + 'Z" fill="rgba(10,132,255,.22)" fill-rule="evenodd"/>'];
  parts.push('<rect x="' + ax0 + '" y="' + ay0 + '" width="' + g.W + '" height="' + g.H + '" fill="none" stroke="#fff" stroke-opacity=".6" stroke-dasharray="4 4" stroke-width="1" vector-effect="non-scaling-stroke"/>');
  parts.push('<rect x="' + b.x0 + '" y="' + b.y0 + '" width="' + w + '" height="' + h + '" fill="none" stroke="#0a84ff" stroke-width="2" vector-effect="non-scaling-stroke"/>');
  cropHandles(g).forEach((q) => parts.push('<rect x="' + (q.ax - s / 2) + '" y="' + (q.ay - s / 2) + '" width="' + s + '" height="' + s + '" fill="#fff" stroke="#0a84ff" stroke-width="1.3" vector-effect="non-scaling-stroke"/>'));
  const label = Math.round(d.w * pw * sc) + ' × ' + Math.round(d.h * ph * sc) + ' px';
  parts.push('<text x="' + b.x0 + '" y="' + (b.y0 - 8 / k) + '" font-size="' + (12 / k) + '" font-weight="600" fill="#0a84ff" font-family="system-ui, sans-serif">' + label + '</text>');
  return parts.join('');
}
let boardInfoEl = null;
function boardBarInfo() { if (boardInfoEl && ui.cropDraft) { const d = ui.cropDraft, sc = boardScale(), [pw, ph] = picSize(); boardInfoEl.textContent = Math.round(d.w * pw * sc) + ' × ' + Math.round(d.h * ph * sc) + ' px' + (boardChanged() ? '' : ', as now'); } }
function setBoardRatio(v) {
  ui.boardRatio = v;
  const rv = boardRatioValue(), d = ui.cropDraft;
  if (rv && d) {
    // the new shape around the same middle, as large as the current box allows on its long side
    const [pw, ph] = picSize(), cx = d.x + d.w / 2, cy = d.y + d.h / 2, rn = rv * ph / pw;
    let w = d.w, h = d.h; if (w / h > rn) h = w / rn; else w = h * rn;
    ui.cropDraft = { x: cx - w / 2, y: cy - h / 2, w, h };
  }
  drawOverlay(); buildOptbar();
}
function buildBoardBar(bar) {
  bar.appendChild(optSeg(BOARD_RATIOS, ui.boardRatio || 'free', setBoardRatio, 'Artboard shape'));
  bar.appendChild(el('span', 'div'));
  const d = ui.cropDraft || cropRect(), sc = boardScale(), [pw, ph] = picSize();
  const st = { w: Math.round(d.w * pw * sc), h: Math.round(d.h * ph * sc), link: ui.boardLink !== false };
  const sb = sizeBoxes(st, () => {
    ui.boardLink = st.link;
    if (ui.boardType === 'scale') {
      // the art scales with the size: the export width changes, the shape stays
      doc.out.width = clamp(Math.round(st.w), 200, 12000);
      const cr = cropRect(); ui.cropDraft = { x: cr.x, y: cr.y, w: cr.w, h: cr.h };
      rebuildPhotoView(); compose(); scheduleAllText(0); queueHistory(); layoutStage();
    } else {
      // space added or trimmed around the middle of the box
      const dd = ui.cropDraft; const s2 = boardScale(); const cx = dd.x + dd.w / 2, cy = dd.y + dd.h / 2, w = st.w / s2 / pw, h = st.h / s2 / ph;
      ui.cropDraft = { x: cx - w / 2, y: cy - h / 2, w, h };
    }
    drawOverlay(); boardBarInfo();
  }, { min: 16, unit: 'px', commit: true });
  // typing the size is the tool's main job, so these stay in the bar the longest
  const grp = el('span', 'opt-group opt-key'); grp.append(...sb.nodes); bar.appendChild(grp);
  bar.appendChild(optSeg([['space', 'Add or trim space'], ['scale', 'Scale the art']], ui.boardType || 'space', (v) => { ui.boardType = v; buildOptbar(); }, 'A typed size'));
  bar.appendChild(el('span', 'div'));
  bar.appendChild(el('span', 'lab', 'New space'));
  bar.appendChild(optSeg([['transparent', 'Clear'], ['#ffffff', 'White'], ['paper', 'Paper']], ui.boardNew || 'transparent', (v) => { ui.boardNew = v; buildOptbar(); }, 'Color of new space'));
  bar.appendChild(el('span', 'div'));
  bar.append(optBtn('Fit to picture', () => { const r = pictureBounds(); if (r) { ui.cropDraft = r; drawOverlay(); boardBarInfo(); } }), optBtn('Cancel', () => setTool('hand')), optBtn('Apply', boardApply, true));
  boardInfoEl = el('span', 'hint'); bar.appendChild(boardInfoEl); boardBarInfo();
  bar.appendChild(el('span', 'hint', 'Drag the edges out to add space, or in to trim. Drag inside to move. Shift keeps the shape. Enter applies.'));
}
/* The part of the artboard that holds the picture: everything that is not clear, the photo-layer objects included.
   In picture units, from a small copy, so it stays quick. null when nothing shows. */
function pictureBounds() {
  const src0 = photoSrc(), k = Math.min(1, 600 / Math.max(iw, ih)), w = Math.max(1, Math.round(iw * k)), h = Math.max(1, Math.round(ih * k));
  const c = mk(w, h), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(src0, 0, 0, w, h);
  if (hasRemoval) { x.globalCompositeOperation = 'destination-out'; x.drawImage(remCanvas, 0, 0, w, h); x.globalCompositeOperation = 'source-over'; }
  // a blank artboard's own color counts as empty too
  const bg = doc.blank && doc.blank.bg !== 'transparent' ? C.parseColor(doc.blank.bg).slice(0, 3).map((v) => v * 255) : null;
  const a = x.getImageData(0, 0, w, h).data;
  let L = w, T = h, R = -1, B = -1;
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
    const i = (yy * w + xx) * 4; if (a[i + 3] < 12) continue;
    if (bg && Math.abs(a[i] - bg[0]) + Math.abs(a[i + 1] - bg[1]) + Math.abs(a[i + 2] - bg[2]) < 10) continue;
    if (xx < L) L = xx; if (xx > R) R = xx; if (yy < T) T = yy; if (yy > B) B = yy;
  }
  if (R < 0) return null;
  return { x: L / w, y: T / h, w: (R - L + 1) / w, h: (B - T + 1) / h };
}
/* Fit artboard to picture: trims the artboard to what shows of the picture */
function fitBoardToPicture() {
  if (!origImg) return;
  const r = pictureBounds();
  if (!r) { toast('Nothing shows on the artboard to fit to.'); return; }
  const cr = cropRect();
  if (Math.abs(r.x - cr.x) < 0.004 && Math.abs(r.y - cr.y) < 0.004 && Math.abs(r.w - cr.w) < 0.008 && Math.abs(r.h - cr.h) < 0.008) { toast('The artboard already fits the picture.'); return; }
  bakeBoard(r, 'transparent', true);
  toast('Artboard fitted to the picture: ' + artGeom(1).TW + ' × ' + artGeom(1).TH + ' px', { label: 'Undo', fn: undo });
}
/* Fit picture to artboard: the selected picture (or the largest picture placed on the artboard) as large as it
   fits inside the artboard, in the middle. how: 'fit' shows all of it, 'fill' covers the artboard.
   layer: only the pictures on that layer. With none given and a Picture layer open in the Photo panel, that one. */
function fitPictureToBoard(how, layer) {
  if (layer === undefined && ui.tab === 'photo' && isPictureLayer(ui.layer)) layer = ui.layer;
  const mine = (o) => o.type === 'image' && (!layer || o.layer === layer);
  const imgs = doc.objects.filter((o) => mine(o) && !o.hidden);
  const sel = selectedObjs().filter(mine);
  const list = sel.length ? sel : imgs.sort((a, b) => b.w * b.h - a.w * a.h).slice(0, 1);
  if (!list.length) { toast('Place a picture first: Object > Image, or open one onto this artboard.'); return; }
  // one step in the history: the picture and the removed area that comes back under it
  clearTimeout(histTimer); commitHistory();
  const cr = cropRect(), bw = cr.w * iw, bh = cr.h * ih;
  list.forEach((o) => {
    const s = how === 'fill' ? Math.max(bw / o.w, bh / o.h) : Math.min(bw / o.w, bh / o.h);
    o.w *= s; o.h *= s; o.rot = 0; o.x = cr.x * iw + (bw - o.w) / 2; o.y = cr.y * ih + (bh - o.h) / 2;
  });
  // on the Photo layer the picture fills its new place, so a clear border from Canvas size under it comes back
  // into the photo and the text art, as when it was placed
  restoreUnder(list);
  objChanged({ final: true, list, photo: list.some(isPhotoObj), soon: true, restored: true });
  toast(how === 'fill' ? 'The picture fills the artboard.' : 'The picture fits inside the artboard.', { label: 'Undo', fn: undo });
}
function buildCropBar(bar) {
  const r = doc.photo.ratio || 'free';
  bar.appendChild(optSeg(CROP_RATIOS.concat([['custom', 'Custom']]), r, setCropRatio, 'Crop shape'));
  if (r === 'custom') {
    bar.append(numInput('W', ui.cropCustom[0], (v) => { ui.cropCustom[0] = v; setCropRatio('custom'); }, { min: 0.1 }), numInput('H', ui.cropCustom[1], (v) => { ui.cropCustom[1] = v; setCropRatio('custom'); }, { min: 0.1 }));
  }
  if (/^\d+:\d+$/.test(r)) bar.appendChild(optBtn('Swap ⇄', () => { const [a, b] = r.split(':'); const flip = b + ':' + a; if (CROP_RATIOS.some((q) => q[0] === flip)) setCropRatio(flip); else { ui.cropCustom = [+b, +a]; setCropRatio('custom'); } }));
  bar.appendChild(el('span', 'div'));
  bar.append(optBtn('⟲', () => rotateImage(-1)), optBtn('⟳', () => rotateImage(1)), optBtn('Flip ↔', () => flipImage('x')), optBtn('Flip ↕', () => flipImage('y')));
  [...bar.querySelectorAll('.btn')].slice(-4, -2).forEach((b, i) => { b.title = i ? 'Rotate right' : 'Rotate left'; b.setAttribute('aria-label', b.title); });
  bar.appendChild(el('span', 'div'));
  bar.append(optBtn('Reset', cropReset), optBtn('Cancel', () => setTool('hand')), optBtn('Apply crop', cropApply, true));
  bar.appendChild(el('span', 'hint', 'Drag the corners or sides. Drag inside to move. Shift keeps the shape. Enter applies.'));
}

/* ---------------- image versions, so undo can bring back a rotated or resized photo ---------------- */
let imgVer = 0;
const imgStore = new Map();
function storeImage() {
  imgVer++;
  imgStore.set(imgVer, { img: origImg, url: doc.imageURL });
  if (imgStore.size > 12) imgStore.delete(imgStore.keys().next().value);
}
/* the photo as a data URL, for saving. A turned or resized photo may still be written in the background; then it is written here. */
function imageURLNow() {
  const st = imgStore.get(imgVer);
  if (!doc.imageURL && st && st.pending) { st.url = doc.imageURL = st.pending.c.toDataURL(st.pending.type, 0.92); st.pending = null; }
  return doc.imageURL;
}
function restoreImage(ver) {
  if (ver === imgVer || !imgStore.has(ver)) return false;
  const s = imgStore.get(ver);
  origImg = s.img; iw = s.img.naturalWidth || s.img.width; ih = s.img.naturalHeight || s.img.height;
  doc.imageURL = s.url; imgVer = ver; photoSrcCache = null;
  setupMasks(); maskVer = -1;
  return true;
}
/* bake a transform into the photo. M maps old image pixels to new ones: [a, b, c, d, e, f] like canvas setTransform.
   opt.width: a new artboard width, set in the same step, so the views and the panel are made once at that width. */
function bakeImage(M, nw, nh, opt) {
  opt = opt || {};
  clearTimeout(histTimer); commitHistory();
  if (opt.width) doc.out.width = opt.width;
  const ck = Math.min(1, 3000 / Math.max(nw, nh));
  const F = M.map((v) => v * ck);
  const c = mk(Math.round(nw * ck), Math.round(nh * ck)), x = c.getContext('2d');
  if (opt.bg && opt.bg !== 'transparent') {
    // the color goes only into the new area. Where the old picture is, its own pixels stay, so a clear part of it
    // (such as a clear border that a picture on the Photo layer brought back) stays clear and can show again.
    // The place is cleared in whole pixels inside its edge, so the edge has the color under it and no seam.
    x.fillStyle = opt.bg; x.fillRect(0, 0, c.width, c.height);
    const xs = [0, F[0] * iw, F[2] * ih, F[0] * iw + F[2] * ih].map((v) => v + F[4]), ys = [0, F[1] * iw, F[3] * ih, F[1] * iw + F[3] * ih].map((v) => v + F[5]);
    const x0 = Math.ceil(Math.min(...xs) - 1e-6), x1 = Math.floor(Math.max(...xs) + 1e-6), y0 = Math.ceil(Math.min(...ys) - 1e-6), y1 = Math.floor(Math.max(...ys) + 1e-6);
    if (x1 > x0 && y1 > y0) x.clearRect(x0, y0, x1 - x0, y1 - y0);
  }
  x.setTransform(F[0], F[1], F[2], F[3], F[4], F[5]); x.drawImage(origImg, 0, 0, iw, ih); x.setTransform(1, 0, 0, 1, 0, 0);
  const P = (px, py) => [F[0] * px + F[2] * py + F[4], F[1] * px + F[3] * py + F[5]], V = (vx, vy) => [F[0] * vx + F[2] * vy, F[1] * vx + F[3] * vy];
  // the lines of every vector layer move with the picture
  const allPaths = doc.order.filter((id) => kindOf(id) === 'lines').flatMap(vecPaths);
  allPaths.forEach((p) => p.nodes.forEach((n) => {
    const [x0, y0] = P(n.x, n.y), [ix0, iy0] = V(n.ix || 0, n.iy || 0), [ox0, oy0] = V(n.ox || 0, n.oy || 0);
    Object.assign(n, { x: x0, y: y0, ix: ix0, iy: iy0, ox: ox0, oy: oy0 }); if (n.w) n.w *= ck;
  }));
  allPaths.forEach((p) => { p.width *= ck; if (p.sw) p.sw *= ck; turnFill(p, opt.rot || 0, opt.flip); });
  moveGuides(P);
  doc.objects.forEach((o) => {
    const [cx, cy] = P(o.x + o.w / 2, o.y + o.h / 2);
    o.w *= ck; o.h *= ck; if (o.size) o.size *= ck; if (o.sw) o.sw *= ck;
    o.x = cx - o.w / 2; o.y = cy - o.h / 2;
    if (opt.rot) o.rot = (((o.rot || 0) + opt.rot) % 360 + 540) % 360 - 180;
    if (opt.flip === 'x') { o.flipX = !o.flipX; o.rot = -(o.rot || 0); }
    if (opt.flip === 'y') { o.flipY = !o.flipY; o.rot = -(o.rot || 0); }
  });
  if (doc.photo.crop) {
    const cr = doc.photo.crop, a = P(cr.x * iw, cr.y * ih), b = P((cr.x + cr.w) * iw, (cr.y + cr.h) * ih);
    const x0 = Math.min(a[0], b[0]) / c.width, x1 = Math.max(a[0], b[0]) / c.width, y0 = Math.min(a[1], b[1]) / c.height, y1 = Math.max(a[1], b[1]) / c.height;
    doc.photo.crop = { x: clamp(x0, 0, 1), y: clamp(y0, 0, 1), w: clamp(x1, 0, 1) - clamp(x0, 0, 1), h: clamp(y1, 0, 1) - clamp(y0, 0, 1) };
    if (isFull(doc.photo.crop)) doc.photo.crop = null;
  }
  if (ui.cropDraft) { const d = ui.cropDraft, a = P(d.x * iw, d.y * ih), b = P((d.x + d.w) * iw, (d.y + d.h) * ih); ui.cropDraft = { x: Math.min(a[0], b[0]) / c.width, y: Math.min(a[1], b[1]) / c.height, w: Math.abs(b[0] - a[0]) / c.width, h: Math.abs(b[1] - a[1]) / c.height }; }
  // so do the part picked for the silhouette and the Liquify strokes (03e-liquify.js)
  if (doc.photo.silPick) { const q = P(doc.photo.silPick[0] * iw, doc.photo.silPick[1] * ih); doc.photo.silPick = [+(q[0] / c.width).toFixed(5), +(q[1] / c.height).toFixed(5)]; }
  liqBake(P, c.width, c.height, opt.flip);
  // the removal mask follows the photo
  const oldRem = hasRemoval ? remCanvas : null, oldIw = iw, oldIh = ih;
  // a clear background leaves the new area clear, as removed. A trim has no new area: the old picture covers the
  // whole new one (each corner of the new picture falls inside the old one), so nothing is removed. Rounding the
  // new size can leave a sliver of less than a pixel at an edge kept at the picture's edge: that sliver stays a
  // clear part of the picture (a PNG), and nothing counts as removed.
  const det = F[0] * F[3] - F[1] * F[2], onePx = det ? 1 / Math.sqrt(Math.abs(det)) : 0;
  const covers = (tol) => !!det && [[0, 0], [c.width, 0], [0, c.height], [c.width, c.height]].every(([X, Y]) => {
    const dx = X - F[4], dy = Y - F[5], px = (F[3] * dx - F[2] * dy) / det, py = (F[0] * dy - F[1] * dx) / det;
    return px > -tol && py > -tol && px < iw + tol && py < ih + tol;
  });
  const covered = opt.bg === 'transparent' && covers(onePx), clearNew = opt.bg === 'transparent' && !covered;
  const sliver = covered && !covers(0.01 * onePx);
  // a clear part that a picture brought back (nothing removed now) stays clear in the new picture, so it is a PNG
  const keepClear = !hasRemoval && !clearNew && !!clearPart(), oldClear = clearIfKnown();
  origImg = c; iw = c.width; ih = c.height;
  // the exact size of the new picture (see PHOTO_DEFAULTS), before anything reads the shape of the artboard
  if (opt.size !== undefined) doc.photo.exactSize = opt.size;
  const hasAlpha = clearNew || sliver || hasRemoval || keepClear;
  // the file of the new photo is written in the background (see imageURLNow), so turning a big photo stays quick
  const type = hasAlpha ? 'image/png' : 'image/jpeg';
  doc.imageURL = null;
  photoSrcCache = null;
  setupMasks();
  // old image pixels -> new mask pixels, with q old image pixels per source pixel
  const rx = remCanvas.getContext('2d'), s = master.w / iw;
  const setT = (q) => rx.setTransform(F[0] * s * q, F[1] * s * q, F[2] * s * q, F[3] * s * q, F[4] * s, F[5] * s);
  if (clearNew) {
    rx.fillStyle = '#fff'; rx.fillRect(0, 0, remCanvas.width, remCanvas.height);
    rx.globalCompositeOperation = 'destination-out'; setT(1); rx.fillRect(0, 0, oldIw, oldIh);
    rx.setTransform(1, 0, 0, 1, 0, 0); rx.globalCompositeOperation = 'source-over'; hasRemoval = true;
  }
  if (oldRem) { setT(oldIw / oldRem.width); rx.drawImage(oldRem, 0, 0); rx.setTransform(1, 0, 0, 1, 0, 0); hasRemoval = true; }
  // the pictures on the photo moved with the removed areas, so they still fit each other
  coverSynced();
  // every layer mask follows the photo too
  bakeLayerMasks(F, oldIw, oldIh);
  const ra = hasRemoval ? alphaOf(remCanvas) : null;
  storeImage(); snapshotMask(ra);
  // the clear part of the new picture, when it is known without reading the picture (see clearPart): none when
  // nothing was clear before and a color fills the new area, or it only turns the picture; the new area alone when
  // nothing was clear or removed before. Otherwise it is read when it is needed.
  if (oldClear === null && !clearNew && !sliver) clearKnown(null);
  else if (oldClear === null && !oldRem && ra) {
    const a = new Uint8ClampedArray(ra.length); let any = false;
    for (let i = 0; i < a.length; i++) if (ra[i] >= 128) { a[i] = 255; any = true; }
    clearKnown(any ? a : null);
  }
  const st = imgStore.get(imgVer), ver = imgVer;
  st.pending = { c, type };
  // in a task of its own, so a big picture does not hold up the window (imageURLNow writes it at once when needed)
  setTimeout(() => {
    if (!st.pending) return;
    c.toBlob((bl) => {
      if (!bl || !st.pending) return;
      const fr = new FileReader();
      fr.onload = () => { if (!st.pending) return; st.url = fr.result; st.pending = null; if (imgVer === ver) doc.imageURL = fr.result; };
      fr.readAsDataURL(bl);
    }, type, 0.92);
  }, 0);
  objVer++; vecBump();
  rebuildPhotoSoon(true); buildAll();
  queueHistory(); statusIdle();
}
function rotateImage(dir) {
  const M = dir > 0 ? [0, 1, -1, 0, ih, 0] : [0, -1, 1, 0, 0, iw], s = doc.photo.exactSize;
  bakeImage(M, ih, iw, { rot: dir > 0 ? 90 : -90, size: s ? [s[1], s[0]] : null });
}
function flipImage(axis) { bakeImage(axis === 'x' ? [-1, 0, 0, 1, iw, 0] : [1, 0, 0, -1, 0, ih], iw, ih, { flip: axis }); }
function openCanvasSize() {
  // the size the picture has now, in its own pixels: the exact size typed for it before, or the photo's size
  const [pw, ph] = picSize();
  // the colors for the new area. Two of them can be the same color (white paper), so the choice is kept by its
  // name, and only the one picked shows as pressed.
  const AREAS = [['clear', 'Clear', 'transparent'], ['white', 'White', '#ffffff'], ['black', 'Black', '#000000'], ['paper', 'Paper color', doc.out.paper]];
  // on a blank artboard the new area takes the artboard's own color, so the artboard simply grows
  const bg = doc.blank ? doc.blank.bg : 'transparent', first = AREAS.find((a) => sameHex(a[2], bg));
  const st = { w: Math.round(pw), h: Math.round(ph), ax: 0.5, ay: 0.5, bg, area: first ? first[0] : null };
  openDialog('Canvas size', (body) => {
    body.appendChild(el('p', 'note', 'Add space around the photo, or trim it. Lines, shapes and text stay where they are on the photo. Exports come out at the size you type here; the Width in the Output panel follows it.'));
    const row = el('div', 'row2');
    row.append(...sizeBoxes(st, () => { st.w = Math.round(st.w); st.h = Math.round(st.h); }, { min: 16, unit: 'px' }).nodes);
    body.appendChild(row);
    body.appendChild(el('span', 'lab', 'Photo sits at'));
    const grid = el('div', 'anchor');
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) { const b = el('button'); b.type = 'button'; b.setAttribute('aria-label', 'Anchor ' + ['top', 'middle', 'bottom'][y] + ' ' + ['left', 'center', 'right'][x]); b.setAttribute('aria-pressed', String(st.ax === x / 2 && st.ay === y / 2)); b.onclick = () => { st.ax = x / 2; st.ay = y / 2; grid.querySelectorAll('button').forEach((q) => q.setAttribute('aria-pressed', String(q === b))); }; grid.appendChild(b); }
    body.appendChild(grid);
    body.appendChild(el('span', 'lab', 'New area'));
    const seg = optSeg(AREAS.map((a) => [a[0], a[1]]), st.area, (v) => {
      st.area = v; st.bg = AREAS.find((a) => a[0] === v)[2];
      seg.querySelectorAll('button').forEach((q, i) => q.setAttribute('aria-pressed', String(AREAS[i][0] === v)));
    }, 'New area');
    body.appendChild(seg);
    const go = optBtn('Change canvas size', () => {
      closeDialog();
      // the photo is kept at up to 3000 px inside, for speed; the artboard width carries the size you asked for into
      // every export, and exactSize keeps its exact shape
      const w0 = doc.out.width, W = Math.round(st.w), H = Math.round(st.h), wantW = clamp(W, 200, 12000);
      // the size typed is in the picture's own pixels; the photo inside has iw / pw of its pixels to each of them
      const nw = W * iw / pw, nh = H * ih / ph;
      // the new width is set in the same step, so the views and the panel are made once
      bakeImage([1, 0, 0, 1, (nw - iw) * st.ax, (nh - ih) * st.ay], nw, nh, { bg: st.bg, size: [W, H], width: wantW });
      boardSized = true;
      if (doc.blank) doc.blank = Object.assign({}, doc.blank, { w: W, h: H });
      scheduleAllText(0);
      const g = artGeom(1);
      toast('Canvas is ' + W + ' × ' + H + ' px. Exports come out at ' + g.TW + ' × ' + g.TH + ' px.');
      if (w0 !== wantW) setTimeout(() => fixedSizesNote(w0), 4500);
    }, true);
    body.appendChild(go);
  });
}

/* ---------------- compare: a divider with one look on each side ---------------- */
const COMPARE_KINDS = [['original', 'Original photo'], ['photo', 'Edited photo'], ['lines', 'Vector'], ['text', 'Text art'], ['photo+lines', 'Photo and vector'], ['text+lines', 'Text art and vector'], ['current', 'What you see']];
function compareCanvas(kind, g, S) {
  const c = mk(g.TW, g.TH), x = c.getContext('2d');
  if (kind === 'original') {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, g.TW, g.TH);
    const cr = cropRect(); x.drawImage(origImg, cr.x * iw, cr.y * ih, cr.w * iw, cr.h * ih, g.m, g.m, g.W, g.H);
    return c;
  }
  const ground = doc.out.transparent ? clearGround() : 'paper';
  if (kind === 'current') composeTo(x, g, S, { mixFade: ui.view === 'mix', ground });
  else composeTo(x, g, Object.assign({}, S, { text: S.text || textCanvas }), { only: kind.split('+'), ground });
  return c;
}
/* The compare divider is a line at any angle. angle 0 is up and down (left and right sides), 90 is across (top and bottom).
   pos 0..1 slides it along its normal over the whole picture. The first side is where (p - c) · n < 0. */
function splitGeom(W, H) {
  const a = (ui.compare.angle || 0) * Math.PI / 180, nx = Math.cos(a), ny = Math.sin(a), dx = -ny, dy = nx;
  const L = Math.abs(W * nx) + Math.abs(H * ny), k = (clamp(ui.compare.pos, 0, 1) - 0.5) * L;
  const cx = W / 2 + nx * k, cy = H / 2 + ny * k;
  // where the line enters and leaves the picture
  let t0 = -1e9, t1 = 1e9;
  [[dx, cx, W], [dy, cy, H]].forEach(([d, c, M]) => {
    if (Math.abs(d) < 1e-9) return;
    const a1 = (0 - c) / d, a2 = (M - c) / d;
    t0 = Math.max(t0, Math.min(a1, a2)); t1 = Math.min(t1, Math.max(a1, a2));
  });
  if (t1 < t0) { t0 = 0; t1 = 0; }
  return { nx, ny, dx, dy, cx, cy, L, t0, t1 };
}
const splitAcross = () => { const a = Math.abs(((ui.compare.angle || 0) % 180 + 180) % 180); return a > 45 && a < 135; };
function drawSplit(x, g, S) {
  if (ui.compare.right !== 'current') { x.globalAlpha = 1; x.drawImage(compareCanvas(ui.compare.right, g, S), 0, 0); }
  const L = compareCanvas(ui.compare.left, g, S), q = splitGeom(g.TW, g.TH), B = (g.TW + g.TH) * 2;
  x.save(); x.beginPath();
  x.moveTo(q.cx + q.dx * B, q.cy + q.dy * B); x.lineTo(q.cx - q.dx * B, q.cy - q.dy * B);
  x.lineTo(q.cx - q.dx * B - q.nx * B, q.cy - q.dy * B - q.ny * B); x.lineTo(q.cx + q.dx * B - q.nx * B, q.cy + q.dy * B - q.ny * B);
  x.closePath(); x.clip();
  x.clearRect(0, 0, g.TW, g.TH); x.drawImage(L, 0, 0); x.restore();
}
const kindName = (k) => (COMPARE_KINDS.find((q) => q[0] === k) || [k, k])[1];
function layoutSplit() {
  const on = ui.compare.on && !ui.cropDraft && !!origImg;
  $('splitH').hidden = !on; $('splitBar').hidden = !on;
  $('splitBtn').setAttribute('aria-pressed', String(ui.compare.on));
  if (!on) return;
  // the divider sits on the artwork itself, which on paper or a shirt is smaller than the frame
  const h = $('splitH'), w = canvas.offsetWidth, ht = canvas.offsetHeight;
  const q = splitGeom(w, ht), len = Math.max(24, q.t1 - q.t0), mid = (q.t0 + q.t1) / 2;
  const mx = canvas.offsetLeft + q.cx + q.dx * mid, my = canvas.offsetTop + q.cy + q.dy * mid;
  Object.assign(h.style, { left: mx + 'px', top: (my - len / 2) + 'px', height: len + 'px', bottom: 'auto', transform: 'rotate(' + (ui.compare.angle || 0) + 'deg)' });
  h.style.cursor = splitAcross() ? 'ns-resize' : 'ew-resize';
  h.setAttribute('aria-valuenow', String(Math.round(ui.compare.pos * 100)));
  // labels stay upright
  ['splitTagL', 'splitTagR'].forEach((id) => { $(id).style.transform = 'rotate(' + (-(ui.compare.angle || 0)) + 'deg)'; });
  $('splitTagL').textContent = kindName(ui.compare.left); $('splitTagR').textContent = kindName(ui.compare.right);
  const sides = splitAcross() ? ['Top', 'Bottom'] : ['Left', 'Right'];
  const bl = $('splitBar').querySelectorAll('.split-side');
  if (bl.length === 2) { bl[0].textContent = sides[0]; bl[1].textContent = sides[1]; }
}
const SPLIT_ANGLES = [[0, '│', 'Up and down'], [90, '─', 'Across'], [-45, '╲', 'Slanted down to the right'], [45, '╱', 'Slanted up to the right']];
function buildSplitBar() {
  const b = $('splitBar'); b.replaceChildren();
  const pick = (side) => {
    const s = el('select'); s.setAttribute('aria-label', side === 'left' ? 'First side shows' : 'Second side shows');
    COMPARE_KINDS.forEach(([v, t]) => { const o = el('option', null, t); o.value = v; if (ui.compare[side] === v) o.selected = true; s.appendChild(o); });
    s.onchange = () => { ui.compare[side] = s.value; compose(); };
    return s;
  };
  const swap = el('button', 'icon-btn', '⇄'); swap.type = 'button'; swap.title = 'Swap sides'; swap.setAttribute('aria-label', 'Swap sides');
  swap.onclick = () => { [ui.compare.left, ui.compare.right] = [ui.compare.right, ui.compare.left]; buildSplitBar(); compose(); };
  const x = el('button', 'icon-btn', '×'); x.type = 'button'; x.title = 'Close compare'; x.setAttribute('aria-label', 'Close compare'); x.onclick = () => toggleSplit(false);
  // the direction of the divider: four quick choices, and any angle with the slider or Shift and the arrow keys
  const dir = el('div', 'seg split-dir'); dir.setAttribute('role', 'group'); dir.setAttribute('aria-label', 'Divider direction');
  SPLIT_ANGLES.forEach(([a, sym, name]) => {
    const bt = el('button', null, sym); bt.type = 'button'; bt.title = name; bt.setAttribute('aria-label', name);
    bt.setAttribute('aria-pressed', String((ui.compare.angle || 0) === a));
    bt.onclick = () => { setSplitAngle(a); buildSplitBar(); };
    dir.appendChild(bt);
  });
  const ang = el('input'); ang.type = 'range'; ang.min = -90; ang.max = 90; ang.step = 1; ang.value = ui.compare.angle || 0; ang.className = 'split-angle';
  ang.setAttribute('aria-label', 'Divider angle'); ang.title = 'Divider angle. Shift and the arrow keys on the divider turn it too.';
  ang.oninput = () => { setSplitAngle(+ang.value); dir.querySelectorAll('button').forEach((bt, i) => bt.setAttribute('aria-pressed', String(SPLIT_ANGLES[i][0] === +ang.value))); };
  const sides = splitAcross() ? ['Top', 'Bottom'] : ['Left', 'Right'];
  b.append(el('span', 'split-side', sides[0]), pick('left'), swap, pick('right'), el('span', 'split-side', sides[1]), dir, ang, x);
}
function setSplitAngle(a) { ui.compare.angle = clamp(Math.round(a), -90, 90); compose(); }
function toggleSplit(force) {
  ui.compare.on = force === undefined ? !ui.compare.on : !!force;
  if (ui.compare.on) buildSplitBar();
  compose();
}
$('splitBtn').onclick = () => toggleSplit();
(function splitDrag() {
  const h = $('splitH');
  h.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation(); h.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const r = canvas.getBoundingClientRect(), q = splitGeom(r.width, r.height);
      const px = ev.clientX - r.left - r.width / 2, py = ev.clientY - r.top - r.height / 2;
      ui.compare.pos = clamp((px * q.nx + py * q.ny) / q.L + 0.5, 0, 1); compose();
    };
    const up = () => { h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  });
  h.addEventListener('keydown', (e) => {
    const k = e.key, fwd = k === 'ArrowRight' || k === 'ArrowDown', back = k === 'ArrowLeft' || k === 'ArrowUp';
    if (!fwd && !back) return;
    e.preventDefault();
    if (e.shiftKey) { setSplitAngle((ui.compare.angle || 0) + (fwd ? 5 : -5)); buildSplitBar(); return; }
    ui.compare.pos = clamp(ui.compare.pos + (back ? -0.02 : 0.02), 0, 1); compose();
  });
})();


/* ---------------- new artboard ---------------- */
function artboardPx(st) {
  const u = st.unit;
  const f = u === 'px' ? 1 : u === 'in' ? st.dpi : u === 'mm' ? st.dpi / 25.4 : u === 'cm' ? st.dpi / 2.54 : st.cell;
  return [Math.max(16, Math.round(st.w * f)), Math.max(16, Math.round(st.h * f))];
}
function openNewArtboard() {
  const st = Object.assign({ dpi: 300, cell: 24, bg: '#ffffff' }, ARTBOARDS[0]);
  openDialog('New artboard', (body) => {
    const presets = el('div', 'presets');
    const form = el('div', 'dlg-form');
    const info = el('div', 'print-big');
    const render = () => {
      presets.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.name === st.name)));
      form.replaceChildren();
      form.appendChild(optSeg(UNITS, st.unit, (v) => { const [pw, ph] = artboardPx(st); st.unit = v; const f = artboardPx(Object.assign({}, st, { w: 1, h: 1 }))[0] || 1; st.w = +(pw / Math.max(1, v === 'px' ? 1 : f)).toFixed(v === 'px' || v === 'cells' ? 0 : 2); st.h = +(ph / Math.max(1, v === 'px' ? 1 : f)).toFixed(v === 'px' || v === 'cells' ? 0 : 2); st.name = null; render(); }, 'Units'));
      const row = el('div', 'row2');
      const unitName = st.unit === 'cells' ? 'cells' : st.unit;
      row.append(...sizeBoxes(st, () => { st.name = null; upd(); }, { min: 1, unit: unitName, digits: st.unit === 'px' || st.unit === 'cells' ? 0 : 2 }).nodes);
      if (['in', 'mm', 'cm'].includes(st.unit)) row.appendChild(numInput('Resolution', st.dpi, (v) => { st.dpi = v; upd(); }, { min: 36, max: 1200, unit: 'dpi' }));
      if (st.unit === 'cells') row.appendChild(numInput('Cell size', st.cell, (v) => { st.cell = v; upd(); }, { min: 1, unit: 'px' }));
      form.appendChild(row);
      form.appendChild(el('span', 'lab', 'Background'));
      const bg = el('div', 'swatches');
      [['#ffffff', 'White'], ['#f3efe6', 'Cream'], ['#111113', 'Black'], ['transparent', 'Clear']].forEach(([h, n]) => { const b = el('button', 'sw' + (h === 'transparent' ? ' sw-clear' : '')); b.type = 'button'; if (h !== 'transparent') b.style.background = h; b.title = n; b.setAttribute('aria-label', n + ' background'); b.setAttribute('aria-pressed', String(st.bg === h)); b.onclick = () => { st.bg = h; render(); }; bg.appendChild(b); });
      const ci = el('input'); ci.type = 'color'; ci.value = st.bg === 'transparent' ? '#ffffff' : st.bg; ci.setAttribute('aria-label', 'Custom background color'); ci.oninput = () => { st.bg = ci.value; };
      bg.appendChild(ci); form.appendChild(bg);
      form.appendChild(info);
      if (st.unit === 'cells') form.appendChild(el('span', 'note', 'A grid of cells is handy for pixel art, cross-stitch and ASCII layouts. Pick a matching Columns value in the ASCII or Braille style.'));
      upd();
    };
    const upd = () => { const [w, h] = artboardPx(st); info.textContent = w.toLocaleString() + ' × ' + h.toLocaleString() + ' px' + (w > 8000 || h > 8000 ? ' (large, exports may be slow)' : ''); };
    ARTBOARDS.forEach((a) => {
      const b = el('button', 'preset'); b.type = 'button'; b.dataset.name = a.name;
      const ar = a.w / a.h, pw = ar >= 1 ? 26 : Math.round(26 * ar), ph = ar >= 1 ? Math.round(26 / ar) : 26;
      const ic = el('i'); ic.style.width = pw + 'px'; ic.style.height = ph + 'px';
      b.append(ic, el('b', null, a.name), el('small', null, a.w + ' × ' + a.h + ' ' + (a.unit === 'cells' ? 'cells' : a.unit)));
      b.onclick = () => { Object.assign(st, a); render(); };
      presets.appendChild(b);
    });
    body.append(presets, form);
    const go = optBtn('Create artboard', () => { closeDialog(); createArtboard(st); }, true);
    body.appendChild(go);
    render();
  }, true);
}
function createArtboard(st) {
  const [w, h] = artboardPx(st);
  const k = Math.min(1, 2000 / Math.max(w, h));
  const c = mk(Math.round(w * k), Math.round(h * k)), x = c.getContext('2d');
  if (st.bg !== 'transparent') { x.fillStyle = st.bg; x.fillRect(0, 0, c.width, c.height); }
  const name = (st.name || 'Artboard') + ' ' + w + '×' + h;
  return loadImageURL(c.toDataURL('image/png'), name).then(() => {
    doc.sample = null; buildSamples(); freshImage();
    // the picture inside is kept at up to 2000 px; the artboard keeps the exact size typed
    doc.blank = { bg: st.bg, w, h }; doc.photo.exactSize = [w, h];
    doc.out.width = clamp(w, 200, 12000);
    if (st.unit !== 'px' && st.unit !== 'cells') doc.out.dpi = st.dpi;
    if (st.bg !== 'transparent') doc.out.paper = st.bg; else doc.out.transparent = true;
    doc.out.printedOn = 'auto';
    rebuildPhotoView(); compose(); buildAll(); buildSamples(); statusIdle(); queueHistory();
    setTool('text');
    toast('Blank artboard, ' + w + ' × ' + h + ' px. Add text, shapes or lines, or place an image.');
  });
}

/* ---------------- settings ---------------- */
function openSettings() {
  openDialog('Settings', (body) => {
    const set = (k, v) => { prefs[k] = v; savePrefs(); };
    const s1 = sec(body, 'Zoom');
    s1.appendChild(makeControl(prefs, R('zoomSpeed', 'Wheel and pinch speed', 0.2, 3, 0.05, { idp: 'pf-' }), () => savePrefs()));
    s1.appendChild(makeControl(prefs, T('zoomSmooth', 'Glide smoothly to the new size', { idp: 'pf-' }), () => savePrefs()));
    s1.appendChild(makeControl(prefs, R('zoomDuration', 'Glide time (ms)', 40, 500, 10, { idp: 'pf-' }), () => savePrefs()));
    s1.appendChild(makeControl(prefs, Object.assign(S('wheel', 'Mouse wheel alone', [['scroll', 'Scrolls'], ['zoom', 'Zooms']]), { idp: 'pf-', rebuild: () => openSettings() }), () => savePrefs()));
    s1.appendChild(makeControl(prefs, Object.assign(S('zoomAnchor', 'Zoom toward', [['cursor', 'The cursor'], ['center', 'The center']]), { idp: 'pf-', rebuild: () => openSettings() }), () => savePrefs()));
    s1.appendChild(makeControl(prefs, Object.assign(SEL('zoomStep', 'Plus and minus buttons step by', [[1.1, '10%'], [1.25, '25%'], [1.5, '50%'], [2, '100% (double)']]), { idp: 'pf-' }), () => savePrefs()));
    s1.appendChild(makeControl(prefs, Object.assign(SEL('zoomMax', 'Largest zoom', [[8, '800%'], [16, '1600%'], [32, '3200%'], [64, '6400%']]), { idp: 'pf-' }), () => savePrefs()));
    s1.appendChild(makeControl(prefs, T('zoomInvert', 'Reverse wheel direction', { idp: 'pf-' }), () => savePrefs()));
    s1.appendChild(makeControl(prefs, Object.assign(S('dblClick', 'Double-click with Move', [['toggle', 'Fit and 100%'], ['none', 'Nothing']]), { idp: 'pf-', rebuild: () => openSettings() }), () => savePrefs()));
    s1.appendChild(makeControl(prefs, T('pixelated', 'Sharp pixels when zoomed in far', { idp: 'pf-' }), () => { savePrefs(); layoutStage(); }));
    s1.appendChild(makeControl(prefs, T('zoomHud', 'Show the zoom size while zooming', { idp: 'pf-' }), () => savePrefs()));
    const rs = optBtn('Reset zoom settings', () => { ['zoomSpeed', 'zoomSmooth', 'zoomDuration', 'wheel', 'zoomAnchor', 'zoomStep', 'zoomMax', 'zoomInvert', 'dblClick', 'pixelated', 'zoomHud'].forEach((k) => set(k, PREF_DEFAULTS[k])); openSettings(); });
    rs.classList.add('btn-quiet'); s1.appendChild(rs);
    const sn = sec(body, 'Snapping and grid');
    sn.appendChild(makeControl(prefs.snap, T('on', 'Snap while drawing and moving', { idp: 'pf-sn-' }), () => { savePrefs(); buildOptbar(); }));
    sn.appendChild(makeControl(prefs.grid, T('show', 'Show the grid', { idp: 'pf-g-' }), () => { savePrefs(); drawOverlay(); }));
    sn.appendChild(numInput('Grid size', prefs.grid.size || gridSize(), (v) => { prefs.grid.size = Math.max(1, Math.round(v)); savePrefs(); drawOverlay(); }, { min: 1, max: 2000, step: 1, unit: 'image pixels' }));
    sn.appendChild(el('span', 'note', 'Choose what to snap to under View → Snapping, or with the small arrow next to Snap. Hold Alt to place something freely.'));
    const s2 = sec(body, 'Look');
    s2.appendChild(makeControl(prefs, Object.assign(S('theme', 'Theme', [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]), { idp: 'pf-', rebuild: () => { applyTheme(); openSettings(); } }), () => savePrefs()));
    s2.appendChild(makeControl(prefs, Object.assign(S('transpShow', 'Show transparency as', TRANSP_SHOW), { idp: 'pf-', rebuild: () => { setTranspShow(prefs.transpShow); openSettings(); } }), () => savePrefs()));
    s2.appendChild(el('span', 'note', 'How clear areas look on screen. Exported files stay clear.'));
    const sm = sec(body, 'Motion');
    sm.appendChild(makeControl(prefs, Object.assign(S('motion', 'Animations', [['full', 'Full'], ['calm', 'Calm'], ['off', 'Off']]), { idp: 'pf-', rebuild: () => { applyMotion(); openSettings(); } }), () => savePrefs()));
    sm.appendChild(makeControl(prefs, Object.assign(S('reveal', 'When text art appears', [['fly', 'Letters fly in'], ['fade', 'Fade in'], ['none', 'At once']]), { idp: 'pf-', rebuild: () => openSettings() }), () => savePrefs()));
    sm.appendChild(el('span', 'note', 'If your computer is set to reduce motion, SungFluence keeps still whatever you choose here.'));
    const sp = sec(body, 'Photos');
    sp.appendChild(makeControl(prefs, T('autoPhoto', 'Set the tones of new photos for text art', { idp: 'pf-' }), () => savePrefs()));
    sp.appendChild(el('span', 'note', 'A new photo gets its black point, white point, midtones and sharpening set for text art. Reset every effect in the Photo panel gives the plain photo back.'));
    updateSettings(body);
    const s3 = sec(body, 'This computer');
    s3.appendChild(makeControl(prefs, T('gentle', 'Gentle on this computer', { idp: 'pf-' }), () => { doc.out.gentle = !!prefs.gentle; savePrefs(); }));
    s3.appendChild(el('span', 'note', 'Works in shorter bursts with longer rests, so other apps stay fast. Results take a little longer.'));
    s3.appendChild(el('span', 'note', 'Settings are saved on this computer only.'));
  });
}
$('settingsBtn').onclick = openSettings;
// Gentle on this computer is a setting of the computer, not of the picture, so it is kept with the other settings
doc.out.gentle = !!prefs.gentle;

/* ---------------- about and license ---------------- */
function openAbout() {
  const v = window.SUNGFLUENCE_VERSION || '';
  openDialog('About SungFluence ' + v, (body) => {
    body.append(el('p', null, 'SungFluence version ' + v + '. A small design studio that turns images into art made of letters.'),
      el('p', 'note', 'Free and open source software. Made by Ahmed Bilal. Copyright (C) 2026 Ahmed Bilal and contributors.'),
      el('p', 'note', 'This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for more details.'));
    const links = el('div', 'row2');
    const a1 = el('a', 'btn', 'Source code'); a1.href = 'https://github.com/datakeen/Sungfluence'; a1.target = '_blank'; a1.rel = 'noopener';
    const a2 = el('a', 'btn', 'GNU AGPL v3 license'); a2.href = 'https://www.gnu.org/licenses/agpl-3.0.html'; a2.target = '_blank'; a2.rel = 'noopener';
    const a3 = el('a', 'btn', 'LinkedIn'); a3.href = 'https://www.linkedin.com/in/abilal/'; a3.target = '_blank'; a3.rel = 'noopener';
    const a4 = el('a', 'btn', 'Send feedback'); a4.href = 'https://github.com/datakeen/Sungfluence/issues'; a4.target = '_blank'; a4.rel = 'noopener'; a4.title = 'Report a bug or share an idea on GitHub';
    links.append(a1, a2, a3, a4); body.appendChild(links);
    // the installed app: the version is right here, so is the way to look for a newer one
    if (updateBridge()) { const up = optBtn('Check for updates', () => checkForUpdates(true)); up.id = 'aboutUpdates'; links.appendChild(up); }
    body.appendChild(el('p', 'note', 'If you change SungFluence and let people use it over a network, the license asks you to offer them your changed source code too.'));
    const oc = el('div', 'sec about-credits');
    oc.append(el('span', 'sec-t', 'Open-source credits'),
      el('p', 'note', 'SungFluence is built on jsPDF, JSZip and Electron, and uses the typefaces Inter, JetBrains Mono, Oswald, Playfair Display, Noto Naskh Arabic, Noto Nastaliq Urdu and Special Elite. Thank you to everyone who made them. The sample pictures were made by the author for SungFluence.'));
    const cb = optBtn('Open-source credits and licenses', () => openCredits());
    cb.id = 'aboutCredits'; oc.appendChild(cb);
    body.appendChild(oc);
  });
}

/* ---------------- open-source credits ----------------
   NOTICE.md and every license text, from src/notices.js (made by the build from NOTICE.md and licenses/).
   The single file carries the same data inside it. Works offline. Links to a license jump to its text below. */
function withNotices(fn) {
  if (window.SUNGFLUENCE_NOTICES) return fn(window.SUNGFLUENCE_NOTICES);
  const s = document.createElement('script'); s.src = 'notices.js';
  s.onload = () => (window.SUNGFLUENCE_NOTICES ? fn(window.SUNGFLUENCE_NOTICES) : toast('The open-source credits are missing from this copy of SungFluence.'));
  s.onerror = () => toast('The open-source credits are missing from this copy of SungFluence. They are also at github.com/datakeen/Sungfluence in NOTICE.md.');
  document.head.appendChild(s);
}
function openCredits(file) {
  withNotices((N) => openDialog('Open-source credits', (body, d) => {
    d.classList.add('credits-dlg');
    const art = el('article', 'help-content credits-content');
    art.innerHTML = N.html;
    // each table sits in its own box, which scrolls sideways on a narrow screen instead of breaking words
    art.querySelectorAll('table').forEach((t) => { const w = el('div', 'credits-tbl'); t.replaceWith(w); w.appendChild(t); });
    art.appendChild(el('h2', null, 'License texts'));
    art.appendChild(el('p', null, 'The full text of every license, as it comes with each project.'));
    N.texts.forEach((t) => {
      const det = el('details', 'lic'); det.id = t.id;
      const sum = el('summary', null, t.file);
      const pre = el('pre', 'lic-text', t.text);
      det.append(sum, pre); art.appendChild(det);
    });
    art.addEventListener('click', (e) => {
      const a = e.target.closest('a'); if (!a) return;
      const href = a.getAttribute('href') || '';
      if (href.startsWith('#')) {
        e.preventDefault();
        const t = art.querySelector(href.replace(/[^#\w-]/g, ''));
        if (t) { if (t.tagName === 'DETAILS') t.open = true; t.scrollIntoView({ block: 'start' }); }
        return;
      }
      a.target = '_blank'; a.rel = 'noopener';
    });
    body.appendChild(art);
    if (file) { const t = art.querySelector('#' + CSS.escape(file)); if (t) { t.open = true; requestAnimationFrame(() => t.scrollIntoView({ block: 'start' })); } }
  }, true));
}

/* ---------------- on-canvas guides for the selected text layer: the fade shape and the spiral's reach ---------------- */
/* Distances in a fade shape are measured in picture heights (see focusDist in the engine). */
const RTL_TEXT = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
function guideLayer() {
  if (ui.tab !== 'text' || !curText().applied || doc.out.mock !== 'artboard' || ui.cropDraft || !textShown(curTextId()) || ui.compare.on) return null;
  const L = curLayer();
  if (!L || L.hidden || !activeLayers().includes(L)) return null;
  const fade = L.focus && L.focus !== 'none' && ui.open.shape;
  const spiral = L.mode === 'spiral';
  // the overall turn of the text, while its settings are open
  const turn = L.mode !== 'cloud' && turnOn(L) && ui.open.shape;
  return fade || spiral || turn ? { L, fade, spiral, turn } : null;
}
/* The turn handle sits on a circle around the middle of the artboard: straight up is no turn, and it goes round
   with the overall turn, clockwise for more. */
function turnDial(g) { return { cx: g.TW / 2, cy: g.TH / 2, r: 0.42 * Math.min(g.W, g.H) }; }
function fadeFrame(L, g) {
  const a = (L.fa || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  const cx = g.m + (L.fx ?? 0.5) * g.W, cy = g.m + (L.fy ?? 0.5) * g.H, H = g.H, asp = g.W / g.H;
  // local (x, y) in picture heights -> overlay pixels
  const at = (x, y) => [cx + (x * ca - y * sa) * H, cy + (x * sa + y * ca) * H];
  const local = (px, py) => { const X = (px - cx) / H, Y = (py - cy) / H; return [X * ca + Y * sa, -X * sa + Y * ca, X, Y]; };
  return { a, cx, cy, H, asp, at, local };
}
/* the handles of the current guides, in overlay pixels. k = screen pixels per overlay pixel */
function guideHandles(G, g, k) {
  const hs = [];
  if (G.fade) {
    const L = G.L, F = fadeFrame(L, g), fr = L.fr ?? 0.55, fs = L.fs ?? 0.45, kind = L.focus;
    const out = (fr + fs / 2) * 0.5, mid = fr * 0.5, far = 26 / k / F.H;
    hs.push({ id: 'f-move', at: [F.cx, F.cy], shape: 'dot' });
    if (kind === 'circle') {
      const s = 0.5 * Math.min(F.asp, 1);
      hs.push({ id: 'f-size', at: [F.cx, F.cy - fr * s * F.H] }, { id: 'f-soft', at: [F.cx, F.cy + (fr + fs / 2) * s * F.H] });
    } else if (kind === 'ellipse') {
      hs.push({ id: 'f-size', at: F.at(0, -mid) }, { id: 'f-width', at: F.at(mid * F.asp * (L.fe ?? 1), 0) }, { id: 'f-soft', at: F.at(0, out) }, { id: 'f-turn', at: F.at(0, -mid - far), shape: 'round', base: -Math.PI / 2 });
    } else if (kind === 'vertical') {
      hs.push({ id: 'f-size', at: F.at(0, -mid) }, { id: 'f-soft', at: F.at(0, out) }, { id: 'f-turn', at: F.at(Math.min(0.3 * F.asp, 0.45), 0), shape: 'round', base: 0 });
    } else {
      hs.push({ id: 'f-size', at: F.at(mid * F.asp, 0) }, { id: 'f-soft', at: F.at(-out * F.asp, 0) }, { id: 'f-turn', at: F.at(0, -0.3), shape: 'round', base: -Math.PI / 2 });
    }
  }
  if (G.spiral) {
    const L = G.L, R = C.spiralReach(L, g.W, g.H), cx = g.m + R.cx, cy = g.m + R.cy, a0 = (L.a0 ?? -90) * Math.PI / 180;
    const startR = L.start === 'outside' ? R.r1 : Math.max(R.r0, 14 / k), endR = L.start === 'outside' ? Math.max(R.r0, 14 / k) : R.r1;
    hs.push({ id: 's-move', at: [cx, cy], shape: 'dot' });
    // a handle beyond the artboard is pulled back to its edge, so it can always be reached
    const reach = (ang, rr) => {
      const c = Math.cos(ang), sn = Math.sin(ang);
      const tx = c > 1e-6 ? (g.TW - cx) / c : c < -1e-6 ? -cx / c : Infinity, ty = sn > 1e-6 ? (g.TH - cy) / sn : sn < -1e-6 ? -cy / sn : Infinity;
      const t = Math.min(rr, tx, ty);
      return [cx + t * c, cy + t * sn];
    };
    // the end handle points at the farthest corner, where the end circle stays on the artboard longest
    const far = Math.atan2((R.cy < g.H / 2 ? g.H : 0) - R.cy, (R.cx < g.W / 2 ? g.W : 0) - R.cx);
    hs.push({ id: 's-start', at: reach(a0, startR), shape: 'round' });
    hs.push({ id: 's-end', at: reach(L.start === 'outside' ? a0 + Math.PI : far, endR) });
  }
  if (G.turn) {
    const D = turnDial(g), a = (G.L.turnAngle || 0) * Math.PI / 180;
    hs.push({ id: 't-turn', at: [D.cx + D.r * Math.sin(a), D.cy - D.r * Math.cos(a)], shape: 'round' });
  }
  return hs;
}
function guideOverlay(g, k) {
  const G = guideLayer();
  if (!G) return '';
  const parts = [], col = '#ff9f0a', u = (px) => (px / k).toFixed(2);
  const line = (d, dash, w) => '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + (w || 1.4) + '"' + (dash ? ' stroke-dasharray="5 4"' : '') + ' vector-effect="non-scaling-stroke"/>';
  if (G.fade) {
    const L = G.L, F = fadeFrame(L, g), fr = L.fr ?? 0.55, fs = L.fs ?? 0.45, kind = L.focus, deg = (L.fa || 0);
    const rings = [[fr, false], [fr - fs / 2, true], [fr + fs / 2, true]].filter(([d]) => d > 0.005);
    for (const [d, dash] of rings) {
      if (kind === 'circle') {
        const r = d * 0.5 * Math.min(F.asp, 1) * F.H;
        parts.push('<circle cx="' + F.cx + '" cy="' + F.cy + '" r="' + r + '" fill="none" stroke="' + col + '" stroke-width="1.4"' + (dash ? ' stroke-dasharray="5 4"' : '') + ' vector-effect="non-scaling-stroke"/>');
      } else if (kind === 'ellipse') {
        const rx = d * 0.5 * F.asp * (L.fe ?? 1) * F.H, ry = d * 0.5 * F.H;
        parts.push('<ellipse cx="' + F.cx + '" cy="' + F.cy + '" rx="' + rx + '" ry="' + ry + '" transform="rotate(' + deg + ' ' + F.cx + ' ' + F.cy + ')" fill="none" stroke="' + col + '" stroke-width="1.4"' + (dash ? ' stroke-dasharray="5 4"' : '') + ' vector-effect="non-scaling-stroke"/>');
      } else {
        const big = 3 * Math.max(1, F.asp);
        for (const s of [-1, 1]) {
          const p = kind === 'vertical' ? [F.at(-big, s * d * 0.5), F.at(big, s * d * 0.5)] : [F.at(s * d * 0.5 * F.asp, -big), F.at(s * d * 0.5 * F.asp, big)];
          parts.push(line('M' + p[0].join(' ') + 'L' + p[1].join(' '), dash));
        }
      }
    }
    const turn = guideHandles(G, g, k).find((h) => h.id === 'f-turn');
    if (turn) parts.push(line('M' + F.cx + ' ' + F.cy + 'L' + turn.at.join(' '), true, 1));
  }
  if (G.spiral) {
    const L = G.L, R = C.spiralReach(L, g.W, g.H), cx = g.m + R.cx, cy = g.m + R.cy;
    if (R.r0 > 1) parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + R.r0 + '" fill="none" stroke="' + col + '" stroke-width="1.2" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>');
    parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + R.r1 + '" fill="none" stroke="' + col + '" stroke-width="1.4" vector-effect="non-scaling-stroke"/>');
    // an arrow from the start handle shows which way the text runs
    const st = guideHandles(G, g, k).find((h) => h.id === 's-start');
    const auto = RTL_TEXT.test(L.text || '') ? -1 : 1, dir = L.turn === 'cw' ? 1 : L.turn === 'ccw' ? -1 : auto;
    const rr = Math.hypot(st.at[0] - cx, st.at[1] - cy) || 1, a0 = Math.atan2(st.at[1] - cy, st.at[0] - cx), sweep = dir * Math.min(0.9, 48 / k / rr);
    const pts = []; for (let i = 0; i <= 8; i++) { const a = a0 + sweep * i / 8; pts.push((cx + rr * Math.cos(a)).toFixed(1) + ' ' + (cy + rr * Math.sin(a)).toFixed(1)); }
    const ae = a0 + sweep, ex = cx + rr * Math.cos(ae), ey = cy + rr * Math.sin(ae), tx = -Math.sin(ae) * dir, ty = Math.cos(ae) * dir, hl = 7 / k;
    parts.push(line('M' + pts.join('L'), false, 2));
    parts.push('<path d="M' + (ex - tx * hl - ty * hl * 0.7) + ' ' + (ey - ty * hl + tx * hl * 0.7) + 'L' + ex + ' ' + ey + 'L' + (ex - tx * hl + ty * hl * 0.7) + ' ' + (ey - ty * hl - tx * hl * 0.7) + '" fill="none" stroke="' + col + '" stroke-width="2" vector-effect="non-scaling-stroke"/>');
  }
  if (G.turn) {
    const D = turnDial(g), h = guideHandles(G, g, k).find((q) => q.id === 't-turn'), deg = Math.round(G.L.turnAngle || 0);
    parts.push(line('M' + D.cx + ' ' + D.cy + 'L' + h.at.join(' '), true, 1));
    parts.push('<circle cx="' + D.cx + '" cy="' + D.cy + '" r="' + u(2.5) + '" fill="' + col + '"/>');
    // the angle, beside the handle on the side away from the middle
    const ox = h.at[0] >= D.cx ? 1 : -1;
    parts.push('<text x="' + (h.at[0] + ox * 10 / k) + '" y="' + (h.at[1] - 8 / k) + '" font-size="' + u(11) + '" font-family="system-ui, sans-serif" font-weight="600" fill="#fff" stroke="rgba(0,0,0,.55)" stroke-width="' + u(3) + '" paint-order="stroke" text-anchor="' + (ox > 0 ? 'start' : 'end') + '">' + (deg > 0 ? '+' : '') + deg + '°</text>');
  }
  // lines stay on the artboard; handles may sit just outside it
  const lines = '<defs><clipPath id="guideClip"><rect x="0" y="0" width="' + g.TW + '" height="' + g.TH + '"/></clipPath></defs><g clip-path="url(#guideClip)">' + parts.join('') + '</g>';
  parts.length = 0;
  for (const h of guideHandles(G, g, k)) {
    const [x, y] = h.at;
    if (h.shape === 'dot') parts.push('<circle cx="' + x + '" cy="' + y + '" r="' + u(6) + '" fill="' + col + '" stroke="#fff" stroke-width="1.5" vector-effect="non-scaling-stroke"><title>Drag to move</title></circle>');
    else if (h.shape === 'round') parts.push('<circle cx="' + x + '" cy="' + y + '" r="' + u(5) + '" fill="#fff" stroke="' + col + '" stroke-width="2" vector-effect="non-scaling-stroke"><title>' + (h.id === 's-start' ? 'Drag: where the text starts' : h.id === 't-turn' ? 'Drag to turn the text. Hold Shift for 15° steps' : 'Drag to turn') + '</title></circle>');
    else { const s = 9 / k; parts.push('<rect x="' + (x - s / 2) + '" y="' + (y - s / 2) + '" width="' + s + '" height="' + s + '" fill="#fff" stroke="' + col + '" stroke-width="2" vector-effect="non-scaling-stroke"><title>' + ({ 'f-size': 'Drag to change the size', 'f-width': 'Drag to change the width', 'f-soft': 'Drag to change the softness', 's-end': 'Drag: where the text ends' })[h.id] + '</title></rect>'); }
  }
  return '<g class="guide">' + lines + parts.join('') + '</g>';
}
function guideHit(p) {
  const G = guideLayer();
  if (!G) return null;
  const g = artGeom();
  // the last handles drawn are on top
  return guideHandles(G, g, p.k).reverse().find((h) => Math.hypot(h.at[0] - p.ax, h.at[1] - p.ay) < 10 / p.k) || null;
}
function guideDown(p) {
  const h = guideHit(p);
  if (!h) return false;
  const G = guideLayer();
  drag = { kind: 'guide', id: h.id, L: G.L, off: [h.at[0] - p.ax, h.at[1] - p.ay], base: h.base || 0 };
  return true;
}
function guideMove(p, e) {
  const d = drag, L = d.L, g = artGeom();
  const ax = p.ax + d.off[0], ay = p.ay + d.off[1];
  const fu = (ax - g.m) / g.W, fv = (ay - g.m) / g.H;
  const snap = (deg) => e.shiftKey ? Math.round(deg / 15) * 15 : Math.round(deg);
  if (d.id === 't-turn') {
    // whole degrees; Shift gives 15° steps, as every other turn does
    const D = turnDial(g), deg = Math.atan2(ax - D.cx, D.cy - ay) * 180 / Math.PI;
    L.turnAngle = clamp(snap(deg), -180, 180);
  } else if (d.id === 'f-move') { L.fx = +clamp(fu, 0, 1).toFixed(3); L.fy = +clamp(fv, 0, 1).toFixed(3); }
  else if (d.id === 's-move') { L.cx = +clamp(fu, 0, 1).toFixed(3); L.cy = +clamp(fv, 0, 1).toFixed(3); }
  else if (d.id.startsWith('f-')) {
    const F = fadeFrame(L, g), [x, y, X, Y] = F.local(ax, ay), fr = L.fr ?? 0.55;
    const circ = L.focus === 'circle', col = L.focus === 'horizontal';
    // the distance this pointer would have in the fade's own measure
    const dist = circ ? Math.hypot(X, Y) / (0.5 * Math.min(F.asp, 1)) : col ? Math.abs(x) / (0.5 * F.asp) : Math.abs(y) / 0.5;
    if (d.id === 'f-size') L.fr = +clamp(dist, 0.05, 1.6).toFixed(3);
    else if (d.id === 'f-soft') L.fs = +clamp(2 * (dist - fr), 0.02, 1.2).toFixed(3);
    else if (d.id === 'f-width') L.fe = +clamp(Math.abs(x) / (0.5 * F.asp * fr), 0.2, 3).toFixed(3);
    else if (d.id === 'f-turn') {
      let deg = (Math.atan2(Y, X) - d.base) * 180 / Math.PI;
      // the shapes look the same after half a turn, so keep the angle between -90 and 90
      while (deg > 90) deg -= 180;
      while (deg < -90) deg += 180;
      L.fa = snap(deg);
    }
  } else {
    const R = C.spiralReach(L, g.W, g.H), cx = g.m + R.cx, cy = g.m + R.cy;
    const r = Math.hypot(ax - cx, ay - cy) / R.maxR, ang = Math.atan2(ay - cy, ax - cx) * 180 / Math.PI;
    const inner = (d.id === 's-start') === (L.start !== 'outside');
    if (inner) L.r0 = +clamp(r < 0.03 ? 0 : r, 0, Math.max(0, (L.r1 ?? 1) - 0.03)).toFixed(3);
    else L.r1 = +clamp(r, Math.max(0.05, (L.r0 || 0) + 0.03), 1).toFixed(3);
    if (d.id === 's-start') L.a0 = snap(ang);
  }
  // the sliders in the panel follow the handle while it moves
  (GUIDE_KEYS[d.id] || []).forEach(syncSlider);
  drawOverlay();
  scheduleText(90);
}
function guideEnd() { queueHistory(); buildControls(); }
/* the settings each handle changes, so their sliders can follow a drag */
const GUIDE_KEYS = { 't-turn': ['turnAngle'], 'f-move': ['fx', 'fy'], 's-move': ['cx', 'cy'], 'f-size': ['fr'], 'f-soft': ['fs'], 'f-width': ['fe'], 'f-turn': ['fa'], 's-start': ['r0', 'r1', 'a0'], 's-end': ['r0', 'r1'] };
/* moves the panel's slider for key to the value it has now, during a drag on the picture. Only the slider and its
   number change, so the drag stays quick; the panel is built again when the drag ends. */
function syncSlider(key) { const i = document.getElementById('c-' + key); if (i && i.__sync) i.__sync(); }
