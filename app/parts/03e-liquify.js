/* ===================== Part 3e: Liquify, brushing the photo into new shapes ===================== */
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Strokes live in doc.photo.liquify, so undo, autosave and project files keep them:
//   { m: mode, r: radius as a share of the photo's long side, s: strength 0..1, pts: [[x, y], ...] in 0..1 photo units }
// A point may carry a third number, the pen pressure (0..1), when a pen drew it.
// A displacement field on a coarse grid (LIQ_GRID cells along the long side) is built from the strokes.
// For every pixel it says where to read the photo from, so it is an inverse mapping, like the bulge and twirl.
// Each brush dab composes with what is already there: new(p) = d + old(p + d).
// Freeze and Thaw strokes paint a mask on the same grid (fz, 0 free to 1 frozen). Later strokes leave frozen parts
// alone, Restore and Smooth included. Thaw all is a stroke too ({ m: 'thawAll', pts: [] }), so replaying the list
// in order always gives the same photo.
// While a brush is down, the photo view shows a quick copy: the photo as it shows without Liquify, pushed through
// the field (liqLiveView), or the real photo at a smaller size when that copy cannot stand for it (liqSlowView).
// When the brush lets go, the photo is worked out at full size in short slices, and the photo view and text art follow.

const LIQ_GRID = 256;
const LIQ_MODES = [['push', 'Push'], ['bloat', 'Bloat'], ['pucker', 'Pucker'], ['twirlR', 'Twirl right'], ['twirlL', 'Twirl left'], ['smooth', 'Smooth'], ['restore', 'Restore']];
const LIQ_MASKS = [['freeze', 'Freeze'], ['thaw', 'Thaw']];
const LIQ_MASK = { freeze: 1, thaw: 1, thawAll: 1 };
let liqField = null; // { key, gw, gh, dx, dy, fz } in grid cells
/* true when a stroke moves the photo; Freeze and Thaw alone leave it as it is */
const liqOn = (P) => Array.isArray(P.liquify) && P.liquify.some((s) => !LIQ_MASK[s.m]);
// the brush of the last stroke is in the key too, so a stroke made again in the same place with another brush is new
const liqKey = (L) => { const s = L.length ? L[L.length - 1] : null; return L.length + ':' + L.reduce((n, q) => n + q.pts.length, 0) + ':' + (s && s.pts.length ? s.pts.slice(-1).join(',') : '') + (s ? ':' + s.m + ',' + s.r + ',' + s.s : ''); };
function liqNewField() {
  const big = Math.max(iw, ih);
  const gw = Math.max(2, Math.round(LIQ_GRID * iw / big)), gh = Math.max(2, Math.round(LIQ_GRID * ih / big));
  return { key: '', gw, gh, dx: new Float32Array(gw * gh), dy: new Float32Array(gw * gh), fz: new Float32Array(gw * gh) };
}
function liqSample(F, a, x, y) {
  const fx = clamp(x, 0, F.gw - 1.001), fy = clamp(y, 0, F.gh - 1.001), x0 = fx | 0, y0 = fy | 0, ax = fx - x0, ay = fy - y0, i = y0 * F.gw + x0;
  return (a[i] * (1 - ax) + a[i + 1] * ax) * (1 - ay) + (a[i + F.gw] * (1 - ax) + a[i + F.gw + 1] * ax) * ay;
}
/* one dab of the brush at (cx, cy) in 0..1 units; v is the drag direction for Push */
function liqDab(F, mode, cx, cy, r, s, v) {
  const big = Math.max(F.gw, F.gh), R = Math.max(1.5, r * big), X = cx * (F.gw - 1), Y = cy * (F.gh - 1);
  const x0 = Math.max(0, Math.floor(X - R)), x1 = Math.min(F.gw - 1, Math.ceil(X + R)), y0 = Math.max(0, Math.floor(Y - R)), y1 = Math.min(F.gh - 1, Math.ceil(Y + R));
  if (mode === 'freeze' || mode === 'thaw') {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * F.gw + x, q = ((x - X) * (x - X) + (y - Y) * (y - Y)) / (R * R);
      if (q >= 1) continue;
      const f = Math.min(1, (1 - q) * (1 - q) * s * 2);
      F.fz[i] = mode === 'freeze' ? F.fz[i] + (1 - F.fz[i]) * f : F.fz[i] * (1 - f);
    }
    return;
  }
  // the part of the grid this dab changes, so the quick view works out only that part again (liqLiveView)
  const D = F.dirty;
  if (!D) F.dirty = [x0, y0, x1, y1];
  else { if (x0 < D[0]) D[0] = x0; if (y0 < D[1]) D[1] = y0; if (x1 > D[2]) D[2] = x1; if (y1 > D[3]) D[3] = y1; }
  const ndx = new Float32Array((x1 - x0 + 1) * (y1 - y0 + 1)), ndy = new Float32Array(ndx.length);
  const vx = v ? v[0] * (F.gw - 1) : 0, vy = v ? v[1] * (F.gh - 1) : 0;
  // Smooth: running sums over the brush box (plus the 7 x 7 reach) once per dab, so each cell's average is four reads
  let sat = null;
  const bx0 = Math.max(0, x0 - 3), bx1 = Math.min(F.gw - 1, x1 + 3), by0 = Math.max(0, y0 - 3), by1 = Math.min(F.gh - 1, y1 + 3), SW = bx1 - bx0 + 2;
  if (mode === 'smooth') {
    const SH = by1 - by0 + 2, sx = new Float64Array(SW * SH), sy = new Float64Array(SW * SH);
    for (let y = by0; y <= by1; y++) {
      let rx = 0, ry = 0;
      const r = (y - by0 + 1) * SW, up = r - SW;
      for (let x = bx0; x <= bx1; x++) { const j = y * F.gw + x, c = x - bx0 + 1; rx += F.dx[j]; ry += F.dy[j]; sx[r + c] = sx[up + c] + rx; sy[r + c] = sy[up + c] + ry; }
    }
    sat = [sx, sy];
  }
  let k = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++, k++) {
    const i = y * F.gw + x, ox = x - X, oy = y - Y, q = (ox * ox + oy * oy) / (R * R);
    // outside the brush, or frozen: the field stays as it is
    const f = q >= 1 ? 0 : (1 - q) * (1 - q) * (1 - F.fz[i]);
    if (f <= 0) { ndx[k] = F.dx[i]; ndy[k] = F.dy[i]; continue; }
    if (mode === 'restore') { const keep = 1 - f * s * 0.35; ndx[k] = F.dx[i] * keep; ndy[k] = F.dy[i] * keep; continue; }
    if (mode === 'smooth') {
      // each point moves toward the average of its neighbors, so kinks and ripples relax and the shape stays
      const ua = Math.max(0, x - 3) - bx0, ub = Math.min(F.gw - 1, x + 3) - bx0 + 1, va = (Math.max(0, y - 3) - by0) * SW, vb = (Math.min(F.gh - 1, y + 3) - by0 + 1) * SW;
      const c = (ub - ua) * (vb - va) / SW, [sx, sy] = sat;
      const ax = sx[vb + ub] - sx[va + ub] - sx[vb + ua] + sx[va + ua], ay = sy[vb + ub] - sy[va + ub] - sy[vb + ua] + sy[va + ua];
      const t = Math.min(1, f * s * 0.9);
      ndx[k] = F.dx[i] + (ax / c - F.dx[i]) * t; ndy[k] = F.dy[i] + (ay / c - F.dy[i]) * t;
      continue;
    }
    let dx = 0, dy = 0;
    if (mode === 'push') { dx = -vx * f * s; dy = -vy * f * s; }
    else if (mode === 'bloat' || mode === 'pucker') { const g = (mode === 'bloat' ? -1 : 1) * f * s * 0.12; dx = ox * g; dy = oy * g; }
    else { const a = (mode === 'twirlR' ? -1 : 1) * f * s * 0.18, ca = Math.cos(a), sa = Math.sin(a); dx = ox * ca - oy * sa - ox; dy = ox * sa + oy * ca - oy; }
    ndx[k] = dx + liqSample(F, F.dx, x + dx, y + dy); ndy[k] = dy + liqSample(F, F.dy, x + dx, y + dy);
  }
  k = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++, k++) { const i = y * F.gw + x; F.dx[i] = ndx[k]; F.dy[i] = ndy[k]; }
}
/* every dab of one stroke, spaced along the path; Bloat, Pucker and Twirl also repeat where the brush rested.
   A pen's pressure, when the points carry it, scales the strength from one point to the next.
   from and to: the points to add, by default from the first to the last. */
