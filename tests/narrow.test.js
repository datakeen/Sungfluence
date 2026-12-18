// Narrow windows: the tool option bar keeps to one row, and on a tablet the settings panel stays beside the picture.
// SPDX-License-Identifier: AGPL-3.0-or-later
const { launch } = require('./browser');
const path = require('path');
require('fs').mkdirSync(__dirname + '/out', { recursive: true });
const wait = async (p, ms = 90000) => { const t0 = Date.now(); await p.waitForTimeout(250); while (Date.now() - t0 < ms) { const busy = await p.evaluate(() => Object.keys(window.__sungfluence.jobs).length); if (!busy) break; await p.waitForTimeout(80); } await p.waitForTimeout(200); };
let fails = 0;
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) fails++; };
const TOOLS = ['hand', 'zoom', 'crop', 'artboard', 'wand', 'lasso', 'brush', 'liquify', 'select', 'shape', 'text', 'pen', 'pencil', 'direct', 'distort'];
(async () => {
  const b = await launch();
  const errs = [];
  const page = async (vp, sample) => {
    const ctx = await b.newContext({ viewport: vp, colorScheme: 'light' });
    await ctx.route('https://fonts.googleapis.com/**', (r) => r.abort());
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(require('url').pathToFileURL(path.resolve(__dirname, '../src/index.html')).href); await p.waitForTimeout(2200);
    await p.evaluate(() => { window.__sungfluence.prefs.reveal = 'none'; });
    await p.evaluate((s) => window.__sungfluence.useSample(s), sample); await p.waitForTimeout(1500); await wait(p);
    return { ctx, p, A: (fn, arg) => p.evaluate(fn, arg) };
  };
  const bar = (A, t) => A((t) => {
    const S = window.__sungfluence; S.setTool(t);
    const ob = document.getElementById('optbar');
    const kids = [...ob.children].filter((k) => !k.classList.contains('opt-pop') && k.offsetParent !== null);
    const bottom = Math.min(...kids.map((k) => k.offsetTop + k.offsetHeight));
    return { h: ob.offsetHeight, rows: kids.some((k) => k.offsetTop >= bottom - 1) ? 2 : 1, more: !!ob.querySelector('.opt-more'), tip: !!ob.querySelector('.opt-tip'),
      primary: [...ob.querySelectorAll(':scope > .btn-primary')].map((x) => x.textContent) };
  }, t);

  // 1. the option bar at about 1100 px
  for (const W of [1440, 1100, 1024]) {
    const { ctx, p, A } = await page({ width: W, height: 800 }, 'coffee');
    const wrapped = [];
    for (const t of TOOLS) { const r = await bar(A, t); if (r.rows > 1) wrapped.push(t + ' (' + r.h + ' px)'); }
    check(!wrapped.length, 'at ' + W + ' px every tool bar keeps to one row' + (wrapped.length ? ': ' + wrapped.join(', ') + ' wrap' : ''));
    const crop = await bar(A, 'crop');
    check(crop.primary.includes('Apply crop'), 'the Crop bar keeps Apply crop in reach (' + crop.primary.join(', ') + ')');
    if (W === 1440) {
      // once the long tip is a "?", folded controls come back: the Artboard bar keeps its size boxes in view
      const ab = await A(() => { window.__sungfluence.setTool('artboard'); const ob = document.getElementById('optbar');
        return { width: !!ob.querySelector(':scope > .opt-group input'), fit: [...ob.querySelectorAll(':scope > button')].some((x) => x.textContent === 'Fit to picture'),
          more: [...ob.querySelectorAll('.opt-pop > *')].map((x) => x.getAttribute('aria-label') || x.textContent) }; });
      check(ab.width, 'at 1440 px the Artboard bar shows Width and Height in the bar (More: ' + ab.more.join(', ') + ')');
      await A(() => window.__sungfluence.setTool('hand'));
    }
    if (W === 1100) {
      check(crop.more, 'and folds the rarer controls into More');
      await p.locator('#optbar .opt-more').click();
      const pop = await A(() => { const q = document.querySelector('#optbar .opt-pop'); return q && !q.hidden ? [...q.querySelectorAll('button')].map((x) => x.textContent) : null; });
      check(!!pop && pop.some((t) => /Flip/.test(t)), 'More opens and holds them: ' + (pop || []).join(', '));
      const ob = await A(() => { const r = document.getElementById('optbar').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height + 160 }; });
      await p.screenshot({ path: __dirname + '/out/nw0-crop-more.png', clip: ob });
      await p.mouse.click(W / 2, 500);
      check(await A(() => document.querySelector('#optbar .opt-pop').hidden), 'a click elsewhere closes More');
      await A(() => window.__sungfluence.setTool('hand'));
      const tip = await bar(A, 'text');
      check(tip.tip, 'a long tip becomes a small ? button');
      await p.locator('#optbar .opt-tip').click();
      check(await A(() => /Click on the artwork to add text/.test(document.getElementById('toast').textContent)), 'which shows the tip when clicked');
      await A(() => window.__sungfluence.setTool('hand'));
      await p.locator('#optbar').screenshot({ path: __dirname + '/out/nw1-hand.png' });
    }
    await ctx.close();
  }
  // a wide window keeps every control in the bar
  {
    const { ctx, A } = await page({ width: 1920, height: 1080 }, 'coffee');
    const wide = [];
    // (the Artboard bar holds the most, and may fold one button even here)
    for (const t of TOOLS) { const r = await bar(A, t); if (r.rows > 1 || (r.more && t !== 'artboard')) wide.push(t); }
    check(!wide.length, 'at 1920 px the tool bars show their controls in the bar, with nothing under More' + (wide.length ? ': not for ' + wide.join(', ') : ''));
    await ctx.close();
  }

  // 2. a tablet: the panel stays beside the picture
  for (const [vp, side, name] of [[{ width: 768, height: 1024 }, true, 'tablet'], [{ width: 900, height: 700 }, true, 'small laptop'], [{ width: 390, height: 844 }, false, 'phone']]) {
    const { ctx, p, A } = await page(vp, 'cat');
    await A(() => { const S = window.__sungfluence; S.applyTextArt(); S.ui.tab = 'text'; S.buildPanel(); });
    await wait(p); await p.waitForTimeout(400);
    const box = await A(() => {
      const r = (s) => { const e = document.querySelector(s).getBoundingClientRect(); return { x: e.x, y: e.y, w: e.width, h: e.height, r: e.right, b: e.bottom }; };
      const pan = document.getElementById('panel');
      return { stage: r('.stage'), insp: r('.inspector'), art: r('#art'), page: document.documentElement.scrollHeight, scrolls: pan.scrollHeight > pan.clientHeight + 4 && getComputedStyle(pan).overflowY === 'auto' };
    });
    if (side) {
      check(box.insp.x >= box.stage.r - 1 && Math.abs(box.insp.y - box.stage.y) < 2, name + ' (' + vp.width + ' px): the settings panel sits beside the picture (' + Math.round(box.insp.w) + ' px wide)');
      check(box.art.w >= 300 && box.page <= vp.height + 2 && box.scrolls, 'the picture keeps ' + Math.round(box.art.w) + ' px, and the panel scrolls on its own instead of the page');
    } else {
      check(box.insp.y >= box.stage.b - 1, 'phone: the panel stays below the picture');
    }
    await p.screenshot({ path: __dirname + '/out/nw2-' + vp.width + '.png' });
    await ctx.close();
  }

  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' narrow window checks failed' : 'all narrow window checks passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
