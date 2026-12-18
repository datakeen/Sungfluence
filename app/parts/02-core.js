/* ===================== Part 2: document, pipeline, jobs, compositing ===================== */
let uid = 1;
function newLayer(mode, over) {
  const L = Object.assign({ mode }, COMMON_DEFAULTS, MODES[mode].defaults, over || {});
  L.id = uid++;
  // the pixel sizes of the defaults and the recipes are set for BASE_W and follow the artboard (see BASE_W)
  if (L.pxW === undefined) L.pxW = BASE_W;
  // Flow lines used to take its letter size as a multiple of the line spacing. Older projects and
  // recipes carry that multiple, so turn it into a size in pixels and leave their spacing alone.
  if (mode === 'flow' && over && over.size === undefined && typeof over.scale === 'number') {
    L.size = (over.spacing ?? 12) * over.scale;
    L.autoSpace = false;
  }
  // "Brighten dark colors" and "Deepen pale colors" (colorLift) became Fit colors to the paper. An older layer that
  // used it on photo colors fits its colors; one that did not keeps its exact colors (LEGACY_COMMON).
  if ('colorLift' in L) {
    if (L.colorLift > 0 && L.color === 'image' && L.colorFit === 'off') L.colorFit = L.colorLift >= 0.5 ? 'strong' : 'gentle';
    delete L.colorLift;
  }
  if (over && 'turn' in over && !('turnPieces' in over)) liftOldTurn(L, over.turn);
  return L;
}
/* A style read back from a project, the saved session or the look saved in a file, with the settings it lacks as
   older versions had them. old: the file is from before the second Duotone ink could be left unchosen. Then every
   style carried #d9732e as that ink. It was the default, not a choice, so there it reads as not chosen and follows
   the paper like the first ink. Newer files say inks: 2 (projectData, recipeData), and a #d9732e chosen in them stays.
   paper: the paper of the file. On dark paper, older versions put the first Duotone ink on the bright parts and ran
   a set of colors from the dark parts. Across the tones that is now Highlights and the reversed set, so the look of
   an older file stays as it was. Its first ink is the Highlights ink and its second the Shadows ink, in any Color
   (inkInHighlights, see setKeepingInks), so Ink gives the first ink back and Duotone puts both where they were.
   This reads the finished layer, as a style may bring inks of its own. */
function savedLayer(L, old, paper) {
  const n = newLayer(L.mode, Object.assign(legacyFor(L.mode), L, { id: undefined }, old && L.inkColor2 === '#d9732e' ? { inkColor2: null } : {}));
  if (old && isDarkHex(paper)) {
    n.inkInHighlights = true;
    if (!C.COLOR_RUNS.includes(n.colorRun)) {
      if (n.color === 'duotone') [n.inkColor, n.inkColor2] = [n.inkColor2 || null, n.inkColor || null];
      if (n.color === 'palette') n.paletteFlip = !n.paletteFlip;
    }
  }
  return n;
}
/* Up to 3.4, Turn the pieces was kept under turn, the key Spiral (Direction) and plugins such as Confetti
   (Letters turn) use for a setting of their own. A layer saved then gets its turn sorted out here, so it looks as
   it did. 3.4 turned the pieces in every style, on top of what the style did with the value, for Along the picture,
   and for any other value but Not at all when an angle was set (Overall turn, Tilt or Angles). Those move to
   turnPieces. A value the style itself offers stays the style's. */
function liftOldTurn(L, v) {
  const m = MODES[L.mode] || {}, own = (m.controls || []).concat(m.more || []).find((c) => c && c.key === 'turn');
  const angled = (L.turnAngle || 0) !== 0 || (L.turnTilt || 0) > 0 || (Array.isArray(L.turnSet) ? L.turnSet : [0]).some((a) => a % 360 !== 0);
  L.turnPieces = v === 'each' || v === 'flow' ? v : v && v !== 'none' && angled ? 'each' : 'none';
  // a style with no turn of its own: the value was Turn the pieces only
  if (!own && !('turn' in (m.defaults || {}))) { delete L.turn; return; }
  const offers = own && Array.isArray(own.options) ? own.options.map((o) => (Array.isArray(o) ? o[0] : o)) : null;
  if (!offers || offers.includes(v)) return;
  // the style drew a value it does not offer as its plain choice: Upright, when it has one (Confetti), keeps that look
  L.turn = offers.includes('upright') ? 'upright' : m.defaults.turn;
}
/* Three layers. Their stacking order lives in doc.order, top first.
   Objects (shapes, text, images) sit on the Photo layer (they become part of the photo that text art reads) or on the Vector layer. */
const doc = {
  fileName: 'coffee.jpg', imageURL: SAMPLES.coffee, sample: 'coffee', blank: null,
  photo: Object.assign({}, LAYER_DEFAULTS, PHOTO_DEFAULTS),
  removed: { show: 'checker', color: '#ff3b7f', inText: false },
  lines: Object.assign({}, LAYER_DEFAULTS, { paths: [], color: '#0a84ff', width: 0 }),
  text: Object.assign({}, LAYER_DEFAULTS, { applied: false, locked: false, source: 'photo', flipX: false, flipY: false, layers: [newLayer('rows')], sel: 0 }),
  objects: [],
  order: ['text', 'lines', 'photo'],
  // the layers beyond the three main ones, by id ('L' + a number from nextLayer)
  stack: {}, nextLayer: 1,
  out: { paper: '#ffffff', transparent: false, margin: 0, colorModel: 'rgb', width: 1600, print: 'A3', dpi: 300, orient: 'auto', printRot: 0, pageMargin: null, printW: 300, printH: 400, printUnit: 'mm', mock: 'artboard', shirt: '#1b1b1d', mixPhoto: 0.35, gentle: false, printedOn: 'auto' }
};
const ui = {
  view: 'photo', tab: 'photo', layer: 'photo', tool: 'hand', zoom: 'fit', quality: 'fast', open: {},
  wand: { tol: 0.16, contiguous: true, mode: 'new' }, brush: { size: 40, mode: 'add' }, lmask: { mode: 'hide', size: 60, soft: 0.5, grad: 'linear' }, liquify: { mode: 'push', size: 120, strength: 0.5, mesh: false, pressure: true, penSeen: false }, liqFast: false, mockZoom: 1, lasso: { mode: 'new' },
  trace: { kind: 'dark', threshold: 0.5, amount: 0.09, skipWide: true },
  selPath: null, selNode: null, selObjs: [], suggestion: null,
  shape: { kind: 'rect', sides: 6, points: 5, inner: 0.45, radius: 0 },
  objLayer: 'lines',   // id of the photo or vector layer that new objects go on
 
  cropDraft: null, cropCustom: [5, 4],
  compare: { on: false, pos: 0.5, angle: 0, left: 'original', right: 'current' },
  rep: { mode: 'line', count: 4, dx: 120, dy: 0, rot: 0, scale: 100, fade: 0, cols: 3, rows: 3, gx: 20, gy: 20, radius: 300, turn: true, path: null }
};

let origImg = null, iw = 0, ih = 0;
let master = null;              // full image at mask resolution: { w, h, data (ImageData), base (floats) }
let remCanvas = null, selCanvas = null, selTint = null;
let hasRemoval = false, hasSelection = false;
let baseSrc = null, src = null; // analysis copies at about 800 px, cropped
let photoCanvas = null, photoKept = null, remVis = null, remVisKey = '', remVisGeom = null;
let textCanvas = null, out = null;
/* The runtime of each text art layer, by layer id: its laid out letters (out), their picture (canvas), its
   timer and its job name. The main text art ('text') keeps the globals out and textCanvas, which many
   readers use; its record reads and writes them. */
const textRT = new Map();
textRT.set('text', { get out() { return out; }, set out(v) { out = v; }, get canvas() { return textCanvas; }, set canvas(v) { textCanvas = v; }, timer: null, job: 'text' });
function rtOf(id) {
  let r = textRT.get(id);
  if (!r) { r = { out: null, canvas: null, timer: null, job: 'text:' + id }; textRT.set(id, r); }
  return r;
}
const textWaiting = new Set();  // ids of text art layers that wait for the photo to be read again
let lockSnap = null;            // the photo as it was when the text art was locked
const canvas = $('art'), ctx = canvas.getContext('2d');
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
const clone = (o) => JSON.parse(JSON.stringify(o));
/* ---------------- the layer stack ----------------
   The main photo, vector and text art layers keep the ids 'photo', 'lines' and 'text'. Any other layer
   lives in doc.stack under its own id. Read layers through these helpers, never by assuming three. */
const PRIMARY_IDS = ['photo', 'lines', 'text'];
const isPrimary = (id) => PRIMARY_IDS.includes(id);
const hasLayer = (id) => isPrimary(id) || !!(doc.stack && Object.prototype.hasOwnProperty.call(doc.stack, id));
function layerOf(id) {
  if (id === 'photo') return doc.photo;
  if (id === 'lines') return doc.lines;
  if (id === 'text') return doc.text;
  if (hasLayer(id)) return doc.stack[id];
  console.error('Unknown layer id: ' + id);
  return null;
}
/* the kind of a layer: 'photo', 'lines' or 'text' */
const kindOf = (id) => (isPrimary(id) ? id : hasLayer(id) ? doc.stack[id].kind : null);
/* the name shown for a layer: its own, or its kind's */
const layerName = (id) => layerOf(id).name || LAYER_KINDS[kindOf(id)].name;
const objsOn = (id) => doc.objects.filter((o) => o.layer === id);
const isPhotoObj = (o) => o.layer === 'photo';
const vecPaths = (id) => (id === 'lines' ? doc.lines.paths : layerOf(id).paths);
/* an object on a layer that is not there any more goes to the main vector layer */
function normalizeObjLayers(list) { (list || []).forEach((o) => { if (o.layer !== 'photo' && !(hasLayer(o.layer) && kindOf(o.layer) !== 'text')) o.layer = 'lines'; }); }
/* true when an object's layer is there and shown. An object on a missing layer counts as hidden. */
const objLayerShown = (o) => hasLayer(o.layer) && !!layerOf(o.layer).visible;
/* the photo and vector layers that objects can go on, as [id, name] pairs: the main Photo and Vector first, then any others top first */
const objLayerChoices = () => [['photo', LAYER_KINDS.photo.name], ['lines', LAYER_KINDS.lines.name]].concat(doc.order.filter((id) => !isPrimary(id) && kindOf(id) !== 'text').map((id) => [id, layerName(id)]));
/* the layer new objects go on: ui.objLayer when it is a photo or vector layer, or else the main vector layer */
const objTarget = () => (hasLayer(ui.objLayer) && kindOf(ui.objLayer) !== 'text' ? ui.objLayer : 'lines');
/* The vector layer that drawing, tracing, selecting and snapping work on: the active layer when it is a
   vector layer, or else the main one. Text art reads only the main vector layer ('lines'). */
const activeVecId = () => (hasLayer(ui.layer) && kindOf(ui.layer) === 'lines' ? ui.layer : 'lines');
const actVec = () => layerOf(activeVecId());
/* The text art layer the Text art panel works on: the active layer when it is a text art layer, or else the main
   one ('text'). Each text art layer is a whole group of styles with its own source, mirror and runtime (textRT). */
const curTextId = () => (hasLayer(ui.layer) && kindOf(ui.layer) === 'text' ? ui.layer : 'text');
const curText = () => layerOf(curTextId());
/* the ids of every text art layer, top first */
const textIds = () => doc.order.filter((id) => kindOf(id) === 'text');
/* true when any text art layer is applied */
const anyTextApplied = () => textIds().some((id) => !!layerOf(id).applied);
/* the styles of every text art layer */
const allStyles = () => textIds().flatMap((id) => layerOf(id).layers || []);
/* the vector layer a path is on, or null */
/* true for a Picture layer: a photo kind layer beyond the main photo. It holds placed pictures (and any shapes
   put on it), drawn clipped to the artboard. Photo edits stay on the main photo. */
const isPictureLayer = (id) => hasLayer(id) && !isPrimary(id) && kindOf(id) === 'photo';
const pathLayerOf = (path) => doc.order.find((id) => kindOf(id) === 'lines' && vecPaths(id).includes(path)) || null;
/* opt.only names layers by id, or by kind for the layers beyond the main three ('lines' takes in every vector layer
   that is shown). A hidden layer beyond the main three goes in only when named by its id. */
const inOnly = (only, id) => only.includes(id) || (!isPrimary(id) && only.includes(kindOf(id)) && !!layerOf(id).visible);
/* true when any layer of this kind is shown */
const kindShown = (k) => doc.order.some((id) => kindOf(id) === k && !!layerOf(id).visible);
/* Kinds checked for an export of the visible layers, as an opt.only list. When the main layer of a kind is hidden
   but other layers of that kind are shown, those layers go in by id and the main one stays out. */
const shownOnly = (kinds) => kinds.flatMap((k) => (layerOf(k).visible || !kindShown(k) ? [k] : doc.order.filter((id) => kindOf(id) === k && !!layerOf(id).visible)));

/* ---------------- adding, copying, deleting and naming layers ---------------- */
const LAYER_CAP = 16;
/* true, with a note, when the stack has no room for another layer */
function stackFull() {
  if (doc.order.length < LAYER_CAP) return false;
  toast('A picture can have ' + LAYER_CAP + ' layers. Delete one to add another.');
  return true;
}
function newLayerId() {
  let n = Math.max(1, doc.nextLayer | 0), id;
  do { id = 'L' + n++; } while (hasLayer(id));
  doc.nextLayer = n;
  return id;
}
/* a free name like "Vector 2"; start: the first number tried */
function freshLayerName(base, start = 2) {
  const taken = new Set(doc.order.map(layerName));
  let n = start; while (taken.has(base + ' ' + n)) n++;
  return base + ' ' + n;
}
/* the name itself when it is free, or else the name with a number */
const freeLayerName = (base) => (doc.order.map(layerName).includes(base) ? freshLayerName(base) : base);
/* makes a layer the active one and opens its panel. New shapes, text and pictures go on it, when it is a photo or
   vector layer, so the active row and the layer they go on agree. keepSel: a pick with the Select tool makes the
   layer of what it picked the active one, and keeps what is selected */
function selectLayer(id, keepSel) {
  if (!hasLayer(id)) return;
  const vec0 = activeVecId(), n0 = ui.selObjs.length;
  ui.layer = id; ui.tab = LAYER_KINDS[kindOf(id)].tab;
  if (kindOf(id) !== 'text') {
    ui.objLayer = id;
    // shapes, text and pictures selected on other layers are let go, so the panel shows this layer and what it holds
    if (!keepSel) ui.selObjs = ui.selObjs.filter((oid) => { const o = doc.objects.find((q) => q.id === oid); return o && o.layer === id; });
  }
  // a path selection belongs to one vector layer
  if (activeVecId() !== vec0 && typeof setPathSel === 'function') { setPathSel([]); ui.selNode = null; ui.inGroup = null; }
  buildTabs(); buildPanel(); buildStack();
  // the mask tool shows only for a layer with a mask, and its bar names the active layer
  buildRail(); if (ui.tool === 'lmask' || ui.selObjs.length !== n0) buildOptbar();
}
/* the fields of a text art layer beyond the ones every layer has */
const textGroupFields = () => ({ applied: false, locked: false, source: 'photo', flipX: false, flipY: false, layers: [], sel: 0 });
/* Adds a layer above the active one: a vector layer ('lines'), a Picture layer ('photo') or a text art layer
   ('text', which starts with the look Apply text art would pick for this photo). Returns the new id, or null. */