function liqStroke(F, st, from, to) {
  if (st.m === 'thawAll') { F.fz.fill(0); return; }
  const step = Math.max(0.004, st.r * 0.25), pr = (q) => (q.length > 2 ? q[2] : 1);
  for (let j = Math.max(0, from || 0); j < Math.min(st.pts.length, to ?? st.pts.length); j++) {
    const p = st.pts[j], prev = j ? st.pts[j - 1] : p;
    const d = Math.hypot(p[0] - prev[0], p[1] - prev[1]), p0 = pr(prev), p1 = pr(p);
    if (st.m === 'push') {
      if (!j) continue;
      const n = Math.max(1, Math.ceil(d / step));
      for (let t = 1; t <= n; t++) liqDab(F, 'push', prev[0] + (p[0] - prev[0]) * t / n, prev[1] + (p[1] - prev[1]) * t / n, st.r, st.s * (p0 + (p1 - p0) * t / n), [(p[0] - prev[0]) / n, (p[1] - prev[1]) / n]);
    } else {
      const n = j ? Math.max(1, Math.ceil(d / step)) : 1;
      for (let t = 1; t <= n; t++) liqDab(F, st.m, prev[0] + (p[0] - prev[0]) * t / n, prev[1] + (p[1] - prev[1]) * t / n, st.r, st.s * (p0 + (p1 - p0) * t / n));
    }
  }
}
/* The fields of the last few lists of strokes, found by the whole list, so undo and redo find the field of a step
   without working out every stroke again. A kept field never changes: a new stroke works on a copy (liqApplyLive). */
