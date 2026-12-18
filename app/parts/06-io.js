/* ===================== Part 5: history, files, export, AI helpers, keys, boot ===================== */
const hist = [], future = [];
let histTimer = null, restoring = false, lastDoc = null;
/* a history step: everything except which layers are shown, and except image pixels (they live in imgStore and assets) */
function docOf() {
  const o = Object.assign({}, doc.out); delete o.mock; delete o.gentle;
  // only the layer records' own eyes are left out; a nested key that happens to be called visible stays
  const noEye = (L) => { const c = Object.assign({}, L); delete c.visible; return c; };
  return JSON.stringify({ photo: noEye(doc.photo), removed: doc.removed, lines: noEye(doc.lines), text: noEye(doc.text), stack: Object.fromEntries(Object.entries(doc.stack).map(([k, L]) => [k, noEye(L)])), nextLayer: doc.nextLayer, objects: doc.objects, order: doc.order, guides: doc.guides, out: o, mask: maskVer, img: imgVer },
    (k, v) => (k === '_editing' ? undefined : v));
}
function queueHistory() {
  if (restoring) return;
  clearTimeout(histTimer);
  // never while a guide is being dragged: a half-moved guide would land in the step (03g-rulers.js saves its own step)
  const tick = () => { if (drag && (drag.kind === 'rguide' || drag.kind === 'newGuide')) histTimer = setTimeout(tick, 450); else commitHistory(); };
  histTimer = setTimeout(tick, 450);
}
function commitHistory() {
  const d = docOf();
  if (d === lastDoc) return;
  let dropped = false;
  if (lastDoc !== null) { hist.push(lastDoc); if (hist.length > 80) { hist.shift(); dropped = true; } if (future.length) { future.length = 0; dropped = true; } }
  lastDoc = d;
  // the saved mask copies that only the dropped oldest step or the cleared redo steps named can go now
  pruneLayerMasks();
  if (dropped) pruneAssets();
  updateUndoButtons(); autosave();
}
/* What a text art layer's letters depend on, beyond its own record: so an undo lays out again only the text art
   layers whose look really changed. textKey leaves out what only compose uses (eye, name, opacity, blend). */
function textSharedKey() {
  const o = Object.assign({}, doc.out); delete o.mock; delete o.gentle; delete o.mixPhoto;
  return JSON.stringify([photoJSON(), doc.removed, o, doc.lines.paths, doc.objects.filter(isPhotoObj), maskVer, imgVer]);
}
function textKey(T) {
  const c = Object.assign({}, T); delete c.visible; delete c.name; delete c.opacity; delete c.blend; delete c.mask;
  // the pictures on the Picture layers it reads (double exposure) count too
  const reads = [...new Set([shapeIdOf(T), fillIdOf(T)])].filter((id) => id !== 'photo');
  return JSON.stringify([c, reads.map((id) => objsOn(id))]);
}
function applyDoc(d) {
  const s = JSON.parse(d);
  restoring = true;
  commitTextEdit();
  const before = { shared: textSharedKey(), groups: {} };
  textIds().forEach((id) => { before.groups[id] = textKey(layerOf(id)); });
  // the eyes are not in history: each layer that is still there keeps its own, and a new one shows
  const vis = {}; doc.order.forEach((id) => { const L = layerOf(id); if (L) vis[id] = L.visible; });
  const wasApplied = doc.text.applied, view0 = ui.view;
  doc.photo = Object.assign({ visible: vis.photo ?? true }, s.photo); doc.removed = s.removed;
  doc.lines = Object.assign({ visible: vis.lines ?? true }, s.lines); doc.text = Object.assign({ visible: vis.text ?? true }, s.text);
  doc.stack = {}; Object.entries(s.stack || {}).forEach(([k, L]) => { doc.stack[k] = Object.assign({ visible: vis[k] ?? goneEyes[k] ?? true }, L); });
  doc.nextLayer = s.nextLayer || 1;
  doc.objects = s.objects || []; doc.order = validOrder(s.order) ? s.order.slice() : ['text', 'lines', 'photo'].concat(Object.keys(doc.stack)); doc.guides = s.guides || [];
  normalizeObjLayers(doc.objects); normalizeTextReads();
  // the canvases of layers that the undo took away
  [vecCache, picCache].forEach((m) => [...m.keys()].forEach((k) => { if (!hasLayer(k)) m.delete(k); }));
  if (doc.text.locked && !lockSnap) doc.text.locked = false;
  Object.assign(doc.out, s.out);
  restoreImage(s.img);
  restoreMask(s.mask);
  // the pictures and the removed areas came back from the same step, so they already fit each other
  coverSynced();
  syncLayerMasks();
  ui.selObjs = ui.selObjs.filter((id) => findObj(id));
  // lines that the undo took away leave the selection too
  if (ui.selPath != null) setPathSel(selectedPathIds().filter((id) => findPath(id)));
  objVer++; vecBump(); photoSrcCache = null;
  // a Liquify stroke undone or done again: its photo is worked out in short slices, as after the stroke (03e-liquify.js)
  if (!liqRestore()) { refreshMaster(); rebuildBase(); rebuildPhotoView(); }
  buildAll(); compose();
  // each text art layer is laid out again only when it, or what every text art reads, changed
  [...textRT.keys()].forEach((id) => { if (!hasLayer(id)) dropTextRT(id); });
  const shared = textSharedKey() !== before.shared;
  textIds().forEach((id) => {
    const T = layerOf(id), r = rtOf(id);
    if (!T.applied) { r.out = null; r.canvas = null; return; }
    if (shared || before.groups[id] !== textKey(T) || !r.canvas) scheduleText(0, id);
  });
  // the view is not part of history, but undoing Apply text art shows the photo, and redoing it brings back
  // the view that was on screen (Photo, Mix or Text), so the buttons always match what is shown
  if (wasApplied && !doc.text.applied) { ui.viewUndone = view0; setView('photo'); }
  else if (!wasApplied && doc.text.applied) setView(['photo', 'mix', 'text'].includes(ui.viewUndone) ? ui.viewUndone : 'text');
  lastDoc = d; restoring = false;
  updateUndoButtons(); autosave();
}
/* Lets go of the pictures (assets) that nothing names any more: not the objects, not the copied shapes, not any
   undo or redo step. A Duplicate as picture that was undone and then left behind no longer holds its memory. */
function pruneAssets() {
  const keep = new Set(), re = /"asset":"([^"]+)"/g;
  const scan = (s) => { if (!s) return; let r; re.lastIndex = 0; while ((r = re.exec(s))) keep.add(r[1]); };
  hist.forEach(scan); future.forEach(scan); scan(lastDoc);
  doc.objects.forEach((o) => { if (o.asset) keep.add(o.asset); });
  (objClipboard || []).forEach((o) => { if (o.asset) keep.add(o.asset); });
  Object.keys(assets).forEach((id) => { if (!keep.has(id)) { delete assets[id]; assetImgs.delete(id); } });
}
function undo() { clearTimeout(histTimer); commitHistory(); if (!hist.length) return; future.push(lastDoc); applyDoc(hist.pop()); }
function redo() { if (!future.length) return; hist.push(lastDoc); applyDoc(future.pop()); }
function updateUndoButtons() { $('undoBtn').disabled = !hist.length; $('redoBtn').disabled = !future.length; syncMenus(); }
$('undoBtn').onclick = undo; $('redoBtn').onclick = redo;

const SAVE_KEY = 'sungfluence-session-v3';
let saveTimer = null, saveWaits = 0;
function projectData() {
  const o = Object.assign({}, doc.out); delete o.mock;
  const used = {}; doc.objects.forEach((q) => { if (q.asset && assets[q.asset]) used[q.asset] = assets[q.asset]; });
  // v6: the layers beyond the main three are in stack, and order names every layer. inks 2: a Duotone ink that is
  // not chosen is saved as null (savedLayer)
  return { app: 'sungfluence', v: 6, inks: 2, fileName: doc.fileName, image: imageURLNow(), blank: doc.blank, photo: doc.photo, removed: doc.removed, lines: doc.lines, text: Object.assign({}, doc.text, { locked: false }), out: o,
    stack: doc.stack, nextLayer: doc.nextLayer, objects: doc.objects, order: doc.order, guides: doc.guides, assets: used,
    // the removed areas. Opening a picture with clear parts marks them removed (loadImageURL), so for such a picture
    // the mask is saved even when nothing is removed: a clear border that a picture covers stays in the art.
    mask: hasRemoval ? rleEncode(alphaOf(remCanvas)) : clearPart() ? (master.w * master.h).toString(36) : null,
    maskW: master ? master.w : 0, maskH: master ? master.h : 0, layerMasks: layerMasksData() };
}
function autosave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    // a picture file still being written in the background (bakeImage) is waited for, a few times at most: written
    // at once here (imageURLNow), a big picture would hold up the window
    const st = imgStore.get(imgVer);
    if (!doc.imageURL && st && st.pending && saveWaits++ < 6) { autosave(); return; }
    saveWaits = 0;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(projectData())); } catch (e) { /* storage full or blocked */ }
  }, 900);
}

/* ---------------- loading ---------------- */
/* maxSide: a new picture is kept at up to 2000 px. A project opens its picture at up to 3000 px, the size Canvas size
   and the Artboard tool keep (bakeImage), so its lines and objects line up again. */
function loadImageURL(url, name, maxSide = 2000) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => {
      dismissToast();
      const k = Math.min(1, maxSide / Math.max(im.naturalWidth, im.naturalHeight));
      let keepURL = url, work = im;
      const isPng = url.startsWith('data:image/png');
      if (k < 1 || !(url.startsWith('data:image/jpeg') || isPng)) {
        const c = mk(Math.round(im.naturalWidth * k), Math.round(im.naturalHeight * k));
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        keepURL = isPng ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.9);
        // work on the stored size, so lines and objects line up again when the project is reopened
        work = c;
      }
      doc.imageURL = keepURL; doc.fileName = name || 'image';
      origImg = work; iw = work.naturalWidth || work.width; ih = work.naturalHeight || work.height;
      photoSrcCache = null; doc.objects = []; ui.selObjs = [];
      storeImage();
      setupMasks(); lmCanvas.clear(); lmMapped.clear();
      // transparent pixels in a PNG count as already removed; they are the clear part of the picture (clearPart)
      const a = masterData().data; let any = false;
      const ra = new Uint8ClampedArray(master.w * master.h);
      for (let i = 0; i < ra.length; i++) if (a[i * 4 + 3] < 128) { ra[i] = 255; any = true; }
      if (any) { putAlpha(remCanvas, ra); hasRemoval = true; }
      // that is the clear part of the picture itself, when nothing (such as a warp) changes how the photo is drawn
      if (photoSrc() === origImg) clearKnown(any ? ra : null);
      coverSynced();
      rebuildBase();
      ui.suggestion = suggestFor(baseSrc);
      rebuildPhotoView();
      $('fileName').textContent = doc.fileName;
      res();
    };
    im.onerror = () => rej(new Error('That file could not be read as an image.'));
    im.src = url;
  });
}
function freshImage() {
  commitTextEdit();
  if (ui.tool === 'crop') { ui.cropDraft = null; ui.tool = 'hand'; buildRail(); }
  // the new picture has no layer masks, so the Layer mask tool goes too
  if (ui.tool === 'lmask') { ui.tool = 'hand'; buildRail(); }
  doc.text.applied = false; doc.text.locked = false; lockSnap = null; doc.lines.paths = []; doc.objects = []; doc.guides = []; out = null; textCanvas = null;
  pruneAssets();
  [...textRT.keys()].forEach((id) => { if (id !== 'text') dropTextRT(id); });
  doc.photo = Object.assign({}, LAYER_DEFAULTS, PHOTO_DEFAULTS); doc.blank = null; boardSized = false;
  // every new picture starts on white paper: SungFluence assumes the art is printed on light paper
  doc.out.paper = '#ffffff'; doc.out.printedOn = 'auto';
  Object.assign(doc.lines, { visible: true, opacity: 1, blend: 'normal' }); Object.assign(doc.text, { visible: true, opacity: 1, blend: 'normal' });
  // a layer mask belongs to the old picture: loadImageURL let its pixels go, so the records go too
  delete doc.lines.mask; delete doc.text.mask;
  doc.order = ['text', 'lines', 'photo']; doc.stack = {}; doc.nextLayer = 1; vecCache.clear(); picCache.clear();
  Object.keys(goneEyes).forEach((k) => delete goneEyes[k]);
  if (!hasLayer(ui.layer)) ui.layer = isLayerTab(ui.tab) ? ui.tab : 'photo';
  if (!hasLayer(ui.objLayer)) ui.objLayer = 'lines';
  ui.selPath = null; ui.selObjs = []; ui.view = 'photo'; ui.zoom = 'fit'; ui.ctaDismissed = false;
  objVer++; vecBump(); photoSrcCache = null;
  rebuildBase();
  // a new photo starts with its tones set for text art; Reset every effect gives the plain photo back
  ui.autoSet = null;
  if (prefs.autoPhoto !== false && baseSrc) { ui.autoSet = autoPhoto(baseSrc, keepFor(baseSrc.w, baseSrc.h)); Object.assign(doc.photo, ui.autoSet); rebuildSrc(); }
  // the card offers what Apply text art will make: the style read from the photo with these tones
  if (src) ui.suggestion = suggestFor(src);
  rebuildPhotoView();
  snapshotMask(); buildAll(); setView('photo'); statusIdle(); queueHistory();
}
/* A blank artboard, or one sized with Canvas size, is work of its own: before a new picture replaces it, ask.
   Returns true when it asked (the choice then runs openNew or place). */
