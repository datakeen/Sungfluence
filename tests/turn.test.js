// Turning the text: the shared controls that turn each letter, word or line in any style. A style's own setting
// called turn, such as the Direction of Spiral or Letters turn in Confetti, stays apart from them.
// SPDX-License-Identifier: AGPL-3.0-or-later
const { launch } = require('./browser');
const path = require('path');
require('fs').mkdirSync(__dirname + '/out', { recursive: true });
const wait = async (p, ms = 90000) => { const t0 = Date.now(); await p.waitForTimeout(250); while (Date.now() - t0 < ms) { const busy = await p.evaluate(() => Object.keys(window.__sungfluence.jobs).length); if (!busy) break; await p.waitForTimeout(80); } await p.waitForTimeout(200); };
let fails = 0;
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) fails++; };
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 }, colorScheme: 'light' });
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.abort());
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(require('url').pathToFileURL(path.resolve(__dirname, '../src/index.html')).href); await p.waitForTimeout(2200);
  const A = (fn, arg) => p.evaluate(fn, arg);
  await A(() => window.__sungfluence.useSample('face')); await p.waitForTimeout(1300);
  const use = async (mode, over) => {
    await A(([m, o]) => { const S = window.__sungfluence; if (!S.doc.text.applied) S.applyTextArt(); S.usePluginStyle(m); Object.assign(S.curLayer(), o); S.scheduleText(0); }, [mode, over]);
    await wait(p);
  };
  const stat = () => A(() => {
    const t = window.__sungfluence.out.layers[0].items.filter((i) => i.t === 'text');
    const deg = t.map((i) => Math.round((i.rot || 0) * 180 / Math.PI));
    return { n: t.length, angles: [...new Set(deg)].sort((a, b) => a - b), cx: t.reduce((s, i) => s + i.x, 0) / t.length, cy: t.reduce((s, i) => s + i.y, 0) / t.length, longest: Math.max(...t.map((i) => Array.from(i.s).length)) };
  });

  await A(() => { window.__sungfluence.doc.out.paper = '#ffffff'; });
  await use('rows', { turnPieces: 'none', size: 20, color: 'ink', inkColor: '#111113' });
  const plain = await stat();
  check(plain.angles.join() === '0', 'with Turn set to nothing, nothing turns');

  await use('rows', { turnPieces: 'each', turnSet: [0], turnAngle: 45, turnTilt: 0, turnSplit: false });
  const at45 = await stat();
  check(at45.angles.join() === '45', 'an overall turn of 45° turns every piece by 45°');
  // a piece turns about its own middle, so its place on the page moves by less than one letter
  const size = await A(() => { const t = window.__sungfluence.out.layers[0].items.filter((i) => i.t === 'text'); return t.reduce((s, i) => s + i.size, 0) / t.length; });
  const moved = Math.hypot(at45.cx - plain.cx, at45.cy - plain.cy);
  check(moved < size, 'every piece turns about its own middle, so nothing flies off (moved ' + moved.toFixed(1) + ' px, one letter is ' + size.toFixed(1) + ' px)');
  await p.locator('#art').screenshot({ path: __dirname + '/out/tn0-turned.png' });

  await use('rows', { turnSet: [-90, 90], turnAngle: 0 });
  const two = await stat();
  check(two.angles.join() === '-90,90', 'only the angles ticked are used: ' + two.angles.join('°, ') + '°');

  await use('rows', { turnSet: [0], turnTilt: 20 });
  const tilt = await stat();
  check(Math.min(...tilt.angles) >= -20 && Math.max(...tilt.angles) <= 20 && tilt.angles.length > 10, 'tilt spreads the angles between ' + Math.min(...tilt.angles) + '° and ' + Math.max(...tilt.angles) + '°');

  // whole words come apart into letters only when asked
  await use('mosaic', { turnPieces: 'each', turnSet: [0], turnAngle: 30, turnTilt: 0, turnSplit: false });
  const whole = await stat();
  await A(() => { const S = window.__sungfluence; S.curLayer().turnSplit = true; S.scheduleText(0); }); await wait(p);
  const letters = await stat();
  check(whole.longest > 1 && letters.longest === 1 && letters.n > whole.n, 'breaking into letters turns ' + whole.n + ' words into ' + letters.n + ' single letters');
  await p.locator('#art').screenshot({ path: __dirname + '/out/tn1-letters.png' });

  // Urdu and Arabic are never broken up
  await use('rows', { turnPieces: 'each', turnSet: [0], turnAngle: 20, turnSplit: true, text: 'خودی کو بلند کر' });
  const urdu = await A(() => {
    const t = window.__sungfluence.out.layers[0].items.filter((i) => i.t === 'text');
    return { n: t.length, single: t.filter((i) => Array.from(i.s).length === 1).length, longest: Math.max(...t.map((i) => Array.from(i.s).length)) };
  });
  check(urdu.longest > 1 && urdu.single < urdu.n * 0.5, 'Urdu words stay whole even when letters are asked for (longest piece ' + urdu.longest + ' letters)');

  // along the picture
  await use('grid', { turnPieces: 'flow', turnAngle: 0, turnTilt: 0, turnSplit: false, cols: 90, text: undefined });
  const flow = await stat();
  check(flow.angles.length > 20, 'along the picture gives every piece its own angle (' + flow.angles.length + ' different ones)');
  check(flow.longest === 1, 'a row of fixed-width characters comes apart so each one can turn');
  await p.locator('#art').screenshot({ path: __dirname + '/out/tn2-flow.png' });

  // the word cloud keeps its own controls
  await use('cloud', { words: 'moon\nstars\nsky', maskSource: 'circle', maxSize: 70, minSize: 10, turnPieces: 'each', turnAngle: 90, rotSet: [0], rotAngle: 0, rotTilt: 0 });
  const cloud = await stat();
  check(cloud.angles.join() === '0', 'the word cloud is left to its own angles, so its packing stays right');
  check(await A(() => { const S = window.__sungfluence; S.ui.tab = 'text'; S.buildPanel(); return !document.getElementById('c-turnPieces-l') && !!document.querySelector('#grp-shape #c-rotAngle'); }), 'and the shared Turn controls are hidden for it; Shape holds the turning of the word cloud');
  check(await A(() => { const S = window.__sungfluence; S.usePluginStyle('rows'); S.ui.tab = 'text'; S.buildPanel(); return !!document.querySelector('#grp-shape #c-turnPieces-l') && [...document.querySelectorAll('#panel summary')].some((s) => /^Shape: .*turn/.test(s.textContent)); }), 'every other style shows them, under Shape');

  // what turns: letters, words or lines, apart from the style
  await A(() => { window.__sungfluence.prefs.reveal = 'none'; });
  await use('rows', { turnPieces: 'each', turnSet: [0], turnAngle: 0, turnTilt: 25, turnUnit: 'word', size: 22, text: undefined, cols: undefined });
  const wordsOk = await A(() => {
    const t = window.__sungfluence.out.layers[0].items.filter((i) => i.t === 'text' && i.wd != null);
    const by = new Map(); t.forEach((i) => { if (!by.has(i.wd)) by.set(i.wd, []); by.get(i.wd).push(i); });
    let words = 0, oneAngle = 0, along = 0, turned = 0;
    for (const w of by.values()) {
      if (w.length < 3) continue;
      words++;
      const r = w.map((i) => i.rot || 0);
      if (Math.max(...r) - Math.min(...r) < 1e-6) oneAngle++;
      if (Math.abs(r[0]) > 0.05) turned++;
      // the letters of a turned word line up along its angle
      const f = w[0], l = w[w.length - 1], dir = Math.atan2(l.y - f.y, l.x - f.x);
      let d = Math.abs(dir - r[0]) % (2 * Math.PI); d = Math.min(d, 2 * Math.PI - d);
      if (d < 0.05) along++;
    }
    return { words, oneAngle, along, turned };
  });
  check(wordsOk.words > 100 && wordsOk.oneAngle === wordsOk.words, 'Words: every letter of a word takes the same angle (' + wordsOk.oneAngle + ' of ' + wordsOk.words + ' words)');
  check(wordsOk.turned > wordsOk.words * 0.3 && wordsOk.along === wordsOk.words, 'and a word turns as one piece, its letters lined up along its angle (' + wordsOk.turned + ' turned, ' + wordsOk.along + ' lined up)');
  await p.locator('#art').screenshot({ path: __dirname + '/out/tn3-words.png' });

  const before = await A(() => window.__sungfluence.out.layers[0].items.filter((i) => i.t === 'text').length);
  await use('rows', { turnUnit: 'line', turnTilt: 12 });
  const linesOk = await A(() => {
    const t = window.__sungfluence.out.layers[0].items.filter((i) => i.t === 'text');
    const rows = new Map(); t.forEach((i) => { const k = Math.round(i.y); if (!rows.has(k)) rows.set(k, new Set()); rows.get(k).add(Math.round((i.rot || 0) * 1000)); });
    const big = [...rows.values()].filter((r) => r.size > 0);
    return { n: t.length, rows: big.length, one: big.filter((r) => r.size === 1).length, angles: new Set([...rows.values()].map((r) => [...r][0])).size };
  });
  check(linesOk.one === linesOk.rows && linesOk.angles > 5, 'Lines: every line takes one angle of its own (' + linesOk.rows + ' lines, ' + linesOk.angles + ' angles)');
  check(linesOk.n === before, 'and the letters stay where they stand, so none goes missing (' + linesOk.n + ' letters)');
  await p.locator('#art').screenshot({ path: __dirname + '/out/tn4-lines.png' });
  check(await A(() => { const S = window.__sungfluence; S.ui.tab = 'text'; S.ui.open.shape = true; S.buildPanel(); return [...document.querySelectorAll('#grp-shape .seg button')].filter((b) => ['Pieces', 'Letters', 'Words', 'Lines'].includes(b.textContent)).length === 4; }), 'the panel offers Pieces, Letters, Words and Lines under Turn the text');

  // the round handle on the picture turns the text in whole degrees; Shift gives 15° steps
  await use('rows', { turnUnit: 'style', turnTilt: 0, turnAngle: 0 });
  const dial = async () => A(() => {
    const S = window.__sungfluence, G = S.guideLayer(), g = S.artGeom(), r = S.canvas.getBoundingClientRect(), k = r.width / g.TW;
    const h = G && S.guideHandles(G, g, k).find((q) => q.id === 't-turn');
    return h ? { x: r.left + h.at[0] * k, y: r.top + h.at[1] * k, cx: r.left + r.width / 2, cy: r.top + r.height / 2 } : null;
  });
  const d0 = await dial();
  check(!!d0 && Math.abs(d0.x - d0.cx) < 2 && d0.y < d0.cy, 'with Turn on and its settings open, a round handle sits straight above the middle of the picture');
  if (d0) {
    const R = Math.hypot(d0.x - d0.cx, d0.y - d0.cy), at = (deg) => [d0.cx + R * Math.sin(deg * Math.PI / 180), d0.cy - R * Math.cos(deg * Math.PI / 180)];
    await p.mouse.move(d0.x, d0.y); await p.mouse.down();
    await p.keyboard.down('Shift');
    await p.mouse.move(...at(30), { steps: 4 }); await p.mouse.move(...at(52), { steps: 4 });
    const snapped = await A(() => window.__sungfluence.curLayer().turnAngle);
    // the Overall turn slider and its number, while the handle is still held
    const slider = () => A(() => { const i = document.getElementById('c-turnAngle'), v = i && i.closest('.ctl').querySelector('.val'); return i ? { at: +i.value, shown: v ? v.textContent || v.value : '' } : null; });
    const during = await slider();
    await p.keyboard.up('Shift'); await p.mouse.move(...at(53), { steps: 3 });
    const free = await A(() => window.__sungfluence.curLayer().turnAngle), during2 = await slider();
    await p.mouse.up(); await wait(p);
    check(snapped === 45, 'with Shift, dragging the handle to 52° snaps the overall turn to 45° (got ' + snapped + '°)');
    check(Math.abs(free - 53) <= 1, 'without Shift it turns in whole degrees: ' + free + '°');
    check(!!during && during.at === snapped && during.shown.includes(String(snapped)) && during2.at === free && during2.shown.includes(String(free)),
      'the Overall turn slider and its number follow the handle during the drag (' + (during ? during.at + '°, then ' + during2.at + '°' : 'no slider') + ')');
    const st = await stat();
    check(st.angles.length === 1 && Math.abs(st.angles[0] - free) <= 1, 'and the text follows: every piece turned by ' + st.angles.join() + '°');
    check(await A(() => { const i = document.getElementById('c-turnAngle'); return !!i && Math.abs(+i.value - window.__sungfluence.curLayer().turnAngle) < 1; }), 'the Overall turn slider shows the new angle');
    await A(() => window.__sungfluence.undo()); await wait(p);
    check(await A(() => window.__sungfluence.curLayer().turnAngle) === 0, 'one undo brings the turn back');
    await p.locator('#frame').screenshot({ path: __dirname + '/out/tn5-handle.png' });
  }
  await A(() => { const S = window.__sungfluence; S.curLayer().turnPieces = 'none'; S.buildPanel(); });
  check(!(await dial()), 'with Turn set to Not at all the handle goes away');

  // a style or a plugin can have a setting of its own called turn: Turn the pieces leaves it alone
  const pressedIn = (id) => A((id) => [...document.querySelectorAll('[aria-labelledby="' + id + '"] button')].filter((q) => q.getAttribute('aria-pressed') === 'true').map((q) => q.textContent).join('+'), id);
  const click = async (id, t) => { await p.locator('[aria-labelledby="' + id + '"] button', { hasText: new RegExp('^' + t + '$') }).click(); await wait(p); };
  await A(() => { const S = window.__sungfluence; S.ui.tab = 'text'; S.ui.open.shape = true; S.buildPanel(); });
  await p.locator('#tiles button', { hasText: 'Spiral' }).first().click(); await wait(p);
  await click('c-turn-l', 'Clockwise');
  const spiral = [];
  for (const t of ['Each one', 'Not at all']) {
    await click('c-turnPieces-l', t);
    spiral.push(await A(() => window.__sungfluence.curLayer().turn) + ' ' + await pressedIn('c-turn-l') + ' ' + await pressedIn('c-turnPieces-l'));
  }
  check(spiral.join() === 'cw Clockwise Each one,cw Clockwise Not at all', 'Spiral: Each one and Not at all leave its Direction on Clockwise (' + spiral.join(', ') + ')');
  await p.locator('#extraTiles button', { hasText: 'Confetti' }).first().click(); await wait(p);
  const confetti = await A(() => {
    const S = window.__sungfluence, L = S.curLayer(), t = S.out.layers[0].items.filter((i) => i.t === 'text');
    return { mode: L.mode, turn: L.turn, pieces: L.turnPieces, steep: t.filter((i) => Math.abs(i.rot || 0) > Math.PI / 4).length / Math.max(1, t.length) };
  });
  const lettersTurn = await pressedIn('c-turn-l');
  check(confetti.mode === 'plugin:confetti' && confetti.turn === 'flow' && confetti.pieces === 'none' && lettersTurn === 'Along the picture', 'Confetti from its tile keeps Letters turn on Along the picture, and it shows as pressed (' + confetti.turn + ', ' + lettersTurn + ')');
  check(confetti.steep > 0.2, 'and its letters follow the picture: ' + Math.round(confetti.steep * 100) + '% of them turn more than 45°');
  await p.locator('#art').screenshot({ path: __dirname + '/out/tn6-confetti.png' });
  // a layer saved by 3.4 kept Turn the pieces under turn: it moves to turnPieces, and a style's own turn stays.
  // 3.4 turned the pieces for each and flow in every style, on top of the style's own turn, and drew Confetti
  // upright for every value but flow and random: so none and each open as Upright, and flow also turns the pieces,
  // as it did. A Spiral value it does not offer opens as its default, Auto. Any value but none with an angle set
  // turned the pieces too, so it opens with Each one.
  const lifted = await A(() => {
    const S = window.__sungfluence, f = (m, o) => { const L = S.newLayer(m, o); return L.turnPieces + '/' + (L.turn === undefined ? '-' : L.turn); };
    return [f('rows', { turn: 'each' }), f('grid', { turn: 'flow' }), f('spiral', { turn: 'ccw' }), f('spiral', { turn: 'each' }), f('plugin:confetti', { turn: 'random' }),
      f('plugin:confetti', { turn: 'none' }), f('plugin:confetti', { turn: 'each' }), f('plugin:confetti', { turn: 'flow' }), f('spiral', { turn: 'none' }), f('spiral', { turn: 'flow' }),
      f('spiral', { turn: 'ccw', turnAngle: 20 }), f('plugin:confetti', { turn: 'random', turnTilt: 15 }), f('rows', { turn: 'none', turnAngle: 30 })];
  });
  check(lifted.join() === 'each/-,flow/-,none/ccw,each/auto,none/random,none/upright,each/upright,flow/flow,none/auto,flow/auto,each/ccw,each/random,none/-', 'projects from 3.4 keep their turn settings: ' + lifted.join(', '));

  // it must not freeze
  const lt = await A(() => {
    const L = []; const ob = new PerformanceObserver((l) => l.getEntries().forEach((e) => L.push(Math.round(e.duration))));
    ob.observe({ entryTypes: ['longtask'] });
    const S = window.__sungfluence;
    S.usePluginStyle('grid');
    Object.assign(S.curLayer(), { turnPieces: 'flow', cols: 200 });
    S.scheduleText(0);
    return new Promise((res) => { const t = setInterval(() => { if (!Object.keys(S.jobs).length) { clearInterval(t); ob.disconnect(); res(L.sort((a, b) => b - a).slice(0, 3)); } }, 100); });
  });
  console.log('     longest tasks while turning (ms):', lt.join(', ') || 'none');
  check(!lt.length || lt[0] < 260, 'turning a large grid keeps the window alive (longest ' + (lt[0] || 0) + ' ms)');

  const lw = await A(() => {
    const L = []; const ob = new PerformanceObserver((l) => l.getEntries().forEach((e) => L.push(Math.round(e.duration))));
    ob.observe({ entryTypes: ['longtask'] });
    const S = window.__sungfluence;
    S.usePluginStyle('grid');
    Object.assign(S.curLayer(), { turnPieces: 'each', turnTilt: 30, turnUnit: 'word', cols: 200 });
    S.scheduleText(0);
    return new Promise((res) => { const t = setInterval(() => { if (!Object.keys(S.jobs).length) { clearInterval(t); ob.disconnect(); res(L.sort((a, b) => b - a).slice(0, 3)); } }, 100); });
  });
  console.log('     longest tasks while turning words (ms):', lw.join(', ') || 'none');
  check(!lw.length || lw[0] < 260, 'turning the words of a large grid keeps the window alive (longest ' + (lw[0] || 0) + ' ms)');
  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' turn checks failed' : 'all turn checks passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