const liqFields = new Map();
const liqFieldId = (L, dims) => dims + '|' + JSON.stringify(L);
function liqKeep(F, L, dims = iw + 'x' + ih) {
  const id = liqFieldId(L, dims);
  liqFields.delete(id); liqFields.set(id, F);
  while (liqFields.size > 8) liqFields.delete(liqFields.keys().next().value);
}
const liqCopy = (F) => ({ key: F.key, gw: F.gw, gh: F.gh, dx: F.dx.slice(), dy: F.dy.slice(), fz: F.fz.slice(), dirty: null });
/* the field for the strokes of P when it is at hand: the one in use, or a kept one. null when it must be worked out. */
function liqFieldAt(P) {
  const dims = iw + 'x' + ih;
  if (liqField && liqField.key === liqKey(P.liquify) + '|' + dims) return liqField;
  const F = liqFields.get(liqFieldId(P.liquify, dims));
  // a stroke being painted keeps its own field
  if (F && !(drag && drag.kind === 'liquify')) liqField = F;
  return F || null;
}
/* A field being worked out from its strokes, one point at a time: { id, L, dims, F, i, j }. A job that needs this
   field, or the field of these strokes and more after them, goes on from where the last one stopped. So a stroke
   started while an undo is still being worked out does not start again from the first stroke (liqStartField). */
let liqBuild = null;
function* liqRun(B) {
  while (B.i < B.L.length) {
    const st = B.L[B.i];
    liqStroke(B.F, st, B.j, B.j + 1);
    if (++B.j >= Math.max(1, st.pts.length)) { B.i++; B.j = 0; }
    yield { stage: 'Liquify', p: 0 };
  }
  if (liqBuild === B) liqBuild = null;
  if (!B.F.key) { B.F.key = liqKey(B.L) + '|' + B.dims; liqKeep(B.F, B.L, B.dims); }
  return B.F;
}
/* the field for the strokes of P: at hand, or worked out one point at a time, in short slices. It starts from the
   field being worked out for the first of these strokes (liqBuild), or from the kept field of all but the last. */
function* liqFieldGen(P) {
  const at = liqFieldAt(P);
  if (at) return at;
  // a copy of the strokes: a turn or flip while this runs changes the strokes in place, and must not mix two lists
  const dims = iw + 'x' + ih, json = JSON.stringify(P.liquify), L = JSON.parse(json), B = liqBuild;
  const n = B && B.dims === dims && B.L.length <= L.length ? B.L.length : -1;
  let F, from;
  if (n >= 0 && B.id === (n === L.length ? dims + '|' + json : liqFieldId(L.slice(0, n), dims))) { F = yield* liqRun(B); from = n; }
  else {
    const pre = L.length > 1 ? liqFields.get(liqFieldId(L.slice(0, -1), dims)) : null;
    if (pre) { F = pre; from = L.length - 1; }
    else { liqBuild = { id: dims + '|' + json, L, dims, F: liqNewField(), i: 0, j: 0 }; F = yield* liqRun(liqBuild); from = L.length; }
  }
  if (from < L.length) {
    // the strokes after those, on a copy, so the kept field stays as it is
    F = liqCopy(F);
    for (let i = from; i < L.length; i++) for (let j = 0; j < Math.max(1, L[i].pts.length); j++) { liqStroke(F, L[i], j, j + 1); yield { stage: 'Liquify', p: 0 }; }
    F.key = liqKey(L) + '|' + dims; liqKeep(F, L, dims);
  }
  if (!(drag && drag.kind === 'liquify')) liqField = F;
  return F;
}
function liqFieldFor(P) { return drain(liqFieldGen(P)); }
/* ---------------- the photo through the field ---------------- */
/* How w x h output pixels sit on the field along one side: pixel x is at grid place a + x * b. The pixel it reads
   is moved by the field (k pixels for one grid cell) and kept between lo and hi, the photo's own pixels. */
function liqAxis(a, b, n, cells) { return { a, b, k: 1 / b, lo: Math.max(0, -a / b), hi: Math.min(n - 1.001, (cells - 1 - a) / b) }; }
/* the grid cell and the share of the next one for every column, worked out once for all the rows */
function liqMap(F, w, h, X, Y) {
  const ci = new Int32Array(w), ct = new Float64Array(w), con = new Uint8Array(w), top = F.gw - 1.001;
  for (let x = 0; x < w; x++) {
    const g = X.a + x * X.b, c = g < 0 ? 0 : g > top ? top : g;
    con[x] = g > -1e-6 && g < F.gw - 1 + 1e-6 ? 1 : 0; ci[x] = c | 0; ct[x] = c - (c | 0);
  }
  return { gw: F.gw, gh: F.gh, w, h, X, Y, ci, ct, con, rdx: new Float64Array(F.gw), rdy: new Float64Array(F.gw) };
}
/* Rows y0 to y1 (columns x0 to x1, or all) of the output o: every pixel reads the source s (RGBA, the same size)
   where the field says, with bilinear sampling. Rows and pixels the field does not move are copied. A plain
   function, so the browser can speed the loop up (see readRange in the engine). */