function addLayer(kind, opts) {
  opts = opts || {};
  if (!['lines', 'photo', 'text'].includes(kind) || (kind === 'text' && !src) || stackFull()) return null;
  const id = newLayerId();
  const name = opts.name || (kind === 'photo' ? freshLayerName('Picture', 1) : freshLayerName(LAYER_KINDS[kind].name));
  doc.stack[id] = Object.assign({}, LAYER_DEFAULTS, { id, kind, name }, kind === 'lines' ? { paths: [] } : kind === 'text' ? textGroupFields() : {}, opts.record || {}, { id, kind, visible: true });
  if (kind === 'text') { doc.stack[id].locked = false; if (!opts.record) seedTextGroup(doc.stack[id]); rtOf(id); }
  const at = opts.at ?? (hasLayer(ui.layer) ? doc.order.indexOf(ui.layer) : 0);
  doc.order.splice(clamp(at, 0, doc.order.length), 0, id);
  vecCache.delete(id); picCache.delete(id); vecBump(id);
  if (opts.select !== false) selectLayer(id); else buildStack();
  compose(); queueHistory();
  if (kind === 'text' && doc.stack[id].applied) scheduleText(0, id);
  return id;
}
/* a copy of a text art layer (the main one included) with all its styles, just above it, not locked */
function duplicateTextLayer(id) {
  if (!hasLayer(id) || kindOf(id) !== 'text' || stackFull()) return null;
  const c = clone(layerOf(id)), nid = newLayerId();
  c.layers.forEach((L) => { L.id = uid++; });
  doc.stack[nid] = Object.assign(c, { id: nid, kind: 'text', name: freshLayerName(layerName(id).replace(/ \d+$/, '')), visible: true, locked: false });
  doc.order.splice(doc.order.indexOf(id), 0, nid);
  // the copy shows the same letters until its own are drawn
  const r0 = textRT.get(id); if (r0 && r0.canvas) rtOf(nid).canvas = r0.canvas;
  copyLayerMask(id, nid);
  selectLayer(nid); compose(); queueHistory();
  if (c.applied) scheduleText(0, nid);
  return nid;
}
/* the runtime of a text art layer that is gone: its timers, its job, its reveal and its sharp piece */
function dropTextRT(id) {
  const r = textRT.get(id);
  crispTexts.delete(id);
  if (!r || id === 'text') return;
  clearTimeout(r.timer); clearTimeout(r.fillTimer);
  if (jobs[r.job]) { jobs[r.job].cancelled = true; delete jobs[r.job]; }
  if (reveal && reveal.id === id) stopReveal();
  textRT.delete(id);
}
/* Copies a vector or Picture layer, the main vector layer included, with its lines and objects, just above it.
   Returns the new id, or null. On the main photo it makes a Picture layer of the edited photo instead
   (duplicatePhotoAsPicture), which takes a moment: then it returns a promise of the new id. */
function duplicateStackLayer(id) {
  if (id === 'photo') return duplicatePhotoAsPicture();
  if (isPictureLayer(id)) return duplicatePictureLayer(id);
  if (kindOf(id) === 'text') return duplicateTextLayer(id);
  if (!hasLayer(id) || kindOf(id) !== 'lines' || stackFull()) return null;
  const L = layerOf(id), groups = new Map();
  const paths = clone(vecPaths(id)).map((q) => {
    q.id = uid++;
    if (q.group != null) { if (!groups.has(q.group)) groups.set(q.group, uid++); q.group = groups.get(q.group); }
    return q;
  });
  const nid = newLayerId();
  doc.stack[nid] = Object.assign({}, LAYER_DEFAULTS, { id: nid, kind: 'lines', name: freshLayerName(layerName(id).replace(/ \d+$/, '')), visible: true, opacity: L.opacity ?? 1, blend: L.blend || 'normal', paths });
  doc.objects.push(...clone(objsOn(id)).map((o) => Object.assign(o, { id: uid++, layer: nid })));
  doc.order.splice(doc.order.indexOf(id), 0, nid);
  objVer++; vecCache.delete(nid); vecBump(nid);
  copyLayerMask(id, nid);
  selectLayer(nid); compose(); queueHistory();
  return nid;
}
/* a copy of a Picture layer and everything on it, just above it */
function duplicatePictureLayer(id) {
  if (!isPictureLayer(id) || stackFull()) return null;
  const L = layerOf(id), nid = newLayerId();
  doc.stack[nid] = Object.assign(clone(L), { id: nid, kind: 'photo', name: freshLayerName(layerName(id).replace(/ \d+$/, '')), visible: true });
  doc.objects.push(...clone(objsOn(id)).map((o) => Object.assign(o, { id: uid++, layer: nid })));
  doc.order.splice(doc.order.indexOf(id), 0, nid);
  objVer++; picCache.delete(nid);
  copyLayerMask(id, nid);
  selectLayer(nid); compose(); queueHistory();
  return nid;
}
/* Duplicate as picture: the main photo as it looks now (edits, crop and removed areas) becomes one picture on a
   new Picture layer just above it, covering the artboard. The full-size photo is made in slices, so this returns
   a promise of the new id (null when there is no room or no photo). */
function duplicatePhotoAsPicture() {
  if (!origImg || stackFull()) return Promise.resolve(null);
  const g = artGeom(1), cap = Math.min(1, 3000 / Math.max(g.W, g.H));
  const W = Math.max(1, Math.round(g.W * cap)), H = Math.max(1, Math.round(g.H * cap));
  const cr = Object.assign({}, cropRect()), P = clone(doc.photo), from = photoSrc(P), fw = from.naturalWidth || from.width, fh = from.naturalHeight || from.height;
  const side = Math.max(16, Math.min(Math.max(W, H), Math.round(Math.max(cr.w * fw, cr.h * fh))));
  const rem = hasRemoval ? (() => { const c = mk(remCanvas.width, remCanvas.height); c.getContext('2d').drawImage(remCanvas, 0, 0); return c; })() : null;
  return new Promise((res) => {
    runJob('dupPhoto', (function* () {
      const c = (yield* photoLayerGen(side, cr, P, W, H)).photo;
      if (rem) { const x = c.getContext('2d'); x.globalCompositeOperation = 'destination-out'; x.drawImage(rem, cr.x * rem.width, cr.y * rem.height, cr.w * rem.width, cr.h * rem.height, 0, 0, W, H); x.globalCompositeOperation = 'source-over'; }
      yield { stage: 'Copying the photo', p: 1 };
      return c;
    })(), async (c) => {
      if (stackFull()) { res(null); return; }
      // clear areas need PNG; a whole photo is smaller as JPEG. Encoded off the main thread, so the window stays free.
      const url = await (rem ? canvasURL(c, 'image/png') : canvasURL(c, 'image/jpeg', 0.92));
      if (!origImg || stackFull()) { res(null); return; }
      const asset = addAsset(url);
      const nid = newLayerId();
      doc.stack[nid] = Object.assign({}, LAYER_DEFAULTS, { id: nid, kind: 'photo', name: freeLayerName('Photo copy'), visible: true });
      doc.order.splice(doc.order.indexOf('photo'), 0, nid);
      doc.objects.push(newObject('image', { asset, layer: nid, x: cr.x * iw, y: cr.y * ih, w: cr.w * iw, h: cr.h * ih, fill: null }));
      objVer++; picCache.delete(nid);
      copyLayerMask('photo', nid);
      selectLayer(nid); compose(); queueHistory(); statusIdle();
      toast('The photo as it looks now is on a new Picture layer. Photo edits still apply to the main photo.', { label: 'Undo', fn: undo });
      res(nid);
    }, () => res(null), () => res(null));
  });
}
/* the note shown where a main layer cannot be deleted */
const primaryDeleteNote = (id) => 'The main ' + LAYER_KINDS[kindOf(id)].name.toLowerCase() + ' layer can be hidden, not deleted';
/* the eyes of deleted layers, by id: eyes are not in history, so an undo that brings a layer back reads its eye here */
const goneEyes = {};
/* Deletes a layer that is not one of the main three, with its lines and objects. */
function deleteLayer(id) {
  if (!hasLayer(id)) return false;
  if (isPrimary(id)) { toast(primaryDeleteNote(id) + '.'); return false; }
  const name = layerName(id), i = doc.order.indexOf(id), wasActive = ui.layer === id;
  if (kindOf(id) === 'text') dropTextRT(id);
  goneEyes[id] = !!layerOf(id).visible;
  doc.objects = doc.objects.filter((o) => o.layer !== id);
  ui.selObjs = ui.selObjs.filter((q) => doc.objects.some((o) => o.id === q));
  delete doc.stack[id];
  doc.order = doc.order.filter((q) => q !== id);
  vecCache.delete(id); picCache.delete(id); lmCanvas.delete(id); lmMapped.delete(id); objVer++; vecBump();
  // text art that read this picture reads the main photo again
  const readers = textIds().filter((t) => { const T = layerOf(t); return T.shapeFrom === id || T.fillFrom === id; });
  const reshaped = readers.filter((t) => layerOf(t).shapeFrom === id);
  normalizeTextReads(); layerSrcs.delete(id); picFills.delete(id);
  readers.forEach((t) => { if (layerOf(t).applied) { if (reshaped.includes(t)) scheduleText(0, t); else redrawFill(0, t); } });
  if (ui.objLayer === id) ui.objLayer = 'lines';
  if (wasActive) selectLayer(doc.order[clamp(i, 0, doc.order.length - 1)]); else buildStack();
  compose(); queueHistory();
  toast('Deleted ' + name, { label: 'Undo', fn: undo });
  return true;
}
/* Gives a layer its own name. An empty name gives a main layer back its default name. */
function renameLayer(id, name) {
  if (!hasLayer(id)) return false;
  const L = layerOf(id), v = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!v) { if (isPrimary(id)) delete L.name; else return false; }
  else if (isPrimary(id) && v === LAYER_KINDS[kindOf(id)].name) delete L.name;
  else L.name = v;
  buildStack(); if (isLayerTab(ui.tab)) buildPanel(); queueHistory(); syncMenus();
  return true;
}

/* ---------------- geometry ---------------- */
const FULL = () => ({ x: 0, y: 0, w: 1, h: 1 });
/* While the crop tool is open the whole photo is shown, so the box can grow back. */
function cropRect() {
  if (!origImg || ui.cropDraft || !doc.photo.crop) return FULL();
  return doc.photo.crop;
}
/* projects from before version 3.1 stored a ratio frame and a position instead of a crop box */
function migratePhoto(p) {
  if (p.crop === undefined && p.frame && p.frame !== 'original' && iw && ih) {
    const [a, b] = p.frame.split(':').map(Number), target = a / b, ia = iw / ih;
    let w = 1, h = 1;
    if (target > ia) h = ia / target; else w = target / ia;
    p.crop = { x: (1 - w) * (p.cropX ?? 0.5), y: (1 - h) * (p.cropY ?? 0.5), w, h };
    p.ratio = p.frame;
  }
  delete p.frame; delete p.cropX; delete p.cropY;
  return Object.assign({}, LAYER_DEFAULTS, PHOTO_DEFAULTS, p);
}
/* The preview keeps one canvas per layer (vector, Picture, mask) at its size, so Full has a pixel budget too: a
   very large artboard is previewed at about 16 million pixels, and up to 16 layers stay within the browser's canvas
   memory. Exports draw fresh canvases at full size, so they are not affected. */
const PREVIEW_MAX_PX = 16e6;
function previewScale() {
  const q = QUALITY.find((x) => x[0] === ui.quality) || QUALITY[0];
  if (q[2]) return Math.min(1, q[2] / doc.out.width);
  const g = artGeom(1), px = g.TW * g.TH;
  return px > PREVIEW_MAX_PX ? Math.sqrt(PREVIEW_MAX_PX / px) : 1;
}
/* The picture's size in pixels: the exact size typed for it (doc.photo.exactSize), or the size of the copy kept inside */
function picSize() { const s = doc.photo.exactSize; return Array.isArray(s) && s[0] > 0 && s[1] > 0 ? s : [iw, ih]; }
/* The shape of the artboard: its height for each pixel of width, margin left out. It is worked out from the
   crop and the picture's size, never from a rounded copy, so the views, the size notes and every export get
   the same height from it. The text art is laid out at this shape too (sceneFor). */
function boardAspect() {
  if (!origImg || !iw || !ih) return 0.66;
  const cr = cropRect(), [w, h] = picSize();
  return (cr.h * h) / (cr.w * w);
}
function artGeom(scale) {
  const k = scale ?? previewScale();
  const W = Math.round(doc.out.width * k);
  const H = Math.round(W * boardAspect());
  const m = Math.round(W * (doc.out.margin || 0));
  return { k, W, H, m, TW: W + 2 * m, TH: H + 2 * m };
}
/* image pixels <-> artboard pixels (artboard includes the margin) */
function img2art(x, y, g) { const cr = cropRect(); return [g.m + (x / iw - cr.x) / cr.w * g.W, g.m + (y / ih - cr.y) / cr.h * g.H]; }
function art2img(ax, ay, g) { const cr = cropRect(); return [((ax - g.m) / g.W * cr.w + cr.x) * iw, ((ay - g.m) / g.H * cr.h + cr.y) * ih]; }
function imgScale(g) { return g.W / (cropRect().w * iw); }
/* a canvas transform that maps image pixels onto the artboard */
function imgTransform(g) { const cr = cropRect(), sx = g.W / (cr.w * iw), sy = g.H / (cr.h * ih); return [sx, 0, 0, sy, g.m - cr.x * iw * sx, g.m - cr.y * ih * sy]; }

/* ---------------- masks ---------------- */
function setupMasks() {
  const k = Math.min(1, 1200 / Math.max(iw, ih));
  const mw = Math.max(8, Math.round(iw * k)), mh = Math.max(8, Math.round(ih * k));
  master = { w: mw, h: mh, data: null, base: null };
  refreshMaster();
  remCanvas = mk(mw, mh); selCanvas = mk(mw, mh); selTint = mk(mw, mh);
  hasRemoval = false; hasSelection = false;
}
/* the wand reads what you see: the photo with its distortion and photo objects. It is read again only when the
   wand needs it (masterData), so a change to the photo or its pictures stays quick. */
