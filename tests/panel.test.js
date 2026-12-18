// The Text art panel: its order (Look, Words, Size, Color, Background, the folded groups, Layers), one control
// for each setting, short notes with a "?", the recipe grid and its kept pictures, all without freezing.
// SPDX-License-Identifier: AGPL-3.0-or-later
const { launch } = require('./browser');
const path = require('path');
require('fs').mkdirSync(__dirname + '/out', { recursive: true });
const wait = async (p, ms = 90000) => { const t0 = Date.now(); await p.waitForTimeout(250); while (Date.now() - t0 < ms) { const busy = await p.evaluate(() => Object.keys(window.__sungfluence.jobs).length); if (!busy) break; await p.waitForTimeout(80); } await p.waitForTimeout(200); };
let fails = 0;
const check = (ok, msg, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg + (ok || extra === undefined ? '' : '  (' + extra + ')')); if (!ok) fails++; };
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.abort());
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => {
    window.__long = [];
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: true }); } catch (e) { /* no long task timing */ }
  });
  await p.goto(require('url').pathToFileURL(path.resolve(__dirname, '../src/index.html')).href); await p.waitForTimeout(2200);
  const A = (fn, arg) => p.evaluate(fn, arg);
  await A(() => { window.__sungfluence.prefs.reveal = 'none'; return window.__sungfluence.useSample('cat'); }); await wait(p);

  // before Apply: the button sits in Look, right above the styles
  await A(() => { const S = window.__sungfluence; S.ui.tab = 'text'; S.buildPanel(); });
  check(await A(() => [...document.querySelectorAll('#sec-look .btn')].some((q) => /Apply text art/.test(q.textContent))), 'before Apply, the Apply text art button sits in Look');
  // before Apply the recipe cards fill in too: each shows its paper at once, then a quick picture
  await A(() => { const S = window.__sungfluence; S.ui.lookTab = 'recipes'; S.buildPanel(); });
  const pre0 = await A(() => [...document.querySelectorAll('#recipes canvas')].filter((c) => !c.dataset.ghost).length);
  let pre = 0; const tp = Date.now();
  while (Date.now() - tp < 20000 && !pre) { await p.waitForTimeout(150); pre = await A(() => [...document.querySelectorAll('#recipes canvas')].filter((c) => c.dataset.rough || c.dataset.drawn).length); }
  check(pre0 === 0 && pre > 0, 'before Apply the recipe cards show their paper at once, then pictures, not empty boxes', pre0 + ' empty, then ' + pre + ' pictures');
  await A(() => { const S = window.__sungfluence; S.ui.lookTab = 'styles'; S.buildPanel(); });

  await A(() => window.__sungfluence.applyTextArt()); await wait(p);
  await A(() => { const S = window.__sungfluence; S.setLayerStyle('rows'); S.ui.tab = 'text'; S.ui.lookTab = 'styles'; S.buildPanel(); }); await wait(p);

  // the order
  const order = await A(() => [...document.querySelectorAll('#panel > .sec, #controls > .sec')].map((s) => s.id || (s.classList.contains('folds') ? 'folds' : s.classList.contains('blend-sec') ? 'blend' : '?')));
  check(order.join() === 'sec-look,sec-style,sec-words,sec-size,sec-color,sec-paper,folds,sec-layers,blend', 'Look, style, Words, Size, Color, Background, the folded groups, Layers, then Layer blending', order.join());
  const folds = await A(() => [...document.querySelectorAll('.folds > details > summary')].map((s) => s.textContent));
  check(/^Mirror/.test(folds[0]) && /^Shape: draw on, fade, turn/.test(folds[1]) && /^Finish: letter fill, effects, see-through/.test(folds[2]) && /^Tone: contrast, brightness, gamma/.test(folds[3]) && folds.length === 4, 'Mirror, Shape, Finish and Tone are folded, in that order', folds.join(' | '));
  check(await A(() => !document.querySelector('#sec-blend-text').open && document.querySelector('#panel > .sec:last-child #sec-blend-text') !== null), 'Layer blending is folded at the very end');

  // the style tiles show without scrolling, in a 1440 x 900 window
  const tiles = await A(() => { const t = document.getElementById('tiles').getBoundingClientRect(), pn = document.getElementById('panel').getBoundingClientRect(); return { t: Math.round(t.bottom), p: Math.round(pn.bottom), top: document.getElementById('panel').scrollTop }; });
  check(tiles.top === 0 && tiles.t <= tiles.p, 'the style tiles are in view without scrolling', JSON.stringify(tiles));
  check(await A(() => { const h = document.querySelector('#sec-look .sec-h'); return [...h.querySelectorAll('button')].some((q) => q.textContent === 'Every style'); }), 'Every style sits beside the tiles, in the Look header');
  const head = await A(() => { const h = document.querySelector('#sec-style .sec-h'); return { h: Math.round(h.getBoundingClientRect().height), names: [...h.querySelectorAll('button')].map((q) => q.getAttribute('aria-label') + ':' + !!q.title) }; });
  check(head.h < 34 && head.names.join() === 'Shuffle:true,Variations:true', 'the style header is one line, with Shuffle and Variations as named icon buttons', JSON.stringify(head));

  // Styles and Recipes are tabs a screen reader can name
  check(await A(() => { const l = document.querySelector('#sec-look [role=tablist]'); const t = [...l.querySelectorAll('[role=tab]')].map((q) => q.textContent + ':' + q.getAttribute('aria-selected')); return t.join() === 'Styles:true,Recipes:false' && document.getElementById('look-panel').getAttribute('role') === 'tabpanel'; }), 'Styles and Recipes are a tab list, with the open tab marked');

  // Variations: the six takes come into view
  await A(() => { document.getElementById('panel').scrollTop = 0; document.querySelector('#sec-style [aria-label=Variations]').click(); });
  await p.waitForTimeout(900);
  const vin = await A(() => { const g = document.querySelector('#varBox .vars').getBoundingClientRect(), pn = document.getElementById('panel').getBoundingClientRect(); return { top: Math.round(g.top), bottom: Math.round(g.bottom), pb: Math.round(pn.bottom) }; });
  check(vin.bottom <= vin.pb + 2, 'Variations scrolls its six takes into view', JSON.stringify(vin));
  await A(() => { const S = window.__sungfluence; document.getElementById('varBox').hidden = true; document.getElementById('panel').scrollTop = 0; S.buildPanel(); }); await wait(p);

  // one control each
  const once = await A(() => ({ seed: !!document.getElementById('c-seed'), lop: !!document.getElementById('c-opacity'), op: document.querySelectorAll('#c-lytext-opacity').length, alpha: !!document.getElementById('c-alpha'), names: [...document.querySelectorAll('#panel .sec-t')].map((s) => s.textContent) }));
  check(!once.seed, 'no Variation slider: Shuffle does that');
  check(!once.lop && once.op === 1 && once.alpha, 'one opacity for the layer in Layer blending, and Letter opacity under Finish', JSON.stringify(once));
  check(!once.names.some((n) => /\(|Paper color/.test(n)) && once.names.includes('Background'), 'the paper setting is called Background', once.names.join(', '));
  await A(() => { const S = window.__sungfluence; S.curLayer().opacity = 0.5; S.buildPanel(); });
  check(await A(() => !!document.querySelector('#grp-finish #c-opacity')), 'a layer that already has its own opacity still shows it, so it can be set back');
  await A(() => { const S = window.__sungfluence; S.curLayer().opacity = 1; S.buildPanel(); });

  // Words and Size
  check(await A(() => !!document.querySelector('#sec-words #c-text') && !!document.querySelector('#sec-words #c-emph') && !!document.querySelector('#sec-words .marks .note-q')), 'the Marks switch and its "?" sit under the text box');
  check(await A(() => document.querySelector('#sec-words .marks > .note').hidden), 'the marks hint waits behind its "?"');
  const size = await A(() => [...document.querySelectorAll('#sec-size input[type=range]')].map((q) => q.id));
  check(size.slice(0, 3).join() === 'c-size,c-leading,c-textScale', 'Size: Letter size, then Line spacing, then Text size', size.join());
  check(await A(() => !!document.querySelector('#sec-size details #c-tracking') && !!document.querySelector('#sec-size details #c-italic') && !!document.querySelector('#sec-size details #c-upper')), 'letter spacing, italic and capitals are under More in Size');

  // short notes
  const notes = await A(() => [...document.querySelectorAll('#panel .note')].filter((n) => n.offsetParent && !n.closest('details:not([open])')).map((n) => ({ t: n.textContent, h: Math.round(n.getBoundingClientRect().height) })));
  const tall = notes.filter((n) => n.h > 40);
  check(!tall.length, 'every open note is one or two short lines; the rest is behind "?"', JSON.stringify(tall));
  const q = await A(() => { const n = document.querySelector('#sec-paper .note .note-q'); const rest = n.closest('.note').querySelector('.note-more'); const was = rest.hidden; n.click(); return [was, rest.hidden, n.getAttribute('aria-expanded')]; });
  check(q.join() === 'true,false,true', 'a "?" opens the rest of its note', q.join());

  // Background: + Custom reads as a button, not one more swatch
  const cust = await A(() => { const l = document.querySelector('#sec-paper .sw-custom'); return l && { text: l.textContent, input: !!l.querySelector('#c-paper'), w: Math.round(l.getBoundingClientRect().width) }; });
  check(cust && /^\+\s*Custom$/.test(cust.text) && cust.input && cust.w > 50, 'the custom paper color is a "+ Custom" pill', JSON.stringify(cust));
  await A(() => { const S = window.__sungfluence; S.ui.tab = 'output'; S.buildPanel(); });
  check(await A(() => !!document.querySelector('#sec-paper .sw-custom #c-paper') && !!document.querySelector('#sec-paper #sw-clear') && document.querySelector('#sec-paper .sec-t').textContent === 'Background'), 'the Output tab has the same Background block');
  await A(() => { const S = window.__sungfluence; S.ui.tab = 'text'; S.buildPanel(); });

  // the "?" puts the rest of a note on its own line, and shows as pressed
  check(await A(() => { const n = document.querySelector('#sec-paper .note .note-q'); const r = n.closest('.note').querySelector('.note-more'); return getComputedStyle(r).display === 'block' && getComputedStyle(n).backgroundColor !== 'rgba(0, 0, 0, 0)'; }), 'an open note shows its rest on a line of its own, and its "?" looks pressed');
  check(await A(() => { const s = document.getElementById('sec-paper'); return s.children[1].classList.contains('note') && s.children[2].classList.contains('swatches'); }), 'the Background note sits under its heading, above the swatches');

  // ink: the color the letters really get is marked, and + Custom stays on the swatch row
  const ink = await A(() => {
    const S = window.__sungfluence, out = {};
    const look = (name) => { const r = document.querySelector('#sec-color .ink-sw'); const sw = [...r.querySelectorAll('.sw[aria-pressed=true]')].map((q) => q.getAttribute('aria-label')); const c = r.querySelector('.sw-custom'); const tops = new Set([...r.children].map((q) => Math.round(q.getBoundingClientRect().top + q.getBoundingClientRect().height / 2))); out[name] = { sw, custom: c.classList.contains('on'), rows: tops.size, fits: r.scrollWidth <= r.clientWidth + 1 }; };
    S.setLayerStyle('spiral'); S.curLayer().inkColor = null; S.buildPanel(); look('null');
    S.curLayer().inkColor = '#1f1d1a'; S.buildPanel(); look('near');
    S.curLayer().inkColor = '#6a2c91'; S.buildPanel(); look('own');
    S.curLayer().color = 'duotone'; S.buildPanel(); out.duo = document.querySelectorAll('#sec-color .photo-sw:not([hidden])').length;
    return out;
  });
  check(ink.null.sw.length === 1 && !ink.null.custom && ink.near.sw.length === 1 && !ink.near.custom, 'an ink with no color of its own, or one too close to tell apart, marks its swatch, not Custom', JSON.stringify(ink));
  check(ink.own.custom && !ink.own.sw.length, 'an ink of its own marks Custom', JSON.stringify(ink.own));
  check([ink.null, ink.near, ink.own].every((o) => o.rows === 1 && o.fits), '+ Custom stays on the swatch row', JSON.stringify(ink));
  check(ink.duo === 0, 'Duotone keeps the photo colors behind a button, so the two inks stay two rows', ink.duo);

  // after any pick one ink choice shows as chosen: a swatch, a color from the photo, or Custom
  await A(() => { const S = window.__sungfluence; S.curLayer().color = 'ink'; S.curLayer().inkColor = null; S.buildPanel(); });
  const chosen = () => A(() => { const r = document.querySelector('#sec-color .ink-pick'); return [...r.querySelectorAll('.sw[aria-pressed=true]')].map((q) => q.getAttribute('aria-label')).concat(r.querySelector('.sw-custom.on') ? ['Custom'] : []); });
  const picks = {};
  await p.click('#sec-color .ink-sw .sw >> nth=3'); picks.swatch = await chosen();
  await A(() => { const i = document.getElementById('c-inkColor'); i.value = '#6a2c91'; i.dispatchEvent(new Event('input', { bubbles: true })); }); picks.picking = await chosen();
  await A(() => document.getElementById('c-inkColor').dispatchEvent(new Event('change', { bubbles: true }))); picks.custom = await chosen();
  if (await A(() => !!document.querySelector('#sec-color .photo-sw .sw'))) { await p.click('#sec-color .photo-sw .sw >> nth=1'); picks.photo = await chosen(); }
  await A(() => { const i = document.getElementById('c-inkColor'); i.value = '#c8553d'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }); picks.same = await chosen();
  check(Object.values(picks).every((l) => l.length === 1) && picks.picking[0] === 'Custom' && picks.custom[0] === 'Custom' && /#c8553d$/.test(picks.same[0]) && !!picks.photo, 'after a swatch, a custom color (while picking and after), a photo color, or a custom color that matches a swatch, one ink choice shows as chosen', JSON.stringify(picks));

  // one Background choice shows as chosen: a paper, the suggested color, + Custom, or Transparent with a quiet ring
  // on the color under it; on the T-shirt preview, the shirt color
  const bg = await A(() => {
    const S = window.__sungfluence, o = S.doc.out, out = {};
    const look = () => { const r = document.querySelector('#sec-paper .swatches'); return [...r.querySelectorAll('[aria-pressed=true]')].map((q) => q.getAttribute('aria-label').split(',')[0]).concat(r.querySelector('.sw-custom.on') ? ['Custom'] : []).concat(r.querySelector('.sw-under, .sw-custom.under') ? ['ring'] : []); };
    document.querySelector('#sec-paper .sw-suggest').click(); out.suggested = look();
    o.paper = '#123456'; S.buildPanel(); out.custom = look();
    document.getElementById('sw-clear').click(); out.clear = look();
    document.getElementById('sw-clear').click();
    o.paper = '#f3efe6'; S.buildPanel(); out.cream = look();
    o.mock = 'shirt'; o.shirt = '#1b1b1d'; S.buildPanel(); out.shirt = look();
    o.mock = 'artboard'; o.paper = '#ffffff'; S.buildPanel();
    return out;
  });
  check(bg.suggested.join() === 'Suggested paper' && bg.custom.join() === 'Custom' && bg.clear.join() === 'Transparent background,ring' && bg.cream.join() === 'Cream paper' && bg.shirt.join() === 'Black shirt', 'one Background choice shows as chosen: Suggested, + Custom, Transparent (with a ring on the color under it), a paper, a shirt', JSON.stringify(bg));

  // a setting that shows only while another one is set appears and goes as soon as that one changes
  const dep = await A(async () => {
    const S = window.__sungfluence, out = {}, has = (id) => !!document.getElementById(id);
    // the panel is drawn again right after the change, once the keyboard or the pointer has moved on
    const tick = () => new Promise((r) => setTimeout(r, 30));
    const slide = (id, v) => { const i = document.getElementById(id); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); };
    S.setLayerStyle('cloud'); Object.assign(S.curLayer(), { wordLine: 0, shapeOutline: 0 }); S.buildPanel();
    out.before = [has('c-wordLineFrom-l'), has('c-shapeColor')];
    slide('c-wordLine', 1.5); slide('c-shapeOutline', 4); await tick();
    out.after = [has('c-wordLineFrom-l'), has('c-shapeColor')];
    slide('c-wordLine', 0); await tick();
    out.back = [has('c-wordLineFrom-l'), has('c-shapeColor')];
    S.setLayerStyle('flow'); Object.assign(S.curLayer(), { weightMod: true, sizeMod: true }); S.buildPanel();
    out.flow0 = [has('c-weight'), has('c-sizeFloor')];
    document.getElementById('c-weightMod').click(); document.getElementById('c-sizeMod').click(); await tick();
    out.flow1 = [has('c-weight'), has('c-sizeFloor')];
    return out;
  });
  check(dep.before.join() === 'false,false' && dep.after.join() === 'true,true' && dep.back.join() === 'false,true', 'Word cloud: Outline color and the shape outline color appear as soon as their outlines are set, and go at 0', JSON.stringify(dep));
  check(dep.flow0.join() === 'false,true' && dep.flow1.join() === 'true,false', 'Flow lines: one weight shows once Weight follows tone is off, and Smallest size goes with Size follows tone', JSON.stringify(dep));
  // a number typed in a box, then a click on another control: the setting that now shows appears, and the click is not lost
  await A(() => { const S = window.__sungfluence; S.setLayerStyle('cloud'); S.curLayer().wordLine = 0; S.buildPanel(); document.getElementById('c-wordLine-n').closest('details').open = true; });
  await p.fill('#c-wordLine-n', '2');
  await p.click('#sec-paper .sw >> nth=2'); await p.waitForTimeout(150);
  const typed = await A(() => ({ line: window.__sungfluence.curLayer().wordLine, paper: window.__sungfluence.doc.out.paper, from: !!document.getElementById('c-wordLineFrom-l') }));
  check(typed.line === 2 && typed.paper === '#f3efe6' && typed.from, 'a number typed, then a click on a Background swatch: both take, and Outline color appears', JSON.stringify(typed));
  // the same with the keyboard: after Tab, Outline color appears or goes, and the keyboard is on the slider, the next
  // control, not lost when the panel is drawn again
  const tabTo = async (v) => {
    await A(() => { const S = window.__sungfluence; S.buildPanel(); document.getElementById('c-wordLine-n').closest('details').open = true; });
    await p.fill('#c-wordLine-n', v); await p.keyboard.press('Tab'); await p.waitForTimeout(150);
    return A(() => ({ line: window.__sungfluence.curLayer().wordLine, from: !!document.getElementById('c-wordLineFrom-l'), focus: document.activeElement && document.activeElement.id }));
  };
  const tab2 = await tabTo('2'), tab0 = await tabTo('0');
  check(tab2.line === 2 && tab2.from && tab2.focus === 'c-wordLine' && tab0.line === 0 && !tab0.from && tab0.focus === 'c-wordLine', 'a number typed, then Tab: Outline color appears or goes, and the keyboard is on the next control', JSON.stringify([tab2, tab0]));
  await A(() => { const S = window.__sungfluence; S.doc.out.paper = '#ffffff'; S.setLayerStyle('rows'); S.buildPanel(); }); await wait(p);

  // Word cloud: Words come right after the shape; turning sits under Shape
  const cloud = await A(() => {
    const S = window.__sungfluence; S.setLayerStyle('cloud'); S.buildPanel();
    const style = document.getElementById('sec-style');
    return { inStyle: ['c-rotAngle', 'c-rotTilt', 'c-gradient'].filter((id) => { const e = document.getElementById(id); return e && style.contains(e) && !e.closest('details'); }), turn: !!document.querySelector('#grp-shape #c-rotAngle') && !!document.querySelector('#grp-shape #c-rotTilt'), grad: !!document.querySelector('#sec-style details #c-gradient') };
  });
  check(!cloud.inStyle.length && cloud.turn && cloud.grad, 'Word cloud: turning under Shape, Bigger words under More, so Words come soon', JSON.stringify(cloud));
  await A(() => { const S = window.__sungfluence; S.setLayerStyle('rows'); S.buildPanel(); }); await wait(p);

  // Source shows only once there are lines
  check(await A(() => !document.getElementById('c-ts-source-l')), 'with no lines, there is no Source control');
  await A(() => { const S = window.__sungfluence; S.doc.lines.paths.push({ pts: [[10, 10], [200, 200]], closed: false }); S.buildPanel(); });
  check(await A(() => !!document.querySelector('#sec-layers #c-ts-source-l')), 'with lines, Source sits with the layers');
  await A(() => { const S = window.__sungfluence; S.doc.lines.paths.pop(); S.buildPanel(); });

  // Recipes: every recipe in a two-column grid, pictures kept for the next panel
  await A(() => { window.__long.length = 0; });
  await p.click('[data-look="recipes"]');
  const grid = await A(() => { const cards = [...document.querySelectorAll('#recipes .recipe-card')]; const x = new Set(cards.map((c) => Math.round(c.getBoundingClientRect().left))); return { n: cards.length, cols: x.size, all: window.__sungfluence.RECIPES.length }; });
  check(grid.n === grid.all && grid.cols === 2, 'the Recipes tab shows every recipe in two columns', JSON.stringify(grid));
  const drawn = () => A(() => [...document.querySelectorAll('#recipes canvas')].filter((c) => c.dataset.drawn).length);
  // a picture so far: the quick rough one or the full one
  const some = () => A(() => [...document.querySelectorAll('#recipes canvas')].filter((c) => c.dataset.drawn || c.dataset.rough).length);
  let n1 = 0; const t0 = Date.now();
  while (Date.now() - t0 < 3000) { await p.waitForTimeout(150); n1 = await some(); if (n1 >= 3) break; }
  // a new panel in the middle of it: what is drawn shows at once, and the drawing goes on
  const n2 = await A(() => { window.__sungfluence.buildPanel(); return [...document.querySelectorAll('#recipes canvas')].filter((c) => c.dataset.drawn || c.dataset.rough).length; });
  check(n1 > 0 && n2 >= n1, 'a new panel shows the recipe pictures drawn so far at once', n1 + ' then ' + n2);
  let all = 0; const t1 = Date.now();
  while (Date.now() - t1 < 60000) { await p.waitForTimeout(250); all = await drawn(); if (all === grid.all) break; }
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  check(all === grid.all, 'all ' + grid.all + ' recipe pictures fill in (' + secs + ' s)', all);
  const again = await A(() => { const S = window.__sungfluence; S.ui.tab = 'output'; S.buildPanel(); S.ui.tab = 'text'; S.buildPanel(); return [...document.querySelectorAll('#recipes canvas')].filter((c) => c.dataset.drawn).length; });
  check(again === grid.all, 'coming back to the Recipes tab shows them all at once, with no new drawing', again);
  const long = await A(() => Math.max(0, ...window.__long));
  check(long <= 220, 'no task over 220 ms while the recipe pictures are drawn', long + ' ms');
  await p.screenshot({ path: __dirname + '/out/panel-recipes.png' });

  // a recipe from the grid
  await p.click('#recipes .recipe-card >> nth=1'); await wait(p);
  check(await A(() => window.__sungfluence.doc.text.layers.length > 0 && document.querySelector('[data-look="recipes"]').getAttribute('aria-selected') === 'true'), 'a recipe applies and the Recipes tab stays open to try the next one');
  // a new artboard width draws new pictures
  await A(() => { const S = window.__sungfluence; S.doc.out.width = 3671; S.buildPanel(); });
  check(await A(() => [...document.querySelectorAll('#recipes canvas')].filter((c) => c.dataset.drawn).length) === 0, 'pictures drawn for another artboard width are not shown');
  // new pictures: at once each card shows its paper; the cards in view get a quick rough picture first, then the rest
  const cards = () => A(() => { const pn = document.getElementById('panel').getBoundingClientRect(); return [...document.querySelectorAll('#recipes canvas')].map((c) => { const r = c.getBoundingClientRect(); return (r.bottom > pn.top && r.top < pn.bottom ? 'v' : '-') + (c.dataset.drawn ? 'F' : c.dataset.rough ? 'r' : c.dataset.ghost ? 'g' : '.'); }); });
  // the panel scrolled so that only the last row of cards is in view
  await A(() => { const S = window.__sungfluence; S.doc.out.width = 2400; S.buildPanel(); document.getElementById('rt-' + (S.RECIPES.length - 1)).scrollIntoView({ block: 'start' }); });
  const c0 = await cards();
  let first = null, c1 = c0; const tq = Date.now();
  while (Date.now() - tq < 30000) { await p.waitForTimeout(100); c1 = await cards(); if (!first) first = c1.find((x) => /[rF]/.test(x)) || null; if (c1.filter((x) => x[0] === 'v').every((x) => /[rF]/.test(x))) break; }
  check(c0.every((x) => x[1] === 'g') && c0.some((x) => x[0] === 'v') && first && first[0] === 'v' && c1.filter((x) => x[0] === 'v').every((x) => /[rF]/.test(x)) && c1.some((x) => x[1] !== 'F'), 'new recipe pictures: every card shows its paper at once, and the cards in view get a quick picture first', c0.join(' ') + ' / ' + c1.join(' '));
  await A(() => { document.getElementById('panel').scrollTop = 0; });
  await A(() => { const S = window.__sungfluence; S.doc.out.width = 1600; S.ui.lookTab = 'styles'; S.buildPanel(); });

  // a slider with the focus steps with the arrow keys while a text object is selected: the object stays put
  const sl = await A(() => {
    const S = window.__sungfluence, o = S.newObject('text', { layer: 'lines', x: 200, y: 200, w: 400, h: 90, text: 'Title' });
    S.addObject(o); S.setTool('select'); S.ui.selObjs = [o.id]; S.buildPanel();
    const r = [...document.querySelectorAll('#panel input[type=range]')].find((i) => i.offsetParent);
    if (!r) return null; r.focus(); return { id: r.id, v: r.value, x: o.x, oid: o.id };
  });
  if (sl) await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(300);
  const sl2 = sl && await A((q) => { const S = window.__sungfluence, o = S.doc.objects.find((z) => z.id === q.oid), r = document.getElementById(q.id); return { v: r && r.value, x: o.x, focus: document.activeElement && document.activeElement.id }; }, sl);
  check(sl && sl2.v !== sl.v && sl2.x === sl.x && sl2.focus === sl.id, 'Right on a slider of a selected text moves the slider (' + (sl && sl.v) + ' to ' + (sl2 && sl2.v) + ') and not the text');
  await A(() => { const S = window.__sungfluence; S.ui.selObjs = []; S.setTool('hand'); S.buildPanel(); });

  console.log('errors', JSON.stringify(errs));
  if (errs.length) fails++;
  await b.close();
  console.log(fails ? fails + ' panel checks failed' : 'all panel checks passed');
  process.exit(fails ? 1 : 0);
})();