function liqWarpRows(F, s, o, M, y0, y1, x0, x1) {
  const { w, X, Y, ci, ct, con, rdx, rdy } = M, gw = F.gw, gh = F.gh, DX = F.dx, DY = F.dy, w4 = w * 4, top = gh - 1.001;
  const kx = X.k, ky = Y.k, lox = X.lo, hix = X.hi, loy = Y.lo, hiy = Y.hi, xa = x0 || 0, xb = x1 ?? w;
  for (let y = y0; y < y1; y++) {
    const gy = Y.a + y * Y.b;
    let moved = false;
    if (gy > -1e-6 && gy < gh - 1 + 1e-6) {
      // the field along this row, so each pixel needs only the step across
      const c = gy < 0 ? 0 : gy > top ? top : gy, j = c | 0, t = c - j, r0 = j * gw, r1 = r0 + gw;
      for (let i = 0; i < gw; i++) {
        const a = DX[r0 + i] * (1 - t) + DX[r1 + i] * t, b = DY[r0 + i] * (1 - t) + DY[r1 + i] * t;
        rdx[i] = a; rdy[i] = b; if (a !== 0 || b !== 0) moved = true;
      }
    }
    let i = y * w4 + xa * 4;
    if (!moved) { o.set(s.subarray(i, y * w4 + xb * 4), i); continue; }
    for (let x = xa; x < xb; x++, i += 4) {
      let ddx = 0, ddy = 0;
      if (con[x]) { const c = ci[x], t = ct[x]; ddx = rdx[c] + (rdx[c + 1] - rdx[c]) * t; ddy = rdy[c] + (rdy[c + 1] - rdy[c]) * t; }
      if (ddx === 0 && ddy === 0) { o[i] = s[i]; o[i + 1] = s[i + 1]; o[i + 2] = s[i + 2]; o[i + 3] = s[i + 3]; continue; }
      let fx = x + ddx * kx, fy = y + ddy * ky;
      fx = fx < lox ? lox : fx > hix ? hix : fx; fy = fy < loy ? loy : fy > hiy ? hiy : fy;
      const xx = fx | 0, yy = fy | 0, ax = fx - xx, ay = fy - yy, bx = 1 - ax, by = 1 - ay, p = (yy * w + xx) * 4, q = p + w4;
      o[i] = (s[p] * bx + s[p + 4] * ax) * by + (s[q] * bx + s[q + 4] * ax) * ay;
      o[i + 1] = (s[p + 1] * bx + s[p + 5] * ax) * by + (s[q + 1] * bx + s[q + 5] * ax) * ay;
      o[i + 2] = (s[p + 2] * bx + s[p + 6] * ax) * by + (s[q + 2] * bx + s[q + 6] * ax) * ay;
      o[i + 3] = (s[p + 3] * bx + s[p + 7] * ax) * by + (s[q + 3] * bx + s[q + 7] * ax) * ay;
    }
  }
}
const LIQ_BAND = 1 << 16;   // pixels in one slice, a few milliseconds of work
/* the photo's pixels at w x h, read once and kept for the next stroke: the full size, and the smaller ones of
   liqSlowView. The three used last are kept. */
const liqPix = new Map();
function* liqPixelsGen(img, w, h) {
  const key = imgVer + '|' + w + 'x' + h, hit = liqPix.get(key);
  if (hit && hit.img === img) { liqPix.delete(key); liqPix.set(key, hit); return hit.d; }
  const c = mk(w, h), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, w, h);
  const d = new Uint8ClampedArray(w * h * 4), band = Math.max(1, Math.floor(LIQ_BAND / w));
  for (let y = 0; y < h; y += band) {
    yield { stage: 'Liquify', p: 0.3 * y / h };
    d.set(x.getImageData(0, y, w, Math.min(band, h - y)).data, y * w * 4);
  }
  while (liqPix.size > 2) liqPix.delete(liqPix.keys().next().value);
  liqPix.set(key, { img, d });
  return d;
}
/* the photo pushed through the field, at w × h, in short slices. A field at hand or worked out here never changes
   (a new stroke works on a copy), so it can be read across the slices. */
function* liquifyGen(img, w, h, P) {
  const F = yield* liqFieldGen(P);
  const s = yield* liqPixelsGen(img, w, h), o = new ImageData(w, h);
  const M = liqMap(F, w, h, liqAxis(0, (F.gw - 1) / Math.max(1, w - 1), w, F.gw), liqAxis(0, (F.gh - 1) / Math.max(1, h - 1), h, F.gh));
  const band = Math.max(1, Math.floor(LIQ_BAND / w));
  for (let y = 0; y < h; y += band) {
    liqWarpRows(F, s, o.data, M, y, Math.min(h, y + band));
    yield { stage: 'Liquify', p: 0.3 + 0.7 * (y + band) / h };
  }
  const c = mk(w, h); c.getContext('2d').putImageData(o, 0, 0);
  return c;
}
/* the size Liquify works the photo out at, as photoSrc asks for it: at most 1600 px on the long side */
function liqWorkSize(cap) {
  const k = Math.min(1, cap / Math.max(iw, ih)), W = Math.max(1, Math.round(iw * k)), H = Math.max(1, Math.round(ih * k)), q = Math.min(1, 1600 / Math.max(W, H));
  return [Math.round(W * q), Math.round(H * q)];
}
let liqDone = null;   // { key, img, c }: the last photo worked out through the field
// Freeze and Thaw strokes after the last bending one leave the photo as it is, so they are not in the key (liqShaping)
const liqDoneKey = (w, h, P) => liqKey(liqShaping(P.liquify)) + '|' + w + 'x' + h + '|' + iw + 'x' + ih + '|' + imgVer;
/* the photo pushed through the field, at w × h: the copy made when the last stroke ended, or worked out now */
function liquifyCanvas(img, w, h, P) {
  const key = liqDoneKey(w, h, P);
  if (liqDone && liqDone.key === key && liqDone.img === img) return liqDone.c;
  const c = drain(liquifyGen(img, w, h, P));
  liqDone = { key, img, c };
  return c;
}