let boardSized = false;
function boardChoice(name, openNew, place) {
  if (!origImg || !(doc.blank || boardSized) || loadFile.asNew) return false;
  openDialog('Open ' + name, (body) => {
    const g = artGeom(1);
    body.appendChild(el('p', 'note', 'Your artboard is ' + g.TW + ' × ' + g.TH + ' px. Place the picture on it, fitted inside, so text art uses it, or open the picture on its own, at its own size.'));
    const row = el('div', 'row2');
    row.append(optBtn('Open as a new picture', () => { closeDialog(); openNew(); }), optBtn('Place on this artboard', () => { closeDialog(); place(); }, true));
    body.appendChild(row);
  });
  return true;
}
function loadFile(file, asPicture) {
  if (!file) return;
  if (/\.sungfluence$/i.test(file.name) || /zip/.test(file.type)) { openProjectZip(file); return; }
  if (/\.json$/i.test(file.name) || file.type === 'application/json') {
    file.text().then((t) => openProject(JSON.parse(t))).catch(() => toast('That project file could not be opened.'));
    return;
  }
  if (!file.type.startsWith('image/')) { toast('Choose an image file, such as JPG or PNG.'); return; }
  // a PNG or SVG exported with its style settings brings the look back onto the open photo
  if (!asPicture && origImg && /png|svg/.test(file.type)) {
    recipeInFile(file).then((r) => { if (!(r && applySavedRecipe(r, file.name, file))) loadFile(file, true); });
    return;
  }
  // a blank artboard, or one you sized with Canvas size: ask before a new picture replaces it
  if (boardChoice(file.name, () => { loadFile.asNew = true; try { loadFile(file, asPicture); } finally { loadFile.asNew = false; } }, () => placeImageFile(file, { layer: 'photo' }))) return;
  const fr = new FileReader();
  fr.onload = () => loadImageURL(fr.result, file.name).then(() => { doc.sample = null; buildSamples(); freshImage(); }).catch((e) => toast(e.message));
  fr.readAsDataURL(file);
}
/* a saved layer order is used when it names each layer once, every id is known, and every layer is in it */
function validOrder(o) {
  return Array.isArray(o) && new Set(o).size === o.length && o.every((id) => typeof id === 'string' && hasLayer(id)) && PRIMARY_IDS.concat(Object.keys(doc.stack)).every((id) => o.includes(id));
}
function openProject(p) {
  if (!p || !['sungfluence', 'charcoal'].includes(p.app) || !p.image) { toast('That file is not a SungFluence project.'); return Promise.resolve(false); }
  return loadImageURL(p.image, p.fileName, 3000).then(() => {
    if (p.v >= 3) {
      doc.photo = migratePhoto(Object.assign({}, p.photo || {}));
      Object.assign(doc.removed, p.removed || {});
      doc.lines = Object.assign({}, LAYER_DEFAULTS, { paths: [], color: '#0a84ff', width: 0 }, p.lines || {});
      doc.text = Object.assign({}, LAYER_DEFAULTS, { applied: false, source: 'photo', layers: [], sel: 0 }, p.text || {}, { locked: false });
      Object.assign(doc.out, { printedOn: 'auto' }, p.out || {});
      pruneAssets(); Object.assign(assets, p.assets || {});
      // the layers beyond the main three (v6): vector layers, Picture layers and text art layers
      doc.stack = {}; vecCache.clear(); picCache.clear();
      Object.keys(goneEyes).forEach((k) => delete goneEyes[k]);
      [...textRT.keys()].forEach((id) => { if (id !== 'text') dropTextRT(id); });
      // at most LAYER_CAP layers in all, as when adding them by hand; a file with more says what was left out
      let skippedLayers = 0;
      Object.entries(p.stack && typeof p.stack === 'object' ? p.stack : {}).forEach(([k, L]) => {
        if (!/^L\d+$/.test(k) || !L || !['lines', 'photo', 'text'].includes(L.kind)) return;
        if (3 + Object.keys(doc.stack).length >= LAYER_CAP) { skippedLayers++; return; }
        doc.stack[k] = L.kind === 'lines' ? Object.assign({}, LAYER_DEFAULTS, L, { id: k, kind: 'lines', paths: Array.isArray(L.paths) ? L.paths : [] })
          // only the main text art can be locked
          : L.kind === 'text' ? Object.assign({}, LAYER_DEFAULTS, textGroupFields(), L, { id: k, kind: 'text', locked: false, layers: Array.isArray(L.layers) ? L.layers : [] })
          : Object.assign({}, LAYER_DEFAULTS, L, { id: k, kind: 'photo' });
      });
      doc.nextLayer = Math.max(1, p.nextLayer | 0, ...Object.keys(doc.stack).map((k) => +k.slice(1) + 1));
      if (skippedLayers) setTimeout(() => toast(skippedLayers + ' layer' + (skippedLayers > 1 ? 's were' : ' was') + ' left out: a picture can have ' + LAYER_CAP + ' layers.'), 400);
      doc.objects = Array.isArray(p.objects) ? p.objects : [];
      doc.objects.forEach((q) => { q.id = uid++; });
      normalizeObjLayers(doc.objects);
      doc.order = validOrder(p.order) ? p.order.slice() : ['text', 'lines', 'photo'].concat(Object.keys(doc.stack));
      normalizeTextReads();
      doc.blank = p.blank || null;
      doc.guides = Array.isArray(p.guides) ? p.guides.filter((q) => q && (q.axis === 'x' || q.axis === 'y') && isFinite(q.at)).map((q) => ({ id: guideUid++, axis: q.axis, at: +q.at })) : [];
      objVer++; vecBump(); photoSrcCache = null; refreshMaster();
    } else {
      // projects from version 2
      doc.stack = {}; doc.nextLayer = 1; doc.order = ['text', 'lines', 'photo'];
      Object.keys(goneEyes).forEach((k) => delete goneEyes[k]);
      doc.photo = migratePhoto(Object.assign({}, p.photo || {}));
      Object.assign(doc.out, { paper: p.paper || '#ffffff', transparent: !!p.transparent, margin: p.margin || 0, colorModel: p.colorModel || 'rgb', width: p.width || 1600, printedOn: 'auto' });
      doc.text = { visible: true, applied: true, source: 'photo', layers: p.layers || [], sel: 0 };
    }
    // the styles of every text art layer: the ones of a plugin that is not loaded are left out, the rest get fresh ids
    const groupsT = [doc.text].concat(Object.values(doc.stack).filter((L) => L.kind === 'text'));
    const missing = [...new Set(groupsT.flatMap((T) => T.layers.filter((L) => !MODES[L.mode]).map((L) => String(L.mode).replace(/^plugin:/, ''))))];
    if (missing.length) setTimeout(() => toast('This project used a plugin that is not loaded: ' + missing.join(', ') + '. Load it, then open the project again.'), 400);
    groupsT.forEach((T) => {
      T.layers = T.layers.filter((L) => MODES[L.mode]).map((L) => savedLayer(L, !(p.inks >= 2), doc.out.paper));
      if (!T.layers.length) T.layers = [newLayer('rows')];
      T.sel = clamp(T.sel || 0, 0, T.layers.length - 1);
    });
    // the lines of every vector layer get fresh ids, and group numbers are made fresh too, so they never meet a new group
    const groups = new Map();
    [doc.lines.paths].concat(Object.values(doc.stack || {}).map((L) => L.paths || [])).forEach((list) => list.forEach((q) => {
      q.id = uid++;
      if (q.group != null) { if (!groups.has(q.group)) groups.set(q.group, uid++); q.group = groups.get(q.group); }
    }));
    // the saved mask takes the place of the one read from the clear parts of the picture; it may say nothing is removed
    if (p.mask && p.maskW === master.w && p.maskH === master.h) { const a = rleDecode(p.mask, master.w * master.h); putAlpha(remCanvas, a); hasRemoval = a.some((v) => v > 0); }
    coverSynced();
    // layer masks: a soft one may arrive a moment later, and the artwork is drawn again then
    layerMasksFrom(p.layerMasks).then(() => { if (lmCanvas.size) compose(); });
    doc.sample = null;
    rebuildBase(); rebuildPhotoView(); snapshotMask();
    buildSamples(); buildAll();
    if (p.v >= 4) compose(); else setView(doc.text.applied ? 'text' : 'photo');
    scheduleAllText(0);
    lastDoc = docOf(); statusIdle();
    return true;
  }).catch(() => { toast('The photo inside that project could not be read.'); return false; });
}
/* Small thumbnails, made once. Full-size samples as button backgrounds made the browser decode and scale them again and again. */
const thumbCache = {};
function sampleThumb(k) {
  if (!thumbCache[k]) thumbCache[k] = new Promise((res) => {
    const im = new Image();
    im.onload = () => {
      const c = mk(96, 96), x = c.getContext('2d'), s = Math.min(im.naturalWidth, im.naturalHeight);
      x.imageSmoothingQuality = 'high';
      x.drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, 0, 0, 96, 96);
      res(c.toDataURL('image/jpeg', 0.85));
    };
    im.onerror = () => res(SAMPLES[k]);
    im.src = SAMPLES[k];
  });
  return thumbCache[k];
}
function useSample(k) {
  const open = () => loadImageURL(SAMPLES[k], k + '.jpg').then(() => { doc.sample = k; buildSamples(); freshImage(); });
  const place = () => fetch(SAMPLES[k]).then((r) => r.blob()).then((b) => placeImageFile(new File([b], k + '.jpg', { type: b.type || 'image/jpeg' }), { layer: 'photo' }));
  if (boardChoice(k + '.jpg', open, place)) return Promise.resolve();
  return open();
}
function newSquare() { createArtboard(Object.assign({ dpi: 300, cell: 24, bg: '#ffffff' }, ARTBOARDS[0])); }
function buildSamples() {
  const box = $('samples'); box.replaceChildren();
  const blank = el('button', 'thumb-new', '+'); blank.type = 'button';
  blank.setAttribute('aria-label', 'Blank square artboard, 2000 by 2000 pixels'); blank.title = 'Blank square artboard (2000 × 2000 px). Shift-click for more sizes.';
  blank.setAttribute('aria-pressed', String(!!doc.blank));
  blank.onclick = (e) => { if (e.shiftKey) openNewArtboard(); else newSquare(); };
  box.appendChild(blank);
  Object.keys(SAMPLES).forEach((k) => {
    const b = el('button', 'thumb'); b.type = 'button';
    sampleThumb(k).then((u) => { b.style.backgroundImage = 'url(' + u + ')'; });
    b.setAttribute('aria-label', 'Use sample image ' + k); b.title = 'Sample: ' + k;
    b.setAttribute('aria-pressed', String(doc.sample === k));
    b.onclick = () => useSample(k);
    box.appendChild(b);
  });
}
$('fileInput').onchange = (e) => { loadFile(e.target.files[0]); e.target.value = ''; };
/* A file dropped anywhere in the window opens, not only on the artwork. Without this, a drop on a panel or on the
   welcome card made the browser leave the app and show the bare file. Layer rows handle their own drags. */
const dragsFiles = (e) => !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
['dragenter', 'dragover'].forEach((t) => document.addEventListener(t, (e) => { if (!dragsFiles(e)) return; e.preventDefault(); $('dropHint').hidden = false; }));
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget || !document.documentElement.contains(e.relatedTarget)) $('dropHint').hidden = true; });
document.addEventListener('drop', (e) => {
  $('dropHint').hidden = true;
  if (!dragsFiles(e)) return;
  e.preventDefault();
  const f = e.dataTransfer.files[0]; if (f) loadFile(f);
});
document.addEventListener('paste', (e) => {
  if (/INPUT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName)) return;
  const items = e.clipboardData ? Array.from(e.clipboardData.items) : [];
  const it = items.find((i) => i.type.startsWith('image/'));
  const vectorish = ui.tab === 'lines' || ['select', 'shape', 'text'].includes(ui.tool);
  if (it) { e.preventDefault(); if (vectorish && origImg) placeImageFile(it.getAsFile()); else loadFile(it.getAsFile()); return; }
  if (objClipboard && objClipboard.length && origImg) { e.preventDefault(); pasteObjects(); }
});
/* In the desktop app on a Mac, Cmd C goes through the menu, so shapes are also copied on the copy event */
document.addEventListener('copy', (e) => {
  if (/INPUT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName) || !ui.selObjs.length) return;
  e.preventDefault(); copyObjects();
});
let objClipboard = null;
function copyObjects() {
  if (!ui.selObjs.length) return false;
  objClipboard = clone(selectedObjs());
  toast('Copied ' + objClipboard.length + ' object' + (objClipboard.length === 1 ? '' : 's'));
  return true;
}
function pasteObjects() {
  if (!objClipboard || !objClipboard.length || !origImg) return false;
  const off = Math.max(10, Math.round(iw / 60));
  const copies = objClipboard.map((o) => cloneObj(o, off, off));
  objClipboard = copies.map((o) => clone(o));
  // Copies go on the layer new objects go on (the active photo or vector layer), as in most editors. So a copy
  // never lands on a deleted layer, or on a layer of another file that happens to have the same id.
  const to = objTarget();
  copies.forEach((o) => { if (o.layer !== to) o.layer = to; });
  if (to !== 'photo' && !layerOf(to).visible) layerOf(to).visible = true;
  doc.objects.push(...copies); ui.selObjs = copies.map((o) => o.id);
  if (ui.tool !== 'select') setTool('select');
  objChanged({ final: true, list: copies });
  return true;
}
function saveProject() { saveProjectFile(); }
function duplicateSelection() { if (ui.selObjs.length) duplicateObjects(); else duplicateLayer(curText().sel); }
function deselectAll() { selClear(); if (ui.selObjs.length) { ui.selObjs = []; drawOverlay(); buildOptbar(); } }
function selectAllObjects() {
  const all = doc.objects.filter((o) => !o.hidden && objLayerShown(o)).map((o) => o.id);
  if (!all.length) return;
  if (ui.tool !== 'select') setTool('select');
  ui.selObjs = all; ui.selPath = null; drawOverlay(); buildOptbar(); if (['photo', 'lines'].includes(ui.tab)) buildPanel();
}
function showView(v) { if (v !== 'photo' && !anyTextApplied()) applyTextArt(); else setView(v); }