function refreshMaster() { if (master) { master.data = null; master.base = null; } }
function masterData() {
  if (!master.data) {
    const c = mk(master.w, master.h), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(photoSrc(), 0, 0, master.w, master.h);
    master.data = x.getImageData(0, 0, master.w, master.h);
  }
  return master.data;
}
function alphaOf(c) { const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data; const a = new Uint8ClampedArray(c.width * c.height); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]; return a; }
function putAlpha(c, a) {
  const x = c.getContext('2d'), img = x.createImageData(c.width, c.height), d = img.data;
  for (let i = 0; i < a.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = a[i]; }
  x.putImageData(img, 0, 0);
}
function anyAlpha(c) { const a = alphaOf(c); for (let i = 0; i < a.length; i += 7) if (a[i] > 8) return true; return false; }
function refreshSelTint() {
  const x = selTint.getContext('2d');
  x.clearRect(0, 0, selTint.width, selTint.height);
  x.globalCompositeOperation = 'source-over';
  x.fillStyle = '#0a84ff'; x.fillRect(0, 0, selTint.width, selTint.height);
  x.globalCompositeOperation = 'destination-in'; x.drawImage(selCanvas, 0, 0);
  x.globalCompositeOperation = 'source-over';
}
/* keep weights (1 = keep) for an analysis image of size w x h */
function keepFrom(rem, cr, w, h) {
  const c = mk(w, h), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(rem, cr.x * rem.width, cr.y * rem.height, cr.w * rem.width, cr.h * rem.height, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, k = new Float32Array(w * h);
  for (let i = 0; i < k.length; i++) k[i] = 1 - d[i * 4 + 3] / 255;
  return k;
}
function keepFor(w, h) { return hasRemoval ? keepFrom(remCanvas, cropRect(), w, h) : null; }
const maskStore = new Map();
let maskVer = 0;
/* a: the removal mask's alpha when the caller has just read it */
function snapshotMask(a) {
  maskVer++;
  maskStore.set(maskVer, hasRemoval ? a || alphaOf(remCanvas) : null);
  if (maskStore.size > 24) maskStore.delete(maskStore.keys().next().value);
}
function restoreMask(ver) {
  if (ver === maskVer || !maskStore.has(ver)) return false;
  const a = maskStore.get(ver);
  remCanvas.getContext('2d').clearRect(0, 0, remCanvas.width, remCanvas.height);
  if (a && a.length === remCanvas.width * remCanvas.height) putAlpha(remCanvas, a);
  hasRemoval = !!a; maskVer = ver;
  return true;
}
function rleEncode(a) {
  const outp = []; let cur = 0, run = 0;
  for (let i = 0; i < a.length; i++) { const v = a[i] > 127 ? 1 : 0; if (v === cur) run++; else { outp.push(run); cur = v; run = 1; } }
  outp.push(run);
  return outp.map((n) => n.toString(36)).join(',');
}
function rleDecode(s, n) { const a = new Uint8ClampedArray(n); let i = 0, v = 0; for (const t of s.split(',')) { const r = parseInt(t, 36) || 0; if (v) a.fill(255, i, i + r); i += r; v ^= 1; } return a; }

/* ---------------- layer masks: paint where a layer shows ----------------
   Any layer can have a mask: L.mask = { ver, on, inverted }. Its pixels live here, not in the record: a canvas
   per layer in the main photo's image space, at the size of the removal mask (setupMasks), so it follows the photo
   through crops, turns and flips like lines and objects do. The canvas alpha is how much of the layer shows, and a
   new mask shows everything. Outside the image the layer always shows.
   A mask only changes how its layer is laid onto the others (composeTo). Text art, the wand, src and Remove (a photo
   edit, remCanvas) never read it. ver names a saved copy of the pixels (lmStore), so undo and redo bring them back. */
const lmCanvas = new Map();    // id -> the mask pixels now; c.ver: the copy they match
const lmStore = new Map();     // ver -> { w, h, a }: saved copies, kept while a history step needs them
const lmRev = {};              // id -> goes up on every change, for the mapped copies below
const lmMapped = new Map();    // id -> { key, c }: the mask laid over the artboard
const lmData = new Map();      // id -> { key, d }: the mask as saved in a project file
let lmVer = 0, lmScratch = null;
const LM_KEEP = 48;            // above this many saved copies, the ones nothing names are dropped
const maskOf = (id) => (hasLayer(id) ? layerOf(id).mask || null : null);
/* true when a layer's mask changes how it is drawn */
const maskOn = (id) => { const m = maskOf(id); return !!(m && m.on && lmCanvas.has(id)); };
const anyMask = () => doc.order.some((id) => !!maskOf(id));
function lmTouch(id) { lmRev[id] = (lmRev[id] || 0) + 1; }
function lmBlank(show) {
  const c = mk(master ? master.w : 8, master ? master.h : 8);
  if (show) { const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
  return c;
}
/* keeps a copy of a layer's mask pixels as a new version, for undo */
function snapshotLayerMask(id) {
  const c = lmCanvas.get(id), m = maskOf(id);
  if (!c || !m) return;
  lmVer++;
  lmStore.set(lmVer, { w: c.width, h: c.height, a: alphaOf(c) });
  m.ver = c.ver = lmVer;
  pruneLayerMasks();
}
function restoreLayerMask(id, ver) {
  const s = lmStore.get(ver);
  if (!s) return false;
  let c = lmCanvas.get(id);
  if (!c || c.width !== s.w || c.height !== s.h) { c = mk(s.w, s.h); lmCanvas.set(id, c); }
  putAlpha(c, s.a); c.ver = ver; lmTouch(id);
  return true;
}
/* Saved copies that no layer and no history step names are dropped. The history steps are read as text: a step
   names a copy as "mask":{"ver":n. A copy that a step still names is never dropped, so undo and redo always find
   it; the copies go when their steps leave the history (commitHistory calls this after it drops the oldest step). */
function pruneLayerMasks() {
  if (lmStore.size <= LM_KEEP) return;
  const used = new Set();
  doc.order.forEach((id) => { const m = maskOf(id); if (m) used.add(m.ver); });
  const re = /"mask":\{"ver":(\d+)/g;
  [lastDoc].concat(typeof hist !== 'undefined' ? hist : [], typeof future !== 'undefined' ? future : []).forEach((d) => { if (d) { let r; re.lastIndex = 0; while ((r = re.exec(d))) used.add(+r[1]); } });
  [...lmStore.keys()].forEach((v) => { if (!used.has(v)) lmStore.delete(v); });
}
/* After undo, redo or opening a file: every layer with a mask gets the pixels its record names, and the masks of
   layers that are gone, or have no mask now, are let go. */
function syncLayerMasks() {
  doc.order.forEach((id) => {
    const m = maskOf(id); if (!m) return;
    const c = lmCanvas.get(id);
    if (c && c.ver === m.ver) return;
    if (!restoreLayerMask(id, m.ver) && !c) { lmCanvas.set(id, lmBlank(!m.inverted)); lmTouch(id); }
  });
  [...lmCanvas.keys()].forEach((id) => { if (!maskOf(id)) { lmCanvas.delete(id); lmMapped.delete(id); } });
}
/* Add mask: a mask that shows the whole layer, or, with from = 'selection', only the selected area */
function addLayerMask(id, from) {
  if (!hasLayer(id) || !master) return false;
  const L = layerOf(id);
  if (!L.mask) {
    L.mask = { ver: 0, on: true, inverted: false };
    lmCanvas.set(id, lmBlank(true));
  }
  if (from === 'selection') maskFromSelection(id, true);
  lmTouch(id); snapshotLayerMask(id);
  layerMaskChanged(id, true);
  return true;
}
/* the mask shows the layer only in the selected area (the wand, the lasso, the selection brush) */
function maskFromSelection(id, quiet) {
  const c = lmCanvas.get(id);
  if (!c || !maskOf(id)) return false;
  if (!hasSelection) { if (!quiet) toast('Select an area first with the wand, lasso or selection brush.'); return false; }
  const x = c.getContext('2d');
  x.clearRect(0, 0, c.width, c.height); x.drawImage(selCanvas, 0, 0, c.width, c.height);
  maskOf(id).inverted = false;
  if (!quiet) { lmTouch(id); snapshotLayerMask(id); layerMaskChanged(id); }
  return true;
}
/* show: true shows the whole layer (Show all), false hides it (Hide all) */
function fillLayerMask(id, show) {
  const c = lmCanvas.get(id);
  if (!c) return false;
  const x = c.getContext('2d');
  x.clearRect(0, 0, c.width, c.height);
  if (show !== maskOf(id).inverted) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
  lmTouch(id); snapshotLayerMask(id); layerMaskChanged(id);
  return true;
}
/* Invert swaps what shows and what is hidden. It is a setting of the mask, so the pixels stay as they are. */
function invertLayerMask(id) {
  const m = maskOf(id); if (!m) return false;
  m.inverted = !m.inverted; lmTouch(id); layerMaskChanged(id);
  return true;
}
function setLayerMaskOn(id, on) {
  const m = maskOf(id); if (!m) return false;
  m.on = !!on; lmTouch(id); layerMaskChanged(id, true);
  return true;
}
function deleteLayerMask(id) {
  if (!maskOf(id)) return false;
  delete layerOf(id).mask; lmCanvas.delete(id); lmMapped.delete(id);
  if (ui.tool === 'lmask' && typeof setTool === 'function') setTool('hand');
  layerMaskChanged(id, true);
  return true;
}
/* A gradient over the whole mask: the layer shows fully at the start and fades out to the end. In image pixels.
   kind 'linear': from (x0, y0) to (x1, y1). kind 'radial': shows at the middle (x0, y0) and fades out to the
   distance of (x1, y1). With no points it fills a soft circle in the middle of the artboard. */
function gradientLayerMask(id, kind, pts, live) {
  const c = lmCanvas.get(id), m = maskOf(id);
  if (!c || !m) return false;
  if (!pts) {
    const cr = cropRect(), cx = (cr.x + cr.w / 2) * iw, cy = (cr.y + cr.h / 2) * ih;
    pts = kind === 'radial' ? [cx, cy, cx + Math.max(cr.w * iw, cr.h * ih) * 0.55, cy] : [cx, cr.y * ih, cx, (cr.y + cr.h) * ih];
  }
  const k = c.width / iw, x = c.getContext('2d'), [x0, y0, x1, y1] = pts.map((v) => v * k);
  const G = kind === 'radial' ? x.createRadialGradient(x0, y0, 0, x0, y0, Math.max(1, Math.hypot(x1 - x0, y1 - y0))) : x.createLinearGradient(x0, y0, x1, y1);
  // painted so it reads the same with the mask inverted or not: the start always shows
  const a = m.inverted ? 0 : 1;
  G.addColorStop(0, 'rgba(255,255,255,' + a + ')'); G.addColorStop(1, 'rgba(255,255,255,' + (1 - a) + ')');
  x.clearRect(0, 0, c.width, c.height); x.fillStyle = G; x.fillRect(0, 0, c.width, c.height);
  lmTouch(id);
  // while the gradient is dragged, it is only drawn; the step is saved when the drag ends
  if (live) { lmaskRedraw(id); return true; }
  snapshotLayerMask(id); layerMaskChanged(id);
  return true;
}
/* after a mask command: draw, save a step, and show the mask badge and section */
function layerMaskChanged(id, rebuild) {
  compose(); queueHistory();
  if (rebuild) { buildStack(); if (isLayerTab(ui.tab)) buildPanel(); if (typeof buildRail === 'function') buildRail(); if (typeof buildOptbar === 'function' && ui.tool === 'lmask') buildOptbar(); }
}
/* The mask of a layer laid over the whole artboard (g.TW x g.TH): alpha 1 where the layer shows. Outside the image
   it shows. Inverted is applied here. Cached per change, artboard size and crop; fresh (an export) makes its own. */
function layerMaskFor(id, g, fresh) {
  const c = lmCanvas.get(id), m = maskOf(id);
  if (!c || !m) return null;
  const cr = cropRect(), key = [lmRev[id] || 0, c.ver, m.inverted, g.TW, g.TH, g.m, g.W, g.H, iw, ih, cr.x, cr.y, cr.w, cr.h].join('|');
  const hit = fresh ? null : lmMapped.get(id);
  if (hit && hit.key === key) return hit.c;
  const o = hit && hit.c.width === g.TW && hit.c.height === g.TH ? hit.c : mk(g.TW, g.TH), x = o.getContext('2d'), M = imgTransform(g);
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over';
  x.clearRect(0, 0, o.width, o.height);
  x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height);
  x.setTransform(M[0], M[1], M[2], M[3], M[4], M[5]);
  if (m.inverted) { x.globalCompositeOperation = 'destination-out'; x.drawImage(c, 0, 0, iw, ih); }
  else { x.clearRect(0, 0, iw, ih); x.drawImage(c, 0, 0, iw, ih); }
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over';
  if (!fresh) lmMapped.set(id, { key, c: o });
  return o;
}
/* one scratch canvas, reused for every masked layer */
function maskScratch(w, h) {
  if (!lmScratch) lmScratch = mk(w, h);
  if (lmScratch.width !== w || lmScratch.height !== h) { lmScratch.width = w; lmScratch.height = h; }
  return lmScratch;
}
/* the masks for a project file: one that is only on or off is kept as runs (like the removal mask), a soft one as PNG */
function layerMasksData() {
  const outp = {};
  doc.order.forEach((id) => {
    const c = lmCanvas.get(id); if (!c || !maskOf(id)) return;
    // autosave asks often: a mask that has not changed is not read again
    const key = c.ver + '|' + (lmRev[id] || 0), hit = lmData.get(id);
    if (hit && hit.key === key) { outp[id] = hit.d; return; }
    const a = alphaOf(c);
    let hard = true; for (let i = 0; i < a.length; i++) if (a[i] !== 0 && a[i] !== 255) { hard = false; break; }
    outp[id] = hard ? { w: c.width, h: c.height, rle: rleEncode(a) } : { w: c.width, h: c.height, png: c.toDataURL('image/png') };
    lmData.set(id, { key, d: outp[id] });
  });
  return outp;
}
/* Masks from a project file. A mask made for another size of photo is left out, as the removal mask is. A soft
   mask comes in as PNG, so it may arrive a moment later; returns a promise that settles when every one is in. */
function layerMasksFrom(data) {
  lmCanvas.clear(); lmMapped.clear();
  const waits = [];
  doc.order.forEach((id) => {
    const L = layerOf(id);
    if (!L.mask) return;
    const d = data && data[id];
    if (!d || !master || d.w !== master.w || d.h !== master.h || !(d.rle || d.png)) { delete L.mask; return; }
    L.mask = { ver: 0, on: L.mask.on !== false, inverted: !!L.mask.inverted };
    const c = lmBlank(false); lmCanvas.set(id, c);
    if (d.rle) putAlpha(c, rleDecode(d.rle, d.w * d.h));
    snapshotLayerMask(id);
    if (d.png) waits.push(new Promise((res) => {
      const im = new Image();
      im.onload = () => { const v = c.ver; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); lmStore.set(v, { w: c.width, h: c.height, a: alphaOf(c) }); lmTouch(id); res(); };
      im.onerror = () => res();
      im.src = d.png;
    }));
  });
  return Promise.all(waits);
}
/* Copies a layer's mask to another layer (Duplicate) */
function copyLayerMask(from, to) {
  const m = maskOf(from), c = lmCanvas.get(from);
  if (!m || !c || !hasLayer(to)) return;
  layerOf(to).mask = clone(m);
  const d = mk(c.width, c.height); d.getContext('2d').drawImage(c, 0, 0); d.ver = c.ver;
  lmCanvas.set(to, d); lmTouch(to);
}
/* The mask moves with the photo when bakeImage turns, flips or resizes it. F maps old image pixels to new image
   pixels at the size of the new photo, s turns those into mask pixels. New space outside the old photo shows. */
function bakeLayerMasks(F, oldIw, oldIh) {
  [...lmCanvas.keys()].forEach((id) => {
    const old = lmCanvas.get(id), m = maskOf(id);
    if (!m) return;
    const c = lmBlank(!m.inverted), x = c.getContext('2d'), s = c.width / iw;
    const setT = (q) => x.setTransform(F[0] * s * q, F[1] * s * q, F[2] * s * q, F[3] * s * q, F[4] * s, F[5] * s);
    setT(1); x.globalCompositeOperation = 'destination-out'; x.fillRect(0, 0, oldIw, oldIh);
    x.globalCompositeOperation = 'source-over'; setT(oldIw / old.width); x.drawImage(old, 0, 0);
    x.setTransform(1, 0, 0, 1, 0, 0);
    lmCanvas.set(id, c); lmTouch(id); snapshotLayerMask(id);
  });
}

/* ---------------- photo source: the image, its distortion, and objects placed on the photo ---------------- */
let photoSrcCache = null, objVer = 0;
const warpOn = (P) => Math.abs(P.bulge) > 0.001 || Math.abs(P.twirl) > 0.5;
function photoSrc(P) {
  P = P || doc.photo;
  const objs = doc.objects.filter((o) => isPhotoObj(o) && !o.hidden);
  if (!objs.length && !warpOn(P) && !liqOn(P)) return origImg;
  // while a Liquify stroke is being painted, a smaller copy keeps the brush smooth: ui.liqFast is its long side
  const cap = ui.liqFast || 2400;
  const key = objVer + '|' + [P.bulge, P.twirl, P.warpX, P.warpY, P.warpR].join(',') + '|' + (liqOn(P) ? liqKey(P.liquify) : '') + '|' + cap + '|' + iw + 'x' + ih + '|' + imgVer;
  if (photoSrcCache && photoSrcCache.key === key) return photoSrcCache.c;
  const k = Math.min(1, cap / Math.max(iw, ih));
  const c = mk(Math.round(iw * k), Math.round(ih * k)), x = c.getContext('2d');
  let base = origImg;
  // the brushed photo is worked out at up to 1600 px, which is what text art reads, so letting go of the brush stays quick
  if (liqOn(P)) { const [lw, lh] = liqWorkSize(cap); base = liquifyCanvas(origImg, lw, lh, P); }
  if (warpOn(P)) x.drawImage(warpCanvas(base, c.width, c.height, P), 0, 0);
  else x.drawImage(base, 0, 0, c.width, c.height);
  x.setTransform(k, 0, 0, k, 0, 0);
  objs.forEach((o) => drawObject(x, o));
  x.setTransform(1, 0, 0, 1, 0, 0);
  photoSrcCache = { key, c };
  return c;
}
/* bulge or pinch, and twirl, around a center. Inverse mapping with bilinear sampling. */
function warpCanvas(img, w, h, P) {
  const s = mk(w, h), sx = s.getContext('2d', { willReadFrequently: true });
  sx.drawImage(img, 0, 0, w, h);
  const sd = sx.getImageData(0, 0, w, h), d = sd.data, o = new ImageData(w, h), od = o.data;
  const cx = P.warpX * w, cy = P.warpY * h, R = Math.max(4, P.warpR * Math.min(w, h)), b = P.bulge, tw = P.twirl * Math.PI / 180;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    let dx = x - cx, dy = y - cy;
    const dist = Math.hypot(dx, dy) / R;
    if (dist < 1) {
      const f = 1 - b * (1 - dist) * (1 - dist);
      dx *= f; dy *= f;
      if (tw) { const a = tw * (1 - dist) * (1 - dist), ca = Math.cos(a), sa = Math.sin(a); const tx = dx * ca - dy * sa; dy = dx * sa + dy * ca; dx = tx; }
    }
    const fx = clamp(cx + dx, 0, w - 1.001), fy = clamp(cy + dy, 0, h - 1.001), x0 = fx | 0, y0 = fy | 0, ax = fx - x0, ay = fy - y0;
    const p00 = (y0 * w + x0) * 4, p10 = p00 + 4, p01 = p00 + w * 4, p11 = p01 + 4;
    for (let c = 0; c < 4; c++) od[i + c] = (d[p00 + c] * (1 - ax) + d[p10 + c] * ax) * (1 - ay) + (d[p01 + c] * (1 - ax) + d[p11 + c] * ax) * ay;
  }
  const outC = mk(w, h); outC.getContext('2d').putImageData(o, 0, 0);
  return outC;
}
/* pixel filters after the engine's treatment: hue, shadows, highlights, sepia, posterize, threshold, vignette, grain, pixelate */