/* ---------------- the quick view while a brush is down ---------------- */
/* The photo with every setting but Liquify, at the size of the quick photo view (800 px), as RGBA. It is pushed
   through the field on every frame of a stroke, which takes a few milliseconds, where working the whole photo out
   again took a few hundred. Kept until a setting of the photo, the crop or the picture changes. */
let liqLive = null;
const liqLiveKey = () => imgVer + '|' + iw + 'x' + ih + '|' + photoLook();
function liqLiveMake(key, t, cr) {
  const n = t.w * t.h, base = new Uint8ClampedArray(n * 4);
  rgbaRange(t, base, 0, n);
  return { key, img: origImg, w: t.w, h: t.h, cr, base, out: new ImageData(t.w, t.h), c: mk(t.w, t.h), M: null, F: null, v: null };
}
function* liqLiveGen(key, cr, P0) {
  const t = yield* C.treatGen(yield* C.prepareGen(origImg, 800, cr), Object.assign({}, P0, { feather: 0 }));
  return liqLiveMake(key, yield* finishSrcGen(t, P0, false), cr);
}
/* the copy for the quick view, or null while it is still being made. While no stroke has bent the photo, the copy
   text art reads is this photo already. Otherwise the copy is worked out in short slices, and the frames until it
   is ready use liqSlowView. peek: only the copy at hand, and no job to make one. */
function liqLiveFor(peek) {
  const key = liqLiveKey();
  if (liqLive && liqLive.key === key && liqLive.img === origImg) return liqLive;
  if (src && baseFrom === origImg && srcLook === photoLook()) { liqLive = liqLiveMake(key, src, Object.assign({}, cropRect())); return liqLive; }
  if (peek) return null;
  if (!jobs.liqview || jobs.liqview.key !== key) {
    const P0 = Object.assign({}, doc.photo, { liquify: [] });
    runJob('liqview', liqLiveGen(key, Object.assign({}, cropRect()), P0), (B) => { if (B.key === liqLiveKey() && B.img === origImg) liqLive = B; }).key = key;
  }
  return null;
}
/* The quick view is the photo as it shows without Liquify, pushed through the field. That is what the finished
   photo looks like, unless something on the photo is tied to places on it: shapes drawn on the photo, Bulge and
   Twirl, a vignette or pixelate. Then liqSlowView works the real photo out on each frame. */
const liqLiveOK = () => !warpOn(doc.photo) && !doc.photo.vignette && !(doc.photo.pixelate >= 1) && !doc.objects.some((o) => isPhotoObj(o) && !o.hidden);
function liqLiveView(B) {
  const F = liqField;
  if (!F) return;
  if (!B.M || B.M.gw !== F.gw || B.M.gh !== F.gh) {
    // a pixel of the view is at its middle on the photo, in grid cells; the crop decides which part of the photo it shows
    const sx = B.cr.x * iw, sy = B.cr.y * ih, sw = B.cr.w * iw, sh = B.cr.h * ih;
    const bx = sw / B.w / iw * (F.gw - 1), by = sh / B.h / ih * (F.gh - 1);
    B.M = liqMap(F, B.w, B.h, liqAxis((sx / iw) * (F.gw - 1) + bx / 2, bx, B.w, F.gw), liqAxis((sy / ih) * (F.gh - 1) + by / 2, by, B.h, F.gh));
    B.F = null;
  }
  // only the part of the grid the brush changed since the last frame is worked out again; the rest is kept
  const D = B.F === F ? F.dirty : [0, 0, F.gw - 1, F.gh - 1];
  if (D) {
    const { X, Y } = B.M;
    const from = (A, c, n) => clamp(Math.floor((c - 1 - A.a) / A.b), 0, n), to = (A, c, n) => clamp(Math.ceil((c + 1 - A.a) / A.b) + 1, 0, n);
    const xa = from(X, D[0], B.w), xb = to(X, D[2], B.w), ya = from(Y, D[1], B.h), yb = to(Y, D[3], B.h);
    if (xb > xa && yb > ya) {
      liqWarpRows(F, B.base, B.out.data, B.M, ya, yb, xa, xb);
      B.c.getContext('2d').putImageData(B.out, 0, 0, xa, ya, xb - xa, yb - ya);
    }
  }
  B.F = F; F.dirty = null;
  const g = photoViewGeom();
  if (!B.v || B.v.width !== g.W || B.v.height !== g.H) B.v = mk(g.W, g.H);
  B.v.getContext('2d').drawImage(B.c, 0, 0, g.W, g.H);
  setPhotoView(B.v, g, true);
  compose();
}
/* When the quick view cannot show this photo, or its copy is not ready yet: the real photo, worked out at a smaller
   size on each frame. The size follows how long a frame takes, so the brush keeps up on a slower computer too. */
let liqSlowSide = 400;
function liqSlowView() {
  const t0 = performance.now(), g = photoViewGeom(), P = doc.photo;
  ui.liqFast = liqSlowSide;
  photoSrcCache = null;
  const q = finishSrc(C.treat(C.prepare(photoSrc(), 800, cropRect()), Object.assign({}, P, { feather: 0 })), P, false);
  setPhotoView(drain(photoDrawGen(q, g.W, g.H)), g, true);
  compose();
  // the work grows with the number of pixels: aim at about 45 ms a frame, and change the size only when a frame
  // takes less than 30 or more than 60 ms
  const dt = performance.now() - t0;
  if (dt < 30 || dt > 60) liqSlowSide = clamp(Math.round(liqSlowSide * Math.sqrt(45 / Math.max(1, dt)) / 40) * 40, 240, 720);
}
/* one frame of a stroke that bends the photo. peek: no job to make the copy for the quick view (liqLiveFor) */
function liqDrawFrame(peek) {
  const B = liqLiveOK() ? liqLiveFor(peek) : null;
  if (B) liqLiveView(B); else liqSlowView();
}