/* ---------------- compare with the original ---------------- */
function showOriginal(on) {
  if (!origImg) return;
  if (!on) { compose(); return; }
  const g = artGeom(), cr = cropRect();
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(origImg, cr.x * iw, cr.y * ih, cr.w * iw, cr.h * ih, g.m, g.m, g.W, g.H);
}
const cmp = $('compareBtn');
cmp.addEventListener('pointerdown', () => showOriginal(true));
['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => cmp.addEventListener(t, () => showOriginal(false)));

/* ---------------- export ---------------- */
async function saveFile(filename, data) {
  const dl = await dlP;
  if (dl) {
    try { await dl.save({ filename, data }); return true; }
    catch (e) {
      if (e && e.code === 'declined') return false;
      if (e && e.code === 'rate_limited') { toast('A save is already waiting for your answer.'); return false; }
      toast('This view cannot save files. Try opening the artifact in its own tab.');
      return false;
    }
  }
  const blob = data instanceof Blob ? data : new Blob([data]);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return true;
}
const toBlob = (c, type, q) => new Promise((res) => c.toBlob(res, type, q));
/* file names keep letters in any script, but lose spaces and characters that some systems refuse, such as × or : */
const safeStem = (name) => (name || '').replace(/\.[a-z0-9]+$/i, '').replace(/×/g, 'x').replace(/[\s\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/-{2,}/g, '-').replace(/^[-.]+|[-.]+$/g, '') || 'sungfluence';
function baseName() { return safeStem(doc.fileName) + '-sungfluence' + (doc.out.colorModel !== 'rgb' ? '-' + doc.out.colorModel : ''); }
const printTag = () => doc.out.print.replace(/\W+/g, '');
/* the size the CMYK PDF draws its filled letters at, and so the size of the photo they are filled with */
const pdfFillScale = (o) => Math.min(printScaleFor(o), 6000 / Math.max(o.W, o.H));
function printScaleFor(o) { const g = printGeom(); return Math.min(g.needPx / o.W, 9000 / Math.max(o.W, o.H)); }
/* the full-size render, sliced like every other job. fillScaleOf: the size of the photo for filled letters when
   the export draws them later at another size (the CMYK PDF) */
/* the full-size reading of the photo, kept while nothing that feeds it changes, so an export with several text art
   layers reads the photo once, not once per layer */
let fullSrcMemo = null;
function fullPhotoSrc() {
  const key = [imgVer, objVer, maskVer, hasRemoval, JSON.stringify(cropRect()), photoJSON()].join('|');
  if (fullSrcMemo && fullSrcMemo.key === key) return fullSrcMemo.src;
  const src0 = srcFrom(photoSrc(), 1600, cropRect(), doc.photo, hasRemoval ? remCanvas : null);
  fullSrcMemo = { key, src: src0 };
  return src0;
}
/* the full-size reading of a picture text art reads: the main photo, or a Picture layer at the same size */
function* fullReadGen(id) {
  if (id === 'photo') return fullPhotoSrc();
  const d = prepDims(photoSrc(), 1600, cropRect());
  return yield* layerSrcGen(id, d.w, d.h);
}
function* fullGen(scaleOf, drawOpts, fillScaleOf, T = doc.text) {
  yield { stage: 'Preparing the full-size photo', p: 0.01 };
  const sid = shapeIdOf(T), fid = fillIdOf(T);
  const L = sid === 'photo' && T.locked && lockSnap;
  const fsrc = L ? srcFrom(lockSnap.img, 1600, lockSnap.crop, lockSnap.photo, lockSnap.rem) : yield* fullReadGen(sid);
  // the copy of the photo the screen reads: a Word cloud packs its words from it, so the file shows the same words
  // in the same spots as the preview (a Picture layer not read yet is read here at the same size)
  const screenSrc = textSource(T) || (sid !== 'photo' && src ? yield* layerSrcGen(sid, src.w, src.h) : null);
  const scene = sceneFor(activeLayers(T), 1, screenSrc ? { layoutSrc: screenSrc } : null, T);
  const o = yield* remap(C.renderGen(fsrc, scene), 0.03, scaleOf ? 0.64 : 0.88, null);
  // photo colors from the picture fillFrom names, when it is not the one the letters are laid out from
  if (fid !== sid && activeLayers(T).some((q) => q.color === 'image')) yield* remap(C.recolorGen(o, yield* fullReadGen(fid), scene), scaleOf ? 0.64 : 0.88, scaleOf ? 0.66 : 0.9, 'Coloring the letters');
  const s = scaleOf ? scaleOf(o) : 1, fs = fillScaleOf ? fillScaleOf(o) : s;
  // filled letters get the photo at the size they are drawn
  const base = o.layers.some(C.fillOn) ? yield* remap(fillBaseGen(o, fs, L ? fsrc : null, fid), scaleOf ? 0.66 : 0.9, scaleOf ? 0.7 : 0.98, 'Preparing the photo for the letters') : null;
  const fill = base ? (Lr) => fillPicture(base, Lr) : null;
  if (!scaleOf) {
    // the picture of each filled layer is made here, in slices, so the export that uses it later does not wait on it
    if (base) for (const Lr of o.layers) if (C.fillOn(Lr)) yield* remap(fillPictureGen(base, Lr), 0.98, 0.99, 'Preparing the photo for the letters');
    return { out: o, fill };
  }
  const c = mk(Math.round(o.W * s), Math.round(o.H * s));
  yield* remap(C.drawGen(c.getContext('2d'), o, s, Object.assign({}, drawOpts || {}, base ? fillOpts(base) : {})), 0.7, 0.99, 'Drawing at full size');
  return { out: o, canvas: c, fill };
}
/* The photo for filled letters at export size: the same edits, crop and removed areas as the Photo layer.
   Locked text art uses the copy it was locked with. */
function* fillBaseGen(o, s, lockedSrc, pic) {
  const m = o.margin || 0, big = 6000;
  let W = Math.round((o.W - 2 * m) * s), H = Math.round((o.H - 2 * m) * s);
  if (Math.max(W, H) > big) { const k = big / Math.max(W, H); W = Math.round(W * k); H = Math.round(H * k); }
  // letters filled with a Picture layer (fillFrom): the layer drawn at that size, cut to the artboard
  if (pic && pic !== 'photo' && isPictureLayer(pic)) { yield { stage: 'Preparing the picture for the letters', p: 0.5 }; return pictureCanvas(pic, { k: 1, W, H, m: 0, TW: W, TH: H }, 1); }
  if (lockedSrc) return yield* photoDrawGen(lockedSrc, W, H);
  const cr = cropRect(), from = photoSrc(), fw = from.naturalWidth || from.width, fh = from.naturalHeight || from.height;
  const side = Math.max(16, Math.min(Math.max(W, H), Math.round(Math.max(cr.w * fw, cr.h * fh))));
  const c = (yield* photoLayerGen(side, cr, doc.photo, W, H)).photo;
  if (hasRemoval) { const x = c.getContext('2d'); x.globalCompositeOperation = 'destination-out'; x.drawImage(remCanvas, cr.x * remCanvas.width, cr.y * remCanvas.height, cr.w * remCanvas.width, cr.h * remCanvas.height, 0, 0, W, H); x.globalCompositeOperation = 'source-over'; }
  return c;
}
/* the filled picture of a layer as an image for an SVG file */
function fillHrefs(fill) {
  if (!fill) return null;
  const seen = new Map();
  return { fillHref: (L) => { const c = fill(L); if (!c) return null; if (!seen.has(c)) seen.set(c, hasRemoval ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.92)); return seen.get(c); },
    // the sheet of Cut out, with the photo in it in a deep tone
    sheetHref: (L, o) => { const c = fill(L); if (!c) return null; const sc = C.sheetPicture(c, L, o); if (!seen.has(sc)) seen.set(sc, sc.toDataURL('image/jpeg', 0.9)); return seen.get(sc); } };
}
/* the text art layers an export of the text art draws, top first: the applied ones that are shown, or else one */
function exportTextIds() {
  const ids = textIds().filter((id) => { const T = layerOf(id); return T.applied && T.visible && activeLayers(T).length; });
  if (ids.length) return ids;
  return [curText().applied ? curTextId() : textIds().find((id) => layerOf(id).applied) || 'text'];
}
/* the text art layer an export reads its settings from (its size, paper and color model): the one you work on, if it is in */
function exportLeadId() { const ids = exportTextIds(); return ids.includes(curTextId()) ? curTextId() : ids[0]; }
/* The text art for an export. One text art layer: fullGen, as always. Several: each at full size, one after
   another in the same sliced job, then, with scaleOf, laid together bottom first with their own opacity and blend
   on one paper. res.out and res.fill are the active layer's; res.groups has every one, bottom first, and the text
   twins, code outputs and PDFs draw from it. */
function* exportTextGen(scaleOf, drawOpts, fillScaleOf) {
  const ids = exportTextIds(), lead = exportLeadId();
  // a text art layer with a mask on is drawn without paper and laid on it below, so the mask hides only its letters
  if (ids.length < 2 && !maskOn(lead)) {
    const r = yield* fullGen(scaleOf, drawOpts, fillScaleOf, layerOf(lead));
    return Object.assign(r, { groups: [Object.assign({ id: lead }, r)] });
  }
  const groups = [], n = ids.length, k = scaleOf ? 0.9 : 1;
  for (let i = 0; i < n; i++) {
    const id = ids[n - 1 - i];
    const r = yield* remap(fullGen(scaleOf, Object.assign({}, drawOpts || {}, { noPaper: true }), fillScaleOf, layerOf(id)), k * i / n, k * (i + 1) / n, null);
    groups.push(Object.assign({ id }, r));
  }
  const top = groups.find((q) => q.id === lead), res = { out: top.out, fill: top.fill, groups };
  if (scaleOf) {
    const c0 = groups[0].canvas, c = mk(c0.width, c0.height), x = c.getContext('2d'), o = top.out, d = drawOpts || {};
    if ((!o.transparent || d.forcePaper) && !d.noPaper) { x.fillStyle = o.paper; x.fillRect(0, 0, c.width, c.height); }
    for (const q of groups) {
      const T = layerOf(q.id);
      x.globalAlpha = T.opacity ?? 1; x.globalCompositeOperation = gco(T.blend);
      x.drawImage(maskedTextCanvas(q.id, q.canvas), 0, 0);
      yield { stage: 'Laying the text art layers together', p: 0.9 + 0.1 * (groups.indexOf(q) + 1) / n };
    }
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    res.canvas = c;
  }
  return res;
}
/* A text art layer's full-size canvas with its layer mask, when the mask is on. It returns a new canvas, so the
   one in res.groups stays unmasked: layersPictureGen hands it to composeTo, which applies the mask itself. */
function maskedTextCanvas(id, c) {
  if (!maskOn(id)) return c;
  const s = c.width / artGeom(1).TW, gs = Object.assign({}, artGeom(s), { TW: c.width, TH: c.height });
  const o = mk(c.width, c.height), x = o.getContext('2d');
  x.drawImage(c, 0, 0);
  x.globalCompositeOperation = 'destination-in'; x.drawImage(layerMaskFor(id, gs, true), 0, 0);
  x.globalCompositeOperation = 'source-over';
  return o;
}
/* A layer mask in an SVG file: a mask element with the mask as a picture over the artboard, white where the layer
   shows, and the layer's group pointed at it. part is the layer's group, '<g id="gid"...'. */
function svgMasked(id, gid, part, g) {
  if (!part || !maskOn(id)) return part;
  const mc = layerMaskFor(id, g, true);
  return '<mask id="m-' + gid + '" maskUnits="userSpaceOnUse" x="0" y="0" width="' + g.TW + '" height="' + g.TH + '"><image width="' + g.TW + '" height="' + g.TH + '" preserveAspectRatio="none" href="' + mc.toDataURL('image/png') + '"/></mask>\n'
    + part.replace('<g id="' + gid + '"', '<g id="' + gid + '" mask="url(#m-' + gid + ')"');
}
/* every text art layer that is shown goes in. opt is no longer read: every export draws them all */
function runExport(scaleOf, fn, drawOpts, fillScaleOf) {
  if (!anyTextApplied()) { toast('Apply text art first, or export the photo itself.'); return; }
  runJob('export', exportTextGen(scaleOf, drawOpts, fillScaleOf), async (res) => { try { await fn(res); } catch (e) { if (!(e && e.stopped)) toast('Export failed. ' + (e && e.message ? e.message : '')); } });
}
/* the text art as one SVG: one layer as always, several each in a group of its own, bottom first */
function textArtSVG(r, fontsCss) {
  // one layer without a mask: the file it always was
  if (!r.groups || (r.groups.length < 2 && !r.groups.some((q) => maskOn(q.id)))) return C.toSVG(r.out, fontsCss, fillHrefs(r.fill));
  const o = r.out, g = Object.assign({}, artGeom(1), { TW: o.W, TH: o.H }), parts = ['<svg xmlns="http://www.w3.org/2000/svg" width="' + o.W + '" height="' + o.H + '" viewBox="0 0 ' + o.W + ' ' + o.H + '">'];
  if (fontsCss) parts.push('<style>' + fontsCss + '</style>');
  if (!o.transparent) parts.push('<rect id="paper" width="100%" height="100%" fill="' + o.paper + '"/>');
  r.groups.forEach((q) => parts.push(svgMasked(q.id, svgGroupId(q.id), textGroupSVG(q.id, layerOf(q.id), q.out, q.fill, 1), g)));
  parts.push('</svg>');
  return parts.join('\n');
}
/* ids inside one text art layer's SVG, made its own, so several text art layers can share one file */
const svgIdsFor = (body, gid) => body.replace(/\bid="([^"]+)"/g, (m, v) => 'id="' + gid + '-' + v + '"').replace(/url\(#([^)]+)\)/g, (m, v) => 'url(#' + gid + '-' + v + ')');
/* one text art layer as an SVG group, with its opacity and blend. The main one keeps the ids it always had. */
function textGroupSVG(id, L, o, fill, fade) {
  const gid = svgGroupId(id), t = C.toSVG(Object.assign({}, o, { transparent: true }), null, fillHrefs(fill)).split('\n');
  const body = t.slice(1, -1).join('\n');
  return '<g id="' + gid + '" opacity="' + nf((L.opacity ?? 1) * (fade || 1)) + '"' + (L.blend && L.blend !== 'normal' ? ' style="mix-blend-mode:' + L.blend + '"' : '') + '>' + (id === 'text' ? body : svgIdsFor(body, gid)) + '</g>';
}
/* the layers at full artboard size. only: which layers, or null for the ones that are shown */
function* fullLayersGen(only) {
  const g = artGeom(1), S = {};
  const want = (id) => (only ? inOnly(only, id) : layerOf(id).visible);
  yield { stage: 'Preparing the photo', p: 0.02 };
  if (want('photo')) {
    S.photo = (yield* photoLayerGen(Math.max(g.W, g.H), cropRect(), doc.photo, g.W, g.H)).photo;
    if (hasRemoval) { const x = S.photo.getContext('2d'), cr = cropRect(); x.globalCompositeOperation = 'destination-out'; x.drawImage(remCanvas, cr.x * remCanvas.width, cr.y * remCanvas.height, cr.w * remCanvas.width, cr.h * remCanvas.height, 0, 0, g.W, g.H); }
  }
  if (want('lines')) { yield { stage: 'Drawing the vector layer', p: 0.03 }; S.lines = vectorCanvas(g, 1); }
  yield* vecLayersGen(S, g, 1, want, 0.03, 0.05);
  // every text art layer that goes in, one after another in this sliced job
  const groups = {}, tids = textIds().filter((id) => { const T = layerOf(id); return want(id) && T.applied && activeLayers(T).length; });
  for (let i = 0; i < tids.length; i++) {
    const id = tids[tids.length - 1 - i];
    const r = yield* remap(fullGen(() => 1, { noPaper: true }, null, layerOf(id)), 0.05 + 0.92 * i / tids.length, 0.05 + 0.92 * (i + 1) / tids.length, null);
    S[id] = r.canvas; groups[id] = { out: r.out, fill: r.fill };
  }
  const main = groups.text || groups[tids[0]] || { out: null, fill: null };
  return { g, S, out: main.out, fill: main.fill, groups };
}
/* Every layer that is shown, in its order, as on screen, at the size of a text art export: r comes from
   exportTextGen with scaleOf, drawn without paper. Its text art layers go in as drawn; the photo, Picture and
   Vector layers are drawn at that size. PDF for print, as a picture, places this on the page. It runs as a sliced
   job: the photo is made in short steps (fillBaseGen), never larger than the photo itself. */