/* ---------------- photo to silhouette ----------------
   One setting turns a photo into a clean two-tone shape: Otsu's method finds the split point between
   light and dark by itself, then the shape is closed and opened to lose specks and ragged edges,
   and the holes inside it are filled. Word cloud, Calligram and the other shape styles then read it cleanly. */
function otsuThreshold(lum, n) {
  const hist = new Int32Array(256);
  for (let i = 0; i < n; i++) hist[clamp(Math.round(lum[i] * 255), 0, 255)]++;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, bestVar = -1;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = n - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > bestVar) { bestVar = v; best = t; }
  }
  return best / 255;
}
/* a box minimum or maximum over a square, done in two passes. Each pass keeps a sliding count of set
   pixels, so the cost does not grow with the radius. Past the edge counts as nothing. */
function morph(src, w, h, rad, grow) {
  if (rad < 1) return src;
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  const pass = (a, b, len, lines, step, stride) => {
    for (let l = 0; l < lines; l++) {
      const o = l * stride;
      let s = 0, c = 0;
      for (let k = 0; k < rad && k < len; k++) { s += a[o + k * step]; c++; }
      for (let x = 0; x < len; x++) {
        if (x + rad < len) { s += a[o + (x + rad) * step]; c++; }
        if (x - rad - 1 >= 0) { s -= a[o + (x - rad - 1) * step]; c--; }
        b[o + x * step] = grow ? (s > 0 ? 1 : 0) : (s === c ? 1 : 0);
      }
    }
  };
  pass(src, tmp, w, h, 1, w); pass(tmp, out, h, w, w, 1);
  return out;
}
/* anything not joined to the edge of the picture is a hole inside the shape, so it is filled in */
function fillHoles(m, w, h) {
  const n = w * h, seen = new Uint8Array(n), stack = new Int32Array(n);
  let top = 0;
  const push = (i) => { if (!seen[i] && !m[i]) { seen[i] = 1; stack[top++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (top) {
    const i = stack[--top], x = i % w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (i >= w) push(i - w);
    if (i < n - w) push(i + w);
  }
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = seen[i] ? 0 : 1;
  return out;
}
/* The shape is worked out on a copy of at most SIL_SIDE pixels and scaled up for bigger copies.
   So the photo view, the text art and the exports all show the same shape, and a big copy costs no more.
   silCache keeps the last shape, keyed by the photo and its settings (silKey). */
const SIL_SIDE = 820;
let silCache = null, baseVer = 0;
const silKey = (P, ver) => (ver ?? baseVer) + '|' + JSON.stringify(P);
function silhouetteMask(lum, w, h, P) {
  const n = w * h;
  const thr = P.silThreshold > 0 ? P.silThreshold : otsuThreshold(lum, n);
  let m = new Uint8Array(n);
  const dark = !P.silInvert;
  for (let i = 0; i < n; i++) m[i] = ((lum[i] < thr) === dark) ? 1 : 0;
  const rad = Math.max(1, Math.round(P.silhouette * 0.012 * Math.max(w, h)));
  m = morph(m, w, h, rad, 1); m = morph(m, w, h, rad, 0);   // close: lose the gaps
  m = morph(m, w, h, rad, 0); m = morph(m, w, h, rad, 1);   // open: lose the specks
  if (P.silPick) m = keepPart(m, w, h, P.silPick);
  // the paper picked as the shape keeps its holes: filling them would only give back the whole frame
  if (P.silFill !== false && !m.frame) m = fillHoles(m, w, h);
  return m;
}
/* Only the part that was clicked stays: pick is a point in 0..1 units of the whole photo (so it outlasts a crop).
   The part is everything joined to that point with the same value, so a click on the paper around a dark cat
   makes the paper the shape, and a click on a light cat on dark paper makes the cat the shape.
   frame is set on the result when the part is paper that reaches the edge of the picture. */
function keepPart(m, w, h, pick) {
  const cr = cropRect(), u = (pick[0] - cr.x) / cr.w, v = (pick[1] - cr.y) / cr.h;
  if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return m;
  const n = w * h, s = Math.min(w - 1, (u * w) | 0) + Math.min(h - 1, (v * h) | 0) * w, val = m[s];
  const out = new Uint8Array(n), stack = new Int32Array(n);
  let top = 0, edge = false;
  out[s] = 1; stack[top++] = s;
  while (top) {
    const i = stack[--top], x = i % w;
    if (x === 0 || x === w - 1 || i < w || i >= n - w) edge = true;
    if (x > 0 && !out[i - 1] && m[i - 1] === val) { out[i - 1] = 1; stack[top++] = i - 1; }
    if (x < w - 1 && !out[i + 1] && m[i + 1] === val) { out[i + 1] = 1; stack[top++] = i + 1; }
    if (i >= w && !out[i - w] && m[i - w] === val) { out[i - w] = 1; stack[top++] = i - w; }
    if (i < n - w && !out[i + w] && m[i + w] === val) { out[i + w] = 1; stack[top++] = i + w; }
  }
  out.frame = edge && !val;
  return out;
}
/* average the tones down to fit side, for working out the shape */
function shrinkLum(lum, w, h, side) {
  const k = side / Math.max(w, h), sw = Math.max(1, Math.round(w * k)), sh = Math.max(1, Math.round(h * k));
  const sum = new Float32Array(sw * sh), cnt = new Float32Array(sw * sh);
  for (let y = 0; y < h; y++) {
    const o = Math.min(sh - 1, (y * sh / h) | 0) * sw;
    for (let x = 0; x < w; x++) { const j = o + Math.min(sw - 1, (x * sw / w) | 0); sum[j] += lum[y * w + x]; cnt[j]++; }
  }
  for (let j = 0; j < sum.length; j++) sum[j] /= cnt[j] || 1;
  return { lum: sum, w: sw, h: sh };
}
/* a shape mask scaled smoothly to w x h, then cut at the middle so its edge stays clean */
function scaleMask(s, w, h) {
  if (s.w === w && s.h === h) return s.m;
  const a = mk(s.w, s.h), ax = a.getContext('2d'), id = ax.createImageData(s.w, s.h);
  for (let i = 0; i < s.m.length; i++) id.data[i * 4 + 3] = s.m[i] ? 255 : 0;
  ax.putImageData(id, 0, 0);
  const c = mk(w, h), cx = c.getContext('2d', { willReadFrequently: true });
  cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high';
  cx.drawImage(a, 0, 0, w, h);
  const d = cx.getImageData(0, 0, w, h).data, m = new Uint8Array(w * h);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] >= 128 ? 1 : 0;
  return m;
}
/* the shape as a picture: black on white, scaled smoothly */
function silhouetteCanvas(s, W, H) {
  const a = mk(s.w, s.h), ax = a.getContext('2d'), id = ax.createImageData(s.w, s.h);
  for (let i = 0; i < s.m.length; i++) { const v = s.m[i] ? 0 : 255; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
  ax.putImageData(id, 0, 0);
  const c = mk(W, H), cx = c.getContext('2d');
  cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high';
  cx.drawImage(a, 0, 0, W, H);
  return c;
}
function silhouetteSrc(t, P, key) {
  const { w, h, r, g, b, lum } = t, n = w * h;
  let m;
  if (key && silCache && silCache.key === key) m = scaleMask(silCache, w, h);
  else {
    const s = Math.max(w, h) > SIL_SIDE ? shrinkLum(lum, w, h, SIL_SIDE) : { lum, w, h };
    const sm = { w: s.w, h: s.h, m: silhouetteMask(s.lum, s.w, s.h, P) };
    if (key) silCache = Object.assign({ key }, sm);
    m = scaleMask(sm, w, h);
  }
  for (let i = 0; i < n; i++) { const v = m[i] ? 0 : 1; r[i] = v; g[i] = v; b[i] = v; lum[i] = v; }
  return t;
}

/* hue, tone and effects after the engine treatment. cache: the shape of a silhouette may be kept and reused (see silCache) */
const drain = (gen) => { let r; while (!(r = gen.next()).done); return r.value; };
/* cache: true keeps the shape under silKey(P); a string is the key to use */
function finishSrc(t, P, cache) { return drain(finishSrcGen(t, P, cache)); }
function* finishSrcGen(t, P, cache) {
  const { w, h, r, g, b, lum } = t, n = w * h;
  const any = P.hue || P.shadows || P.highlights || P.sepia || P.posterize >= 2 || P.threshold > 0 || P.vignette || P.grain || P.pixelate >= 1;
  if (!any && !(P.silhouette > 0)) return t;
  if (any) {
    if (P.pixelate >= 1) {
      const bs = Math.max(1, Math.round(P.pixelate * w / 400));
      for (let y0 = 0; y0 < h; y0 += bs) { pixelateRow(t, bs, y0); if ((y0 / bs & 15) === 15) yield { stage: 'Photo effects', p: y0 / h * 0.3 }; }
    }
    // hue rotation matrix, the same one CSS hue-rotate uses
    const a = (P.hue || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    const c = { t, hue: P.hue || 0, shadows: P.shadows || 0, highlights: P.highlights || 0, sepia: P.sepia || 0, vignette: P.vignette || 0, grain: P.grain || 0, threshold: P.threshold || 0,
      lv: P.posterize >= 2 ? Math.round(P.posterize) - 1 : 0,
      H: [0.213 + ca * 0.787 - sa * 0.213, 0.715 - ca * 0.715 - sa * 0.715, 0.072 - ca * 0.072 + sa * 0.928,
        0.213 - ca * 0.213 + sa * 0.143, 0.715 + ca * 0.285 + sa * 0.140, 0.072 - ca * 0.072 - sa * 0.283,
        0.213 - ca * 0.213 - sa * 0.787, 0.715 - ca * 0.715 + sa * 0.715, 0.072 + ca * 0.928 + sa * 0.072] };
    for (let i0 = 0; i0 < n; i0 += 1 << 17) { filterRange(c, i0, Math.min(n, i0 + (1 << 17))); yield { stage: 'Photo effects', p: 0.3 + 0.6 * i0 / n }; }
  }
  return P.silhouette > 0 ? silhouetteSrc(t, P, typeof cache === 'string' ? cache : cache ? silKey(P) : null) : t;
}
/* the pixel loops of finishSrcGen, as plain functions the browser can speed up */
function pixelateRow(t, bs, y0) {
  const { w, h, r, g, b } = t;
  for (let x0 = 0; x0 < w; x0 += bs) {
    let sr = 0, sg = 0, sb = 0, cnt = 0;
    for (let y = y0; y < Math.min(h, y0 + bs); y++) for (let x = x0; x < Math.min(w, x0 + bs); x++) { const i = y * w + x; sr += r[i]; sg += g[i]; sb += b[i]; cnt++; }
    sr /= cnt; sg /= cnt; sb /= cnt;
    for (let y = y0; y < Math.min(h, y0 + bs); y++) for (let x = x0; x < Math.min(w, x0 + bs); x++) { const i = y * w + x; r[i] = sr; g[i] = sg; b[i] = sb; }
  }
}
function filterRange(c, i0, i1) {
  const { w, h, r, g, b, lum } = c.t, { hue, shadows, highlights, sepia, vignette, grain, threshold, lv, H } = c;
  for (let i = i0; i < i1; i++) {
    let R = r[i], G = g[i], B = b[i];
    if (hue) { const r0 = R, g0 = G, b0 = B; R = H[0] * r0 + H[1] * g0 + H[2] * b0; G = H[3] * r0 + H[4] * g0 + H[5] * b0; B = H[6] * r0 + H[7] * g0 + H[8] * b0; }
    if (shadows || highlights) {
      const l = 0.2126 * R + 0.7152 * G + 0.0722 * B;
      const d = shadows * 0.45 * (1 - l) * (1 - l) * (1 - l) + highlights * 0.45 * l * l * l;
      R += d; G += d; B += d;
    }
    if (sepia) {
      const sr = 0.393 * R + 0.769 * G + 0.189 * B, sg = 0.349 * R + 0.686 * G + 0.168 * B, sb = 0.272 * R + 0.534 * G + 0.131 * B;
      R += (sr - R) * sepia; G += (sg - G) * sepia; B += (sb - B) * sepia;
    }
    if (vignette) {
      const x = (i % w) / w - 0.5, y = ((i / w) | 0) / h - 0.5, v = 1 - vignette * smooth01((Math.hypot(x, y) - 0.25) / 0.5);
      R *= v; G *= v; B *= v;
    }
    if (grain) {
      const x = Math.round((i % w) / w * 1600), y = Math.round(((i / w) | 0) / h * 1600);
      const nz = (((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1) + 1) % 1 - 0.5;
      R += nz * grain * 0.35; G += nz * grain * 0.35; B += nz * grain * 0.35;
    }
    if (lv) { R = Math.round(clamp(R, 0, 1) * lv) / lv; G = Math.round(clamp(G, 0, 1) * lv) / lv; B = Math.round(clamp(B, 0, 1) * lv) / lv; }
    if (threshold > 0) { const l = 0.2126 * R + 0.7152 * G + 0.0722 * B; R = G = B = l >= threshold ? 1 : 0; }
    r[i] = clamp(R, 0, 1); g[i] = clamp(G, 0, 1); b[i] = clamp(B, 0, 1);
    lum[i] = 0.2126 * r[i] + 0.7152 * g[i] + 0.0722 * b[i];
  }
}
function smooth01(x) { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); }
/* the analysis copy text art reads: prepared, treated and filtered */
function srcFrom(img, maxSide, cr, P, rem) {
  const b = C.prepare(img, maxSide, cr);
  return finishSrc(C.treat(b, Object.assign({}, P, { keepMask: rem ? keepFrom(rem, cr, b.w, b.h) : null })), P, P === doc.photo);
}

/* ---------------- photo pipeline ---------------- */
/* baseFrom is the picture baseSrc was read from, so the photo view knows whether src still shows the photo.
   srcLook: the settings src was made with, without Liquify, so a Liquify stroke can start from src (03e-liquify.js) */
let baseFrom = null, srcState = null, srcLook = null;
function rebuildBase() { if (origImg) { stopPhotoJobs(); baseFrom = photoSrc(); baseSrc = C.prepare(baseFrom, 800, cropRect()); baseVer++; rebuildSrc(); } }
function rebuildSrc() { if (baseSrc) { stopPhotoJobs(); srcState = photoState(); srcLook = photoLook(); src = finishSrc(C.treat(baseSrc, Object.assign({}, doc.photo, { keepMask: keepFor(baseSrc.w, baseSrc.h) })), doc.photo, true); drainSrcReady(); } }
/* While a photo job runs, src still holds the last crop and size, but cropRect(), iw and ih are already new.
   After a Liquify stroke, undo or redo, src still holds the photo before it while the 'liquify' job works the new
   one out (03e-liquify.js); the photo job follows that job.
   Work that reads src and maps it into the image waits for the new copy: fn runs now, or when the job is done. */
let srcReady = [];
const srcBusy = () => !!(jobs.src || jobs.liquify);
function whenSrcReady(fn) { if (!srcBusy()) fn(); else srcReady.push(fn); }
function drainSrcReady() { const list = srcReady; srcReady = []; list.forEach((fn) => fn()); }
/* A 'liquify' job that ends without starting the photo job (it failed, or the strokes changed meanwhile and the
   photo was made again another way): the work that waited for it goes on, unless the photo job is at work. */
function srcSettled() {
  if (srcBusy()) return;
  textWaiting.forEach((id) => { if (hasLayer(id) && kindOf(id) === 'text') scheduleText(0, id); });
  textWaiting.clear();
  drainSrcReady();
}
/* The same work as rebuildBase or rebuildSrc, then the photo view, text art and thumbnails, done as a job in
   short slices so a change to the photo never freezes the window. While it runs, baseSrc and src still hold the
   last copy; the artboard takes its new shape at once, from the crop and the picture's size (boardAspect).
   newBase: the picture or the crop changed, so the 800 px copy is read again. */
let srcToken = 0;
function stopPhotoJobs() { srcToken++; ['src', 'photo'].forEach((k) => { if (jobs[k]) { jobs[k].cancelled = true; delete jobs[k]; } }); }
/* the size C.prepare gives a copy of img, without making it */
function prepDims(img, maxSide, cr) {
  const iw0 = img.naturalWidth || img.width, ih0 = img.naturalHeight || img.height, w0 = cr.w * iw0, h0 = cr.h * ih0, k = Math.min(1, maxSide / Math.max(w0, h0));
  return { w: Math.max(8, Math.round(w0 * k)), h: Math.max(8, Math.round(h0 * k)) };
}
function rebuildPhotoSoon(newBase, keepView) {
  if (!origImg || !baseSrc) return;
  stopPhotoJobs();
  const token = srcToken, ver = baseVer + (newBase ? 1 : 0), from = newBase ? photoSrc() : baseFrom, cr = Object.assign({}, cropRect()), P = Object.assign({}, doc.photo), state = photoState(), look = photoLook();
  const g = photoViewGeom();
  if (newBase) {
    // a small copy at once, so the picture keeps up; the sharp one follows. keepView: the view on screen stands in
    // (the quick view of a Liquify stroke, sharper than this copy), unless the photo has taken another shape
    const gv = photoViewGeom();
    if (!keepView || !photoCanvas || Math.abs(photoCanvas.width / photoCanvas.height - gv.W / gv.H) > 0.01) {
      const q = finishSrc(C.treat(C.prepare(from, 400, cr), Object.assign({}, P, { feather: 0 })), P, false);
      setPhotoView(drain(photoDrawGen(q, photoViewGeom().W, photoViewGeom().H)), photoViewGeom());
    }
  } else if (photoCanvas && photoCanvas.width === g.W && photoCanvas.height === g.H) setPhotoView(photoCanvas, g);   // the removed areas show at once
  compose();
  runJob('src', (function* () {
    const base = newBase ? yield* C.prepareGen(from, 800, cr) : baseSrc;
    const keepMask = hasRemoval ? keepFrom(remCanvas, cr, base.w, base.h) : null;
    const t = yield* C.treatGen(base, Object.assign({}, P, { keepMask }));
    return { base, s: yield* finishSrcGen(t, P, silKey(P, ver)) };
  })(), (res) => {
    if (token !== srcToken) return;
    if (newBase) { baseFrom = from; baseSrc = res.base; }
    baseVer = ver;
    src = res.s; srcState = state; srcLook = look;
    rebuildPhotoView(); compose();
    // locked text art waits only when an edit to it came in while this job ran
    // each applied text art layer starts again. A locked one waits only when an edit to it came in while this job ran.
    doc.order.filter((id) => kindOf(id) === 'text').forEach((id) => { const T = layerOf(id); if (T.applied && (!T.locked || textWaiting.has(id))) scheduleText(0, id); });
    textWaiting.clear();
    drainSrcReady();
    thumbsSoon(); statusIdle();
    if (ui.tab === 'photo' && newBase) buildPanel();
  }, () => { textWaiting.clear(); drainSrcReady(); });
}
/* text art reads the live photo, or the photo as it was when the text art was locked. Only the main text art
   (doc.text) can be locked; the other text art layers read the live photo. */
function textSource(T = doc.text) {
  const sid = shapeIdOf(T);
  if (sid !== 'photo') return layerSrc(sid);
  return T.locked && lockSnap ? lockSnap.src : src;
}
/* the source the photo-colored letters of T take their colors from, when it is not the one they are laid out from;
   null when the layout colors stand, undefined while it is still being read */
function colorSrcOf(T) {
  const fid = fillIdOf(T);
  if (fid === shapeIdOf(T) || !activeLayers(T).some((L) => L.color === 'image')) return null;
  return fid === 'photo' ? src : (layerSrc(fid) || undefined);
}

/* ---------------- double exposure: text art read from a Picture layer ----------------
   Each text art layer reads two pictures: shapeFrom, the one its letters are laid out from, and fillFrom, the one
   shown in its photo-colored and filled letters. Each is 'photo' (the main photo, the default) or the id of a
   Picture layer. A missing field, or a layer that is gone, reads the main photo. */
const readId = (v) => (v && v !== 'photo' && isPictureLayer(v) ? v : 'photo');
const shapeIdOf = (T) => readId(T && T.shapeFrom);
const fillIdOf = (T) => readId(T && T.fillFrom);
const readsPicture = (T) => shapeIdOf(T) !== 'photo' || fillIdOf(T) !== 'photo';
/* the main photo and every Picture layer, the main photo first */
const photoKindIds = () => ['photo'].concat(doc.order.filter(isPictureLayer));
/* references to layers that are gone fall back to the main photo (after a delete, an undo or opening a file) */
function normalizeTextReads() {
  textIds().forEach((id) => {
    const T = layerOf(id);
    ['shapeFrom', 'fillFrom'].forEach((k) => { if (k in T && readId(T[k]) !== T[k] || T[k] === 'photo') delete T[k]; });
  });
}
/* Points text art layer id at the picture it is laid out from (which 'shape') or colored by (which 'fill').
   A new shape lays it out again; new colors only draw its letters again. */
function setTextReads(id, which, from) {
  if (!hasLayer(id) || kindOf(id) !== 'text') return false;
  const T = layerOf(id), key = which === 'shape' ? 'shapeFrom' : 'fillFrom', to = readId(from);
  if ((which === 'shape' ? shapeIdOf(T) : fillIdOf(T)) === to) return false;
  if (to === 'photo') delete T[key]; else T[key] = to;
  if (T.locked && readsPicture(T)) { lockText(false); toast('Text art that reads a Picture layer cannot be kept while you edit the photo, so it is unlocked.'); }
  if (T.applied) { if (which === 'shape') scheduleText(0, id); else redrawFill(0, id); }
  queueHistory();
  return true;
}
/* The analysis copy of a Picture layer that text art reads, like src for the main photo: the layer drawn at the
   size of src (so the same shape as the artboard), read with neutral settings. Its see-through parts count as
   removed, so Cutout follows them. Made as a sliced job per layer ('src:' + id), kept until the layer, the crop or
   the photo's size changes. layerSrc returns it, or null while it is made; the text art that reads it starts again
   when it is ready. */
const layerSrcs = new Map(), layerSrcWait = new Map();
const layerSrcKey = (id) => picVerOf(id) + '|' + src.w + 'x' + src.h + '|' + iw + 'x' + ih + '|' + JSON.stringify(cropRect());
function layerSrc(id) {
  if (!src || !isPictureLayer(id)) return null;
  const key = layerSrcKey(id), hit = layerSrcs.get(id);
  if (hit && hit.key === key) return hit.s;
  startLayerSrc(id, key);
  return null;
}
/* fn runs once the copy of Picture layer id is ready, with it (or with null when it cannot be made) */
function whenLayerSrc(id, fn) {
  const s = layerSrc(id);
  if (s || !isPictureLayer(id) || !src) { fn(s); return; }
  if (!layerSrcWait.has(id)) layerSrcWait.set(id, []);
  layerSrcWait.get(id).push(fn);
}
function startLayerSrc(id, key) {
  const job = 'src:' + id;
  if (jobs[job] && jobs[job].key === key) return;
  const settle = (s) => { const w = layerSrcWait.get(id) || []; layerSrcWait.delete(id); w.forEach((fn) => fn(s)); };
  const j = runJob(job, layerSrcGen(id, src.w, src.h), (s) => {
    // the layer changed while it was read: read it again (the waiting callers wait on), or it is gone
    if (!isPictureLayer(id) || !src) { settle(null); return; }
    if (layerSrcKey(id) !== key) { layerSrc(id); return; }
    layerSrcs.set(id, { key, s });
    // the text art that reads this picture starts again
    textIds().forEach((tid) => {
      const T = layerOf(tid); if (!T.applied) return;
      if (shapeIdOf(T) === id) scheduleText(0, tid);
      else if (fillIdOf(T) === id) redrawFill(0, tid);
    });
    settle(s);
    statusIdle();
  }, () => settle(null), () => {});
  j.key = key;
}
/* the copy itself, in slices: w x h is the size of the main photo's copy it stands beside */
function* layerSrcGen(id, w, h) {
  const c = pictureCanvas(id, { k: 1, W: w, H: h, m: 0, TW: w, TH: h }, 1);
  yield { stage: 'Reading ' + layerName(id), p: 0.1 };
  const base = yield* remap(C.prepareGen(c, Math.max(w, h), FULL()), 0.1, 0.5, 'Reading ' + layerName(id));
  // see-through parts of the layer count as removed, so a cut-out picture gives its own shape
  const a = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  let keepMask = null;
  for (let i = 3; i < a.length; i += 4) if (a[i] < 250) { keepMask = new Float32Array(w * h); break; }
  if (keepMask) for (let i = 0; i < keepMask.length; i++) keepMask[i] = a[i * 4 + 3] / 255;
  yield { stage: 'Reading ' + layerName(id), p: 0.55 };
  const t = yield* remap(C.treatGen(base, { keepMask }), 0.55, 1, 'Reading ' + layerName(id));
  t.fromLayer = id;
  return t;
}
/* the picture in the filled letters of a text art layer that reads a Picture layer: the layer at the size of the
   photo view, cut to the artboard, the same frame as photoKept */
const picFills = new Map();
function pictureFill(id) {
  const W = photoKept ? photoKept.width : artGeom().W, H = photoKept ? photoKept.height : artGeom().H;
  const key = picVerOf(id) + '|' + W + 'x' + H + '|' + JSON.stringify(cropRect()), hit = picFills.get(id);
  if (hit && hit.key === key) return hit.c;
  const c = pictureCanvas(id, { k: 1, W, H, m: 0, TW: W, TH: H }, 1);
  picFills.set(id, { key, c });
  return c;
}
/* the pictures on Picture layers changed (ids, or all of them): the text art that reads them follows */
function pictureSourcesChanged(ids) {
  textIds().forEach((tid) => {
    const T = layerOf(tid); if (!T.applied) return;
    const hit = (q) => q !== 'photo' && (!ids || ids.includes(q));
    if (hit(shapeIdOf(T))) scheduleText(120, tid);
    else if (hit(fillIdOf(T))) redrawFill(60, tid);
  });
}
/* Keep text art while editing the photo: only for the main text art, and only while it reads the main photo */
function lockText(on) {
  if (on && readsPicture(doc.text)) { toast('Text art that reads a Picture layer cannot be kept while you edit the photo.'); on = false; }
  if (on) lockSnap = { src, img: (() => { const s = photoSrc(), c = mk(s.width || s.naturalWidth, s.height || s.naturalHeight); c.getContext('2d').drawImage(s, 0, 0); return c; })(), photo: clone(doc.photo), crop: Object.assign({}, cropRect()), rem: hasRemoval ? (() => { const c = mk(remCanvas.width, remCanvas.height); c.getContext('2d').drawImage(remCanvas, 0, 0); return c; })() : null };
  else lockSnap = null;
  doc.text.locked = !!on;
  if (!on && doc.text.applied) scheduleText(0, 'text');
}
/* The photo view shows at once from src, the 800 px copy that text art reads and that has the same
   treatment. The full-size view follows as a job in short slices, so no change to the photo freezes the window. */
/* the photo's settings, without its layer mask: a mask never changes the photo or what text art reads */
const photoJSON = () => JSON.stringify(doc.photo, (k, v) => (k === 'mask' ? undefined : v));
const photoState = () => JSON.stringify(cropRect()) + photoJSON();
/* the same without Liquify and the eye: the photo as it looks before any stroke bends it (03e-liquify.js) */
const photoLook = () => JSON.stringify(cropRect()) + JSON.stringify(doc.photo, (k, v) => (k === 'mask' || k === 'liquify' || k === 'visible' ? undefined : v));
function photoViewGeom() {
  // the on-screen photo never needs more than about 1800 px; compose scales it to the artboard
  const g0 = artGeom(), cap = Math.min(1, 1800 / Math.max(g0.W, g0.H));
  return { W: Math.max(1, Math.round(g0.W * cap)), H: Math.max(1, Math.round(g0.H * cap)) };
}
function rebuildPhotoView() {
  if (!origImg || !baseSrc) return;
  const g = photoViewGeom(), cr = cropRect(), P = Object.assign({}, doc.photo), state = photoState();
  // while the photo is being read again, or worked out through the Liquify field (03e-liquify.js), the last view is
  // only resized; the job draws the new one when done
  if (srcBusy() && photoCanvas) { const c = mk(g.W, g.H); c.getContext('2d').drawImage(photoCanvas, 0, 0, g.W, g.H); setPhotoView(c, g); return; }
  const from = photoSrc();
  const fresh = src && baseFrom === from && srcState === state;
  const q = fresh ? src : finishSrc(C.treat(C.prepare(from, 800, cr), Object.assign({}, P, { feather: 0 })), P, true);
  setPhotoView(drain(photoDrawGen(q, g.W, g.H)), g);
  // the full-size view, when the screen can show more than the quick copy has
  const fw = from.naturalWidth || from.width, fh = from.naturalHeight || from.height;
  const side = Math.min(Math.max(g.W, g.H), Math.max(cr.w * fw, cr.h * fh));
  if (side > Math.max(q.w, q.h) + 8) {
    runJob('photo', photoLayerGen(side, cr, P, g.W, g.H), (v) => {
      if (photoState() !== state || photoSrc() !== from) return;
      const now = photoViewGeom();
      if (now.W !== g.W || now.H !== g.H) return;
      setPhotoView(v.photo, g); compose();
      if (!Object.keys(jobs).length) statusIdle();
    });
  } else if (jobs.photo) { jobs.photo.cancelled = true; delete jobs.photo; hudUpdate(); }
}
/* photo is the edited photo at the view size; the removal mask is laid over it here.
   quiet: a quick view while a Liquify stroke is painted; the letters filled with the photo wait for the real one. */
function setPhotoView(photo, g, quiet) {
  photoCanvas = photo;
  if (!quiet) textIds().forEach((id) => { const T = layerOf(id); if (fillWanted(T) && !T.locked) redrawFill(30, id); });
  photoKept = mk(g.W, g.H);
  remVis = mk(g.W, g.H); remVisKey = ''; remVisGeom = null;
  const pk = photoKept.getContext('2d');
  pk.drawImage(photoCanvas, 0, 0);
  if (hasRemoval) {
    const cr = cropRect();
    const sx = cr.x * remCanvas.width, sy = cr.y * remCanvas.height, sw = cr.w * remCanvas.width, sh = cr.h * remCanvas.height;
    pk.globalCompositeOperation = 'destination-out'; pk.drawImage(remCanvas, sx, sy, sw, sh, 0, 0, g.W, g.H); pk.globalCompositeOperation = 'source-over';
    remVisGeom = { g, sx, sy, sw, sh };
    removedShown();
  }
}
/* The removed areas as the Photo layer shows them: a color, or squares in the tones of the paper at the size of
   the normal checker. Drawn again only when the zoom, the paper or the color changes. */
function removedShown() {
  if (!remVis || !remVisGeom) return remVis;
  const { g, sx, sy, sw, sh } = remVisGeom, a = artGeom(), cap = g.W / Math.max(1, a.W);
  // remVis is the photo at view size: one of its pixels is 1 / cap artboard pixels
  // with a transparent background a removed area is clear in the file too, so Show transparency as Black or White
  // paints it plain as well. On a paper background it keeps the checkerboard: the file gets the paper there.
  const plain = doc.removed.show === 'color' ? doc.removed.color : removedGround();
  const color = !!plain, cell = color ? 0 : Math.round(checkerCell(a)) * cap, gm = a.m * cap;
  const key = color ? 'c' + plain : 'k' + cell + paperClass() + gm;
  if (key === remVisKey) return remVis;
  remVisKey = key;
  const rv = remVis.getContext('2d');
  rv.globalCompositeOperation = 'source-over'; rv.setTransform(1, 0, 0, 1, 0, 0); rv.clearRect(0, 0, g.W, g.H);
  // the squares start at the corner of the artboard, as the checker under a transparent paper does
  rv.setTransform(1, 0, 0, 1, -gm, -gm);
  rv.fillStyle = color ? plain : checkerPattern(rv, cell, paperClass());
  rv.fillRect(gm, gm, g.W, g.H);
  rv.setTransform(1, 0, 0, 1, 0, 0);
  rv.globalCompositeOperation = 'destination-in'; rv.drawImage(remCanvas, sx, sy, sw, sh, 0, 0, g.W, g.H); rv.globalCompositeOperation = 'source-over';
  return remVis;
}
/* a treated copy drawn onto a canvas of W x H */
function* photoDrawGen(t, W, H) {
  const { w, h } = t, tmp = mk(w, h), tx = tmp.getContext('2d'), band = Math.max(1, Math.floor((1 << 17) / w));
  for (let y0 = 0; y0 < h; y0 += band) {
    const bh = Math.min(band, h - y0), id = new ImageData(w, bh);
    rgbaRange(t, id.data, y0 * w, (y0 + bh) * w); tx.putImageData(id, 0, y0);
    yield { stage: 'Drawing the photo', p: y0 / h };
  }
  if (w === W && h === H) return tmp;
  const photo = mk(W, H);
  photo.getContext('2d').drawImage(tmp, 0, 0, W, H);
  return photo;
}
function rgbaRange(t, d, a, e) { for (let i = a; i < e; i++) { const j = (i - a) * 4; d[j] = t.r[i] * 255; d[j + 1] = t.g[i] * 255; d[j + 2] = t.b[i] * 255; d[j + 3] = 255; } }
/* the edited photo at a given size: { photo } with no removal applied */
function* photoLayerGen(maxSide, cr, P, W, H) {
  // a silhouette replaces the whole photo, so a known shape is simply drawn at the size asked for
  if (P.silhouette > 0 && silCache && silCache.key === silKey(P)) return { photo: silhouetteCanvas(silCache, W, H) };
  const p = yield* C.prepareGen(photoSrc(P), maxSide, cr);
  const t0 = yield* C.treatGen(p, Object.assign({}, P, { feather: 0 }));
  const t = yield* finishSrcGen(t0, P, true);
  return { photo: yield* photoDrawGen(t, W, H) };
}
function photoLayerCanvas(maxSide, cr, P, W, H) { return drain(photoLayerGen(maxSide, cr, P, W, H)); }
/* The checkerboard that means "clear in the file". Its squares are about 9 screen pixels at the current zoom,
   so it reads as a checkerboard at any picture size, and its tones follow the paper the art is made for, so the
   letters show on it as they will in print. cell: the size of a square in artboard pixels. */
const checkerCache = new Map();
// light and gray: at least 50 levels apart, so the board reads next to fine letters. Dark: a quieter 25 levels,
// so small mid-gray letters do not turn to texture on it; the edge of a clear artboard is outlined anyway
const CHECKER_TONES = { light: ['#ffffff', '#c3c3ca'], gray: ['#aeaeb3', '#7a7a7f'], dark: ['#3d3d42', '#242428'] };
/* What clear areas show on screen: the checkerboard, or plain black or white (View > Show transparency as). A view
   setting kept in the preferences, never in the project, the undo history or an exported file. */
/* removed photo areas follow Show transparency as only while the background is transparent */
function removedGround() { const c = clearGround(); return doc.out.transparent && c !== 'checker' ? c : null; }
/* the checker size the artboard was last composed with, so a zoom that changes it can draw it again */
let composedCell = 0;
function checkerShown() {
  if (isMock()) return false;
  return (doc.out.transparent && clearGround() === 'checker') || (hasRemoval && doc.removed.show !== 'color' && !removedGround());
}
/* after a zoom settles: the squares were drawn for the old zoom, so draw them again at about 9 screen pixels */
function checkerSettle() {
  if (!origImg || !checkerShown() || Math.round(checkerCell()) === composedCell) return false;
  compose(); return true;
}
function transpShow() { const v = prefs.transpShow; return v === 'black' || v === 'white' ? v : 'checker'; }
function clearGround() { const v = transpShow(); return v === 'black' ? '#000000' : v === 'white' ? '#ffffff' : 'checker'; }
function setTranspShow(v) {
  prefs.transpShow = TRANSP_SHOW.some((q) => q[0] === v) ? v : 'checker'; savePrefs();
  remVisKey = '';
  // a rebuilt panel loses the focus: give it back to the same choice, so the keyboard keeps its place
  const a = document.activeElement, back = a && a.closest && a.closest('#transpShow') ? prefs.transpShow : null;
  if (origImg) { compose(); buildPanel(); }
  if (back) { const b = document.querySelector('#transpShow button[data-v="' + back + '"]'); if (b) b.focus(); }
  syncMenus();
}
/* exact: the size of a square in the pixels of x. The tile is drawn at a whole number of pixels and the pattern
   scaled to the exact size, so the normal, the sharp and the removed-area checkers keep the same squares. */
function checkerPattern(x, exact, cls) {
  exact = clamp(exact || 8, 0.5, 256);
  const cell = clamp(Math.round(exact), 2, 256);
  const t = CHECKER_TONES[cls] || CHECKER_TONES.light, key = cell + t[0];
  let cv = checkerCache.get(key);
  if (!cv) {
    cv = mk(cell * 2, cell * 2); const c = cv.getContext('2d');
    c.fillStyle = t[0]; c.fillRect(0, 0, cell * 2, cell * 2); c.fillStyle = t[1]; c.fillRect(0, 0, cell, cell); c.fillRect(cell, cell, cell, cell);
    if (checkerCache.size >= 6) checkerCache.delete(checkerCache.keys().next().value);
    checkerCache.set(key, cv);
  }
  const pat = x.createPattern(cv, 'repeat'), k = exact / cell;
  if (Math.abs(k - 1) > 1e-6 && pat && pat.setTransform && typeof DOMMatrix !== 'undefined') pat.setTransform(new DOMMatrix().scale(k));
  return pat;
}
/* artboard pixels for 9 screen pixels at the current zoom. g: the artboard about to be drawn, when the canvas
   has not taken its size yet (a new picture) */
function checkerCell(g) {
  const tw = g ? g.TW : canvas.width, th = g ? g.TH : canvas.height;
  const z = !isMock() && ui.zoom === 'fit' ? fitScale(tw, th) : displayZoom(), per = tw ? z * designW() / tw : 1;
  return isFinite(per) && per > 0 ? 9 / per : 8;
}
function photoChanged(what) {
  if (what === 'source') refreshMaster();
  rebuildPhotoSoon(what === 'crop' || what === 'source');
  queueHistory();
}
function maskChanged() {
  rebuildPhotoSoon(false);
  snapshotMask(); queueHistory();
  if (ui.tab === 'photo') buildPanel();
}

/* ---------------- lines: bezier nodes in image pixels ---------------- */
function flatten(path, map, k) {
  const N = path.nodes, outp = [];
  if (!N || !N.length) return outp;
  const r0 = (n) => (n.w ?? path.width / 2) * k;
  const segs = path.closed ? N.length : N.length - 1;
  if (segs <= 0) { const [x, y] = map(N[0].x, N[0].y); return [[x, y, r0(N[0])]]; }
  for (let i = 0; i < segs; i++) {
    const a = N[i], b = N[(i + 1) % N.length];
    const p0 = map(a.x, a.y), p1 = map(a.x + (a.ox || 0), a.y + (a.oy || 0)), p2 = map(b.x + (b.ix || 0), b.y + (b.iy || 0)), p3 = map(b.x, b.y);
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) + Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
    const steps = clamp(Math.ceil(len / 3), 1, 80);
    for (let s = i === 0 ? 0 : 1; s <= steps; s++) {
      const t = s / steps, u = 1 - t;
      const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
      const y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
      outp.push([x, y, r0(a) * u + r0(b) * t]);
    }
  }
  return outp;
}
/* Catmull-Rom handles turn a point list into smooth, editable curves */
function smoothNodes(pts, closed) {
  const n = pts.length;
  return pts.map((p, i) => {
    const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const tx = (b[0] - a[0]) / 6, ty = (b[1] - a[1]) / 6;
    const end = !closed && (i === 0 || i === n - 1);
    return { x: p[0], y: p[1], w: p[2], ix: end && i === 0 ? 0 : -tx, iy: end && i === 0 ? 0 : -ty, ox: end && i === n - 1 ? 0 : tx, oy: end && i === n - 1 ? 0 : ty };
  });
}
function pathsFn() {
  const cr = cropRect(), paths = doc.lines.paths;
  return (W, H) => {
    const kx = W / (cr.w * iw), ky = H / (cr.h * ih);
    // a group is filled when its first path is (closed shapes feed the Vector shapes mask of Word cloud and Calligram)
    const lead = new Map(); paths.forEach((p) => { if (p.group != null && !lead.has(p.group)) lead.set(p.group, pathFillShown(p)); });
    return paths.map((p) => ({ text: p.text, closed: !!p.closed, fill: !!(p.closed && (pathFillShown(p) || lead.get(p.group))), group: p.group ?? 'p' + p.id, hidden: !!p.hidden, pts: flatten(p, (x, y) => [(x - cr.x * iw) * kx, (y - cr.y * ih) * ky], kx) })).filter((p) => p.pts.length > 1);
  };
}

/* ---------------- text art jobs ---------------- */
/* the styles of a text art layer (T, by default the one the panel works on) that its source draws */
function activeLayers(T = curText()) {
  const s = T.source;
  return T.layers.filter((L) => s === 'both' || (s === 'lines') === (L.mode === 'paths'));
}
function engineLayer(L) {
  const P = Object.assign({}, L);
  if (!P.inkColor) delete P.inkColor;
  if (P.mode === 'grid') P.ramp = P.rampName === 'Custom' ? (P.ramp || RAMPS.Classic) : RAMPS[P.rampName] || RAMPS.Classic;
  if (P.mode === 'paths' || P.maskSource === 'vector' || (MODES[P.mode] && MODES[P.mode].usesLines)) P.__pathsFn = pathsFn();
  return P;
}
function sceneFor(layers, scale, over, T = curText()) {
  // aspect: the artboard's own shape, so the letters fill exactly the artboard, whatever copy of the photo they read
  return Object.assign({ width: doc.out.width, aspect: boardAspect(), scale, flipX: !!T.flipX, flipY: !!T.flipY, paper: doc.out.paper, transparent: doc.out.transparent, margin: doc.out.margin, colorModel: doc.out.colorModel, paperClass: paperClass(), ground: groundHex(), layers: layers.map(engineLayer) }, over || {});
}
function* remap(gen, a, b, stage) {
  let r;
  while (!(r = gen.next()).done) { const v = r.value || {}; yield { stage: stage || v.stage || 'Working', p: a + (b - a) * clamp(v.p || 0, 0, 1) }; }
  return r.value;
}
/* the letters of one text art layer, T its record */
function* textGen(T = doc.text) {
  const g = artGeom();
  const scene = sceneFor(activeLayers(T), g.k, null, T);
  const o = yield* remap(C.renderGen(textSource(T), scene), 0, 0.82);
  // photo colors from another picture than the one the letters are laid out from (fillFrom)
  const cs = colorSrcOf(T);
  if (cs) yield* remap(C.recolorGen(o, cs, scene), 0.82, 0.86, 'Coloring the letters');
  const c = mk(o.W, o.H);
  // a software canvas draws each letter right away, inside the sliced job. A GPU canvas would save all of them
  // for the first time it is shown, and that one step could freeze the window for most of a second.
  syncFill(o, T);
  yield* remap(C.drawGen(c.getContext('2d', { willReadFrequently: true }), o, 1, Object.assign({ noPaper: true }, fillOpts(fillBase(T)))), 0.86, 1, 'Drawing the letters');
  return { out: o, canvas: c };
}
/* ---------------- letter fill ----------------
   A filled layer shows the photo through its letters. The engine draws the letters as a mask and lays the
   picture in; this part hands it the picture: the photo as the Photo layer shows it, crop, edits and removed
   areas included. Locked text art keeps the photo it was locked with. The soft photo is blurred once for each
   picture and softness, at a reduced size, and kept, so moving the slider never blurs the full photo again. */
const FILL_KEYS = C.FILL_KEYS;
let fillCache = new WeakMap(), lockFill = null;
/* the picture in the letters of a text art layer (T): the photo, or the copy a locked main text art keeps */
function fillBase(T = doc.text) {
  if (fillIdOf(T) !== 'photo') return pictureFill(fillIdOf(T));
  if (T.locked && lockSnap) {
    if (!lockFill || lockFill.snap !== lockSnap) lockFill = { snap: lockSnap, c: drain(photoDrawGen(lockSnap.src, lockSnap.src.w, lockSnap.src.h)) };
    return lockFill.c;
  }
  return photoKept;
}
const fillOpts = (base) => (base ? { fillImage: (L) => fillPictureGen(base, L) } : {});
/* the picture for one layer: the photo, blurred for a soft photo, with Photo strength laid on, in the output
   color model like the letters. fillPictureGen makes it in slices; fillPicture is the same picture at once. */
function fillPicture(base, L) { return drain(fillPictureGen(base, L)); }
function* fillPictureGen(base, L) {
  if (!base) return null;
  const soft = C.fillSoftOn(L), pop = clamp(+L.fillPop || 0, 0, 1), model = doc.out.colorModel || 'rgb';
  // drawn on a shape: the letters there must show even where the photo is as light as the paper
  const shape = L.shapeRegion ? (paperClass() === 'dark' ? 'up' : 'down') : '';
  if (!soft && pop < 0.01 && model === 'rgb' && !shape) return base;
  const key = (soft ? clamp(+L.fillSoft || 0.012, 0.001, 0.2).toFixed(4) : '0') + '|' + pop.toFixed(2) + '|' + model + '|' + shape;
  let m = fillCache.get(base);
  if (!m) { m = new Map(); fillCache.set(base, m); }
  if (m.has(key)) return m.get(key);
  let c = soft ? softPhoto(base, clamp(+L.fillSoft || 0.012, 0.001, 0.2)) : base;
  if (pop >= 0.01) c = popPhoto(c, pop);
  if (shape) c = toneInPhoto(c, shape);
  if (model !== 'rgb') c = yield* modelPhotoGen(c, model);
  if (m.size >= 6) m.delete(m.keys().next().value);
  m.set(key, c);
  return c;
}
/* Output color for the picture in the letters: Gray and B/W with canvas filters where they exist, in bands of
   rows; 16 colors and the CMYK proof (and the others without filters) one band of rows at a time, with the
   engine's own mapping read through a 6 bit table. */
function* modelPhotoGen(src0, model) {
  const w = src0.width, h = src0.height, c = mk(w, h), x = c.getContext('2d', { willReadFrequently: true });
  if ((model === 'gray' || model === 'bw') && typeof x.filter === 'string') {
    // the filter runs over bands of rows, so a very large picture never makes one long task
    x.filter = model === 'gray' ? 'grayscale(1)' : 'grayscale(1) contrast(100000)';
    const fb = Math.max(1, Math.floor((1 << 21) / Math.max(1, w)));
    for (let y0 = 0; y0 < h; y0 += fb) {
      const bh = Math.min(fb, h - y0);
      x.drawImage(src0, 0, y0, w, bh, 0, y0, w, bh);
      yield { stage: 'Coloring the photo for the letters', p: (y0 + bh) / h };
    }
    x.filter = 'none';
    return c;
  }
  x.clearRect(0, 0, w, h); x.drawImage(src0, 0, 0);
  // a 6 bits per channel table, filled as colors turn up, so each color is worked out once
  const lut = new Int32Array(1 << 18).fill(-1);
  const band = Math.max(1, Math.floor((1 << 17) / Math.max(1, w)));
  for (let y0 = 0; y0 < h; y0 += band) {
    const bh = Math.min(band, h - y0), id = x.getImageData(0, y0, w, bh), d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const q = ((d[i] >> 2) << 12) | ((d[i + 1] >> 2) << 6) | (d[i + 2] >> 2);
      let v = lut[q];
      if (v < 0) { const o = C.modelRGB(model, d[i] / 255, d[i + 1] / 255, d[i + 2] / 255); v = lut[q] = (Math.round(o[0] * 255) << 16) | (Math.round(o[1] * 255) << 8) | Math.round(o[2] * 255); }
      d[i] = v >> 16 & 255; d[i + 1] = v >> 8 & 255; d[i + 2] = v & 255;
    }
    x.putImageData(id, 0, y0);
    yield { stage: 'Coloring the photo for the letters', p: (y0 + bh) / h };
  }
  return c;
}
/* The blur radius is a share of the longer side of the picture, so the preview and every export blur alike.
   The photo is made smaller first, to a size where the radius is a few pixels, and blurred there: quick at any
   photo size, and the softness hides the smaller size when it is drawn large again. */
function softPhoto(base, soft) {
  const bw = base.width, bh = base.height, long = Math.max(bw, bh);
  const side = Math.min(long, clamp(Math.round(8 / soft), 160, 1200)), k = side / long;
  const w = Math.max(1, Math.round(bw * k)), h = Math.max(1, Math.round(bh * k)), r = soft * side;
  // the edges are mirrored outward first, so the blur does not pull in darkness from outside the photo
  const pad = Math.ceil(r * 2.5) + 1, ext = mk(w + 2 * pad, h + 2 * pad), ex = ext.getContext('2d');
  for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
    ex.setTransform(i ? -1 : 1, 0, 0, j ? -1 : 1, pad + (i > 0 ? 2 * w : 0), pad + (j > 0 ? 2 * h : 0));
    ex.drawImage(base, 0, 0, w, h);
  }
  const c = mk(w, h), x = c.getContext('2d');
  if (typeof x.filter === 'string') { x.filter = 'blur(' + r.toFixed(2) + 'px)'; x.drawImage(ext, -pad, -pad); x.filter = 'none'; }
  else {
    // no canvas filters: shrink to about the radius and grow back, which blurs as well
    const t = mk(Math.max(2, Math.round(w / Math.max(1, r))), Math.max(2, Math.round(h / Math.max(1, r))));
    t.getContext('2d').drawImage(ext, pad, pad, w, h, 0, 0, t.width, t.height);
    x.imageSmoothingQuality = 'high'; x.drawImage(t, 0, 0, w, h);
  }
  return c;
}
/* Photo strength: richer color and a little more contrast inside the letters, where small shapes read as flat */
function popPhoto(src0, pop) {
  const c = mk(src0.width, src0.height), x = c.getContext('2d');
  if (typeof x.filter !== 'string') return src0;
  x.filter = 'saturate(' + (1 + 0.9 * pop).toFixed(3) + ') contrast(' + (1 + 0.35 * pop).toFixed(3) + ')';
  x.drawImage(src0, 0, 0); x.filter = 'none';
  return c;
}
/* The photo kept off the paper's own tone: on light paper even its whites become a middle gray (down), on
   dark paper its blacks a middle gray (up), so every letter of a shape word reads at least half as strong as
   the ink, while the tones keep their order */
function toneInPhoto(src0, dir) {
  const c = mk(src0.width, src0.height), x = c.getContext('2d');
  if (typeof x.filter !== 'string') return src0;
  x.filter = dir === 'up' ? 'contrast(0.75) brightness(1.6)' : 'contrast(0.7) brightness(0.52)';
  x.drawImage(src0, 0, 0); x.filter = 'none';
  return c;
}
/* the letters are laid out already; a fill setting is copied onto them by style id. T: their text art layer */
function syncFill(o, T = doc.text) {
  if (!o) return;
  for (const R of o.layers) { const L = T.layers.find((q) => q.id === R.id); if (L) for (const k of FILL_KEYS) R[k] = L[k]; }
}
/* A change to the fill only draws the letters again, without laying them out again. id: the text art layer,
   by default the one the panel works on. */
function redrawFill(delay, id = curTextId()) {
  const rt = rtOf(id);
  clearTimeout(rt.fillTimer);
  rt.fillTimer = setTimeout(() => {
    const T = hasLayer(id) && kindOf(id) === 'text' ? layerOf(id) : null;
    if (!T || !T.applied || !rt.out || !rt.canvas) return;
    if (jobs[rt.job]) { rt.fillDirty = true; return; }
    const o = rt.out;
    // the picture the letters take their colors from is still being read: its job draws them when it is ready
    const cs = colorSrcOf(T);
    if (cs === undefined) return;
    runJob(rt.job, (function* () {
      syncFill(o, T);
      yield* C.recolorGen(o, cs, sceneFor(activeLayers(T), 1, null, T));
      const c = mk(o.W, o.H);
      yield* C.drawGen(c.getContext('2d', { willReadFrequently: true }), o, 1, Object.assign({ noPaper: true }, fillOpts(fillBase(T))));
      return c;
    })(), (c) => {
      if (rt.out !== o) return;
      rt.canvas = c; if (reveal && reveal.id === id) stopReveal(); compose(); statusIdle();
      if (rt.fillDirty) { rt.fillDirty = false; redrawFill(0, id); }
    });
  }, delay ?? 60);
}
const fillWanted = (T = doc.text) => T.applied && activeLayers(T).some((L) => C.fillOn(L));
/* Lays out one text art layer again after a pause. id: by default the one the panel works on, so an edit in
   the Text art panel runs only that layer. */
function scheduleText(delay, id = curTextId()) {
  const rt = rtOf(id);
  clearTimeout(rt.timer);
  rt.timer = setTimeout(() => startText(id), delay ?? 140);
}
/* every text art layer that is applied, for a change they all read (the paper, the size, the fonts).
   skipLocked leaves out a locked main text art. */
function scheduleAllText(delay, skipLocked) {
  textIds().forEach((id) => { const T = layerOf(id); if (T.applied && !(skipLocked && T.locked)) scheduleText(delay, id); });
}
function startText(id = 'text') {
  if (!hasLayer(id) || kindOf(id) !== 'text') return;
  const T = layerOf(id), rt = rtOf(id);
  if (!T || !src || !T.applied || ui.cropDraft) return;
  // the photo is being read again, or worked out after a Liquify stroke, undo or redo; text art starts when it is
  // done. Locked text art reads its own copy and goes on.
  if (srcBusy() && !(T.locked && lockSnap)) { textWaiting.add(id); return; }
  // a Picture layer it reads is being read: the job starts it again when it is ready
  if (shapeIdOf(T) !== 'photo' && !layerSrc(shapeIdOf(T))) return;
  if (colorSrcOf(T) === undefined) return;
  if (!activeLayers(T).length) { rt.canvas = null; rt.out = null; compose(); return; }
  runJob(rt.job, textGen(T), (res) => {
    rt.out = res.out; rt.canvas = res.canvas;
    if (rt.fillDirty) { rt.fillDirty = false; redrawFill(0, id); }
    // the first look kept the photo on screen while it was drawn. The letters now land on the photo, and the
    // photo gives way to the paper once they are all in place.
    const fromPhoto = ui.textWhenDrawn && id === 'text';
    if (fromPhoto) setView(ui.revealNext === id ? 'mix' : 'text');
    // the reveal plays only for the text art layer that was just given its look (revealSoon)
    if (ui.revealNext === id) { ui.revealNext = false; startReveal(fromPhoto ? () => { if (ui.view === 'mix') setView('text'); } : null, id); } else if (reveal && reveal.id === id) stopReveal();
    compose(); updatePrint(); updatePalette(); statusIdle();
  });
}

/* Work runs in short slices so the window stays responsive. Gentle mode uses shorter slices and longer rests. */
const jobs = {};
const jobLog = [];   // the names of the last jobs started, newest last (the tests read it)
function runJob(kind, gen, onDone, onFail, onCancel) {
  if (jobs[kind]) jobs[kind].cancelled = true;
  jobLog.push(kind); if (jobLog.length > 300) jobLog.shift();
  const j = { kind, cancelled: false, start: performance.now(), progress: { stage: 'Starting', p: 0 } };
  jobs[kind] = j;
  const step = () => {
    // a stopped job leaves the list, or whatever waits for the jobs to end (the recipe pictures) waits forever.
    // onCancel: for a caller that waits on the job itself
    if (j.cancelled) { if (jobs[kind] === j) delete jobs[kind]; if (onCancel) onCancel(); return; }
    const budget = doc.out.gentle ? 6 : 14, rest = doc.out.gentle ? 24 : 1;
    const t0 = performance.now();
    let r, last = null;
    try {
      do { r = gen.next(); if (!r.done && r.value) last = r.value; } while (!r.done && performance.now() - t0 < budget);
    } catch (e) {
      if (jobs[kind] === j) delete jobs[kind];
      hudUpdate(); console.error(e);
      toast('Could not finish: ' + (e && e.message ? e.message : e));
      if (onFail) onFail(e);
      return;
    }
    if (r.done) { if (jobs[kind] === j) delete jobs[kind]; hudUpdate(); onDone(r.value); return; }
    if (last) j.progress = last;
    hudUpdate();
    setTimeout(step, rest);
  };
  setTimeout(step, 0);
  hudUpdate();
  return j;
}
function hudUpdate() {
  const list = Object.values(jobs).filter((j) => !j.cancelled);
  const j = list[list.length - 1];
  const hud = $('hud');
  // the last job is done: the line under the picture goes back to the size and letter count, so no old
  // progress (such as an export's) stays behind. It waits a moment, so the job's own finish has counted its letters.
  if (!j) {
    hud.hidden = true;
    setTimeout(() => { if ($('status').classList.contains('busy') && !Object.values(jobs).some((q) => !q.cancelled)) statusIdle(); }, 0);
    return;
  }
  const age = performance.now() - j.start;
  const pct = Math.round(clamp(j.progress.p || 0, 0, 1) * 100);
  $('status').textContent = j.progress.stage + ' · ' + pct + '%';
  $('status').classList.add('busy');
  if (age < 180) { setTimeout(hudUpdate, 190 - age); return; }
  hud.hidden = false;
  $('hudStage').textContent = j.progress.stage;
  $('hudPct').textContent = pct + '%';
  $('hudBar').style.width = pct + '%';
}
$('hudCancel').onclick = () => { for (const k of Object.keys(jobs)) { jobs[k].cancelled = true; delete jobs[k]; } hudUpdate(); statusIdle(); toast('Stopped. The last finished result is still shown.'); };
function statusIdle() {
  const st = $('status'); st.classList.remove('busy');
  if (!origImg) { st.textContent = 'Open an image to start'; return; }
  const g = artGeom();
  const n = textIds().reduce((a, id) => { const r = textRT.get(id), o = r && r.out; return a + (o ? o.layers.reduce((b, l) => b + l.items.length, 0) : 0); }, 0);
  const q = previewScale() < 1 ? 'preview ' + g.TW + ' × ' + g.TH + ' px, exports at ' + (doc.out.width + 2 * Math.round(doc.out.width * doc.out.margin)) + ' px' : g.TW + ' × ' + g.TH + ' px';
  // a preview reads a smaller copy of the photo, and an export lays the letters out again from the full one: a few
  // of the faintest letters can come and go, so a large count is rounded and said to be about
  const about = previewScale() < 1 && n >= 1000, p = about ? Math.pow(10, Math.floor(Math.log10(n)) - 2) : 1;
  st.textContent = q + (n ? ' · ' + (about ? 'about ' : '') + (Math.round(n / p) * p).toLocaleString() + ' letters' : '');
}

/* ---------------- compositing the three layers ---------------- */
const gco = (b) => (!b || b === 'normal' ? 'source-over' : b);
/* Draws the layers, bottom to top, in doc.order. S holds canvases sized to the artboard (photo ones to its inner area).
   opt.only limits the layers drawn; otherwise each layer's eye decides. */
function composeTo(x, g, S, opt) {
  opt = opt || {};
  const TW = g.TW, TH = g.TH;
  // opt.view composes only the part of the picture the window is showing, at the resolution of the
  // screen. Everything below still works in artboard pixels, so only the transform changes.
  const v = opt.view;
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  x.clearRect(0, 0, v ? v.cw : TW, v ? v.ch : TH);
  if (v) x.setTransform(v.s, 0, 0, v.s, -v.x * v.s, -v.y * v.s);
  if (opt.ground === 'paper') { x.fillStyle = doc.out.paper; x.fillRect(0, 0, TW, TH); }
  else if (opt.ground === 'checker' && v) {
    // the sharp redraw gets its squares at the resolution of the screen, so their edges stay crisp
    // the pattern starts where the artboard starts on screen, so its squares line up with the normal view
    // each edge sits on the whole screen pixel nearest to where the normal checker puts it: edges stay crisp,
    // and rounding never adds up, so the squares do not drift away from the normal view across the screen
    const C = Math.round(checkerCell()), t = CHECKER_TONES[paperClass()] || CHECKER_TONES.light, k = C * v.s;
    const ex = (i) => Math.round(i * k - v.x * v.s), ey = (j) => Math.round(j * k - v.y * v.s);
    const i0 = Math.floor(v.x / C), i1 = Math.ceil((v.x + v.cw / v.s) / C), j0 = Math.floor(v.y / C), j1 = Math.ceil((v.y + v.ch / v.s) / C);
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = t[0]; x.fillRect(0, 0, v.cw, v.ch);
    if ((i1 - i0) * (j1 - j0) < 40000) {
      x.fillStyle = t[1];
      for (let j = j0; j < j1; j++) { const y0 = ey(j), y1 = ey(j + 1); for (let i = i0 + ((i0 + j) & 1); i < i1; i += 2) x.fillRect(ex(i), y0, ex(i + 1) - ex(i), y1 - y0); }
    }
    x.setTransform(v.s, 0, 0, v.s, -v.x * v.s, -v.y * v.s);
  } else if (opt.ground === 'checker') { composedCell = Math.round(checkerCell()); x.fillStyle = checkerPattern(x, composedCell, paperClass()); x.fillRect(0, 0, TW, TH); }
  else if (opt.ground) { x.fillStyle = opt.ground; x.fillRect(0, 0, TW, TH); }
  const on = (id) => (opt.only ? inOnly(opt.only, id) : layerOf(id).visible);
  const shown = (id) => on(id) && !!S[id];
  for (let i = doc.order.length - 1; i >= 0; i--) {
    const id = doc.order[i], L = layerOf(id);
    if (!on(id)) continue;
    let a = opt.ignoreOpacity ? 1 : (L.opacity ?? 1);
    if (opt.mixFade && mixFadeFor(id, shown)) a *= doc.out.mixPhoto;
    x.globalAlpha = a; x.globalCompositeOperation = opt.ignoreOpacity ? 'source-over' : gco(L.blend);
    const draw = S[id] && DRAW_KIND[kindOf(id)];
    if (!draw) continue;
    // a masked layer is drawn on its own first, cut by its mask, then laid on with its opacity and blend
    const mask = maskOn(id) ? layerMaskFor(id, g) : null;
    if (!mask) { draw(x, g, S, id, { a, v, on }); continue; }
    const sc = maskScratch(x.canvas.width, x.canvas.height), sx = sc.getContext('2d');
    sx.setTransform(1, 0, 0, 1, 0, 0); sx.globalAlpha = 1; sx.globalCompositeOperation = 'source-over';
    sx.clearRect(0, 0, sc.width, sc.height);
    sx.setTransform(x.getTransform());
    draw(sx, g, S, id, { a: 1, v, on });
    sx.globalAlpha = 1; sx.globalCompositeOperation = 'destination-in'; sx.drawImage(mask, 0, 0, TW, TH);
    sx.globalCompositeOperation = 'source-over';
    x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = a; x.globalCompositeOperation = opt.ignoreOpacity ? 'source-over' : gco(L.blend);
    x.drawImage(sc, 0, 0); x.restore();
  }
  x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
}
/* How each kind of layer lands on the artboard. S[id] is the layer's canvas. */
const DRAW_KIND = {
  // the main photo's canvas covers the inner artboard, and the removed areas belong to it. A Picture layer's
  // canvas covers the whole artboard, already clipped to its inner area (pictureCanvas).
  photo: (x, g, S, id) => {
    if (id !== 'photo') { x.drawImage(S[id], 0, 0, g.TW, g.TH); return; }
    if (S.removed) x.drawImage(S.removed, g.m, g.m, g.W, g.H);
    x.drawImage(S[id], g.m, g.m, g.W, g.H);
  },
  // text art covers the whole artboard, or the part a sharp redraw shows (view)
  text: (x, g, S, id, c) => {
    if (id === 'text' && S.removedInText && !c.on('photo')) { x.globalAlpha = 0.6; x.drawImage(S.removedInText, g.m, g.m, g.W, g.H); x.globalAlpha = c.a; }
    // a sharp redraw piece covers the view; a layer without one (left out of S.viewSized) is its full canvas
    if (c.v && !(S.viewSized && !S.viewSized.has(id))) x.drawImage(S[id], c.v.x, c.v.y, c.v.cw / c.v.s, c.v.ch / c.v.s);
    else x.drawImage(S[id], 0, 0, g.TW, g.TH);
  },
  lines: (x, g, S, id) => x.drawImage(S[id], 0, 0, g.TW, g.TH)
};
/* In Mix view a photo layer that sits under the topmost text art that is shown is faded.
   shown(id) tells whether a layer is drawn. */
function mixFadeFor(id, shown) {
  if (kindOf(id) !== 'photo') return false;
  const top = doc.order.find((q) => kindOf(q) === 'text' && shown(q));
  return top !== undefined && doc.order.indexOf(id) > doc.order.indexOf(top);
}
/* stroked lines and objects on a vector layer, cached per layer */
const vecCache = new Map(), vecVers = { lines: 0 };
let vecVer = 0;   // goes up when any vector layer changes
/* a vector layer changed; with no id, every vector layer */
function vecBump(id) {
  vecVer++;
  if (id) vecVers[id] = (vecVers[id] || 0) + 1;
  else doc.order.forEach((q) => { if (kindOf(q) === 'lines') vecVers[q] = (vecVers[q] || 0) + 1; });
}
function vectorCanvas(g, scale, id = 'lines') {
  const key = (vecVers[id] || 0) + '|' + objVer + '|' + g.TW + 'x' + g.TH + '|' + JSON.stringify(cropRect());
  const hit = vecCache.get(id);
  if (!scale && hit && hit.key === key) return hit.c;
  const c = mk(g.TW, g.TH), x = c.getContext('2d');
  drawVectorLayer(x, g, id);
  if (!scale) vecCache.set(id, { key, c });
  return c;
}
/* adds the canvas of every vector and Picture layer beyond the main ones to S. want(id) can leave some out. */
function vecLayersInto(S, g, scale, want) {
  doc.order.forEach((id) => {
    if (isPrimary(id) || (want && !want(id))) return;
    if (kindOf(id) === 'lines') S[id] = vectorCanvas(g, scale, id);
    else if (kindOf(id) === 'photo') S[id] = pictureCanvas(id, g, scale);
  });
  return S;
}
/* The same for an export, one layer per step: at full size a layer can take a while, so the job yields between
   layers instead of drawing them all at once. p0 and p1: the share of the progress bar these steps take. */
function* vecLayersGen(S, g, scale, want, p0, p1) {
  const ids = doc.order.filter((id) => !isPrimary(id) && (!want || want(id)) && (kindOf(id) === 'lines' || kindOf(id) === 'photo'));
  for (let i = 0; i < ids.length; i++) {
    yield { stage: 'Drawing ' + layerName(ids[i]), p: p0 + (p1 - p0) * i / ids.length };
    const id = ids[i];
    S[id] = kindOf(id) === 'lines' ? vectorCanvas(g, scale, id) : pictureCanvas(id, g, scale);
  }
  return S;
}
/* The pictures and shapes on a Picture layer, on a canvas the size of the whole artboard, clipped to its inner
   area like the photo. Cached per layer, keyed on that layer's own version, so dragging a shape on one layer
   never draws the other Picture layers again; scale (an export) draws a fresh one. */
const picCache = new Map(), picVers = {};
let picSeen = 0;
/* a Picture layer's objects changed; with no list, every Picture layer */
function picBump(ids) { (ids || doc.order.filter(isPictureLayer)).forEach((id) => { picVers[id] = (picVers[id] || 0) + 1; }); }
/* objChanged says which layers changed. Any other change to the objects (undo, opening a file) only raises objVer,
   and then every Picture layer counts as changed. */
function picVerOf(id) { if (picSeen !== objVer) { picBump(); picSeen = objVer; } return picVers[id] || 0; }
function pictureCanvas(id, g, scale) {
  const key = picVerOf(id) + '|' + g.TW + 'x' + g.TH + '|' + g.m + '|' + JSON.stringify(cropRect());
  const hit = picCache.get(id);
  if (!scale && hit && hit.key === key) return hit.c;
  const c = mk(g.TW, g.TH), x = c.getContext('2d'), M = imgTransform(g);
  x.save();
  x.beginPath(); x.rect(g.m, g.m, g.W, g.H); x.clip();
  x.setTransform(M[0], M[1], M[2], M[3], M[4], M[5]);
  objsOn(id).filter((o) => !o.hidden).forEach((o) => drawObject(x, o));
  x.restore();
  if (!scale) picCache.set(id, { key, c });
  return c;
}
function drawVectorLayer(x, g, id = 'lines') {
  const M = imgTransform(g);
  x.save(); x.setTransform(M[0], M[1], M[2], M[3], M[4], M[5]);
  // strokes and fills, a group as one shape (03f-vector.js)
  drawPathUnits(x, vecPaths(id));
  objsOn(id).filter((o) => !o.hidden).forEach((o) => drawObject(x, o));
  x.restore();
}
/* true when a text art layer is shown with its letters drawn; with no id, when any is */
function textShown(id) {
  if (id === undefined) return textIds().some((q) => textShown(q));
  const r = textRT.get(id), T = hasLayer(id) ? layerOf(id) : null;
  return !!(T && T.visible && T.applied && r && r.canvas);
}
/* adds the canvas of every text art layer to S: null when it is hidden, the reveal while its letters fly in */
function textLayersInto(S) {
  textIds().forEach((id) => { S[id] = textShown(id) ? (reveal && reveal.id === id ? revealFrame() : textRT.get(id).canvas) : null; });
  return S;
}
function compose() {
  if (!origImg || !photoCanvas) return;
  const g = artGeom();
  const TW = g.TW, TH = g.TH;
  if (canvas.width !== TW || canvas.height !== TH) { canvas.width = TW; canvas.height = TH; }
  const mock = doc.out.mock !== 'artboard';
  const x = ctx;
  if (hasRemoval) composedCell = Math.round(checkerCell());
  const S = { photo: photoKept, removed: hasRemoval ? removedShown() : null, lines: vectorCanvas(g), removedInText: doc.removed.inText && hasRemoval ? removedShown() : null };
  textLayersInto(S); vecLayersInto(S, g);
  if (ui.cropDraft) composeTo(x, g, { photo: photoKept, removed: S.removed }, { only: ['photo'], ground: '#808080', ignoreOpacity: true });
  else if (mock) {
    // on paper or a shirt, the sheet or the shirt shows through a transparent background
    composeTo(x, g, vecLayersInto(textLayersInto({ lines: S.lines }), g), { only: ['text', 'lines'], ground: doc.out.transparent ? null : 'paper' });
    if (ui.compare.on) drawSplit(x, g, S);
  }
  else {
    composeTo(x, g, S, { mixFade: ui.view === 'mix', ground: doc.out.transparent ? clearGround() : 'paper' });
    if (ui.compare.on) drawSplit(x, g, S);
  }
  if (hasSelection && !mock && (doc.photo.visible || ui.cropDraft)) {
    const cr = cropRect();
    x.globalAlpha = 0.38;
    x.drawImage(selTint, cr.x * selTint.width, cr.y * selTint.height, cr.w * selTint.width, cr.h * selTint.height, g.m, g.m, g.W, g.H);
    x.globalAlpha = 1;
  }
  canvas.setAttribute('aria-label', 'Artwork: ' + doc.order.filter((id) => layerOf(id).visible).map(layerName).join(', '));
  layoutStage();
  drawOverlay();
  updateCTA();
  updatePaperNote();
  syncViewSeg();
  scheduleCrisp();
  stackThumbsSoon();
}

/* ---------------- sharp redraw when zoomed in ----------------
   The artwork canvas holds one pixel per artboard pixel, so zooming past 100% enlarges those pixels
   and the letters go blocky. Once the view settles, the part of the picture on screen is drawn again
   at the resolution of the screen, from the letters that are already worked out. No second layout,
   and never larger than the window, so the work does not grow with the zoom. */
let crispCanvas = null, crispTimer = null;
const crispTexts = new Map();   // the sharp piece of each text art layer, by id
/* the text art layers a sharp redraw draws again: shown, with letters laid out. A hidden layer costs nothing. */
const crispIds = () => textIds().filter((id) => { const T = layerOf(id), r = textRT.get(id); return T.visible && T.applied && r && r.out && r.canvas; });
function crispWanted() {
  if (!src || ui.cropDraft || revealing() || doc.out.mock !== 'artboard' || ui.compare.on) return false;
  if (!crispIds().length) return false;
  // from the numbers only: reading the canvas off the page here would force a layout on every compose.
  // Zoomed in, the letters are drawn again sharp. Zoomed far out, as on a phone, they are drawn again at the
  // size they show, because a fine screen of letters shrunk as a picture shows stripes (moire).
  const r = displayZoom() * designW() / canvas.width;
  return r > 1.2 || r < 0.45;
}
let crispShown = false;
function hideCrisp() { if (crispShown) { const c = $('crisp'); if (c) c.hidden = true; crispShown = false; } }
let crispJob = 0;
function scheduleCrisp(delay) {
  // Nothing here may read the page: this runs after every compose, and asking for a size or a
  // position would make the browser lay the page out again in the middle of the drawing work.
  // Whether a sharp redraw is wanted at all is decided later, in the timer.
  if (crispTimer) clearTimeout(crispTimer);
  crispJob++;
  if (jobs.crisp) jobs.crisp.cancelled = true;
  hideCrisp();
  crispTimer = setTimeout(() => { if (!checkerSettle()) drawCrisp(); }, delay ?? 200);
}
/* The piece of the artboard the window is showing, in canvas pixels, with how many screen pixels
   each one gets. Returns null when there is nothing worth drawing. */
function crispView() {
  const cr = canvas.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
  const left = Math.max(cr.left, wr.left), top = Math.max(cr.top, wr.top);
  const right = Math.min(cr.right, wr.right), bottom = Math.min(cr.bottom, wr.bottom);
  if (right - left < 8 || bottom - top < 8) return null;
  const perCanvas = cr.width / canvas.width;
  // the screen's own pixels, and no more: a 4K window is about 8 million, whatever the zoom
  const s = perCanvas * Math.min(2, window.devicePixelRatio || 1);
  const cw = Math.min(4096, Math.round((right - left) * (s / perCanvas)));
  const ch = Math.min(4096, Math.round((bottom - top) * (s / perCanvas)));
  return { x: (left - cr.left) / perCanvas, y: (top - cr.top) / perCanvas, s, cw, ch,
    cssLeft: left - cr.left, cssTop: top - cr.top, cssW: right - left, cssH: bottom - top };
}
function drawCrisp() {
  crispTimer = null;
  if (!crispWanted()) return;
  const v = crispView();
  if (!v) return;
  const g = artGeom(), ids = crispIds();
  [...crispTexts.keys()].forEach((id) => { if (!ids.includes(id)) crispTexts.delete(id); });
  ids.forEach((id) => { const c = crispTexts.get(id); if (!c || c.width !== v.cw || c.height !== v.ch) crispTexts.set(id, mk(v.cw, v.ch)); });
  if (!crispCanvas) crispCanvas = $('crisp');
  if (crispCanvas.width !== v.cw || crispCanvas.height !== v.ch) { crispCanvas.width = v.cw; crispCanvas.height = v.ch; }
  const mine = crispJob;
  runJob('crisp', (function* () {
    // each shown text art layer in turn, in the same short slices, so several layers never make one long task
    const S = textLayersInto(vecLayersInto({ photo: photoKept, removed: hasRemoval ? removedShown() : null, lines: vectorCanvas(g),
      removedInText: doc.removed.inText && hasRemoval ? removedShown() : null }, g));
    for (const id of ids) {
      const c = crispTexts.get(id), r = textRT.get(id);
      if (!r || !r.out) continue;
      yield* C.drawGen(c.getContext('2d', { willReadFrequently: true }), r.out, v.s, Object.assign({ noPaper: true, view: v }, fillOpts(fillBase(layerOf(id)))));
      S[id] = c;
    }
    S.viewSized = new Set(ids);
    composeTo(crispCanvas.getContext('2d'), g, S, { view: v, mixFade: ui.view === 'mix', ground: doc.out.transparent ? clearGround() : 'paper' });
  })(), () => {
    if (mine !== crispJob || !crispWanted()) return;
    Object.assign(crispCanvas.style, { left: v.cssLeft + 'px', top: v.cssTop + 'px', width: v.cssW + 'px', height: v.cssH + 'px' });
    crispCanvas.hidden = false; crispShown = true;
    statusIdle();
  });
}
