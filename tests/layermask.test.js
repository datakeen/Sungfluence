// Layer masks: paint where a layer shows. A red box on a vector layer gets a mask: painting hides it there, Invert
// swaps what shows, a gradient fades it, undo and redo bring strokes back, the mask is saved and opened again, it
// follows the photo when it is flipped, a mask on the photo never changes the text art, the layered SVG has a mask
// element, the vector PDF has a soft mask on the layer's group, and brush strokes stay quick on a 1200 px mask.
// Undo keeps every saved mask it names, the text art exports follow a text art mask, and a new picture has no masks.
// SPDX-License-Identifier: AGPL-3.0-or-later
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { launch } = require('./browser');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const wait = async (p, ms = 90000) => { const t0 = Date.now(); await p.waitForTimeout(300); while (Date.now() - t0 < ms) { const busy = await p.evaluate(() => Object.keys(window.__sungfluence.jobs).length); if (!busy) break; await p.waitForTimeout(150); } await p.waitForTimeout(300); };
let fails = 0;
const check = (ok, msg, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg + (extra !== undefined ? ' (' + extra + ')' : '')); if (!ok) fails++; };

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
    const d = await dl; const f = path.join(OUT, 'layermask-' + d.suggestedFilename()); await d.saveAs(f); return f;
  };
  const textPrint = () => A(async () => {
    const S = window.__sungfluence, c = S.textCanvas;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const h = await crypto.subtle.digest('SHA-1', d);
    return S.out.layers.map((l) => l.items.length).join(',') + ':' + [...new Uint8Array(h)].map((v) => v.toString(16).padStart(2, '0')).join('');
  });
  // the composed pixel at a point given as a share of the image (u, v from 0 to 1)
  const px = (u, v) => A(([u, v]) => { const S = window.__sungfluence; S.compose(); const c = S.canvas, g = S.artGeom(); return Array.from(c.getContext('2d').getImageData(Math.round(g.m + u * g.W), Math.round(g.m + v * g.H), 1, 1).data); }, [u, v]);
  const red = (q) => q[0] > 230 && q[1] < 30 && q[2] < 30;
  // where the box is partly shown: more red than the photo there, less than the box
  const text0 = await textPrint();

  // a vector layer on top with a red box over the whole image
  const id = await A(() => {
    const S = window.__sungfluence; S.setView('photo');
    const id = S.addLayer('lines'); S.moveLayerTo(id, 0);
    const [w, h] = S.imgSize, n = (x, y) => ({ x, y, ix: 0, iy: 0, ox: 0, oy: 0 });
    S.addPath({ nodes: [n(0, 0), n(w, 0), n(w, h), n(0, h)], closed: true, fill: '#ff0000', fillOnly: true });
    return id;
  });
  await wait(p);
  check(red(await px(0.3, 0.5)) && red(await px(0.8, 0.5)), 'the red box covers the photo');
  // no mask controls before a mask is asked for
  let ui0 = await A((id) => { const S = window.__sungfluence; S.buildPanel(); return { badge: !!document.querySelector('#stack .mask-badge'), sec: !!document.getElementById('sec-mask-' + id), tool: !!document.querySelector('#rail [aria-label^="Layer mask"]'), add: [...document.querySelectorAll('#sec-blend-' + id + ' button')].some((b) => b.textContent === 'Add mask') }; }, id);
  check(!ui0.badge && !ui0.sec && !ui0.tool, 'with no mask there is no badge, no Mask section and no mask tool');
  check(ui0.add, 'the Layer blending fold offers Add mask');
  await A((id) => { const S = window.__sungfluence, r = document.querySelector('#stack .stack-row[data-id="' + id + '"] .more'); r.click(); }, id);
  check(await A(() => [...document.querySelectorAll('.dropmenu .mi')].some((b) => /Add mask/.test(b.textContent))), 'the layer row menu offers Add mask');
  await p.keyboard.press('Escape');

  check(await A((id) => window.__sungfluence.addLayerMask(id), id), 'a mask is added');
  await wait(p, 3000);
  ui0 = await A((id) => ({ m: window.__sungfluence.maskOf(id), badge: !!document.querySelector('#stack .stack-row[data-id="' + id + '"] .mask-badge'), tip: (document.querySelector('#stack .mask-badge') || {}).title, sec: !!document.getElementById('sec-mask-' + id), tool: !!document.querySelector('#rail [aria-label^="Layer mask"]') }), id);
  check(ui0.m && ui0.m.on && !ui0.m.inverted, 'the layer record has a mask that is on');
  check(ui0.badge && /mask/i.test(ui0.tip || ''), 'its row shows a mask badge with a tooltip', ui0.tip);
  check(ui0.sec && ui0.tool, 'the Mask section and the mask tool show now');
  check(red(await px(0.3, 0.5)), 'a new mask shows the whole layer');

  // paint across the left part with the Hide brush, by mouse
  await A(() => { const S = window.__sungfluence; S.setZoom('fit'); S.setTool('lmask'); Object.assign(S.ui.lmask, { mode: 'hide', size: 120, soft: 0 }); });
  const box = await A(() => { const r = window.__sungfluence.canvas.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const at = (u, v) => [box.x + u * box.w, box.y + v * box.h];
  await p.mouse.move(...at(0.2, 0.5)); await p.mouse.down();
  for (let i = 1; i <= 10; i++) await p.mouse.move(...at(0.2 + i * 0.02, 0.5));
  await p.mouse.up(); await p.waitForTimeout(100);
  await A(() => window.__sungfluence.compose());
  const hid = await px(0.3, 0.5);
  check(!red(hid), 'inside the stroke the box is hidden and the photo shows', hid.slice(0, 3));
  check(red(await px(0.8, 0.5)), 'outside the stroke the box still shows');
  await p.waitForTimeout(700);
  // undo and redo of the stroke
  await A(() => window.__sungfluence.undo()); await wait(p, 4000);
  check(red(await px(0.3, 0.5)), 'undo brings the box back where the stroke was');
  await A(() => window.__sungfluence.redo()); await wait(p, 4000);
  check(!red(await px(0.3, 0.5)), 'redo hides it again');
  // a second stroke, then undo only takes that one away
  await p.mouse.move(...at(0.6, 0.25)); await p.mouse.down(); await p.mouse.move(...at(0.65, 0.25)); await p.mouse.up();
  await p.waitForTimeout(700);
  check(!red(await px(0.62, 0.25)), 'a second stroke hides the box there');
  await A(() => window.__sungfluence.undo()); await wait(p, 4000);
  check(red(await px(0.62, 0.25)) && !red(await px(0.3, 0.5)), 'undo takes back the second stroke only');

  // invert
  await A((id) => window.__sungfluence.invertLayerMask(id), id);
  check(red(await px(0.3, 0.5)) && !red(await px(0.8, 0.5)), 'Invert shows the box only where it was hidden');
  await A((id) => window.__sungfluence.invertLayerMask(id), id);
  check(!red(await px(0.3, 0.5)) && red(await px(0.8, 0.5)), 'Invert again goes back');
  // turn off
  await A((id) => window.__sungfluence.setLayerMaskOn(id, false), id);
  check(red(await px(0.3, 0.5)), 'a mask that is turned off shows the whole layer');
  await A((id) => window.__sungfluence.setLayerMaskOn(id, true), id);

  // a linear gradient from left (shows) to right (hidden)
  await A((id) => { const S = window.__sungfluence, [w, h] = S.imgSize; S.gradientLayerMask(id, 'linear', [0, h / 2, w, h / 2]); }, id);
  const gl = await px(0.05, 0.5), gm = await px(0.5, 0.5), gr = await px(0.95, 0.5);
  const redness = (q) => q[0] - (q[1] + q[2]) / 2;
  check(redness(gl) > 200 && redness(gl) > redness(gm) + 40 && redness(gm) > redness(gr) + 40, 'a linear gradient fades the box from left to right', [gl, gm, gr].map((q) => q.slice(0, 3).join('/')).join(' '));
  await A((id) => window.__sungfluence.gradientLayerMask(id, 'radial'), id);
  const rc = await px(0.5, 0.5), re = await px(0.02, 0.03);
  check(red(rc) && !red(re), 'a radial gradient shows the middle and fades out to the corners');

  // the mask is saved in the project and opened again; left half shown, right half hidden
  await A((id) => { const S = window.__sungfluence, [w, h] = S.imgSize; S.gradientLayerMask(id, 'linear', [w * 0.49, 0, w * 0.51, 0]); }, id);
  await p.waitForTimeout(600);
  const proj = await A(() => JSON.stringify(window.__sungfluence.projectData()));
  check(/"layerMasks":\{"L\d+":\{"w":\d+,"h":\d+,"(rle|png)"/.test(proj), 'the project file has the mask');
  await A(async (t) => { await window.__sungfluence.openProject(JSON.parse(t)); }, proj); await wait(p);
  await p.waitForTimeout(500);
  const re1 = await A((id) => ({ m: window.__sungfluence.maskOf(id), has: window.__sungfluence.lmCanvas.has(id) }), id);
  check(re1.m && re1.has, 'after opening, the layer has its mask');
  check(red(await px(0.2, 0.5)) && !red(await px(0.8, 0.5)), 'and it shows the box on the left only, as before');

  // flip the photo across: the mask follows (the box covers the whole image, so it looks the same flipped)
  await A(() => window.__sungfluence.flipImage('x')); await wait(p);
  check(!red(await px(0.2, 0.5)) && red(await px(0.8, 0.5)), 'after Flip across the box shows on the right only');
  await A(() => window.__sungfluence.rotateImage(1)); await wait(p);
  check(!red(await px(0.5, 0.2)) && red(await px(0.5, 0.8)), 'after Rotate right it shows at the bottom only');
  await A(() => window.__sungfluence.undo()); await wait(p);
  check(!red(await px(0.2, 0.5)) && red(await px(0.8, 0.5)), 'undoing the turn brings the flipped mask back');
  await A(() => window.__sungfluence.undo()); await wait(p);
  check(red(await px(0.2, 0.5)) && !red(await px(0.8, 0.5)), 'undoing the flip brings the first mask back');

  // the layered SVG has a mask element on that layer's group
  const svg = fs.readFileSync(await grab('svg-view'), 'utf8');
  check(new RegExp('<mask id="m-' + id + '"').test(svg) && new RegExp('<g id="' + id + '" mask="url\\(#m-' + id + '\\)"').test(svg), 'the SVG has a mask element on the layer group');
  // the vector PDF has a soft mask, set right before the layer's group is drawn
  const pf = await grab('pdf-cmyk');
  const buf = fs.readFileSync(pf), s = buf.toString('latin1');
  check(/\/SMask << \/Type \/Mask \/S \/Luminosity \/G \d+ 0 R >>/.test(s), 'the PDF has a soft mask');
  let page = '';
  const sre = /stream\r?\n/g; let m;
  while ((m = sre.exec(s))) { const end = s.indexOf('endstream', m.index); try { const t = zlib.inflateSync(buf.subarray(m.index + m[0].length, end)).toString('latin1'); if (/\/SFSM\d+ gs/.test(t)) page = t; } catch (e) { /* not packed */ } sre.lastIndex = end + 9; }
  check(/\/SFSM\d+ gs\s*\n?\/SFG\d+ Do/.test(page), 'the soft mask is set on that layer group');

  // a mask on the main photo never changes the text art
  await A(() => { const S = window.__sungfluence; S.deleteLayer(S.doc.order[0]); S.addLayerMask('photo'); S.fillLayerMask('photo', false); }); await wait(p);
  await A(() => { const S = window.__sungfluence; S.scheduleText(0); }); await wait(p);
  check(await textPrint() === text0, 'a mask on the photo leaves the text art exactly as it was');
  check(await A(() => window.__sungfluence.hasRemovalNow === false), 'and the mask is not a removal of the photo');

  // brush strokes stay quick on a 1200 px mask
  const side = await A(() => { const S = window.__sungfluence, c = S.lmCanvas.get('photo'); return Math.max(c.width, c.height); });
  check(side >= 1000, 'the mask is about 1200 px on its long side', side);
  await A(() => { const S = window.__sungfluence; S.fillLayerMask('photo', true); S.setView('mix'); S.setTool('lmask'); Object.assign(S.ui.lmask, { mode: 'hide', size: 300, soft: 0.6 }); S.selectLayer('photo'); });
  await A(() => { window.__lt = []; const ob = new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(Math.round(e.duration)))); ob.observe({ entryTypes: ['longtask'] }); window.__ob = ob; });
  await p.mouse.move(...at(0.1, 0.3)); await p.mouse.down();
  for (let i = 1; i <= 40; i++) { await p.mouse.move(...at(0.1 + i * 0.02, 0.3 + 0.4 * Math.sin(i / 6))); await p.waitForTimeout(16); }
  await p.mouse.up(); await p.waitForTimeout(400);
  const lt = await A(() => { window.__ob.disconnect(); return window.__lt; });
  check(!lt.length || Math.max(...lt) < 220, 'no brush frame takes 220 ms or more', lt.join(',') || 'none over 50 ms');
  await p.screenshot({ path: path.join(OUT, 'layermask-1.png') });
  await A(() => { const S = window.__sungfluence; S.setTool('hand'); S.deleteLayerMask('photo'); S.commitHistory(); }); await wait(p);

  // undo never names a saved mask copy that was dropped, even after more steps than the copies once kept
  const deep = await A(() => {
    const S = window.__sungfluence, [w, h] = S.imgSize;
    S.addLayerMask('photo'); S.commitHistory();
    for (let i = 0; i < 70; i++) { S.gradientLayerMask('photo', 'linear', [0, 0, w * (i + 1) / 71, h]); S.commitHistory(); }
    let missing = 0; for (let i = 0; i < 69; i++) { S.undo(); if (!S.lmStore.has(S.maskOf('photo').ver)) missing++; }
    S.deleteLayerMask('photo'); S.commitHistory();
    return missing;
  });
  await wait(p);
  check(deep === 0, 'after 70 mask steps, every undo finds its saved mask', deep + ' missing');

  // the text art exports follow a mask on a text art layer
  const pngA = fs.readFileSync(await grab('png-art')), txtA = fs.readFileSync(await grab('txt-plain'), 'utf8');
  await A(() => { const S = window.__sungfluence; S.addLayerMask('text'); S.fillLayerMask('text', false); S.commitHistory(); }); await wait(p);
  const pngB = fs.readFileSync(await grab('png-art')), svgB = fs.readFileSync(await grab('svg-art'), 'utf8'), txtB = fs.readFileSync(await grab('txt-plain'), 'utf8');
  check(!pngA.equals(pngB), 'Hide all on the text art mask changes the text art PNG');
  check(/<mask id="m-text-art"/.test(svgB) && /<g id="text-art" mask="url\(#m-text-art\)"/.test(svgB), 'the text art SVG has a mask element on the text art group');
  check(txtA.replace(/\s/g, '').length > 0 && !txtB.replace(/\s/g, '').length, 'the plain text twin is blank where the mask hides the text art');

  // a new picture brings no mask records, badges or mask tool from the old one
  await A(() => { const S = window.__sungfluence; S.addLayerMask('lines'); S.setTool('lmask'); S.commitHistory(); });
  await A(() => window.__sungfluence.useSample('cat')); await wait(p);
  const fresh = await A(() => { const S = window.__sungfluence; return { text: !!S.maskOf('text'), lines: !!S.maskOf('lines'), badges: document.querySelectorAll('#stack .mask-badge').length, tool: S.ui.tool }; });
  check(!fresh.text && !fresh.lines && !fresh.badges && fresh.tool !== 'lmask', 'a new picture starts with no layer masks', JSON.stringify(fresh));

  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