function* layersPictureGen(r) {
  const tc = r.canvas, g1 = artGeom(1), s = tc.width / g1.TW, gs = Object.assign({}, artGeom(s), { TW: tc.width, TH: tc.height });
  const S = {};
  (r.groups && r.groups.length ? r.groups : [{ id: exportLeadId(), canvas: tc }]).forEach((q) => { if (q.canvas) S[q.id] = q.canvas; });
  yield { stage: 'Preparing the photo', p: 0.02 };
  // the photo keeps its edits, crop and removed areas; composeTo scales it onto the artboard
  if (doc.photo.visible) S.photo = yield* remap(fillBaseGen({ W: g1.TW, H: g1.TH, margin: g1.m }, s, null), 0.02, 0.8, 'Preparing the photo');
  yield { stage: 'Drawing the layers', p: 0.82 };
  if (doc.lines.visible) S.lines = vectorCanvas(gs, s);
  yield* vecLayersGen(S, gs, s, (id) => !!layerOf(id).visible, 0.83, 0.94);
  yield { stage: 'Laying the layers together', p: 0.95 };
  // a text art layer goes in when the export made it; the others follow their eye
  const only = doc.order.filter((id) => S[id] && (kindOf(id) === 'text' || layerOf(id).visible));
  const c = mk(tc.width, tc.height);
  composeTo(c.getContext('2d'), gs, S, { only, mixFade: ui.view === 'mix', ground: doc.out.transparent ? null : 'paper' });
  return c;
}
function runLayersExport(only, fn) {
  if (!origImg) return;
  runJob('export', fullLayersGen(only), async (res) => { try { await fn(res); } catch (e) { console.error(e); toast('Export failed. ' + (e && e.message ? e.message : '')); } });
}
function flatPNG(only, suffix, opt) {
  runLayersExport(only, async ({ g, S }) => {
    const c = mk(g.TW, g.TH);
    composeTo(c.getContext('2d'), g, S, Object.assign({ only, mixFade: !only && ui.view === 'mix', ground: doc.out.transparent ? null : 'paper' }, opt || {}));
    if (opt && opt.jpg) {
      // JPG has no transparency: put the paper color under everything
      const j = mk(c.width, c.height), jx = j.getContext('2d'); jx.fillStyle = doc.out.paper; jx.fillRect(0, 0, j.width, j.height); jx.drawImage(c, 0, 0);
      await saveFile(baseName() + suffix + '.jpg', await toBlob(j, 'image/jpeg', opt.jpg)); return;
    }
    const png = await toBlob(c, 'image/png');
    await saveFile(baseName() + suffix + '.png', opt && opt.recipe ? await pngWithRecipe(png, recipeData()) : png);
  });
}
function vectorSVG() {
  const g = artGeom(1);
  // the vector layers PNG of the vector layer draws, bottom first, so the copies stack as on screen; masks carry over
  const body = vecExportIds().reverse().map((id) => {
    const v = objectsSVGGroup(g, id), gid = svgGroupId(id);
    return v ? svgMasked(id, gid, '<g id="' + gid + '">\n' + v + '\n</g>', g) : '';
  }).filter(Boolean).join('\n');
  const needFonts = doc.objects.some((q) => q.type === 'text');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + g.TW + '" height="' + g.TH + '" viewBox="0 0 ' + g.TW + ' ' + g.TH + '">\n' + (needFonts ? '<style>' + FONT_IMPORT + '</style>\n' : '') + body + '\n</svg>\n';
}
/* everything as one SVG: the photo as an embedded picture, vector shapes, and text art as live letters, in the layer order */
function fullSVG(only, recipe) {
  runLayersExport(only && only.length ? only : null, async ({ g, S, out: o, fill, groups }) => {
    const parts = ['<svg xmlns="http://www.w3.org/2000/svg" width="' + g.TW + '" height="' + g.TH + '" viewBox="0 0 ' + g.TW + ' ' + g.TH + '">', '<style>' + FONT_IMPORT + '</style>'];
    if (!doc.out.transparent) parts.push('<rect width="100%" height="100%" fill="' + doc.out.paper + '"/>');
    const attrs = (L, extra) => ' opacity="' + nf((L.opacity ?? 1) * (extra || 1)) + '"' + (L.blend && L.blend !== 'normal' ? ' style="mix-blend-mode:' + L.blend + '"' : '');
    const drawn = (id) => (only && only.length ? inOnly(only, id) : layerOf(id).visible);
    const ctx = { g, S, o, fill, attrs, groups: groups || {} };
    for (let i = doc.order.length - 1; i >= 0; i--) {
      const id = doc.order[i], L = layerOf(id);
      if (!drawn(id)) continue;
      const fade = ui.view === 'mix' && mixFadeFor(id, (q) => !!S[q]) ? doc.out.mixPhoto : 1;
      const part = svgMasked(id, svgGroupId(id), SVG_KIND[kindOf(id)](id, L, svgGroupId(id), fade, ctx), g);
      if (part) parts.push(part);
    }
    parts.push('</svg>');
    const svg = parts.join('\n');
    await saveFile(baseName() + '-layers.svg', recipe ? svgWithRecipe(svg, recipeData()) : svg);
  });
}
/* the group id of a layer in the layered SVG: the main layers keep the names they always had */
const svgGroupId = (id) => ({ photo: 'photo', lines: 'vector', text: 'text-art' })[id] || id;
/* one layer of the layered SVG, by kind */
const SVG_KIND = {
  photo: (id, L, gid, fade, c) => {
    // a Picture layer keeps its pictures as images, clipped to the artboard like the photo
    if (id !== 'photo') {
      const v = objectsSVGGroup(c.g, id);
      return v ? '<g id="' + gid + '"' + c.attrs(L, fade) + '><clipPath id="clip-' + gid + '"><rect x="' + c.g.m + '" y="' + c.g.m + '" width="' + c.g.W + '" height="' + c.g.H + '"/></clipPath><g clip-path="url(#clip-' + gid + ')">' + v + '</g></g>' : '';
    }
    return c.S[id] ? '<g id="' + gid + '"' + c.attrs(L, fade) + '><image x="' + c.g.m + '" y="' + c.g.m + '" width="' + c.g.W + '" height="' + c.g.H + '" preserveAspectRatio="none" href="' + c.S[id].toDataURL('image/png') + '"/></g>' : '';
  },
  lines: (id, L, gid, fade, c) => { const v = objectsSVGGroup(c.g, id); return v ? '<g id="' + gid + '"' + c.attrs(L) + '>' + v + '</g>' : ''; },
  // each text art layer is a group of live letters; the ids inside a layer beyond the main one carry its own id
  text: (id, L, gid, fade, c) => {
    const q = c.groups[id];
    if (!q || !q.out) return '';
    return textGroupSVG(id, L, q.out, q.fill, 1);
  }
};
const FONT_IMPORT = "@import url('https://fonts.googleapis.com/css2?family=Inter:wght@100..900&amp;family=JetBrains+Mono:wght@400;700&amp;family=Playfair+Display:wght@400..900&amp;family=Oswald:wght@200..700&amp;family=Noto+Naskh+Arabic:wght@400..700&amp;family=Special+Elite&amp;display=swap');";
function loadScript(u) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = u; s.onload = res; s.onerror = () => rej(new Error('A helper library could not load.')); document.head.appendChild(s); }); }
const VENDOR = Object.assign({ jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', jszip: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js' }, window.SUNGFLUENCE_VENDOR || {});
async function jsPDFReady() { if (!window.jspdf) await loadScript(VENDOR.jspdf); return window.jspdf.jsPDF; }
async function zipReady() { if (!window.JSZip) await loadScript(VENDOR.jszip); return window.JSZip; }

/* ---------- the app's own fonts in PDF files ----------
   jsPDF embeds TrueType fonts with one weight each. pdf-fonts.js holds fixed-weight WOFF files of the app's
   typefaces (see scripts/vendor.js); each is turned back into TrueType here, once, when the first PDF is made.
   WOFF is TrueType with each table packed by zlib, so unpacking the tables gives the original font. */
const PDF_FAMILY = { sans: 'inter', condensed: 'oswald', serif: 'playfair-display', mono: 'jetbrains-mono', typewriter: 'special-elite' };
// the characters in the fonts' Latin subset; anything else in a layer puts that layer into the PDF as a picture
const PDF_COVERED = /^[\u0000-\u00FF\u0131\u0152\u0153\u02BB\u02BC\u02C6\u02DA\u02DC\u0304\u0308\u0329\u2000-\u206F\u20AC\u2122\u2191\u2193\u2212\u2215\uFEFF\uFFFD]*$/;
const pdfTTF = new Map();
async function pdfFontsReady() {
  if (!window.SUNGFLUENCE_PDF_FONTS && VENDOR.pdfFonts) { try { await loadScript(VENDOR.pdfFonts); } catch (e) { /* no fonts: standard PDF fonts instead */ } }
  return window.SUNGFLUENCE_PDF_FONTS || null;
}
const b64bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
function bytesB64(u) { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
async function inflate(u) { return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); }
async function woffToTTF(woff) {
  const dv = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  if (dv.getUint32(0) !== 0x774F4646) throw new Error('Not a WOFF font');
  const n = dv.getUint16(12), tables = [];
  for (let i = 0; i < n; i++) {
    const e = 44 + i * 20, off = dv.getUint32(e + 4), comp = dv.getUint32(e + 8), orig = dv.getUint32(e + 12);
    const raw = woff.subarray(off, off + comp);
    tables.push({ tag: dv.getUint32(e), sum: dv.getUint32(e + 16), data: comp < orig ? await inflate(raw) : raw });
  }
  let size = 12 + 16 * n; tables.forEach((t) => { t.off = size; size += (t.data.length + 3) & ~3; });
  const out = new Uint8Array(size), ov = new DataView(out.buffer);
  let p2 = 1, lg = 0; while (p2 * 2 <= n) { p2 *= 2; lg++; }
  ov.setUint32(0, dv.getUint32(4)); ov.setUint16(4, n); ov.setUint16(6, p2 * 16); ov.setUint16(8, lg); ov.setUint16(10, n * 16 - p2 * 16);
  tables.forEach((t, i) => { const r = 12 + i * 16; ov.setUint32(r, t.tag); ov.setUint32(r + 4, t.sum); ov.setUint32(r + 8, t.off); ov.setUint32(r + 12, t.data.length); out.set(t.data, t.off); });
  return out;
}
/* The weights pdf-fonts.js has for one family (its file stem), and the one a letter uses: the face the screen
   draws for that weight, picked the way browsers match a weight (CSS font matching). The files hold every weight
   the screen can show, so this is the screen's own weight; a weight the family does not have (Oswald 100) gets the
   face the screen shows instead (Oswald 200). */
const pdfWeights = (data, stem) => Object.keys(data).filter((k) => k.startsWith(stem + '-latin-')).map((k) => +k.slice(stem.length + 7));
function pdfWeightOf(ws, want) {
  want = want || 400;
  if (!ws.length || ws.includes(want)) return ws.length ? want : 0;
  const up = ws.filter((w) => w > want).sort((a, b) => a - b), down = ws.filter((w) => w < want).sort((a, b) => b - a);
  if (want >= 400 && want <= 500) return up.find((w) => w <= 500) || down[0] || up[0];
  return want < 400 ? down[0] || up[0] : up[0] || down[0];
}
/* A family with no bold face (Special Elite): the screen makes up its bold by drawing a line around each letter, as
   wide as this share of the letter size (the browser's own rule). PDF and EPS files draw that line too, so those
   letters are as heavy as on screen. face: the weight of the face the letter uses. */
const madeUpBold = (face, want) => (want || 400) >= 600 && face < 600;
const madeUpBoldW = (size) => size * (1 / 24 + (1 / 32 - 1 / 24) * clamp((size - 9) / 27, 0, 1));
/* Adds the fonts to one PDF. Returns a picker: (family key, weight) -> the PDF font name, or null for a family
   it does not have (Urdu and Arabic, which go in as a picture). */
async function pdfAddFonts(pdf) {
  const data = await pdfFontsReady();
  if (!data || typeof DecompressionStream === 'undefined') return null;
  const added = new Set();
  return async (fam, weight) => {
    const stem = PDF_FAMILY[fam]; if (!stem) return null;
    const w = pdfWeightOf(pdfWeights(data, stem), weight);
    if (!w) return null;
    const id = stem + '-' + w;
    if (!added.has(id)) {
      if (!pdfTTF.has(id)) pdfTTF.set(id, bytesB64(await woffToTTF(b64bytes(data[stem + '-latin-' + w]))));
      pdf.addFileToVFS(id + '.ttf', pdfTTF.get(id)); pdf.addFont(id + '.ttf', id, 'normal'); added.add(id);
    }
    return id;
  };
}

/* The vector PDF: every layer in the stack order, bottom first. opt.rgb writes screen colors (PDF for print); without
   it the colors are CMYK ink values. The photo and Picture layers go in as pictures at the print dpi, clipped to the
   artboard. Vector layers go in as vector paths. Each text art layer goes in as live letters in the app's own fonts,
   sharp at any zoom; a style that needs pixels (letter fill, or letters the fonts do not have, such as Urdu) goes in
   as a picture at print resolution. Each layer keeps its own eye, and goes in as one group with its opacity and blend.
   opt.groups: the text art layers from the export job, bottom first ({ id, out, fill }). Without it, o and fill
   are the one text art layer to draw. */