/* ---------------- the tool ---------------- */
let liqHold = null, liqFrame = 0, liqDirty = false;
function liqBrushR(p) { return ui.liquify.size / 2 / p.k / imgScale(artGeom()) / Math.max(iw, ih); }
/* a point in 0..1 photo units; with a pen (and Pen pressure on) the pressure comes as a third number */
function liqPoint(p, e) {
  const [ix, iy] = toImg(p), q = [+clamp(ix / iw, 0, 1).toFixed(5), +clamp(iy / ih, 0, 1).toFixed(5)];
  if (e && e.pointerType === 'pen') {
    if (!ui.liquify.penSeen) { ui.liquify.penSeen = true; buildOptbar(); }
    if (ui.liquify.pressure !== false && e.pressure > 0) q.push(+clamp(e.pressure, 0.05, 1).toFixed(3));
  }
  return q;
}
/* Alt gives the opposite brush: Restore for the shaping ones, Thaw for Freeze and Freeze for Thaw */
const liqAltMode = (m) => (m === 'freeze' ? 'thaw' : m === 'thaw' ? 'freeze' : 'restore');
function liqDown(p, e) {
  if (!doc.photo.visible) setView('photo');
  // the step the last stroke left waiting is saved now, so its timer cannot save this stroke half made
  clearTimeout(histTimer); commitHistory();
  if (!Array.isArray(doc.photo.liquify)) doc.photo.liquify = [];
  const mode = e.altKey ? liqAltMode(ui.liquify.mode) : ui.liquify.mode;
  // a stroke that bends the photo takes over from the work the last one left: the photo at full size, the sharp
  // view and text art all follow when this one ends. A new crop or turn still being worked out keeps its shape on
  // the artboard meanwhile, as the artboard takes its shape from the crop and the picture's size (boardAspect).
  if (!LIQ_MASK[mode]) { if (jobs.liquify) { jobs.liquify.cancelled = true; delete jobs.liquify; } stopPhotoJobs(); hudUpdate(); }
  const st = { m: mode, r: +liqBrushR(p).toFixed(5), s: ui.liquify.strength, pts: [liqPoint(p, e)] };
  doc.photo.liquify.push(st);
  drag = { kind: 'liquify', st, last: [p.cx, p.cy] };
  liqApplyLive(st, 0);
  // holding still keeps bloating, puckering, twirling or freezing, as in other editors
  clearInterval(liqHold);
  if (mode !== 'push') liqHold = setInterval(() => { if (!drag || drag.st !== st) { clearInterval(liqHold); return; } st.pts.push(st.pts[st.pts.length - 1].slice()); liqApplyLive(st, st.pts.length - 1); }, 70);
}
function liqMove(p, e) {
  const st = drag.st, q = liqPoint(p, e), last = st.pts[st.pts.length - 1];
  if (Math.hypot(q[0] - last[0], q[1] - last[1]) < st.r * 0.08) return;
  st.pts.push(q);
  liqApplyLive(st, st.pts.length - 1);
}
/* adds the dabs from point 'from' on to the field; the picture follows on the next frame */
function liqApplyLive(st, from) {
  if (from === 0 && !liqStartField(st)) return;
  // the points wait in the stroke until the field of the strokes before it is in (liqStartField)
  if (drag && drag.wait) return;
  liqStroke(liqField, st, from);
  liqField.key = liqKey(doc.photo.liquify) + '|' + iw + 'x' + ih;
  liqDirty = true;
  if (!liqFrame) liqFrame = requestAnimationFrame(liqDrawLive);
}
/* The field a new stroke starts from holds every stroke before it. The stroke works on a copy, so the field kept for
   those strokes stays as it is, for undo. That field is at hand, or worked out within a few milliseconds. When it
   takes longer (a stroke started while an undo of many strokes is still being worked out), a job works it out in
   short slices, and the stroke's points wait for it; then they all show at once. Returns false while they wait. */
function liqStartField(st) {
  const d = drag, gen = liqFieldGen({ liquify: doc.photo.liquify.slice(0, -1) }), t0 = performance.now();
  let r;
  do r = gen.next(); while (!r.done && performance.now() - t0 < 20);
  if (r.done) { liqField = liqCopy(r.value); return true; }
  d.wait = true;
  runJob('liqfield', gen, () => {
    // only while the stroke is still down: liqUp stops this job, and the work after the stroke carries the field on
    if (drag !== d) return;
    // the field is kept now, so this finds it at once and adds every point so far
    d.wait = false;
    liqApplyLive(st, 0);
  });
  return false;
}
/* what the stroke did so far, once a frame. Freeze and Thaw do not move the photo, so only the red mask on top is
   drawn again. Text art catches up when the stroke ends. */
