/* ===================== Part 4d: commands, menus and the command palette ===================== */
/* Every action is a command: an id, a label, its keys, and one function. The menu bar (in the page on the web,
   the native one in the desktop app), the command palette (Ctrl K), keyboard shortcuts and tests all use this list.
   keys: 'mod' is Ctrl (Cmd on a Mac). The first entry is shown in menus; all of them work. */
const COMMANDS = new Map();
function command(id, label, run, o) {
  COMMANDS.set(id, Object.assign({ id, label, run, keys: [] }, o || {}));
  return { id };
}
function runCommand(id) {
  const c = COMMANDS.get(id);
  if (!c) return false;
  if (c.enabled && !c.enabled()) return false;
  closeMenus();
  c.run();
  syncMenus();
  return true;
}
const hasImg = () => !!origImg;
const hasSel = () => ui.selObjs.length > 0;
const ISSUES_URL = 'https://github.com/datakeen/Sungfluence/issues';
const openURL = (u) => { const a = el('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.click(); };

/* ---------- the commands ---------- */
// File
command('file.new', 'New artboard…', () => openNewArtboard(), { keys: ['shift+n'] });
command('file.square', 'New square artboard', () => newSquare());
command('file.open', 'Open image or project…', () => $('fileInput').click(), { keys: ['mod+o'], typing: true });
command('file.save', 'Save project', () => saveProject(), { keys: ['mod+s'], typing: true, enabled: hasImg });
command('file.export', 'Export…', () => openExport(), { keys: ['mod+e'], typing: true, enabled: hasImg });
command('file.settings', 'Settings…', () => openSettings());
// Edit
command('edit.undo', 'Undo', () => undo(), { keys: ['mod+z'], enabled: () => hist.length > 0 });
command('edit.redo', 'Redo', () => redo(), { keys: ['mod+shift+z', 'mod+y'], enabled: () => future.length > 0 });
command('edit.copy', 'Copy shapes', () => copyObjects(), { keys: ['mod+c'], enabled: hasSel });
command('edit.paste', 'Paste shapes', () => pasteObjects(), { hint: 'mod+v', enabled: () => !!(objClipboard && objClipboard.length) });
// with no shape selected it duplicates the text art layer, so it needs one of the two
command('edit.duplicate', 'Duplicate', () => duplicateSelection(), { keys: ['mod+j'], enabled: () => hasSel() || curText().applied });
command('edit.delete', 'Delete', () => deleteSelection(), { hint: 'delete', enabled: () => hasSel() || !!ui.selPath });
command('edit.selectAll', 'Select all shapes', () => selectAllObjects(), { keys: ['mod+a'], enabled: () => doc.objects.length > 0 });
command('edit.deselect', 'Deselect', () => deselectAll(), { keys: ['mod+d'] });
[['left', 'Left edges'], ['center', 'Centers across'], ['right', 'Right edges'], ['top', 'Top edges'], ['middle', 'Centers down'], ['bottom', 'Bottom edges']]
  .forEach(([h, t]) => command('edit.align.' + h, t, () => alignObjects(h), { enabled: hasSel }));
[['front', 'Bring to front'], ['forward', 'Bring forward'], ['backward', 'Send backward'], ['back', 'Send to back']]
  .forEach(([h, t]) => command('edit.arrange.' + h, t, () => arrangeObjects(h), { enabled: hasSel }));
// Object: text to lines, groups, distort, fills and text effects (03f-vector.js)
command('vector.toOutlines', 'Convert text to outlines', () => convertTextToPaths('outline'), { keys: ['mod+shift+o'], enabled: () => hasTextSel() });
command('vector.toCenterlines', 'Convert text to centerlines', () => convertTextToPaths('centerline'), { enabled: () => hasTextSel() });
command('vector.group', 'Group', () => groupSelection(), { keys: ['mod+g'], enabled: () => groupable() });
command('vector.ungroup', 'Ungroup', () => ungroupSelection(), { keys: ['mod+shift+g'], enabled: () => selGroupId() != null });
command('vector.fillAll', 'Fill every closed shape', () => fillAll(), { enabled: () => actVec().paths.some((p) => p.closed) });
command('vector.wordsInShapes', 'Fill the shapes with words', () => wordsInShapes(), { enabled: () => hasImg() && doc.lines.paths.some((p) => p.closed && !p.hidden) });
command('vector.alongLines', 'Write text along the lines', () => useLines(), { enabled: () => hasImg() && doc.lines.paths.length > 0 });
// Image
command('image.crop', 'Crop', () => setTool('crop'), { enabled: hasImg });
command('image.cropApply', 'Apply crop', () => cropApply(), { enabled: () => !!ui.cropDraft });
command('image.cropReset', 'Reset crop', () => cropReset(), { enabled: () => !!(doc.photo.crop || ui.cropDraft) });
command('image.rotateLeft', 'Rotate left', () => rotateImage(-1), { enabled: hasImg });
command('image.rotateRight', 'Rotate right', () => rotateImage(1), { enabled: hasImg });
command('image.flipH', 'Flip across', () => flipImage('x'), { enabled: hasImg });
command('image.flipV', 'Flip up and down', () => flipImage('y'), { enabled: hasImg });
command('lines.flipH', 'Flip all shapes across', () => flipVectorLayer('x'), { enabled: () => !!actVec().paths.length || objsOn(activeVecId()).length > 0 });
command('lines.flipV', 'Flip all shapes up and down', () => flipVectorLayer('y'), { enabled: () => !!actVec().paths.length || objsOn(activeVecId()).length > 0 });
command('type.flipH', 'Mirror the text art across', () => flipTextArt('x'), { checked: () => !!curText().flipX, enabled: hasImg });
command('type.flipV', 'Mirror the text art up and down', () => flipTextArt('y'), { checked: () => !!curText().flipY, enabled: hasImg });
MIRROR_WRITING.forEach(([v, t]) => command('type.mirror.' + v, 'Mirror the writing: ' + t, () => setMirrorWriting(v), { checked: () => (curLayer().mirror || 'none') === v, enabled: hasImg }));
command('image.canvas', 'Canvas size…', () => openCanvasSize(), { enabled: hasImg });
command('image.artboard', 'Artboard tool', () => setTool('artboard'), { enabled: hasImg });
command('image.fitBoard', 'Fit artboard to picture', () => fitBoardToPicture(), { enabled: hasImg });
command('image.fitPicture', 'Fit picture to artboard', () => fitPictureToBoard('fit'), { enabled: () => doc.objects.some((o) => o.type === 'image') });
command('image.fillPicture', 'Fill artboard with picture', () => fitPictureToBoard('fill'), { enabled: () => doc.objects.some((o) => o.type === 'image') });
command('image.removeBg', 'Remove background', () => removeBackground(), { enabled: hasImg });
command('image.removeSel', 'Remove the selected area', () => selRemove(), { enabled: () => hasSelection });
command('image.keepSel', 'Keep only the selected area', () => selKeepOnly(), { enabled: () => hasSelection });
command('image.invertSel', 'Invert the selection', () => selInvert(), { enabled: () => hasSelection });
command('image.silTrace', 'Trace the silhouette to a vector outline', () => traceSilhouette(), { enabled: () => !!origImg && doc.photo.silhouette > 0 });
command('image.silhouette', 'Make a silhouette from the photo', () => { commitHistory(); doc.photo.silhouette = doc.photo.silhouette > 0 ? 0 : 0.4; photoChanged('source'); buildPanel(); toast(doc.photo.silhouette ? 'Silhouette on. Change it under Shape in the Word cloud or Calligram settings.' : 'Silhouette off', { label: 'Undo', fn: undo }); }, { enabled: hasImg, checked: () => !!origImg && doc.photo.silhouette > 0 });
command('image.autoTone', 'Auto tone', () => autoToneNow(), { enabled: hasImg });
command('image.resetEffects', 'Reset every effect on the photo', () => resetPhoto(), { enabled: () => hasImg() && photoTouched() });
command('image.restoreAll', 'Bring everything back', () => clearRemoval(), { enabled: () => hasRemoval });
command('image.trace', 'Trace lines from the photo', () => { ui.tab = 'lines'; buildTabs(); buildPanel(); traceNow(); }, { enabled: hasImg });
// Layer
// the main layer of each kind keeps its command id: layer.show.text, layer.show.lines, layer.show.photo
['text', 'lines', 'photo'].forEach((id) => command('layer.show.' + id, LAYER_KINDS[id].name, () => toggleLayerVisible(id), { checked: () => !!layerOf(id).visible }));
command('layer.lock', 'Keep text art while I edit the photo', () => lockText(!doc.text.locked), { checked: () => !!doc.text.locked, enabled: () => doc.text.applied && (doc.text.locked || !readsPicture(doc.text)) });
// a style inside the text art layer the panel works on (these ids are older than the layer stack)
command('layer.addText', 'Add a style to the text art', () => { if (!curText().applied) applyTextArt(); ui.tab = 'text'; buildTabs(); addTextLayer(); });
command('layer.dupText', 'Duplicate the text art style', () => duplicateLayer(curText().sel), { enabled: () => curText().applied });
// off the layer tabs (Output, for one) the text art layer is the current one, as before
const curStackId = () => { if (!isLayerTab(ui.tab)) return 'text'; syncLayerToTab(); return hasLayer(ui.layer) ? ui.layer : 'text'; };
const stackRoom = () => hasImg() && doc.order.length < LAYER_CAP;
command('layer.add.text', 'New text art layer', () => addLayer('text'), { enabled: () => stackRoom() && !!src });
command('layer.add.vector', 'New vector layer', () => addLayer('lines'), { enabled: stackRoom });
command('type.doubleExposure', 'Double exposure', () => doubleExposureAsk(), { enabled: () => !!src });
command('layer.add.picture', 'New picture layer…', () => addPictureLayer(), { enabled: stackRoom });
// on the main photo, Duplicate makes a Picture layer of the photo as it looks now
command('layer.duplicate', 'Duplicate the layer', () => duplicateStackLayer(curStackId()), { enabled: () => stackRoom() && (kindOf(curStackId()) !== 'text' || !!layerOf(curStackId()).applied) });
command('layer.rename', 'Rename the layer', () => { const id = curStackId(); if (isLayerTab(ui.tab)) startLayerRename(id); else { selectLayer(id); startLayerRename(id); } }, { hint: 'f2', enabled: hasImg });
command('layer.delete', 'Delete the layer', () => deleteLayer(curStackId()), { enabled: () => !isPrimary(curStackId()), title: () => (isPrimary(curStackId()) ? primaryDeleteNote(curStackId()) : '') });
command('layer.up', 'Move the current layer up', () => moveLayerTo(curStackId(), doc.order.indexOf(curStackId()) - 1), { hint: 'alt+arrowup', enabled: () => doc.order.indexOf(curStackId()) > 0 });
command('layer.down', 'Move the current layer down', () => moveLayerTo(curStackId(), doc.order.indexOf(curStackId()) + 1), { hint: 'alt+arrowdown', enabled: () => doc.order.indexOf(curStackId()) < doc.order.length - 1 });
// masks: paint where a layer shows (02-core.js). Each works on the active layer.
const curMask = () => maskOf(curStackId());
command('layer.mask.add', 'Add mask', () => addLayerMask(curStackId()), { enabled: () => hasImg() && !curMask() });
command('layer.mask.fromSel', 'Mask from selection', () => { const id = curStackId(); if (curMask()) maskFromSelection(id); else addLayerMask(id, 'selection'); }, { enabled: () => hasImg() && hasSelection });
command('layer.mask.showAll', 'Show all of the layer', () => fillLayerMask(curStackId(), true), { enabled: () => !!curMask() });
command('layer.mask.hideAll', 'Hide all of the layer', () => fillLayerMask(curStackId(), false), { enabled: () => !!curMask() });
command('layer.mask.paint', 'Paint the mask', () => setTool('lmask'), { enabled: () => !!curMask() });
command('layer.mask.gradient', 'Fill the mask with a gradient', () => { gradientLayerMask(curStackId(), 'radial'); ui.lmask.mode = 'gradient'; ui.lmask.grad = 'radial'; setTool('lmask'); }, { enabled: () => !!curMask() });
command('layer.mask.invert', 'Invert the mask', () => invertLayerMask(curStackId()), { enabled: () => !!curMask(), checked: () => !!(curMask() && curMask().inverted) });
command('layer.mask.on', 'Use the mask', () => setLayerMaskOn(curStackId(), !curMask().on), { enabled: () => !!curMask(), checked: () => !!(curMask() && curMask().on) });
command('layer.mask.delete', 'Delete the mask', () => deleteLayerMask(curStackId()), { enabled: () => !!curMask() });
command('tool.lmask', 'Tool: Layer mask', () => setTool('lmask'), { keys: ['shift+b'], checked: () => ui.tool === 'lmask', enabled: () => !!curMask() });
// Text art
command('type.apply', 'Apply text art', () => applyTextArt(), { enabled: () => hasImg() && !curText().applied });
command('type.toolbox', 'Type toolbox…', () => openTypeBox(null), { keys: ['mod+shift+t'], typing: true });
TYPE_TABS.forEach(([k, name]) => command('type.toolbox.' + k, 'Type toolbox: ' + name, () => openTypeBox(null, k)));
command('type.shuffle', 'Shuffle: lay the text out again', () => { if (!curText().applied) applyTextArt(); else shuffleLayer(); }, { keys: ['r'], enabled: hasImg });
command('type.wall', 'Every style…', () => { if (!curText().applied) applyTextArt(); ui.tab = 'text'; buildTabs(); buildPanel(); openWall(); }, { keys: ['shift+e'], enabled: hasImg });
command('type.variations', 'Variations…', () => { if (!curText().applied) applyTextArt(); ui.tab = 'text'; buildTabs(); buildPanel(); showVariations(); }, { enabled: hasImg });
// Paper: what the art is printed on, so the letter colors fit it
command('paper.settings', 'Paper and background…', () => openPaperSettings(), { enabled: hasImg });
command('paper.transparent', 'Transparent background', () => setTransparent(!doc.out.transparent), { checked: () => !!doc.out.transparent, enabled: hasImg });
PRINTED_ON.forEach(([v, t]) => command('paper.printedOn.' + v, 'Printed on: ' + t, () => setPrintedOn(v), { checked: () => (doc.out.printedOn || 'auto') === v, enabled: hasImg }));
// View
[['photo', 'Photo view', '1'], ['mix', 'Mix view', '2'], ['text', 'Text view', '3']].forEach(([v, t, k]) => command('view.' + v, t, () => showView(v), { keys: [k], checked: () => ui.view === v, enabled: hasImg }));
command('view.compare', 'Compare with a divider', () => toggleSplit(), { keys: ['/'], checked: () => !!ui.compare.on, enabled: hasImg });
command('view.zoomIn', 'Zoom in', () => stepZoom(1), { keys: ['mod+=', 'mod+shift++', 'mod++'], typing: true });
command('view.zoomOut', 'Zoom out', () => stepZoom(-1), { keys: ['mod+-'], typing: true });
command('view.fit', 'Fit to window', () => zoomTo('fit'), { keys: ['mod+0'], typing: true });
command('view.actual', 'Actual size', () => zoomTo(1), { keys: ['mod+1'], typing: true });
command('view.zoomSel', 'Zoom to selection', () => zoomToSelection(), { keys: ['mod+2'], typing: true });
QUALITY.forEach(([v, t]) => command('view.quality.' + v, t + ' preview', () => setQuality(v), { checked: () => ui.quality === v }));
TRANSP_SHOW.forEach(([v, t]) => command('view.transp.' + v, 'Show transparency as ' + t.toLowerCase(), () => setTranspShow(v), { checked: () => transpShow() === v }));
command('view.grid', 'Show grid', () => { prefs.grid.show = !prefs.grid.show; savePrefs(); drawOverlay(); }, { keys: ["mod+'"], checked: () => !!prefs.grid.show });
// rulers and guides (03g-rulers.js)
command('view.rulers', 'Show rulers', () => toggleRulers(), { keys: ['mod+r'], checked: () => !!prefs.rulers });
RULER_UNITS.forEach(([u, t]) => command('view.rulerUnit.' + u, 'Ruler units: ' + t, () => setRulerUnit(u), { checked: () => prefs.rulerUnit === u }));
command('view.newGuide', 'New guide…', () => newGuide(), { enabled: () => hasImg() && !isMock() });
command('view.guides', 'Show guides', () => toggleGuides(), { checked: () => !!prefs.guides.show });
command('view.lockGuides', 'Lock guides', () => lockGuides(), { checked: () => !!prefs.guides.lock, enabled: () => !!prefs.guides.show });
command('view.clearGuides', 'Clear guides', () => clearGuides(), { enabled: () => doc.guides.length > 0 });
command('snap.on', 'Snapping', () => setSnap('on'), { keys: ['mod+;'], checked: () => !!prefs.snap.on });
SNAP_KINDS.forEach(([k, t]) => command('snap.' + k, t, () => setSnap(k), { checked: () => !!prefs.snap[k], enabled: () => !!prefs.snap.on }));
command('snap.gridSize', 'Grid size…', () => openSettings());
// Tools (palette and keys; the rail on the left shows them too)
[['hand', 'h'], ['zoom', 'z'], ['crop', 'c'], ['artboard', 'shift+c'], ['wand', 'w'], ['lasso', 'l'], ['brush', 'b'], ['liquify', 'y'], ['select', 'v'], ['shape', 'u'], ['text', 't'], ['pen', 'p'], ['pencil', 'n'], ['direct', 'a'], ['distort', 'shift+d']]
  .forEach(([id, k]) => { const t = TOOLS.find((x) => x.id === id); command('tool.' + id, 'Tool: ' + (t ? t.name.split(/[:.]/)[0] : id), () => setTool(id), { keys: [k], checked: () => ui.tool === id }); });
// Plugins
command('plugins.manage', 'Plugins…', () => openPlugins());
command('plugins.load', 'Load plugin…', () => pluginInput.click());
command('plugins.template', 'Get the plugin template', () => saveFile('sungfluence-plugin-template.js', PLUGIN_FILES['sungfluence-plugin-template.js']));
// Help
command('help.help', 'SungFluence Help', () => openHelp(), { keys: ['f1'], typing: true });
command('help.tutorial', 'Getting started', () => openHelp('getting-started'));
command('help.shortcuts', 'Keyboard shortcuts', () => openHelp('shortcuts'));
command('help.palette', 'Find a command…', () => openPalette(), { keys: ['mod+k'], typing: true });
command('help.feedback', 'Send feedback or report a bug', () => openURL(ISSUES_URL));
command('help.source', 'Project page and source code', () => openURL('https://github.com/datakeen/Sungfluence'));
command('help.credits', 'Open-source credits', () => openCredits());
command('help.about', 'About SungFluence', () => openAbout());

/* styles, recipes, samples and export formats are commands too, made from their own lists */
function dynamicCommands() {
  // made fresh each time, so removed plugins and renamed recipes disappear
  for (const id of Array.from(COMMANDS.keys())) if (/^(style|recipe|sample|export)\./.test(id)) COMMANDS.delete(id);
  Object.entries(MODES).forEach(([k, m]) => command('style.' + k, (m.plugin ? 'Extra effect: ' : 'Style: ') + m.name, () => usePluginStyle(k), { checked: () => curText().applied && curLayer().mode === k, enabled: hasImg }));
  RECIPES.forEach((r, i) => command('recipe.' + i, 'Recipe: ' + r.name, () => applyRecipe(r), { enabled: hasImg }));
  Object.keys(SAMPLES).forEach((k) => command('sample.' + k, 'Sample: ' + k, () => useSample(k)));
  EXPORTS.forEach((x) => { if (x.title) command('export.' + x.id, 'Export: ' + x.title, () => { if (!origImg) return; if (x.noWindow) x.run(); else openExport(x.id); }, { enabled: () => exporterReady(x) }); });
}

/* ---------- menus ---------- */
const item = (id) => ({ id });
const SEP = { sep: true };
function menuSpec() {
  dynamicCommands();
  const styles = Object.entries(MODES).filter(([, m]) => !m.plugin).map(([k]) => item('style.' + k));
  const extras = Object.entries(MODES).filter(([, m]) => m.plugin).map(([k]) => item('style.' + k));
  const exportsList = [];
  EXPORTS.forEach((x, i) => {
    if (x.head) { if (exportsList.length) exportsList.push(SEP); exportsList.push({ head: x.head }); }
    else if (x.sep) exportsList.push(SEP);
    else exportsList.push(Object.assign(item('export.' + x.id), { label: x.title }));
  });
  return [
    { label: 'File', items: [item('file.new'), item('file.square'), item('file.open'),
      { label: 'Samples', items: Object.keys(SAMPLES).map((k) => Object.assign(item('sample.' + k), { label: k[0].toUpperCase() + k.slice(1) })) },
      SEP, item('file.save'), item('file.export'), SEP, item('file.settings')] },
    { label: 'Edit', items: [item('edit.undo'), item('edit.redo'), SEP, { clipboard: true }, item('edit.copy'), item('edit.paste'), item('edit.duplicate'), item('edit.delete'), SEP,
      item('edit.selectAll'), item('edit.deselect'), SEP,
      { label: 'Line up', items: ['left', 'center', 'right', SEP, 'top', 'middle', 'bottom'].map((h) => (h === SEP ? SEP : item('edit.align.' + h))) },
      { label: 'Arrange', items: ['front', 'forward', 'backward', 'back'].map((h) => item('edit.arrange.' + h)) }] },
    { label: 'Object', items: [item('vector.toOutlines'), item('vector.toCenterlines'), SEP, item('vector.group'), item('vector.ungroup'), SEP,
      Object.assign(item('tool.distort'), { label: 'Distort…' }), item('vector.fillAll'), SEP, item('vector.wordsInShapes'), item('vector.alongLines')] },
    { label: 'Image', items: [item('image.crop'), item('image.cropApply'), item('image.cropReset'), SEP, item('image.rotateLeft'), item('image.rotateRight'), item('image.flipH'), item('image.flipV'), item('image.canvas'), item('image.artboard'), item('image.fitBoard'), item('image.fitPicture'), item('image.fillPicture'), SEP,
      item('image.removeBg'), item('image.removeSel'), item('image.keepSel'), item('image.invertSel'), item('image.restoreAll'), SEP, item('image.trace'), item('image.silhouette'), item('image.silTrace'), item('image.autoTone'), item('image.resetEffects')] },
    { label: 'Layer', items: [{ label: 'New layer', items: [Object.assign(item('layer.add.text'), { label: 'Text art layer' }), Object.assign(item('layer.add.picture'), { label: 'Picture layer…' }), Object.assign(item('layer.add.vector'), { label: 'Vector layer' })] }, item('layer.duplicate'), item('layer.rename'), item('layer.delete'), SEP,
      { head: 'Show' }, item('layer.show.text'), item('layer.show.lines'), item('layer.show.photo'), SEP, item('layer.up'), item('layer.down'), SEP,
      { label: 'Mask', items: [item('layer.mask.add'), item('layer.mask.fromSel'), SEP, item('layer.mask.paint'), item('layer.mask.gradient'), item('layer.mask.showAll'), item('layer.mask.hideAll'), item('layer.mask.invert'), item('layer.mask.on'), item('layer.mask.delete')] }, SEP,
      item('layer.lock'), item('layer.addText'), item('layer.dupText'), SEP, item('lines.flipH'), item('lines.flipV'), item('type.flipH'), item('type.flipV')] },
    { label: 'Text art', items: [item('type.apply'), item('type.shuffle'), item('type.variations'), item('type.wall'), item('type.doubleExposure'), SEP, item('type.flipH'), item('type.flipV'), { label: 'Mirror the writing', items: MIRROR_WRITING.map(([v]) => item('type.mirror.' + v)) }, SEP, item('paper.settings'), item('paper.transparent'), { label: 'Printed on', items: PRINTED_ON.map(([v]) => item('paper.printedOn.' + v)) }, SEP,
      // one entry: the whole window first, with its shortcut, then each tab
      { label: 'Type toolbox', items: [Object.assign(item('type.toolbox'), { label: 'Open Type toolbox…' }), SEP].concat(TYPE_TABS.map(([k, name]) => Object.assign(item('type.toolbox.' + k), { label: name }))) }, SEP, { label: 'Style', items: styles }, { label: 'Recipes', items: RECIPES.map((r, i) => Object.assign(item('recipe.' + i), { label: r.name })) }] },
    { label: 'Effects', items: [{ label: 'Extra effects', items: extras.length ? extras : [{ head: 'None yet' }] }, SEP, item('plugins.manage'), item('plugins.load'), item('plugins.template')] },
    { label: 'Export', items: exportsList },
    { label: 'View', items: [item('view.photo'), item('view.mix'), item('view.text'), item('view.compare'), SEP, item('view.zoomIn'), item('view.zoomOut'), item('view.fit'), item('view.actual'), item('view.zoomSel'), SEP,
      { label: 'Preview', items: QUALITY.map(([v]) => item('view.quality.' + v)) },
      { label: 'Show transparency as', items: TRANSP_SHOW.map(([v, t]) => Object.assign(item('view.transp.' + v), { label: t })) }, SEP,
      item('view.rulers'), { label: 'Ruler units', items: RULER_UNITS.map(([u, t]) => Object.assign(item('view.rulerUnit.' + u), { label: t })) }, item('view.newGuide'), item('view.guides'), item('view.lockGuides'), item('view.clearGuides'), SEP, item('view.grid'),
      { label: 'Snapping', items: snapMenuItems().concat([SEP, item('snap.gridSize')]) }] },
    { label: 'Help', items: [item('help.help'), item('help.tutorial'), item('help.shortcuts'), item('help.palette'), SEP, item('help.feedback'), item('help.source'), item('help.updates'), SEP, item('help.credits'), item('help.about')] }
  ];
}
/* fill in labels, keys and states, so the page and the desktop app can draw the same menus */
function resolveMenu(items) {
  return items.map((it) => {
    if (it.sep || it.head || it.clipboard) return it;
    if (it.items) return { label: it.label, items: resolveMenu(it.items) };
    const c = COMMANDS.get(it.id);
    if (!c) return null;
    return { id: c.id, label: it.label || c.label.replace(/^(Style|Extra effect|Recipe|Sample|Export|Tool): /, ''), keys: c.keys[0] || c.hint || '',
      enabled: c.enabled ? !!c.enabled() : true, checked: c.checked ? !!c.checked() : undefined, title: c.title ? c.title() : undefined, note: it.note, icon: it.icon };
  }).filter(Boolean);
}
function keyLabel(k) {
  if (!k) return '';
  const parts = k.split(/\+(?!$)/);
  const key = parts.pop(), mods = parts;
  const name = key.length === 1 ? key.toUpperCase() : ({ delete: 'Delete', f1: 'F1', f2: 'F2', arrowup: '↑', arrowdown: '↓' })[key] || key;
  if (isMac) return mods.map((m) => ({ mod: '⌘', shift: '⇧', alt: '⌥' })[m]).join('') + name;
  return mods.map((m) => ({ mod: 'Ctrl', shift: 'Shift', alt: 'Alt' })[m]).sort((a, b) => (a === 'Ctrl' ? -1 : b === 'Ctrl' ? 1 : 0)).concat(name).join('+');
}

/* ---------- keyboard ---------- */
function eventKeys(e) {
  const mods = [];
  if (e.metaKey || e.ctrlKey) mods.push('mod');
  if (e.shiftKey) mods.push('shift');
  if (e.altKey) mods.push('alt');
  return mods.concat(e.key.length === 1 ? e.key.toLowerCase() : e.key.toLowerCase()).join('+');
}
let keyIndex = null;
/* returns true when a command took the key */
function runShortcut(e, typing) {
  if (!keyIndex) { keyIndex = new Map(); COMMANDS.forEach((c) => c.keys.forEach((k) => keyIndex.set(k, c))); }
  const c = keyIndex.get(eventKeys(e));
  if (!c || (typing && !c.typing)) return false;
  if (c.enabled && !c.enabled()) return false;
  e.preventDefault();
  runCommand(c.id);
  return true;
}

/* ---------- the menu bar in the page (web version) and dropdown menus ---------- */
let openDrop = [];
function closeMenus() { openDrop.forEach((d) => d.remove()); openDrop = []; document.querySelectorAll('#menubar > button').forEach((b) => b.setAttribute('aria-expanded', 'false')); }
function dropMenu(items, x, y, level) {
  level = level || 0;
  while (openDrop.length > level) openDrop.pop().remove();
  const m = el('div', 'dropmenu'); m.setAttribute('role', 'menu');
  items.forEach((it) => {
    if (it.sep) { if (m.lastChild && m.lastChild.tagName !== 'HR') m.appendChild(el('hr')); return; }
    if (it.clipboard) return;
    if (it.head) { m.appendChild(el('div', 'menu-h', it.head)); return; }
    const b = el('button', 'mi'); b.type = 'button'; b.setAttribute('role', it.checked === undefined ? 'menuitem' : 'menuitemcheckbox');
    if (it.checked !== undefined) b.setAttribute('aria-checked', String(it.checked));
    const lb = el('span', 'lb', it.label);
    // a one-line hint under the label, in the page's own menus (the Add layer button)
    if (it.note) lb.appendChild(el('small', 'mi-note', it.note));
    const ck = el('span', 'ck' + (it.icon ? ' mi-ic' : ''), it.checked ? '✓' : '');
    // a kind icon in the check column (the Add layer menu), matching the rows of the stack
    if (it.icon) ck.innerHTML = it.icon;
    b.append(ck, lb);
    if (it.items) {
      b.appendChild(el('span', 'kb', '›')); b.setAttribute('aria-haspopup', 'true');
      const openSub = () => { const r = b.getBoundingClientRect(); dropMenu(it.items, r.right - 4, r.top - 5, level + 1); };
      b.onmouseenter = openSub; b.onclick = openSub;
    } else {
      if (it.keys) b.appendChild(el('span', 'kb', keyLabel(it.keys)));
      b.disabled = it.enabled === false;
      if (it.title) b.title = it.title;
      b.onmouseenter = () => { while (openDrop.length > level + 1) openDrop.pop().remove(); };
      b.onclick = () => runCommand(it.id);
    }
    m.appendChild(b);
  });
  document.body.appendChild(m);
  openDrop.push(m);
  // keep it on the screen
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px';
  m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
  m.addEventListener('keydown', (e) => {
    // keys here move through the menu; they must not also nudge shapes or switch tools
    e.stopPropagation();
    const bs = Array.from(m.querySelectorAll('button:not(:disabled)'));
    const i = bs.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); (bs[i + 1] || bs[0]).focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); (bs[i - 1] || bs[bs.length - 1]).focus(); }
    else if (e.key === 'ArrowRight' && document.activeElement && document.activeElement.getAttribute('aria-haspopup')) { e.preventDefault(); document.activeElement.click(); const sub = openDrop[level + 1]; if (sub) { const f = sub.querySelector('button:not(:disabled)'); if (f) f.focus(); } }
    else if (e.key === 'ArrowLeft' && level > 0) { e.preventDefault(); openDrop.pop().remove(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenus(); }
  });
  return m;
}
function buildMenubar() {
  const bar = $('menubar');
  if (window.sungfluenceDesktop) { bar.hidden = true; return; }
  bar.hidden = false; $('app').classList.add('has-menubar');
  bar.replaceChildren();
  menuSpec().forEach((menu) => {
    const b = el('button', null, menu.label); b.type = 'button'; b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false');
    const open = () => {
      closeMenus(); b.setAttribute('aria-expanded', 'true');
      const r = b.getBoundingClientRect();
      const m = dropMenu(resolveMenu(menuSpec().find((x) => x.label === menu.label).items), r.left, r.bottom + 2, 0);
      const f = m.querySelector('button:not(:disabled)'); if (f) f.focus({ preventScroll: true });
    };
    b.onclick = (e) => { e.stopPropagation(); if (b.getAttribute('aria-expanded') === 'true') closeMenus(); else open(); };
    // once a menu is open, moving across the bar opens the next one
    b.onmouseenter = () => { if (openDrop.length && b.getAttribute('aria-expanded') !== 'true') open(); };
    bar.appendChild(b);
  });
}
document.addEventListener('mousedown', (e) => { if (openDrop.length && !e.target.closest('.dropmenu, #menubar')) closeMenus(); });
window.addEventListener('blur', () => closeMenus());