async function cmykPDF(o, fill, opt) {
  opt = opt || {};
  const groups = (opt.groups && opt.groups.length ? opt.groups : [{ id: exportLeadId(), out: o, fill }]).filter((q) => q && q.out);
  const byId = new Map(groups.map((q) => [q.id, q]));
  const jsPDF = await jsPDFReady();
  const g = printGeom();
  const pdf = new jsPDF({ orientation: g.land ? 'landscape' : 'portrait', unit: 'mm', format: [g.pw, g.ph].sort((a, b) => a - b), compress: true });
  const fontFor = await pdfAddFonts(pdf);
  const rgbOut = !!opt.rgb;
  const pt = 72 / 25.4;
  // dark tones get a rich black: some cyan, magenta and yellow under the black ink, so near-black prints and shows
  // as deep black instead of a flat brownish gray
  const cm = (c) => {
    if (rgbOut) { const p = C.parseColor(c); return [Math.round(p[0] * 255), Math.round(p[1] * 255), Math.round(p[2] * 255), undefined, p[3]]; }
    const p = C.parseColor(c), q = C.rgbToCmyk(p[0], p[1], p[2]), t = Math.max(0, (q[3] - 0.5) / 0.5);
    if (t > 0) { q[0] = Math.max(q[0], 0.6 * t); q[1] = Math.max(q[1], 0.4 * t); q[2] = Math.max(q[2], 0.4 * t); }
    return q.map((v) => +v.toFixed(4)).concat([p[3]]);
  };
  const gst = new Map();
  const alpha = (a) => { const q = Math.round(Math.min(1, a) * 20) / 20; if (!gst.has(q)) gst.set(q, new pdf.GState({ opacity: q, 'stroke-opacity': q })); pdf.setGState(gst.get(q)); };
  const blendIn = pdfBlends(pdf);
  if (!o.transparent) { const p = cm(o.paperOriginal || o.paper); pdf.setFillColor(p[0], p[1], p[2], p[3]); pdf.rect(0, 0, g.pw, g.ph, 'F'); }
  alpha(1);
  // the art turned on the page: one matrix around the middle of the art, so letters, shapes and pictures all turn
  let turned = false;
  if (g.rot) {
    try {
      const ph0 = pdf.internal.pageSize.getHeight(), cx = (g.x + g.aw / 2) * pt, cy = (ph0 - (g.y + g.ah / 2)) * pt;
      const a = -g.rot * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
      pdf.internal.write('q ' + [ca, sa, -sa, ca, cx - ca * cx + sa * cy, cy - sa * cx - ca * cy].map((v) => v.toFixed(5)).join(' ') + ' cm');
      turned = true;
    } catch (e) { turned = false; }
  }
  const pdfFont = (f) => (f === 'mono' || f === 'typewriter') ? 'courier' : f === 'serif' ? 'times' : 'helvetica';
  // with the app's fonts every character of their Latin subset goes in; the standard PDF fonts take less
  const latin = fontFor ? PDF_COVERED : /^[\x20-\x7E -ÿ]+$/;
  let skipped = 0, unmirrored = false, maskMissed = false;
  /* one text art layer as live letters. ga: the layer's own opacity. Mirrored text art gets a matrix of its own
     around its letters, so the layers under and over it stay the right way round. */
  const letters = async (q, ga) => {
    const lo = q.out, k = g.aw / lo.W;
    const X = (px) => g.x + px * k, Y = (py) => g.y + py * k;
    let mirrored = false;
    if (lo.flipX || lo.flipY) {
      try {
        const ph = pdf.internal.pageSize.getHeight();
        const cxp = (g.x + g.aw / 2) * pt, cyp = (ph - (g.y + g.ah / 2)) * pt;
        pdf.internal.write('q ' + (lo.flipX ? -1 : 1) + ' 0 0 ' + (lo.flipY ? -1 : 1) + ' ' + (lo.flipX ? (2 * cxp).toFixed(3) : 0) + ' ' + (lo.flipY ? (2 * cyp).toFixed(3) : 0) + ' cm');
        mirrored = true;
      } catch (e) { mirrored = false; unmirrored = true; }
    }
    const text = (s, it, x, y, outline) => {
      if (it.pdfFont) pdf.setFont(it.pdfFont, 'normal');
      else pdf.setFont(pdfFont(it.font), (it.weight >= 600 ? 'bold' : '') + (it.italic ? 'italic' : '') || 'normal');
      pdf.setFontSize(Math.max(0.5, it.size * k / 0.3528));
      // a piece mirrored in place: the page is turned around that piece, and its own turn goes the other way with it
      const mir = it.mir ? X(it.mirX ?? it.x) : 0;
      let wrote = false;
      if (it.mir) { try { pdf.internal.write('q -1 0 0 1 ' + (2 * mir * pt).toFixed(3) + ' 0 cm'); wrote = true; } catch (e) { wrote = false; } }
      const rot = (it.rot || 0) * (wrote ? -1 : 1); let x0 = wrote ? 2 * mir - X(x) : X(x), y0 = Y(y);
      if (it.align === 'center') { const w = pdf.getTextWidth(s); x0 -= Math.cos(rot) * w / 2; y0 -= Math.sin(rot) * w / 2; }
      // y is the middle line of the letters, as on the canvas: they sit on their baseline, as far below it as the
      // canvas puts it, across the turn of the piece
      const mid = C.midline(it.font, it.weight) * it.size * k;
      x0 -= Math.sin(rot) * mid; y0 += Math.cos(rot) * mid;
      const to = {}; if (rot) to.angle = -rot * 180 / Math.PI; if (outline) to.renderingMode = 'stroke';
      // the bold the screen makes up for a family with no bold face: the letter and a line around it
      const bold = !outline && it.pdfFont && madeUpBold(+it.pdfFont.slice(it.pdfFont.lastIndexOf('-') + 1), it.weight);
      if (bold) {
        pdf.saveGraphicsState(); to.renderingMode = 'fillThenStroke';
        pdf.setLineWidth(madeUpBoldW(it.size) * k); pdf.setLineJoin('miter'); if (pdf.setLineMiterLimit) pdf.setLineMiterLimit(4 / (pdf.internal.scaleFactor || 1));   // jsPDF scales this plain number by the unit, so it is divided back
      }
      pdf.text(s, x0, y0, to);
      if (bold) pdf.restoreGraphicsState();
      if (wrote) { try { pdf.internal.write('Q'); } catch (e) { /* the page ends anyway */ } }
    };
    const glyph = (ch, x, y, it, fillC, outline, colW, la) => {
      const code = ch.charCodeAt(0);
      if (code >= 0x2800 && code <= 0x28FF) {
        const bits = code - 0x2800, cw = (colW || it.size * 0.6) * k, h4 = it.size * k;
        for (const [dx, dy, b] of [[0, 0, 1], [0, 1, 2], [0, 2, 4], [1, 0, 8], [1, 1, 16], [1, 2, 32], [0, 3, 64], [1, 3, 128]]) if (bits & b) pdf.circle(X(x) + ((it.mir ? 1 - dx : dx) + 0.5) * cw / 2, Y(y) - h4 / 2 + (dy + 0.5) * h4 / 4, cw * 0.17, 'F');
        return;
      }
      if ('▀█░▒▓'.includes(ch)) {
        const cw = (colW || it.size * 0.6) * k, h = it.size * k;
        if (ch !== '█' && ch !== '▀') alpha(la * ({ '░': 0.25, '▒': 0.5, '▓': 0.75 })[ch]);
        pdf.rect(X(x), Y(y) - h / 2, cw, ch === '▀' ? h / 2 : h, 'F');
        if (ch !== '█' && ch !== '▀') alpha(la);
        return;
      }
      if (!latin.test(ch)) { skipped++; return; }
      text(ch, it, x, y, outline);
    };
    const srcFill = (it) => (lo.colorModel === 'cmyk' && it.fillOriginal) ? it.fillOriginal : it.fill;
    for (const L of lo.layers) {
      // filled letters go in as one picture of that style at print resolution, placed and mirrored like the rest
      if (q.fill && C.fillOn(L)) { alpha(ga); await pdfFillLayer(pdf, lo, L, g, q.fill, mirrored); continue; }
      // letters the PDF fonts do not have (Urdu, Arabic, symbols, emoji): the whole style as a picture, so nothing is lost
      if (fontFor && L.items.some((it) => it.t === 'text' && (!PDF_FAMILY[it.font] || !PDF_COVERED.test(String(it.s).replace(/[⠀-⣿▀█░-▓]/g, ''))))) { alpha(ga); await pdfFillLayer(pdf, lo, L, g, q.fill, mirrored); continue; }
      if (fontFor) for (const it of L.items) if (it.t === 'text') it.pdfFont = await fontFor(it.font, it.weight);
      // the outline around each word (Word cloud) goes first, under every word, drawn as stroked letters
      const passes = (L.wordLine > 0 ? ['ring'] : []).concat((L.effect === 'shadow' || L.effect === 'riso') ? ['under', 'main'] : ['main']);
      for (const pass of passes) for (const it of L.items) {
        if (pass !== 'main' && it.t === 'rect') continue;
        const u = pass === 'under' ? C.underOf(L, it) : null, ring = pass === 'ring' ? C.ringOf(L, it) : null;
        if (pass === 'ring' && !ring) continue;
        const fc = cm(ring ? ring.fill : u ? u.fill : srcFill(it));
        pdf.setFillColor(fc[0], fc[1], fc[2], fc[3]); pdf.setTextColor(fc[0], fc[1], fc[2], fc[3]); pdf.setDrawColor(fc[0], fc[1], fc[2], fc[3]);
        const la = ga * L.opacity * fc[4] * (it.a ?? 1) * (u ? u.a : 1);
        alpha(la);
        const off = u ? u.off : 0;
        if (it.t === 'rect') { pdf.rect(X(it.x), Y(it.y), it.w * k, it.h * k, 'F'); continue; }
        const outline = ring ? true : pass === 'main' && C.outlineOn(L, it);
        if (outline) pdf.setLineWidth(Math.max(0.05, (ring ? ring.w : C.outlineWidth(it)) * k));
        if (outline) pdf.setLineJoin(ring ? 'round' : 'miter');
        // mirrored writing: each letter turns around its own middle, so it stays where the style put it
        if (it.mono && it.mir) {
          Array.from(it.s).forEach((ch, i) => {
            if (ch === ' ' || ch === '⠀') return;
            const c = it.x + i * it.mono + it.mono / 2 + off;
            if (/[⠀-⣿▀█░▒▓]/.test(ch)) glyph(ch, c - it.mono / 2, it.y + off, it, fc, outline, it.mono, la);
            else glyph(ch, c, it.y + off, Object.assign({}, it, { align: 'center', mirX: c }), fc, outline, it.mono, la);
          });
          continue;
        }
        if (it.mono) { Array.from(it.s).forEach((ch, i) => { if (ch !== ' ' && ch !== '⠀') glyph(ch, it.x + i * it.mono + off, it.y + off, it, fc, outline, it.mono, la); }); continue; }
        const qq = it.mir && off ? Object.assign({}, it, { mirX: (it.mirX ?? it.x) + off }) : it;
        if (it.s.length > 1) { if (latin.test(it.s)) text(it.mir ? C.mirDraw(it.s) : it.s, qq, it.x + off, it.y + off, outline); else skipped++; }
        else glyph(it.s, it.x + off, it.y + off, qq, fc, outline, undefined, la);
      }
    }
    if (mirrored) { try { pdf.internal.write('Q'); } catch (e) { /* the page ends anyway */ } }
  };
  // the layers, bottom first. A text art layer goes in when the export job made it; the others follow their eye.
  // In Mix view a photo layer under the topmost text art is faded, as on screen.
  const shown = (id) => (kindOf(id) === 'text' ? byId.has(id) : !!layerOf(id).visible);
  const own = pdfOwn(pdf);
  // one layer's marks; a: the opacity each mark takes (1 inside a group)
  const drawLayer = async (id, kind, a) => {
    if (kind === 'photo') { alpha(a); await pdfPictureLayer(pdf, g, id); }
    else if (kind === 'lines') await pdfVector(pdf, g, cm, alpha, id, a);
    else await letters(byId.get(id), a);
  };
  for (let i = doc.order.length - 1; i >= 0; i--) {
    const id = doc.order[i], kind = kindOf(id), L = layerOf(id);
    if (!shown(id)) continue;
    if (kind === 'lines' && !vecDrawn(id)) continue;
    if (kind === 'photo' && id !== 'photo' && !objsOn(id).some((q) => !q.hidden)) continue;
    const a = (L.opacity ?? 1) * (kind === 'photo' && ui.view === 'mix' && mixFadeFor(id, shown) ? doc.out.mixPhoto : 1);
    if (own) {
      // the layer as one transparency group, as on screen: its marks are laid together first, then the layer's
      // opacity and blend apply once to the whole. q Q makes jsPDF write the opacity of the first mark.
      const t = own.begin();
      pdf.saveGraphicsState(); pdf.restoreGraphicsState(); pdf.saveGraphicsState();
      await drawLayer(id, kind, 1);
      pdf.restoreGraphicsState();
      const name = own.end(t);
      // a layer mask is a soft mask on the layer's group
      const sm = maskOn(id) ? await pdfLayerMask(own, g, id) : null;
      pdf.saveGraphicsState(); alpha(a); blendIn(L.blend); if (sm) pdf.internal.write('/' + sm + ' gs'); pdf.internal.write('/' + name + ' Do'); pdf.restoreGraphicsState();
      continue;
    }
    // a jsPDF build without groups: each mark takes the layer's opacity and blend, and a mask cannot go in
    if (maskOn(id)) maskMissed = true;
    pdf.saveGraphicsState();
    blendIn(L.blend);
    await drawLayer(id, kind, a);
    pdf.restoreGraphicsState();
  }
  alpha(1);
  if (unmirrored) toast('This PDF reader build cannot mirror live letters. Use the PDF for print or the SVG for a mirrored file.');
  if (turned) { try { pdf.internal.write('Q'); } catch (e) { /* the page ends anyway */ } }
  await saveFile(baseName() + '-' + printTag() + (rgbOut ? '' : '-cmyk') + '.pdf', pdf.output('blob'));
  if (skipped) toast(skipped.toLocaleString() + ' non-Latin letters are not in this PDF. Use the SVG, or PDF for print as a picture, for those.');
  if (maskMissed) toast('This PDF could not keep the layer masks, so those layers show whole. Use PDF for print as a picture to keep them.');
  if (blendIn.missed) toast('This PDF could not keep the blend of some layers, so they are drawn normally. Use PDF for print as a picture to keep it.');
}
/* Blend modes in a PDF. jsPDF's graphics states take only opacity, so each blend mode used gets a graphics state of
   our own, written with the page resources (/BM). Returns blendIn(mode), which sets one for what follows; blendIn.missed
   is true when the PDF library could not take it. cmykPDF sets it on a layer's group, so the layer blends as one. */