function liqDrawLive() {
  liqFrame = 0;
  if (!drag || drag.kind !== 'liquify' || !liqDirty) return;
  liqDirty = false;
  if (LIQ_MASK[drag.st.m]) { drawOverlay(); return; }
  liqDrawFrame();
}
function liqUp() {
  clearInterval(liqHold); liqHold = null;
  if (liqFrame) { cancelAnimationFrame(liqFrame); liqFrame = 0; }
  // the field the stroke waited for: the work after the stroke goes on from where it is (liqBuild)
  if (jobs.liqfield) { jobs.liqfield.cancelled = true; delete jobs.liqfield; hudUpdate(); }
  const L = doc.photo.liquify, st = L[L.length - 1];
  // the field of this step is kept, so undo and redo find it at once
  if (liqField && liqField.key === liqKey(L) + '|' + iw + 'x' + ih) liqKeep(liqField, L);
  if (st && LIQ_MASK[st.m]) { liqDirty = false; ui.liqFast = false; drawOverlay(); queueHistory(); buildOptbar(); return; }
  // the last points show at once; the photo itself follows in short slices
  if (liqDirty) liqDrawFrame();
  liqDirty = false; ui.liqFast = false;
  liqSettle();
  queueHistory();
  if (ui.tab === 'photo') buildPanel();
  buildOptbar();
}
/* The strokes that bend the photo: the list up to the last one that moves it. Freeze and Thaw strokes after it
   change only the mask, so the photo they give is the same. */
const liqShaping = (L) => { let n = L.length; while (n && LIQ_MASK[L[n - 1].m]) n--; return n === L.length ? L : L.slice(0, n); };
/* After a stroke, an undo or a redo: the photo at full size through the field, worked out in short slices, then the
   photo view, text art and the thumbnails, as for any change to the photo. The view on screen stays until the sharp
   one is in. after: runs once the photo is in hand. */
function liqSettle(after) {
  const rebuild = () => { photoSrcCache = null; refreshMaster(); rebuildPhotoSoon(true, true); if (after) after(); };
  if (!liqOn(doc.photo)) { rebuild(); return; }
  const [w, h] = liqWorkSize(2400), img = origImg, key = liqDoneKey(w, h, doc.photo);
  if (liqDone && liqDone.key === key && liqDone.img === img) { rebuild(); return; }
  // the strokes as they are now: a Freeze or Thaw stroke started while this runs is not part of it. While it runs,
  // Trace, edge snap and text art wait, as for the photo job (srcBusy in 02-core.js).
  runJob('liquify', liquifyGen(img, w, h, { liquify: doc.photo.liquify.slice() }), (c) => {
    // a stroke made since then stops this one, and starts it again when it ends. A turn or a new picture made the
    // photo again itself; what waited for this job goes on.
    if (img !== origImg || liqDoneKey(w, h, doc.photo) !== key) { srcSettled(); return; }
    liqDone = { key, img, c };
    rebuild();
  }, srcSettled);
}
/* Undo and redo. When the step brings back strokes whose photo is not at hand, it is worked out in short slices, as
   after a stroke. When the field of the step is at hand (liqFields), the quick view shows it on the next frame;
   else the last view stays until the photo is in. Returns false when the photo can be made at once, as for any
   other step. */
function liqRestore() {
  if (jobs.liquify) { jobs.liquify.cancelled = true; delete jobs.liquify; hudUpdate(); }
  if (!origImg || !baseSrc || !liqOn(doc.photo)) return false;
  const [w, h] = liqWorkSize(2400);
  if (liqDone && liqDone.key === liqDoneKey(w, h, doc.photo) && liqDone.img === origImg) return false;
  // the artboard keeps its shape meanwhile (boardAspect, as in liqDown)
  stopPhotoJobs();
  const F = liqFieldAt(doc.photo), cr = cropRect(), was = baseSrc;
  // a field worked out in the job: the mesh follows it when the photo is in, and so does Thaw all
  liqSettle(F ? null : () => { if (ui.tool === 'liquify') buildOptbar(); });
  // the quick view only when the photo keeps its shape; a turn or crop undone with the strokes waits for the photo
  const j = jobs.liquify, same = Math.abs(was.w / was.h - cr.w * iw / (cr.h * ih)) < 0.01;
  if (F && j && same) requestAnimationFrame(() => {
    if (jobs.liquify !== j || liqField !== F || (drag && drag.kind === 'liquify')) return;
    liqDrawFrame(true); ui.liqFast = false;
  });
  return true;
}
function liqReset() {
  if (!Array.isArray(doc.photo.liquify) || !doc.photo.liquify.length) return;
  commitHistory();
  doc.photo.liquify = []; liqField = null; photoSrcCache = null;
  photoChanged('source'); buildOptbar();
  toast('Liquify removed', { label: 'Undo', fn: undo });
}
/* the field of the strokes so far, or null when there are none. While a job works it out after an undo or redo, or
   for a stroke that waits for it (liqStartField), the last field stands in, so the mesh never waits for it. */
