// Golden pixels for the layer stack. A guard for the compositing refactor (C0 in the layer stack plan).
// Each case sets the layer order and a variant, then hashes the main canvas and a flat PNG export.
// Record:  GOLDEN=record node tests/stack-golden.test.js   (writes tests/golden/stack-golden.json)
// Compare: node tests/stack-golden.test.js
// SPDX-License-Identifier: AGPL-3.0-or-later
const { launch } = require('./browser');
const fs = require('fs'), path = require('path');
fs.mkdirSync(__dirname + '/out', { recursive: true });
const GOLD = path.join(__dirname, 'golden', 'stack-golden.json');
const RECORD = process.env.GOLDEN === 'record';
const wait = async (p, ms = 60000) => { const t0 = Date.now(); await p.waitForTimeout(300); while (Date.now() - t0 < ms) { const busy = await p.evaluate(() => Object.keys(window.__sungfluence.jobs).length); if (!busy) break; await p.waitForTimeout(100); } await p.waitForTimeout(300); };
let fails = 0;
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) fails++; };

const ORDERS = [['text', 'lines', 'photo'], ['text', 'photo', 'lines'], ['lines', 'text', 'photo'], ['lines', 'photo', 'text'], ['photo', 'text', 'lines'], ['photo', 'lines', 'text']];
// the variants are run in this order: shapes and removal stay once added, so they come last
const VARIANTS = ['mix', 'text', 'photo', 'blend', 'shapes', 'removed'];

async function run() {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', acceptDownloads: true, reducedMotion: 'reduce' });
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.abort());
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(require('url').pathToFileURL(path.resolve(__dirname, '../src/index.html')).href); await p.waitForTimeout(2000);
  await p.evaluate(() => window.__sungfluence.useSample('coffee')); await wait(p);
  await p.evaluate(() => window.__sungfluence.applyTextArt()); await wait(p);

  // sha1 of raw RGBA, read in the page
  const hashCanvas = () => p.evaluate(async () => {
    const S = window.__sungfluence; S.compose();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const c = document.getElementById('art'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const h = await crypto.subtle.digest('SHA-1', d);
    return c.width + 'x' + c.height + ':' + [...new Uint8Array(h)].map((v) => v.toString(16).padStart(2, '0')).join('');
  });
  const hashPNG = async () => {
    const dl = p.waitForEvent('download', { timeout: 60000 });
    await p.evaluate(() => { const S = window.__sungfluence, x = S.EXPORTERS.find((e) => e.id === 'png-view'); S.runExporter(x, Object.assign(S.exporterOpts(x), { recipe: false, layers: null })); });
    const d = await dl; const f = path.join(__dirname, 'out', 'golden-' + d.suggestedFilename()); await d.saveAs(f);
    const b64 = fs.readFileSync(f).toString('base64'); fs.unlinkSync(f);
    return p.evaluate(async (b64) => {
      const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const bmp = await createImageBitmap(new Blob([u], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
      const x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
      const h = await crypto.subtle.digest('SHA-1', x.getImageData(0, 0, c.width, c.height).data);
      return c.width + 'x' + c.height + ':' + [...new Uint8Array(h)].map((v) => v.toString(16).padStart(2, '0')).join('');
    }, b64);
  };

  const notes = [];
  const res = {};
  for (const v of VARIANTS) {
    if (v === 'shapes') {
      await p.evaluate(() => {
        const S = window.__sungfluence, [w, h] = S.imgSize;
        S.addObject(S.newObject('rect', { layer: 'lines', x: w * 0.1, y: h * 0.1, w: w * 0.3, h: h * 0.2, fill: '#2a7fd4', stroke: '#ffffff', sw: 6, rot: 0.2 }));
        S.addObject(S.newObject('ellipse', { layer: 'photo', x: w * 0.55, y: h * 0.5, w: w * 0.3, h: h * 0.3, fill: '#d43a2a', stroke: null }));
        S.ui.selObjs = [];
      });
      await wait(p);
    }
    if (v === 'removed') {
      await p.evaluate(() => window.__sungfluence.removeBackground()); await wait(p);
      const has = await p.evaluate(() => window.__sungfluence.hasRemoval);
      if (!has) { notes.push('removed: background removal found nothing on coffee, so the removal cases were skipped'); continue; }
    }
    for (const order of ORDERS) {
      const name = order.join('>') + ' ' + v;
      await p.evaluate(([order, v]) => {
        const S = window.__sungfluence, d = S.doc;
        for (const id of ['photo', 'lines', 'text']) { d[id === 'lines' ? 'lines' : id].opacity = 1; d[id === 'lines' ? 'lines' : id].blend = 'normal'; }
        d.lines.visible = true;
        d.order = order.slice();
        if (v === 'blend') { const L = d[order[1]]; L.opacity = 0.6; L.blend = 'multiply'; }
        S.setView(v === 'text' || v === 'photo' ? v : 'mix');
      }, [order, v]);
      await wait(p);
      res[name] = { art: await hashCanvas(), png: await hashPNG() };
    }
  }
  await b.close();
  return { res, notes, errs };
}

(async () => {
  if (RECORD) {
    const a = await run(), b = await run();
    const keep = {}, dropped = [];
    for (const k of Object.keys(a.res)) {
      if (b.res[k] && b.res[k].art === a.res[k].art && b.res[k].png === a.res[k].png) keep[k] = a.res[k];
      else dropped.push(k);
    }
    fs.mkdirSync(path.dirname(GOLD), { recursive: true });
    fs.writeFileSync(GOLD, JSON.stringify(keep, null, 1) + '\n');
    console.log('recorded ' + Object.keys(keep).length + ' cases to ' + GOLD);
    if (dropped.length) console.log('dropped as unstable: ' + dropped.join(', '));
    a.notes.forEach((n) => console.log('note ' + n));
    check(!a.errs.length && !b.errs.length, 'no page errors ' + JSON.stringify(a.errs.concat(b.errs)));
  } else {
    if (!fs.existsSync(GOLD)) { console.log('FAIL no golden file. Run with GOLDEN=record first.'); process.exit(1); }
    const gold = JSON.parse(fs.readFileSync(GOLD, 'utf8'));
    const r = await run();
    for (const k of Object.keys(gold)) {
      const got = r.res[k];
      check(got && got.art === gold[k].art, k + ': main canvas' + (got && got.art !== gold[k].art ? ' (' + got.art + ')' : ''));
      check(got && got.png === gold[k].png, k + ': PNG of the visible layers' + (got && got.png !== gold[k].png ? ' (' + got.png + ')' : ''));
    }
    r.notes.forEach((n) => console.log('note ' + n));
    check(!r.errs.length, 'no page errors ' + JSON.stringify(r.errs));
  }
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