const PDF_BM = { multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', darken: 'Darken', lighten: 'Lighten', 'color-dodge': 'ColorDodge', 'color-burn': 'ColorBurn', 'hard-light': 'HardLight', 'soft-light': 'SoftLight', difference: 'Difference', exclusion: 'Exclusion', hue: 'Hue', saturation: 'Saturation', color: 'Color', luminosity: 'Luminosity' };
function pdfBlends(pdf) {
  const used = new Map();
  let ok = true;
  try {
    const I = pdf.internal;
    I.events.subscribe('putResources', () => { used.forEach((v, name) => { v.n = I.newObject(); I.write('<< /Type /ExtGState /BM /' + name + ' >>'); I.write('endobj'); }); });
    I.events.subscribe('putGStateDict', () => { used.forEach((v, name) => { if (v.n) I.write('/SFBM' + name + ' ' + v.n + ' 0 R'); }); });
  } catch (e) { ok = false; }
  const blendIn = (mode) => {
    const name = mode && mode !== 'normal' ? PDF_BM[mode] : null;
    if (!name) return;
    if (!ok) { blendIn.missed = true; return; }
    if (!used.has(name)) used.set(name, { n: 0 });
    pdf.internal.write('/SFBM' + name + ' gs');
  };
  blendIn.missed = false;
  return blendIn;
}
/* A canvas into the PDF. jpeg: a picture with no clear parts, as JPEG bytes from toBlob. Otherwise the picture is
   split into its colors and its clear parts in short steps and packed off the main thread (pdfOwn), so a large
   picture never freezes the app; one with no clear parts after all goes in as JPEG. A jsPDF build that cannot take
   our own pictures gets PNG bytes, and one that cannot read bytes gets the slower data URL. */
async function pdfAddCanvas(pdf, c, jpeg, x, y, w, h) {
  const own = jpeg ? null : pdfOwn(pdf);
  if (own) {
    const px = await exportJobDone(rgbaSplitGen(c));
    if (px.clear) { await own.image(px, c.width, c.height, x, y, w, h); return; }
    jpeg = true;
  }
  const type = jpeg ? 'image/jpeg' : 'image/png', fmt = jpeg ? 'JPEG' : 'PNG';
  const b = await new Promise((res) => c.toBlob(res, type, 0.92));
  try {
    if (!b) throw new Error('No picture');
    pdf.addImage(new Uint8Array(await b.arrayBuffer()), fmt, x, y, w, h);
  } catch (e) {
    pdf.addImage(c.toDataURL(type, 0.92), fmt, x, y, w, h);
  }
}
/* the colors (RGB) and the clear parts (alpha) of a canvas, a band of rows at a time. clear: some pixel is not opaque */
function* rgbaSplitGen(c) {
  const w = c.width, h = c.height, x = c.getContext('2d'), rgb = new Uint8Array(w * h * 3), a = new Uint8Array(w * h);
  const band = Math.max(1, Math.floor(200000 / w));
  let clear = false, o3 = 0, o1 = 0;
  for (let y = 0; y < h; y += band) {
    const d = x.getImageData(0, y, w, Math.min(band, h - y)).data;
    for (let i = 0; i < d.length; i += 4) { rgb[o3++] = d[i]; rgb[o3++] = d[i + 1]; rgb[o3++] = d[i + 2]; const v = d[i + 3]; a[o1++] = v; if (v !== 255) clear = true; }
    yield { stage: 'Preparing a picture for the PDF', p: Math.min(1, (y + band) / h) };
  }
  return { rgb, a, clear };
}
/* bytes packed with Flate by the browser. null when the browser cannot. The browser packs on the main thread, so
   the bytes go in a piece at a time with a pause between pieces, and the page stays responsive. */
async function deflateBytes(u8) {
  if (typeof CompressionStream !== 'function') return null;
  try {
    const cs = new CompressionStream('deflate'), w = cs.writable.getWriter(), got = new Response(cs.readable).arrayBuffer();
    got.catch(() => {});
    const PIECE = 0x40000;
    let t0 = performance.now();
    for (let i = 0; i < u8.length; i += PIECE) {
      await w.write(u8.subarray(i, Math.min(u8.length, i + PIECE)));
      if (performance.now() - t0 > 12) { await new Promise((r) => setTimeout(r, 0)); t0 = performance.now(); }
    }
    await w.close();
    return new Uint8Array(await got);
  } catch (e) { return null; }
}
/* bytes as the binary string jsPDF writes, in pieces with a pause now and then */
async function binaryString(u8) {
  const parts = [];
  for (let i = 0; i < u8.length; i += 0x8000) {
    parts.push(String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)));
    if (i && i % 0x400000 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  return parts.join('');
}
/* Our own objects in a jsPDF file, written with the page resources and named in its /XObject list.
   own.image places a picture with clear parts: its colors and a soft mask, already packed. own.begin and own.end
   turn what was drawn between them into an isolated transparency group (a Form XObject) for the page to draw with
   Do. Like jsPDF's own forms, a group uses the page resources. Returns null when this jsPDF build cannot take them. */
function pdfOwn(pdf) {
  if (pdf.__sfOwn !== undefined) return pdf.__sfOwn;
  pdf.__sfOwn = null;
  const I = pdf.internal;
  if (!I || !I.events || !I.putStream || !I.newObject || !I.pages || !I.getCurrentPageInfo) return null;
  const list = [], masks = [], k = I.scaleFactor, nf3 = (v) => (+v).toFixed(3);
  // packed: true for bytes already packed with Flate, false for bytes that stay as they are, undefined to let
  // jsPDF pack them as it packs its pages
  const put = (keys, data, packed) => {
    const n = I.newObject();
    I.putStream({ data, objectId: n, filters: packed !== undefined ? [] : undefined, alreadyAppliedFilters: packed ? ['/FlateDecode'] : [], additionalKeyValues: keys });
    I.write('endobj');
    return n;
  };
  const kv = (o) => Object.keys(o).map((key) => ({ key, value: o[key] }));
  try {
    I.events.subscribe('putResources', () => {
      list.forEach((it) => { it.n = it.put(); });
      // soft masks: a graphics state that names its mask group
      masks.forEach((it) => { const f = list.find((q) => q.name === it.form); if (!f || !f.n) return; it.n = I.newObject(); I.write('<< /Type /ExtGState /SMask << /Type /Mask /S /Luminosity /G ' + f.n + ' 0 R >> >>'); I.write('endobj'); });
    });
    I.events.subscribe('putXobjectDict', () => list.forEach((it) => { if (it.n) I.write('/' + it.name + ' ' + it.n + ' 0 R'); }));
    I.events.subscribe('putGStateDict', () => masks.forEach((it) => { if (it.n) I.write('/' + it.name + ' ' + it.n + ' 0 R'); }));
  } catch (e) { return null; }
  const page = () => I.pages[I.getCurrentPageInfo().pageNumber];
  pdf.__sfOwn = {
    async image(px, w, h, x, y, ww, hh) {
      const [rz, az] = await Promise.all([deflateBytes(px.rgb), deflateBytes(px.a)]);
      const rgb = await binaryString(rz || px.rgb), al = await binaryString(az || px.a);
      const name = 'SFI' + (list.length + 1);
      list.push({ name, put: () => {
        const sm = put(kv({ Type: '/XObject', Subtype: '/Image', Width: w, Height: h, ColorSpace: '/DeviceGray', BitsPerComponent: 8 }), al, !!az);
        return put(kv({ Type: '/XObject', Subtype: '/Image', Width: w, Height: h, ColorSpace: '/DeviceRGB', BitsPerComponent: 8, SMask: sm + ' 0 R' }), rgb, !!rz);
      } });
      const ph = I.pageSize.getHeight();
      I.write('q ' + nf3(ww * k) + ' 0 0 ' + nf3(hh * k) + ' ' + nf3(x * k) + ' ' + nf3((ph - y - hh) * k) + ' cm /' + name + ' Do Q');
    },
    /* A soft mask from gray pixels (white shows), placed at x, y, ww, hh on the page. Outside that box everything
       shows. Returns the name of a graphics state to set before a group is drawn. */
    async softMask(gray, w, h, x, y, ww, hh) {
      const z = await deflateBytes(gray), data = await binaryString(z || gray);
      const n = list.length + 1, img = { name: 'SFM' + n }, form = 'SFMF' + n;
      img.put = () => put(kv({ Type: '/XObject', Subtype: '/Image', Width: w, Height: h, ColorSpace: '/DeviceGray', BitsPerComponent: 8 }), data, !!z);
      list.push(img);
      const W = I.pageSize.getWidth() * k, H = I.pageSize.getHeight() * k, ph = I.pageSize.getHeight();
      const body = '1 g ' + [-W, -H, 3 * W, 3 * H].map(nf3).join(' ') + ' re f q ' + nf3(ww * k) + ' 0 0 ' + nf3(hh * k) + ' ' + nf3(x * k) + ' ' + nf3((ph - y - hh) * k) + ' cm /' + img.name + ' Do Q';
      list.push({ name: form, put: () => put(kv({ Type: '/XObject', Subtype: '/Form', BBox: '[' + [-W, -H, 2 * W, 2 * H].map(nf3).join(' ') + ']', Group: '<< /S /Transparency /CS /DeviceGray >>', Resources: '<< /XObject << /' + img.name + ' ' + img.n + ' 0 R >> >>' }), body) });
      const name = 'SFSM' + n;
      masks.push({ name, form });
      return name;
    },
    begin() { const arr = page(); return { arr, n0: arr.length }; },
    end(t) {
      const body = t.arr.splice(t.n0).join('\n'), name = 'SFG' + (list.length + 1);
      const W = I.pageSize.getWidth() * k, H = I.pageSize.getHeight() * k;
      list.push({ name, put: () => put(kv({ Type: '/XObject', Subtype: '/Form', BBox: '[' + [-W, -H, 2 * W, 2 * H].map(nf3).join(' ') + ']', Group: '<< /S /Transparency /I true >>' }), body) });
      return name;
    }
  };
  return pdf.__sfOwn;
}
/* runs a drawing generator as a sliced export job and waits for it. A stopped or failed job ends the export
   quietly (runJob has already said what failed). */
function exportJobDone(gen) {
  const quiet = (e) => Object.assign(e instanceof Error ? e : new Error(String(e)), { stopped: true });
  return new Promise((res, rej) => runJob('export', gen, res, (e) => rej(quiet(e)), () => rej(quiet(new Error('Stopped.')))));
}
/* A layer's mask in the PDF: the mask over the artboard as gray pixels (white shows), as a soft mask on the art */
async function pdfLayerMask(own, g, id) {
  const g1 = artGeom(1), c = layerMaskFor(id, g1, true);
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data, gray = new Uint8Array(c.width * c.height);
  for (let i = 0; i < gray.length; i++) gray[i] = d[i * 4 + 3];
  return own.softMask(gray, c.width, c.height, g.x, g.y, g.aw, g.ah);
}
/* The photo or a Picture layer in the PDF, as a picture at the print dpi, clipped to the artboard. The photo keeps
   its edits, crop and removed areas, and is never made larger than the photo itself. */
async function pdfPictureLayer(pdf, g, id) {
  const g1 = artGeom(1), kk = g.aw / g1.TW, need = g.needPx / g1.TW;
  const x0 = g.x + g1.m * kk, y0 = g.y + g1.m * kk, w = g1.W * kk, h = g1.H * kk;
  if (id === 'photo') {
    const cr = cropRect(), own = Math.max(cr.w * iw / g1.W, cr.h * ih / g1.H);
    const c = await exportJobDone(fillBaseGen({ W: g1.TW, H: g1.TH, margin: g1.m }, Math.max(0.05, Math.min(need, own)), null));
    await pdfAddCanvas(pdf, c, !hasRemoval, x0, y0, w, h);
    return;
  }
  const s = Math.max(0.05, Math.min(need, 6000 / Math.max(g1.TW, g1.TH))), gs = artGeom(s);
  const full = pictureCanvas(id, gs, s), c = mk(gs.W, gs.H);
  c.getContext('2d').drawImage(full, -gs.m, -gs.m);
  await pdfAddCanvas(pdf, c, false, x0, y0, w, h);
}
/* One style drawn with pixels as a picture in the PDF. The page matrix already mirrors it when the text art is
   mirrored, so it is drawn the right way round here. The drawing runs as a sliced job like every export. */
async function pdfFillLayer(pdf, o, L, g, fill, mirrored) {
  const s = pdfFillScale(o);
  const c = mk(Math.round(o.W * s), Math.round(o.H * s));
  const one = Object.assign({}, o, { layers: [L], flipX: o.flipX && !mirrored, flipY: o.flipY && !mirrored });
  await exportJobDone(C.drawGen(c.getContext('2d'), one, s, { noPaper: true, fillImage: fill }));
  await pdfAddCanvas(pdf, c, false, g.x, g.y, g.aw, g.aw * o.H / o.W);
}
/* The Vector layer in the CMYK PDF: paths as real vector shapes with CMYK colors, a gradient as fine bands
   inside the shape. Text and pictures on the Vector layer go in as one picture at print size. fade: the opacity
   each mark takes on top of its own (1 when the layer is a group of its own). */
async function pdfVector(pdf, g, cm, alpha, id = 'lines', fade = 1) {
  const g1 = artGeom(1), M = imgTransform(g1), k = g.aw / g1.TW;
  const X = (x, y) => g.x + (M[0] * x + M[4]) * k, Y = (x, y) => g.y + (M[3] * y + M[5]) * k;
  const LW = (w) => Math.max(0.05, w * M[0] * k);
  const trace = (unit) => {
    const ops = [];
    unit.forEach((p) => {
      const N = p.nodes; if (!N || N.length < 2) return;
      ops.push({ op: 'm', c: [X(N[0].x, N[0].y), Y(N[0].x, N[0].y)] });
      const segs = p.closed ? N.length : N.length - 1;
      for (let i = 0; i < segs; i++) {
        const a = N[i], b = N[(i + 1) % N.length], ax = a.x + (a.ox || 0), ay = a.y + (a.oy || 0), bx = b.x + (b.ix || 0), by = b.y + (b.iy || 0);
        ops.push({ op: 'c', c: [X(ax, ay), Y(ax, ay), X(bx, by), Y(bx, by), X(b.x, b.y), Y(b.x, b.y)] });
      }
      if (p.closed) ops.push({ op: 'h', c: [] });
    });
    pdf.path(ops);
  };
  const setFill = (c) => { const q = cm(c); pdf.setFillColor(q[0], q[1], q[2], q[3]); return q[4]; };
  for (const unit of pathUnits(vecPaths(id))) {
    const lead = unit[0], fp = unit.find(pathFillShown), op = (lead.opacity ?? 1) * fade, eo = unitRule(lead) === 'evenodd';
    if (fp) {
      const f = fp.fill;
      if (typeof f === 'string') { alpha(op * setFill(f)); trace(unit); if (eo) pdf.fillEvenOdd(); else pdf.fill(); }
      else {
        // clip to the shape, then paint bands from the first stop to the last
        const b = pathsBounds(unit), G = gradGeom(f, b), st = fillStops(f);
        const colorAt = (t) => { let i = 0; while (i < st.length - 2 && t > st[i + 1][0]) i++; const [o0, c0] = st[i], [o1, c1] = st[Math.min(i + 1, st.length - 1)]; const u = clamp((t - o0) / ((o1 - o0) || 1), 0, 1); const A = C.parseColor(c0), B2 = C.parseColor(c1); return '#' + [0, 1, 2].map((j) => Math.round((A[j] + (B2[j] - A[j]) * u) * 255).toString(16).padStart(2, '0')).join(''); };
        pdf.saveGraphicsState();
        trace(unit); if (eo) pdf.clipEvenOdd(); else pdf.clip(); pdf.discardPath();
        alpha(op);
        const n = 96;
        if (f.type === 'radial') {
          const R = G.r * 1.01, far = Math.hypot(b.w, b.h) + Math.hypot(G.cx - b.x - b.w / 2, G.cy - b.y - b.h / 2);
          setFill(colorAt(1)); pdf.circle(X(G.cx, G.cy), Y(G.cx, G.cy), Math.max(R, far) * M[0] * k, 'F');
          for (let i = n; i >= 1; i--) { const t = i / n; setFill(colorAt(t)); pdf.circle(X(G.cx, G.cy), Y(G.cx, G.cy), R * t * M[0] * k, 'F'); }
        } else {
          const dx = G.x2 - G.x1, dy = G.y2 - G.y1, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, wide = Math.hypot(b.w, b.h);
          for (let i = -1; i <= n; i++) {
            const t0 = i / n, t1 = (i + 1) / n + 0.002, s0 = i < 0 ? -wide : t0 * L, s1 = i === n ? L + wide : t1 * L;
            setFill(colorAt(clamp((t0 + 0.5 / n), 0, 1)));
            const P = [[s0, -wide], [s1, -wide], [s1, wide], [s0, wide]].map(([a2, c2]) => [G.x1 + ux * a2 - uy * c2, G.y1 + uy * a2 + ux * c2]);
            pdf.path(P.map(([x, y], j) => ({ op: j ? 'l' : 'm', c: [X(x, y), Y(x, y)] })).concat([{ op: 'h', c: [] }])); pdf.fill();
          }
        }
        pdf.restoreGraphicsState();
      }
    }
    if (lead.stroke) { const q = cm(lead.stroke); pdf.setDrawColor(q[0], q[1], q[2], q[3]); alpha(op * q[4]); pdf.setLineWidth(LW(lead.sw || lead.width || 4)); pdf.setLineCap('round'); pdf.setLineJoin('round'); trace(unit); pdf.stroke(); }
  }
  alpha(1);
  const objs = objsOn(id).filter((q) => !q.hidden);
  if (objs.length) {
    const s = Math.min(4000 / g1.TW, 4000 / g1.TH, 3), c = mk(Math.round(g1.TW * s), Math.round(g1.TH * s)), x = c.getContext('2d');
    x.setTransform(M[0] * s, 0, 0, M[3] * s, M[4] * s, M[5] * s); x.globalAlpha = fade;
    objs.forEach((q) => drawObject(x, q));
    await pdfAddCanvas(pdf, c, false, g.x, g.y, g.aw, g.ah);
  }
}
async function separations(c) {
  const JSZip = await zipReady();
  const w = c.width, h = c.height;
  const d = c.getContext('2d').getImageData(0, 0, w, h).data;
  const zip = new JSZip();
  const plate = mk(w, h), px = plate.getContext('2d'), img = px.createImageData(w, h), o = img.data;
  const names = ['cyan', 'magenta', 'yellow', 'black'];
  for (let ch = 0; ch < 4; ch++) {
    for (let i = 0; i < w * h; i++) {
      const r = d[i * 4] / 255, gg = d[i * 4 + 1] / 255, b = d[i * 4 + 2] / 255, kk = 1 - Math.max(r, gg, b);
      const v = (ch === 3 ? kk : (kk >= 0.999 ? 0 : (1 - [r, gg, b][ch] - kk) / (1 - kk))) * (d[i * 4 + 3] / 255);
      o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = Math.round(255 * (1 - v)); o[i * 4 + 3] = 255;
    }
    px.putImageData(img, 0, 0);
    zip.file((ch + 1) + '-' + names[ch] + '.png', await toBlob(plate, 'image/png'));
  }
  zip.file('read-me.txt', 'SungFluence CMYK plates\n\nEach PNG is one ink. Black means full ink, white means none.\nSize: ' + w + ' x ' + h + ' px.\nThe split uses a simple RGB to CMYK formula, not an ICC profile.\n');
  await saveFile(baseName() + '-plates.zip', await zip.generateAsync({ type: 'blob' }));
}
async function photoCutout() {
  const cr = cropRect();
  const k = Math.min(1, 4000 / Math.max(cr.w * iw, cr.h * ih));
  const W = Math.round(cr.w * iw * k), H = Math.round(cr.h * ih * k);
  const c = photoLayerCanvas(Math.max(W, H), cr, doc.photo, W, H).photo, x = c.getContext('2d');
  if (hasRemoval) { x.globalCompositeOperation = 'destination-out'; x.drawImage(remCanvas, cr.x * remCanvas.width, cr.y * remCanvas.height, cr.w * remCanvas.width, cr.h * remCanvas.height, 0, 0, c.width, c.height); }
  // named for what it holds: a cutout only when part of the photo was removed
  await saveFile(safeStem(doc.fileName || 'photo') + (hasRemoval ? '-cutout' : '-photo') + '.png', await toBlob(c, 'image/png'));
}
/* the formats live in 06-export.js; the Export button opens the Export window */
function closeMenu() { $('exportMenu').hidden = true; $('exportBtn').setAttribute('aria-expanded', 'false'); }
$('exportBtn').onclick = (e) => { e.stopPropagation(); openExport(); };
document.addEventListener('click', (e) => {
  if (!$('exportMenu').hidden && !$('exportMenu').contains(e.target)) closeMenu();
  if (!$('help').hidden && !$('help').contains(e.target) && e.target !== $('helpBtn')) toggleHelp(false);
});

/* ---------------- optional AI helpers (only inside claude.ai, through window.claude) ---------------- */
let aiReady = false;
async function photoBlob() {
  const cr = cropRect(), w0 = iw * cr.w, h0 = ih * cr.h, k = Math.min(1, 900 / Math.max(w0, h0));
  const c = mk(Math.round(w0 * k), Math.round(h0 * k));
  c.getContext('2d').drawImage(origImg, cr.x * iw, cr.y * ih, w0, h0, 0, 0, c.width, c.height);
  return toBlob(c, 'image/jpeg', 0.85);
}
async function imageOpts(sample) {
  const lim = await sample.limits().catch(() => null);
  if (lim && lim.images && origImg) return { images: await photoBlob(), has: true };
  return { has: false };
}
function aiError(e) {
  const code = e && e.code;
  if (code === 'cancelled') return;
  if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(code)) { aiReady = false; $('aiForm').hidden = true; buildPanel(); toast('The AI helper is not available on this page.'); return; }
  if (code === 'rate_limited') { toast('The AI helper is busy. Try again in a minute.'); return; }
  if (code === 'invalid_json') { toast('The AI helper answered in an unexpected format. Try once more.'); return; }
  if (code === 'refused') { toast('The AI helper declined that request. Try describing the look differently.'); return; }
  toast('The AI helper could not answer just now. Try again.');
}
function allControls(mode) { return MODES[mode].controls.concat(MODES[mode].more, COMMON_MORE, FOCUS_CTL, EFFECT_CTL, [TEXT_SCALE]); }
function specFor(mode) {
  return allControls(mode).filter((c) => !['palette', 'printon'].includes(c.type)).map((c) => {
    if (c.type === 'range') return c.key + ' (' + c.min + '..' + c.max + ')';
    if (c.type === 'toggle') return c.key + ' (true/false)';
    if (c.type === 'seg' || c.type === 'select') return c.key + ' (' + c.options.concat(Array.isArray(c.more) ? c.more : []).map((o) => o[0]).join('|') + ')';
    if (c.type === 'colormode') return 'color (' + c.options.join('|') + ')';
    if (c.type === 'ramp') return 'rampName (' + Object.keys(RAMPS).join('|') + ')';
    if (c.type === 'ink') return c.key + ' (#hex)';
    return c.key + ' (string)';
  }).join(', ') + ', inkColor (#hex), inkColor2 (#hex)';
}
function cleanLayer(raw) {
  if (!raw || !MODES[raw.mode]) return null;
  const o = {};
  allControls(raw.mode).forEach((c) => {
    const v = raw[c.key];
    if (v === undefined || v === null) return;
    if (c.type === 'range' && isFinite(+v)) o[c.key] = Math.min(hardMaxOf(c), Math.max(c.min, +v));
    else if (c.type === 'toggle') o[c.key] = !!v;
    else if ((c.type === 'seg' || c.type === 'select') && c.options.concat(Array.isArray(c.more) ? c.more : []).some((x) => x[0] === v)) o[c.key] = v;
    else if (c.type === 'colormode' && c.options.includes(v)) o.color = v;
    else if (c.type === 'ramp' && RAMPS[v]) o.rampName = v;
    else if ((c.type === 'text' || c.type === 'textarea') && typeof v === 'string' && v.trim()) o[c.key] = v.slice(0, 3000);
  });
  ['inkColor', 'inkColor2', 'effectColor'].forEach((k) => { if (typeof raw[k] === 'string' && /^#[0-9a-f]{6}$/i.test(raw[k])) o[k] = raw[k]; });
  return newLayer(raw.mode, o);
}
async function direct(request) {
  const sample = await sampleP;
  if (!sample || !request.trim() || !src) return;
  const btn = $('aiBtn'); btn.disabled = true;
  $('status').textContent = 'Designing the look';
  try {
    const im = await imageOpts(sample);
    const modes = Object.keys(MODES).filter((m) => !MODES[m].plugin).map((m) => '- ' + m + ' (' + MODES[m].name + (m === 'paths' ? ', text along traced or drawn lines' : '') + '): ' + specFor(m)).join('\n');
    const prompt = [
      'You are the art director inside SungFluence, an app that turns an image into typographic art made only of letters and characters.',
      im.has ? 'The attached image is the one being converted.' : 'You cannot see the image; its file is called "' + doc.fileName + '".',
      'The person asked for: "' + request.slice(0, 600) + '"',
      'Design it as 1 to 3 stacked layers, first layer at the bottom. A layer with mode "paths" writes text along lines; set "trace" to dark, light or edges to create those lines from the image (dark follows black strokes, light follows white strokes, edges finds outlines). Other modes place letters by the image tones.',
      'Available layer modes and their options:\n' + modes,
      'Page options: paper (#hex), transparent (true for T-shirts, stickers and overlays), colorModel (rgb|cmyk|ansi|gray|bw), margin (0..0.2). Photo options: gray, invert (true/false), contrast (0.4..2.5), brightness (-0.4..0.4).',
      'Text options must hold real words that suit the image and the request, in the language the person used. For words, give 8 to 16 lines separated by \\n.',
      'Reply with only JSON: {"paper":"#rrggbb","transparent":false,"colorModel":"rgb","trace":null,"photo":{},"layers":[{"mode":"flow","text":"..."}],"note":"one short sentence"}'
    ].join('\n\n');
    const res = await sample.json(prompt, im.has ? { images: im.images } : {});
    const layers = (res && Array.isArray(res.layers) ? res.layers : []).slice(0, 3).map(cleanLayer).filter(Boolean);
    if (!layers.length) { toast('The AI helper answered without usable layers. Try once more.'); statusIdle(); return; }
    if (res.paper && /^#[0-9a-f]{6}$/i.test(res.paper)) { doc.out.paper = res.paper; doc.out.printedOn = 'auto'; }
    if (typeof res.transparent === 'boolean') doc.out.transparent = res.transparent;
    if (MODELS.some((m) => m[0] === res.colorModel)) doc.out.colorModel = res.colorModel;
    if (isFinite(+res.margin)) doc.out.margin = clamp(+res.margin, 0, 0.2);
    if (res.photo && typeof res.photo === 'object') {
      const p = res.photo;
      ['gray', 'invert'].forEach((k) => { if (typeof p[k] === 'boolean') doc.photo[k] = p[k]; });
      if (isFinite(+p.contrast)) doc.photo.contrast = clamp(+p.contrast, 0.4, 2.5);
      if (isFinite(+p.brightness)) doc.photo.brightness = clamp(+p.brightness, -0.4, 0.4);
      rebuildSrc(); rebuildPhotoView();
    }
    const hasPaths = layers.some((L) => L.mode === 'paths'), hasPhoto = layers.some((L) => L.mode !== 'paths');
    const finish = () => {
      const T = curText();
      T.layers = layers; T.source = hasPaths && hasPhoto ? 'both' : hasPaths ? 'lines' : 'photo';
      T.sel = layers.length - 1; T.applied = true;
      // the paper and the photo may have changed too, and every text art layer reads them
      buildAll(); setView('text'); scheduleAllText(0); queueHistory(); thumbsSoon();
      toast(typeof res.note === 'string' && res.note ? res.note.slice(0, 140) : 'New look applied', { label: 'Undo', fn: undo });
    };
    if (hasPaths && ['dark', 'light', 'edges'].includes(res.trace)) { ui.trace.kind = res.trace; traceNow(finish); }
    else if (hasPaths && !doc.lines.paths.length) { ui.trace.kind = (ui.suggestion && ui.suggestion.trace) || 'dark'; traceNow(finish); }
    else finish();
  } catch (e) { aiError(e); statusIdle(); }
  finally { btn.disabled = false; }
}
async function suggestText(L, key, btn) {
  const sample = await sampleP;
  if (!sample) return;
  btn.disabled = true; btn.textContent = 'Thinking';
  try {
    const im = await imageOpts(sample);
    const hint = (L[key] || '').slice(0, 300), about = im.has ? 'the attached image' : 'an image called "' + doc.fileName + '"';
    const prompt = key === 'words'
      ? 'Write words for a word-mosaic artwork made from ' + about + '. The current words, which may also be a theme hint, are: "' + hint + '". Match their language. Reply with only a JSON array of 14 short words or two-word phrases, most important first.'
      : 'Write the text that will be repeated to draw ' + about + ' in letters. The current text, which may also be a theme hint, is: "' + hint + '". Match its language. Write one or two sentences, about 30 words, with no quotation marks. Reply with only JSON: {"text": "..."}';
    const res = await sample.json(prompt, Object.assign({ cache: false }, im.has ? { images: im.images } : {}));
    let val = null;
    if (key === 'words' && Array.isArray(res)) val = res.map(String).map((s) => s.trim()).filter(Boolean).slice(0, 24).join('\n');
    if (key !== 'words' && res && typeof res.text === 'string') val = res.text.trim();
    if (!val) { toast('The AI helper answered in an unexpected format. Try once more.'); return; }
    L[key] = val; buildPanel(); queueHistory();
    { const pl = pathLayerOf(L); if (pl) linesChanged(pl); else scheduleText(0); }
    toast('New text from the AI helper', { label: 'Undo', fn: undo });
  } catch (e) { aiError(e); }
  finally { btn.disabled = false; btn.textContent = 'Suggest'; }
}
$('aiForm').addEventListener('submit', (e) => { e.preventDefault(); direct($('aiInput').value); });
sampleP.then((s) => { if (s) { aiReady = true; $('aiForm').hidden = false; buildPanel(); } });

/* ---------------- keyboard ---------------- */
const SHORTCUTS = [
  ['1 / 2 / 3', 'Photo, Mix and Text views'], ['H', 'Move around'], ['Z', 'Zoom tool'], ['C', 'Crop'], ['W', 'Magic wand'], ['L', 'Lasso'], ['B', 'Selection brush'], ['Shift B', 'Layer mask brush, when the layer has a mask'], ['Y', 'Liquify, Alt restores (Alt thaws with Freeze)'],
  ['V', 'Select objects'], ['U', 'Shapes'], ['T', 'Text'], ['P', 'Pen'], ['N', 'Pencil'], ['A', 'Edit points of lines'], ['Shift D', 'Distort lines around a point'],
  ['Shift / Alt', 'Add to or subtract from a selection'], ['Alt drag', 'Copy objects while moving'], ['Arrows', 'Nudge objects, Shift for 10 px'], ['Space', 'Hold to move with any tool'],
  ['Enter', 'Finish a pen line, apply a crop'], ['Delete', 'Delete the selected object, line or point'],
  ['Alt while dragging', 'Move freely, without snapping'], ['Shift while drawing', 'Straight lines in 15° steps'],
  [MOD + ' K', 'Find any command'], ['R', 'Shuffle the text art'], ['Shift E', 'Every style: the wall of styles'], ['Shift ' + MOD + ' T', 'Type toolbox'], [MOD + ' O', 'Open an image or a project'], [MOD + ' A', 'Select all shapes'], [MOD + ' ;', 'Snapping on or off'], [MOD + " '", 'Show the grid'], [MOD + ' R', 'Show or hide the rulers'],
  [MOD + ' C / V', 'Copy and paste objects'], [MOD + ' D', 'Deselect'], [MOD + ' J', 'Duplicate objects or text layer'], [MOD + ' G', 'Group'], ['Shift ' + MOD + ' G', 'Ungroup'], ['Shift ' + MOD + ' O', 'Convert text to outlines'], [MOD + ' Z', 'Undo'], ['Shift ' + MOD + ' Z', 'Redo'], [MOD + ' S', 'Save project'], [MOD + ' E', 'Export window'],
  [MOD + ' + / − / 0', 'Zoom in, out, fit'], [MOD + ' 1 / 2', 'Actual size, zoom to selection'], [MOD + ' scroll or pinch', 'Smooth zoom'], ['Shift N', 'New artboard'],
  ['/', 'Compare with a divider'], ['Hold \\', 'Show the original photo'], ['F1', 'Help and tutorial'], ['Alt ↑ / ↓', 'Move the layer up or down, in the layer stack'], ['F2', 'Rename the layer, in the layer stack'], ['Esc', 'Cancel, close menus']
];
function toggleHelp(force) {
  const h = $('help');
  const show = force === undefined ? h.hidden : force;
  if (show) {
    h.replaceChildren(el('span', 'sec-t', 'Keyboard shortcuts'));
    SHORTCUTS.forEach(([k, t]) => { const d = el('div'); d.append(el('span', null, t), el('kbd', null, k)); h.appendChild(d); });
    const ab = el('div', 'help-foot');
    ab.append(optBtn('Help and tutorial (F1)', () => { toggleHelp(false); openHelp(); }, true), optBtn('Settings…', () => { toggleHelp(false); openSettings(); }), optBtn('About and license', () => { toggleHelp(false); openAbout(); }));
    h.appendChild(ab);
    const r = $('helpBtn').getBoundingClientRect(); h.style.top = (r.bottom + 6 + window.scrollY) + 'px';
  }
  h.hidden = !show; $('helpBtn').setAttribute('aria-expanded', String(show));
}
$('helpBtn').onclick = (e) => { e.stopPropagation(); toggleHelp(); };
document.addEventListener('keydown', (e) => {
  const ae = document.activeElement;
  const typing = ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName) && ae.type !== 'range' && ae.type !== 'checkbox';
  const mod = e.metaKey || e.ctrlKey;
  if (e.key === 'Escape') {
    closeMenu(); closeMenus(); toggleHelp(false); toggleZoomMenu(false);
    if (!$('dlgScrim').hidden) { closeDialog(); return; }
    if (!$('libScrim').hidden) closeLibrary();
    if (!$('typeScrim').hidden) { closeTypeBox(); return; }
    if (ui.silPick) { silPickCancel(); return; }
    if (pen) { pen = null; ui.snapHint = null; drawOverlay(); }
    if (ui.tool === 'crop' || ui.tool === 'artboard') setTool('hand');
    else if ((ui.selObjs.length || ui.selPath != null) && !typing) { ui.selObjs = []; if (ui.tool === 'select') { setPathSel([]); ui.inGroup = null; } drawOverlay(); buildOptbar(); if (['photo', 'lines'].includes(ui.tab)) buildPanel(); }
    return;
  }
  if (!$('libScrim').hidden || !$('dlgScrim').hidden || !$('typeScrim').hidden) { if (e.key === 'F1') { e.preventDefault(); openHelp(); } return; }
  // every other shortcut belongs to a command (05c-commands.js)
  if (runShortcut(e, typing)) { toggleHelp(false); return; }
  if (typing || mod) return;
  if (e.key === ' ' && !spaceDown) { spaceDown = true; wrapClass(); e.preventDefault(); return; }
  if (e.key === '\\' && !e.repeat) { showOriginal(true); return; }
  if (e.key === 'Enter' && ui.tool === 'pen') { finishPen(); return; }
  if (e.key === 'Enter' && ui.tool === 'crop') { cropApply(); return; }
  if (e.key === 'Enter' && ui.tool === 'artboard') { boardApply(); return; }
  if (e.key === 'Enter' && ui.tool === 'select' && ui.selObjs.length === 1 && selectedObjs()[0].type === 'text') { e.preventDefault(); editText(selectedObjs()[0]); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && (ui.selObjs.length || ['direct', 'pen', 'pencil', 'select'].includes(ui.tool))) { if (deleteSelection()) e.preventDefault(); return; }
  // a slider with the focus steps with the arrow keys itself, even while something is selected
  if (e.key.startsWith('Arrow') && !(ae && ae.type === 'range') && (ui.selObjs.length || (ui.tool === 'select' && ui.selPath != null))) {
    const st = (e.shiftKey ? 10 : 1) / imgScale(artGeom()) * (canvas.width / (parseFloat(canvas.style.width) || canvas.width));
    if (nudgeObjects(e.key === 'ArrowLeft' ? -st : e.key === 'ArrowRight' ? st : 0, e.key === 'ArrowUp' ? -st : e.key === 'ArrowDown' ? st : 0)) e.preventDefault();
    return;
  }
});
document.addEventListener('keyup', (e) => {
  if (e.key === ' ') { spaceDown = false; wrapClass(); }
  if (e.key === '\\') showOriginal(false);
});

/* ---------------- a newer web version ---------------- */
// src/pwa.js fires this when the offline copy has been replaced by a newer published version
window.addEventListener('sungfluence-update', () => toast('A new version of SungFluence is ready. Your work is saved.', { label: 'Reload', fn: () => location.reload() }));

/* ---------------- boot ---------------- */
function setQuality(v) { if (ui.quality === v) return; ui.quality = v; buildQuality(); rebuildPhotoView(); compose(); scheduleAllText(0); statusIdle(); syncMenus(); }
function buildQuality() {
  const s = $('qualitySeg'); s.replaceChildren();
  QUALITY.forEach(([v, t]) => {
    const b = el('button', null, t); b.type = 'button'; b.setAttribute('aria-pressed', String(ui.quality === v));
    b.title = v === 'full' ? 'Work at full size' : 'Work on a smaller copy for speed; exports stay full size';
    b.onclick = () => setQuality(v);
    s.appendChild(b);
  });
}
function buildAll() { buildStack(); buildTabs(); buildPanel(); buildOptbar(); }
$('appVer').textContent = window.SUNGFLUENCE_VERSION ? 'v' + window.SUNGFLUENCE_VERSION : '';
buildRail(); buildQuality(); buildOptbar(); buildTabs(); buildMenubar(); syncMenus();
$('newBtn').onclick = openNewArtboard;
let restored = null;
try { const raw = localStorage.getItem(SAVE_KEY); if (raw) restored = JSON.parse(raw); } catch (e) { restored = null; }
function startFresh() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
  doc.text.layers = [newLayer('cloud')]; doc.text.sel = 0;
  Object.assign(doc.out, { paper: '#ffffff', transparent: false, margin: 0, colorModel: 'rgb', width: 1600, mock: 'artboard', printedOn: 'auto' });
  loadImageURL(SAMPLES.coffee, 'coffee.jpg').then(() => { doc.sample = 'coffee'; buildSamples(); freshImage(); hist.length = 0; future.length = 0; lastDoc = docOf(); updateUndoButtons(); });
}
const boot = pluginsReady.then(() => ((restored && ['sungfluence', 'charcoal'].includes(restored.app) && restored.image)
  ? openProject(restored).then((ok) => { if (ok) toast('Restored your last session', { label: 'Start fresh', fn: startFresh }); else startFresh(); })
  : loadImageURL(SAMPLES.coffee, 'coffee.jpg').then(() => { doc.sample = 'coffee'; buildSamples(); freshImage(); lastDoc = docOf(); welcomeOnce(); })));
Promise.resolve(boot).then(() => {
  buildSamples(); statusIdle();
  const faces = ['400 20px Inter', '900 20px Inter', '200 20px Inter', '400 20px "JetBrains Mono"', '700 20px "Playfair Display"', '600 20px Oswald', '700 20px Oswald', '400 20px "Special Elite"'];
  Promise.race([Promise.all(faces.map((f) => document.fonts.load(f).catch(() => null)).concat(['400 20px "Noto Naskh Arabic"', '700 20px "Noto Naskh Arabic"', '400 20px "Noto Nastaliq Urdu"', '700 20px "Noto Nastaliq Urdu"'].map((f) => document.fonts.load(f, 'خودی کو').catch(() => null)))), new Promise((r) => setTimeout(r, 5000))]).then(() => { C.resetCaches(); scheduleAllText(0); thumbsFresh(); });
});
window.__sungfluence = { doc, ui, prefs, setZoom, zoomTo, displayZoom, toggleSplit, createArtboard, cropApply, setCropRatio, rotateImage, flipImage, newObject, addObject, quickAdd, stepRepeat, selectedObjs, lockText, moveLayerTo, compose, flatPNG, vectorSVG, objectsSVGGroup, get canvas() { return canvas; }, get imgSize() { return [iw, ih]; }, jobs, sceneFor, activeLayers, previewScale, get src() { return src; }, loadPluginText, usePluginStyle, runPluginCode, applyTextArt, suggestFor, flagshipCloud, flagshipWhyNot, pictureLook, FLAGSHIP_PAPER, firstText, paperClass, autoPaperClass, groundHex, setPrintedOn, paperNoteText, openPaperSettings, checkerCell, traceNow, traceSilhouette, silPickStart, silPickAt, silPickCancel, liqThawAll, liqFrozen, liqCurrent, liqOverlay, isoChains, setTool, setView, undo, redo, selectBackground, removeBackground, openLibrary, libApply, libState, LIB, LIB_DEFAULT, libGroupOf, renderLibrary, calcNumber, boardApply, bakeBoard, pictureBounds, fitBoardToPicture, fitPictureToBoard, get hasRemovalNow() { return hasRemoval; }, parseColorCode, suggestedPaper, exportSize, useSample, printGeom, searchByShape, buildGlyphShapes, countFor, fixBreaks, breaksWillStick, fitTo, SOCIAL, buildGlyphShapesSoon, shapeStep, photoTouched, resetPhoto, autoPhoto, autoToneNow, photoStats, get baseSrc() { return baseSrc; }, get photoCanvas() { return photoCanvas; }, photoLayerCanvas, safeStem, compareCanvas, openSettings, projectData, openProject, openTypeBox, typeState, typeResult, renderTypeBox, styleText, unstyleText, expandText, glyphSearch, textCounts, blankBoxes, TYPE_STYLES, EXPANSIONS, makeDivider, decorate, graphemes, MODES, revealing, applyMotion, setSplitAngle, buildSplitBar, photoChanged, rebuildBase, rebuildPhotoView, EXPORTS, EXPORTERS, jsPDFReady, cmykPDF, layersPictureGen, exportJobDone, mergeGrids, twinPreview, pdfBlends, docxFor, xlsxPicture, xlsxText, xlsxHidden, twinGrid, textOpt, flipVectorLayer, flipTextArt, thumbSource, openWall, wallState, wallStyles, layerInStyle, openExport, runExporter, exporterOpts, fileEstimate, recipeFromPNG, recipeFromSVG, codeFor, RECIPES, applyRecipe, newLayer, get out() { return out; }, get hasRemoval() { return hasRemoval; }, loadImageURL, freshImage, scheduleText, buildPanel, curLayer, setLayerStyle, openPlugins, guideHandles, guideLayer, artGeom, photoPalette, openHelp, runCommand, COMMANDS, snapAt, gridSize, linesChanged, toggleRulers, drawRulers, addGuide, clearGuides, guideOut, outToImg, unitPx, rulerStep, rulerMap, editGuide, pickGuide, evPos,
  convertTextToPaths, groupSelection, ungroupSelection, selectedPaths, selectedPathIds, setPathSel, pathsBounds, pathUnits, unitSVG, distortPaths, distortTargets, distortSession, distortApply, fillAll, setFill, wordsInShapes, warpLines, commitHistory, findPath, hitPath, runShortcut, withVector, turnFill, whenSrcReady, applySavedRecipe, get img2art() { return (x, y) => img2art(x, y, artGeom()); },
  toScreen: (x, y) => { const g = artGeom(), q = img2art(x, y, g), r = canvas.getBoundingClientRect(); return [r.left + q[0] * r.width / canvas.width, r.top + q[1] * r.height / canvas.height]; },
  get snapHint() { return ui.snapHint; }, get pen() { return pen; }, redrawFill, setQuality, get textCanvas() { return textCanvas; }, fillPreview: () => fillPicture(fillBase(), curLayer()),
  composeTo, runJob, runExport, modelPhotoGen, checkerPattern, fullGen, pdfFillScale, removedShown, sheetShown, recipeGround, setPrintOn, menuSpec, setTranspShow, transpShow, clearGround, transpTip };
// the layer stack, for the tests and plugins
Object.assign(window.__sungfluence, { commitHistory, doubleExposure, setTextReads, layerSrc, whenLayerSrc, shapeIdOf, fillIdOf, readsPicture, photoKindIds, textSource, fillBase, colorSrcOf, subjectScore, curText, curTextId, textIds, textRT, duplicateTextLayer, scheduleAllText, jobLog, exportTextIds, textArtSVG, crispIds, picVers, curStyle, curOut, textShown, addLayer, duplicateStackLayer, duplicatePhotoAsPicture, addPictureLayerFromFile, placeImageFile, isPictureLayer, pictureCanvas, buildPictureLayerPanel, moveObjectsToLayer, objsOn, deleteLayer, renameLayer, selectLayer, startLayerRename, layerOf, layerName, kindOf, hasLayer, isPrimary, vecPaths, activeVecId, addPath, docOf, buildStack, projectZip, openProjectZip, fullLayersGen, LAYER_CAP, hitObject, shownOnly, kindShown, inOnly, addLayerMask, maskFromSelection, fillLayerMask, invertLayerMask, setLayerMaskOn, deleteLayerMask, gradientLayerMask, maskOf, maskOn, lmCanvas, lmStore, layerMaskFor, snapshotLayerMask, fullSVG, selectBackground, combineSelection: (a, m) => combineSelection(a, m), get hist() { return hist; }, copyObjects, pasteObjects, assets, pruneAssets, toggleLayerVisible, doubleExposureAsk, holdsPicture, vecExportIds });