function liqCurrent() {
  if (!Array.isArray(doc.photo.liquify) || !doc.photo.liquify.length) return null;
  return liqFieldAt(doc.photo) || (jobs.liquify || jobs.liqfield ? liqField : liqFieldFor(doc.photo));
}
/* true when some part of the photo is frozen */
function liqFrozen() {
  const L = doc.photo.liquify;
  if (!Array.isArray(L) || !L.some((s) => s.m === 'freeze')) return false;
  const F = liqCurrent();
  if (!F) return false;
  for (let i = 0; i < F.fz.length; i++) if (F.fz[i] > 0.02) return true;
  return false;
}
function liqThawAll() {
  if (!liqFrozen()) return;
  commitHistory();
  doc.photo.liquify.push({ m: 'thawAll', r: 0, s: 0, pts: [] });
  liqFieldFor(doc.photo); drawOverlay(); queueHistory(); buildOptbar();
  toast('Every part is free to move again', { label: 'Undo', fn: undo });
}
/* On the canvas while Liquify is the tool: the frozen parts in red, and with Mesh on, a light grid that bends with
   the photo. The field reads the photo the other way round (where each pixel comes from), so the grid is drawn
   where each point of the photo has gone: about the point minus its displacement. */
let liqMaskURL = { key: '', url: '' };
function liqOverlay(g) {
  if (ui.tool !== 'liquify' || !origImg) return '';
  const F = liqCurrent(), out = [];
  const [ax, ay] = img2art(0, 0, g), [bx, by] = img2art(iw, ih, g);
  if (F && liqFrozen()) {
    const key = F.key + '|' + F.gw + 'x' + F.gh + '|' + (drag && drag.kind === 'liquify' ? drag.st.pts.length : '');
    if (liqMaskURL.key !== key) {
      const c = mk(F.gw, F.gh), x = c.getContext('2d'), id = x.createImageData(F.gw, F.gh);
      for (let i = 0; i < F.fz.length; i++) { id.data[i * 4] = 225; id.data[i * 4 + 1] = 52; id.data[i * 4 + 2] = 52; id.data[i * 4 + 3] = Math.round(F.fz[i] * 120); }
      x.putImageData(id, 0, 0);
      liqMaskURL = { key, url: c.toDataURL() };
    }
    out.push('<image href="' + liqMaskURL.url + '" x="' + ax + '" y="' + ay + '" width="' + (bx - ax) + '" height="' + (by - ay) + '" preserveAspectRatio="none" style="pointer-events:none"/>');
  }
  if (ui.liquify.mesh) {
    // about 24 squares along the long side, and about three points per grid cell along each line
    const big = Math.max(iw, ih), nx = Math.max(2, Math.round(24 * iw / big)), ny = Math.max(2, Math.round(24 * ih / big)), seg = F ? Math.round(Math.max(F.gw, F.gh) / 3) : 2;
    const at = (X, Y) => {
      let dx = 0, dy = 0;
      if (F) { const cx = X / iw * (F.gw - 1), cy = Y / ih * (F.gh - 1); dx = liqSample(F, F.dx, cx, cy) / (F.gw - 1) * iw; dy = liqSample(F, F.dy, cx, cy) / (F.gh - 1) * ih; }
      return img2art(X - dx, Y - dy, g).map((v) => v.toFixed(1)).join(' ');
    };
    const d = [], line = (f) => { const pts = []; for (let t = 0; t <= seg; t++) pts.push(at(...f(t / seg))); d.push('M' + pts.join('L')); };
    for (let j = 0; j <= ny; j++) line((t) => [iw * t, ih * j / ny]);
    for (let j = 0; j <= nx; j++) line((t) => [iw * j / nx, ih * t]);
    out.push('<path d="' + d.join('') + '" fill="none" stroke="#ffffff" stroke-opacity=".55" stroke-width="0.8" vector-effect="non-scaling-stroke" style="pointer-events:none"/>',
      '<path d="' + d.join('') + '" fill="none" stroke="#000000" stroke-opacity=".25" stroke-width="0.8" stroke-dasharray="1 3" vector-effect="non-scaling-stroke" style="pointer-events:none"/>');
  }
  if (!out.length) return '';
  // only where the photo shows: a strong twirl near an edge can send lines of the mesh far past the artboard
  const x0 = Math.max(ax, g.m), y0 = Math.max(ay, g.m), x1 = Math.min(bx, g.m + g.W), y1 = Math.min(by, g.m + g.H);
  return '<clipPath id="liqClip"><rect x="' + x0 + '" y="' + y0 + '" width="' + Math.max(0, x1 - x0) + '" height="' + Math.max(0, y1 - y0) + '"/></clipPath><g clip-path="url(#liqClip)">' + out.join('') + '</g>';
}
/* the strokes follow the photo when it turns, flips or changes size: the points move with it, a flip swaps the
   twirls, and the brush keeps its size in pixels though the radius is a share of the long side. Points that land
   outside a trimmed photo stay where they are, so those strokes still only reach the edge as they did before. */
function liqBake(P, nw, nh, flip) {
  const L = doc.photo.liquify;
  if (!Array.isArray(L) || !L.length) return;
  const o = P(0, 0), u = P(1, 0), k = Math.hypot(u[0] - o[0], u[1] - o[1]) * Math.max(iw, ih) / Math.max(nw, nh);
  L.forEach((st) => {
    st.pts = st.pts.map((q) => { const [x, y] = P(q[0] * iw, q[1] * ih), r = [+(x / nw).toFixed(5), +(y / nh).toFixed(5)]; if (q.length > 2) r.push(q[2]); return r; });
    if (typeof st.r === 'number') st.r = +(st.r * k).toFixed(6);
    if (flip && (st.m === 'twirlR' || st.m === 'twirlL')) st.m = st.m === 'twirlR' ? 'twirlL' : 'twirlR';
  });
  liqField = null;
}