/* ---------- the desktop app's native menu ---------- */
let menuTimer = null, lastMenu = '';
function syncMenus() {
  if (!window.sungfluenceDesktop) return;
  clearTimeout(menuTimer);
  menuTimer = setTimeout(() => {
    const spec = menuSpec().map((m) => ({ label: m.label, items: resolveMenu(m.items) }));
    const s = JSON.stringify(spec);
    if (s === lastMenu) return;
    lastMenu = s;
    window.sungfluenceDesktop.setMenu(spec);
  }, 120);
}
/* the desktop menu calls this; old names from earlier versions still work */
window.__sungfluenceMenu = (cmd) => {
  const old = { 'load-plugin': 'plugins.load', plugins: 'plugins.manage', 'plugin-template': 'plugins.template', new: 'file.new', open: 'file.open', export: 'file.export',
    settings: 'file.settings', undo: 'edit.undo', redo: 'edit.redo', about: 'help.about', help: 'help.help', tutorial: 'help.tutorial' };
  runCommand(old[cmd] || cmd);
};

/* ---------- command palette ---------- */
function paletteEntries() {
  dynamicCommands();
  const where = new Map();
  const walk = (items, path) => items.forEach((it) => { if (it.items) walk(it.items, path.concat(it.label)); else if (it.id) where.set(it.id, path.join(' › ')); });
  menuSpec().forEach((m) => walk(m.items, [m.label]));
  return Array.from(COMMANDS.values()).map((c) => ({ c, where: where.get(c.id) || (c.id.startsWith('tool.') ? 'Tools' : '') }));
}
function openPalette() {
  closeMenus();
  if ($('palette')) { $('palette').querySelector('input').focus(); return; }
  const sc = el('div', 'palette-scrim'); sc.id = 'palette';
  const box = el('div', 'palette'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Find a command');
  const inp = el('input'); inp.type = 'text'; inp.placeholder = 'Type a command, a style, a recipe or a tool'; inp.setAttribute('aria-label', 'Find a command');
  const list = el('div', 'palette-list'); list.setAttribute('role', 'listbox');
  box.append(inp, list); sc.appendChild(box); document.body.appendChild(sc);
  const all = paletteEntries();
  let shown = [], active = 0;
  const close = () => sc.remove();
  const render = () => {
    const words = inp.value.toLowerCase().split(/\s+/).filter(Boolean);
    shown = all.filter(({ c, where }) => { const hay = (c.label + ' ' + where).toLowerCase(); return words.every((w) => hay.includes(w)); })
      .map((x) => Object.assign(x, { score: (x.c.label.toLowerCase().startsWith(words[0] || '') ? 0 : 1) + (x.c.enabled && !x.c.enabled() ? 2 : 0) }))
      .sort((a, b) => a.score - b.score).slice(0, 60);
    active = Math.min(active, Math.max(0, shown.length - 1));
    list.replaceChildren();
    shown.forEach(({ c, where }, i) => {
      const b = el('button', 'pi-row'); b.type = 'button'; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(i === active));
      const off = c.enabled && !c.enabled();
      if (off) b.classList.add('off');
      b.append(el('span', 'lb', (c.checked && c.checked() ? '✓ ' : '') + c.label), el('span', 'wh', where), el('span', 'kb', keyLabel(c.keys[0] || c.hint || '')));
      b.onmousemove = () => { if (active !== i) { active = i; mark(); } };
      b.onclick = () => go(i);
      list.appendChild(b);
    });
    if (!shown.length) list.appendChild(el('div', 'note', 'Nothing found.'));
  };
  const mark = () => list.querySelectorAll('.pi-row').forEach((b, i) => { b.setAttribute('aria-selected', String(i === active)); if (i === active) b.scrollIntoView({ block: 'nearest' }); });
  const go = (i) => { const x = shown[i]; if (!x) return; if (x.c.enabled && !x.c.enabled()) { toast('Not available right now.'); return; } close();
    // a window left open behind the palette would hide what the command does
    if (!$('dlgScrim').hidden) closeDialog();
    runCommand(x.c.id); };
  inp.oninput = () => { active = 0; render(); };
  inp.onkeydown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(shown.length - 1, active + 1); mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); mark(); }
    else if (e.key === 'Enter') { e.preventDefault(); go(active); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  };
  sc.addEventListener('mousedown', (e) => { if (e.target === sc) close(); });
  render(); inp.focus();
}
