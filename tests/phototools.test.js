// Photo tools of 3.5.0: picking the silhouette part by clicking, tracing the silhouette to a vector outline,
// and the Liquify follow-ups (Freeze and Thaw, Smooth, pen pressure, the mesh, strokes that follow a turn).
// SPDX-License-Identifier: AGPL-3.0-or-later
const { launch } = require('./browser');
const path = require('path');
require('fs').mkdirSync(__dirname + '/out', { recursive: true });
const wait = async (p, ms = 90000) => { const t0 = Date.now(); await p.waitForTimeout(250); while (Date.now() - t0 < ms) { const busy = await p.evaluate(() => Object.keys(window.__sungfluence.jobs).length); if (!busy) break; await p.waitForTimeout(50); } await p.waitForTimeout(250); };
let fails = 0;
const check = (ok, msg, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg + (extra !== undefined ? '  (' + extra + ')' : '')); if (!ok) fails++; };
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 940 }, colorScheme: 'light' });
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.abort());
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(require('url').pathToFileURL(path.resolve(__dirname, '../src/index.html')).href);
  await p.waitForTimeout(2000);
  const A = (fn, arg) => p.evaluate(fn, arg);
  await A(() => { window.__sungfluence.prefs.reveal = 'none'; }); await wait(p);

  // ---- a test picture: a ring (a dark disc with a light hole) on the left, a dark square on the right ----
  await A(() => {
    const c = document.createElement('canvas'); c.width = 400; c.height = 300;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, 400, 300);
    x.fillStyle = '#111'; x.beginPath(); x.arc(100, 150, 60, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.beginPath(); x.arc(100, 150, 20, 0, 7); x.fill();
    x.fillStyle = '#111'; x.fillRect(260, 110, 80, 80);
    const S = window.__sungfluence;
    return S.loadImageURL(c.toDataURL('image/png'), 'parts.png').then(() => { S.doc.sample = null; S.freshImage(); });
  });
  await wait(p);
  const lumAt = (fx, fy) => A(([fx, fy]) => { const s = window.__sungfluence.src; return s.lum[Math.floor(fy * s.h) * s.w + Math.floor(fx * s.w)]; }, [fx, fy]);
  await A(() => window.__sungfluence.runCommand('image.silhouette')); await wait(p);
  check((await lumAt(0.25, 0.5)) === 0 && (await lumAt(0.75, 0.5)) === 0, 'with every part, the ring and the square are both the shape');
  check((await lumAt(0.25, 0.5)) === 0, 'the hole of the ring is filled');

  // ---- pick the part by clicking ----
  await A(() => window.__sungfluence.silPickStart());
  check(await A(() => !!window.__sungfluence.ui.silPick), 'Pick the part waits for a click');
  const box = await p.locator('#art').boundingBox();
  const g = await A(() => { const S = window.__sungfluence, g = S.artGeom(); return { TW: g.TW, TH: g.TH, m: g.m, W: g.W, H: g.H }; });
  const at = (fx, fy) => [box.x + (g.m + fx * g.W) / g.TW * box.width, box.y + (g.m + fy * g.H) / g.TH * box.height];
  await p.mouse.click(...at(85 / 400, 150 / 300)); await wait(p);
  const pick = await A(() => window.__sungfluence.doc.photo.silPick);
  check(Array.isArray(pick) && Math.abs(pick[0] - 85 / 400) < 0.02, 'a click on the ring sets the pick', JSON.stringify(pick));
  check((await lumAt(0.25, 0.5)) === 0 && (await lumAt(0.8, 0.5)) === 1, 'only the ring is the shape now, the square is paper');
  await p.locator('#art').screenshot({ path: __dirname + '/out/pt1-pick-ring.png' });
  await A(() => { const S = window.__sungfluence; S.doc.photo.silPick = [0.8, 0.5]; S.photoChanged('source'); }); await wait(p);
  check((await lumAt(0.25, 0.5)) === 1 && (await lumAt(0.8, 0.5)) === 0, 'picking the square keeps only the square');
  await A(() => { const S = window.__sungfluence; S.doc.photo.silPick = [0.02, 0.02]; S.photoChanged('source'); }); await wait(p);
  check((await lumAt(0.02, 0.02)) === 0 && (await lumAt(0.8, 0.5)) === 1 && (await lumAt(0.15, 0.5)) === 1,
    'picking the paper makes the paper the shape, and the parts in it stay open instead of filling the frame');
  await A(() => window.__sungfluence.undo()); await wait(p);
  await A(() => window.__sungfluence.undo()); await wait(p);
  check(JSON.stringify(await A(() => window.__sungfluence.doc.photo.silPick)) === JSON.stringify(pick), 'undo goes back one pick at a time');
  // Esc while picking puts the earlier pick back
  await A(() => window.__sungfluence.silPickStart()); await wait(p);
  check((await lumAt(0.8, 0.5)) === 0, 'while picking, every part shows again');
  await p.keyboard.press('Escape'); await wait(p);
  check(JSON.stringify(await A(() => window.__sungfluence.doc.photo.silPick)) === JSON.stringify(pick) && !(await A(() => window.__sungfluence.ui.silPick)), 'Esc cancels the pick and keeps the earlier one');

  // ---- trace to a vector outline ----
  await A(() => { const S = window.__sungfluence; S.doc.photo.silPick = null; S.photoChanged('source'); }); await wait(p);
  const n0 = await A(() => window.__sungfluence.doc.order.length);
  const tr = await A(() => {
    const S = window.__sungfluence, id = S.traceSilhouette(), L = S.doc.stack[id], P = L.paths;
    const b = (q) => { const xs = q.nodes.map((n) => n.x), ys = q.nodes.map((n) => n.y); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
    return { id, name: L.name, n: P.length, closed: P.every((q) => q.closed && q.silTrace), groups: new Set(P.map((q) => q.group)).size, lead: { stroke: P[0].stroke, fill: P[0].fill, rule: P[0].fillRule }, boxes: P.map(b) };
  });
  check(tr.name === 'Silhouette outline' && (await A(() => window.__sungfluence.doc.order.length)) === n0 + 1, 'the outline goes on a new Vector layer called Silhouette outline');
  check(tr.n === 2 && tr.closed && tr.groups === 1, 'two closed loops (the ring with its hole filled, the square) in one group', tr.n);
  check(!!tr.lead.stroke && !tr.lead.fill && tr.lead.rule === 'evenodd', 'drawn as a line, ready to fill with holes kept open');
  const ring = tr.boxes.find((q) => q[0] < 200), sq = tr.boxes.find((q) => q[0] > 200);
  check(ring && Math.abs(ring[0] - 40) < 4 && Math.abs(ring[2] - 160) < 4 && Math.abs(ring[1] - 90) < 4, 'the ring traces where the ring is, within a few pixels', ring && ring.map(Math.round).join(','));
  check(sq && Math.abs(sq[0] - 260) < 4 && Math.abs(sq[2] - 340) < 4, 'the square traces where the square is', sq && sq.map(Math.round).join(','));
  await A(() => { const S = window.__sungfluence; S.doc.photo.silFill = false; S.photoChanged('source'); }); await wait(p);
  const tr2 = await A(() => { const S = window.__sungfluence, id = S.traceSilhouette(); return { id, n: S.doc.stack[id].paths.length, order: S.doc.order.length }; });
  check(tr2.id === tr.id && tr2.order === n0 + 1 && tr2.n === 3, 'tracing again replaces the outline on the same layer (now with the hole: 3 loops)', tr2.n);
  check(await A(() => window.__sungfluence.vectorSVG().includes('<path')), 'the outline is in the SVG export');
  await A(() => { const S = window.__sungfluence; S.doc.photo.silFill = true; S.photoChanged('source'); }); await wait(p);
  check(await A(() => window.__sungfluence.COMMANDS.has('image.silTrace')), 'Image menu has Trace the silhouette to a vector outline');

  // ---- Liquify: Freeze and Thaw, Smooth, pressure ----
  const field = (strokes) => A((L) => {
    const S = window.__sungfluence; S.doc.photo.liquify = L;
    const F = S.liqCurrent(), i = Math.round(F.gh / 2) * F.gw + Math.round(F.gw * 0.3);
    let tv = 0, sum = 0;
    for (let y = 1; y < F.gh - 1; y++) for (let x = 1; x < F.gw - 1; x++) { const j = y * F.gw + x; tv += Math.abs(F.dx[j] - F.dx[j + 1]) + Math.abs(F.dy[j] - F.dy[j + F.gw]); sum += Math.hypot(F.dx[j], F.dy[j]); }
    return { at: Math.hypot(F.dx[i], F.dy[i]), tv, sum, frozen: S.liqFrozen() };
  }, strokes);
  const bloat = { m: 'bloat', r: 0.1, s: 1, pts: [[0.3, 0.5], [0.3, 0.5], [0.3, 0.5]] };
  const freeze = { m: 'freeze', r: 0.15, s: 1, pts: [[0.3, 0.5], [0.3, 0.5]] };
  const free = await field([bloat]);
  const frozen = await field([freeze, bloat]);
  check(free.at > 0.05 && frozen.at < free.at * 0.05 && frozen.frozen, 'a frozen part does not move under Bloat', free.at.toFixed(3) + ' -> ' + frozen.at.toFixed(4));
  const thawed = await field([freeze, { m: 'thaw', r: 0.15, s: 1, pts: [[0.3, 0.5], [0.3, 0.5], [0.3, 0.5]] }, bloat]);
  check(thawed.at > free.at * 0.8, 'Thaw frees it again', thawed.at.toFixed(3));
  const thawAll = await field([freeze, { m: 'thawAll', r: 0, s: 0, pts: [] }, bloat]);
  check(Math.abs(thawAll.at - free.at) < 1e-6 && !thawAll.frozen, 'Thaw all frees every part');
  const restoreFrozen = await field([bloat, freeze, { m: 'restore', r: 0.2, s: 1, pts: [[0.3, 0.5], [0.3, 0.5], [0.3, 0.5]] }]);
  check(Math.abs(restoreFrozen.at - free.at) < free.at * 0.05, 'Restore leaves a frozen part as it is too');
  const twirl = { m: 'twirlR', r: 0.12, s: 1, pts: [[0.5, 0.5], [0.52, 0.5], [0.54, 0.52], [0.5, 0.55]] };
  const rough = await field([twirl]);
  const smooth = await field([twirl, { m: 'smooth', r: 0.2, s: 1, pts: Array(8).fill([0.52, 0.52]) }]);
  check(smooth.tv < rough.tv * 0.9, 'Smooth relaxes the kinks of a twirl', Math.round(rough.tv) + ' -> ' + Math.round(smooth.tv));
  const hard = await field([{ m: 'push', r: 0.1, s: 1, pts: [[0.3, 0.5, 1], [0.4, 0.5, 1]] }]);
  const soft = await field([{ m: 'push', r: 0.1, s: 1, pts: [[0.3, 0.5, 0.2], [0.4, 0.5, 0.2]] }]);
  check(soft.sum < hard.sum * 0.5 && soft.sum > 0, 'light pen pressure pushes less than full pressure', Math.round(soft.sum) + ' < ' + Math.round(hard.sum));
  check(await A(() => { const S = window.__sungfluence; S.doc.photo.liquify = [{ m: 'freeze', r: 0.1, s: 1, pts: [[0.5, 0.5]] }]; return !S.photoTouched('warp'); }), 'Freeze alone does not count as a change to the photo');

  // ---- Liquify with the mouse: freeze, one undo step per stroke, Thaw all, mesh ----
  await A(() => { const S = window.__sungfluence; S.doc.photo.liquify = []; S.runCommand('image.silhouette'); S.photoChanged('source'); }); await wait(p);
  await A(() => { const S = window.__sungfluence; S.setView('photo'); S.setTool('liquify'); S.ui.liquify.mode = 'freeze'; S.ui.liquify.size = 200; S.ui.liquify.strength = 1; S.buildOptbar && S.buildOptbar(); }); await wait(p);
  const snap = () => A(() => { const c = document.getElementById('art'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) >>> 0; return h; });
  const before = await snap();
  await p.mouse.move(...at(0.25, 0.5)); await p.mouse.down(); await p.mouse.move(...at(0.3, 0.55), { steps: 6 }); await p.mouse.up(); await wait(p);
  const fr = await A(() => { const S = window.__sungfluence; return { n: S.doc.photo.liquify.length, m: S.doc.photo.liquify[0].m, frozen: S.liqFrozen(), red: document.getElementById('overlay').innerHTML.includes('<image'), thaw: [...document.querySelectorAll('#optbar button')].some((b) => b.textContent === 'Thaw all') }; });
  check(fr.n === 1 && fr.m === 'freeze' && fr.frozen, 'a Freeze stroke paints the mask');
  check(fr.red, 'the frozen part shows in red on the canvas');
  check(fr.thaw, 'Thaw all shows in the option bar once a part is frozen');
  check((await snap()) === before, 'freezing does not change the photo');
  await A(() => { window.__sungfluence.ui.liquify.mode = 'bloat'; });
  await p.mouse.move(...at(0.27, 0.5)); await p.mouse.down(); await p.waitForTimeout(400); await p.mouse.up(); await wait(p);
  const mid = await snap();
  await p.mouse.move(...at(0.75, 0.5)); await p.mouse.down(); await p.waitForTimeout(400); await p.mouse.up(); await wait(p);
  check((await snap()) !== mid, 'Bloat outside the frozen part changes the photo');
  await A(() => { const S = window.__sungfluence; S.ui.liquify.mesh = true; S.compose(); });
  check(await A(() => document.getElementById('overlay').innerHTML.includes('stroke-dasharray="1 3"')), 'Mesh draws a light grid over the photo');
  await p.screenshot({ path: __dirname + '/out/pt2-liquify-freeze-mesh.png' });
  await A(() => window.__sungfluence.undo()); await wait(p);
  check(await A(() => window.__sungfluence.doc.photo.liquify.length) === 2, 'undo takes back one stroke');
  await A(() => { const S = window.__sungfluence; S.ui.liquify.mesh = false; S.liqThawAll(); }); await wait(p);
  check(await A(() => !window.__sungfluence.liqFrozen()), 'Thaw all from the bar frees everything');

  // ---- the strokes follow the photo when it turns ----
  await A(() => { const S = window.__sungfluence; S.doc.photo.liquify = [{ m: 'bloat', r: 0.1, s: 1, pts: [[0.2, 0.3]] }]; S.doc.photo.silPick = [0.2, 0.3]; S.rotateImage(1); }); await wait(p);
  const rot = await A(() => { const S = window.__sungfluence; return { pt: S.doc.photo.liquify[0].pts[0], pick: S.doc.photo.silPick }; });
  check(Math.abs(rot.pt[0] - 0.7) < 0.01 && Math.abs(rot.pt[1] - 0.2) < 0.01, 'a Liquify stroke turns with the photo', rot.pt.join(','));
  check(Math.abs(rot.pick[0] - 0.7) < 0.01 && Math.abs(rot.pick[1] - 0.2) < 0.01, 'the picked part turns with the photo', rot.pick.join(','));
  await A(() => { const S = window.__sungfluence; S.doc.photo.liquify = [{ m: 'twirlR', r: 0.1, s: 1, pts: [[0.5, 0.5]] }]; S.flipImage('x'); }); await wait(p);
  check(await A(() => window.__sungfluence.doc.photo.liquify[0].m) === 'twirlL', 'a flip turns Twirl right into Twirl left');
  await A(() => { const S = window.__sungfluence; S.doc.photo.liquify = []; S.doc.photo.silPick = null; S.setTool('hand'); S.photoChanged('source'); }); await wait(p);

  // ---- on the samples: pick and trace, for an artist to look at ----
  for (const [k, fx, fy] of [['cat', 0.5, 0.5], ['coffee', 0.5, 0.55], ['face', 0.5, 0.5], ['rocket', 0.5, 0.5]]) {
    await A((k) => window.__sungfluence.useSample(k), k); await wait(p);
    await A(() => { const S = window.__sungfluence; if (!(S.doc.photo.silhouette > 0)) S.runCommand('image.silhouette'); }); await wait(p);
    await A(([fx, fy]) => { const S = window.__sungfluence; S.doc.photo.silPick = [fx, fy]; S.photoChanged('source'); }, [fx, fy]); await wait(p);
    // the trace waits for the photo job when one is still running, so read the layer afterwards
    await A(() => { const S = window.__sungfluence; S.traceSilhouette(); S.setView('photo'); }); await wait(p);
    const r = await A(() => { const S = window.__sungfluence, P = S.doc.order.filter((id) => S.doc.stack[id] && S.doc.stack[id].paths).flatMap((id) => S.doc.stack[id].paths).filter((q) => q.silTrace); return { n: P.length, nodes: P.reduce((a, q) => a + q.nodes.length, 0) }; });
    check(r.n >= 1 && r.nodes < 4000, k + ': the picked part traces to ' + r.n + ' loop(s), ' + r.nodes + ' points');
    await p.locator('#art').screenshot({ path: __dirname + '/out/pt3-' + k + '.png' });
  }

  // ---- Liquify on a photo: a held brush keeps up, the photo after the stroke is the full one, and a stroke made
  // right after another is still its own undo step ----
  await A(() => window.__sungfluence.useSample('cat')); await wait(p);
  await A(() => { const S = window.__sungfluence; S.setView('photo'); S.setTool('liquify'); Object.assign(S.ui.liquify, { mode: 'twirlL', size: 300, strength: 1, mesh: false }); }); await wait(p);
  const scr = (fx, fy) => A(([fx, fy]) => { const S = window.__sungfluence, [iw, ih] = S.imgSize; return S.toScreen(fx * iw, fy * ih); }, [fx, fy]);
  await A(() => { window.__liqLong = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__liqLong.push(Math.round(e.duration)))).observe({ type: 'longtask' }); });
  await p.mouse.move(...await scr(0.4, 0.4)); await p.mouse.down(); await p.waitForTimeout(2000);
  const held = await A(() => { const L = window.__sungfluence.doc.photo.liquify; return { n: L[L.length - 1].pts.length, long: Math.max(0, ...window.__liqLong) }; });
  await p.mouse.up(); await wait(p);
  // the brush adds a point every 70 ms while the view keeps up. Working the whole photo out again on every point,
  // as before, gave one point in about 170 ms.
  check(held.n >= 18, 'a held Twirl keeps turning the photo smoothly', held.n + ' points in 2 s');
  check(held.long < 220, 'no long pause while the brush is held', held.long + ' ms');
  const stroked = await snap();
  await A(() => window.__sungfluence.photoChanged('source')); await wait(p);
  check((await snap()) === stroked, 'after the stroke the photo is the full one, as when it is worked out again');
  const lens = () => A(() => window.__sungfluence.doc.photo.liquify.map((s) => s.pts.length).join(','));
  await A(() => { window.__sungfluence.ui.liquify.mode = 'bloat'; });
  await p.mouse.move(...await scr(0.3, 0.65)); await p.mouse.down(); await p.waitForTimeout(300); await p.mouse.up();
  await p.waitForTimeout(100);
  await p.mouse.move(...await scr(0.7, 0.65)); await p.mouse.down(); await p.waitForTimeout(800); await p.mouse.up(); await wait(p);
  const both = await lens();
  await A(() => window.__sungfluence.undo()); await wait(p);
  const one = await lens();
  check(one === both.split(',').slice(0, -1).join(','), 'a stroke started right after another is one undo step', both + ' -> ' + one);
  // undo and redo of a stroke work the photo out in short slices, as after the stroke, and give the same photo.
  // Working it out in one go stopped the window for about 400 ms. Both start from a timer, so the work is a task
  // of the page that the long-task observer sees, as with a key or a click.
  const two = await snap();
  await A(() => { window.__liqLong.length = 0; setTimeout(() => window.__sungfluence.undo(), 0); }); await wait(p);
  const undone = await snap();
  await A(() => { setTimeout(() => window.__sungfluence.redo(), 0); }); await wait(p);
  const redone = await snap(), stepLong = await A(() => Math.max(0, ...window.__liqLong));
  check(undone === stroked && redone === two, 'undo and redo of a stroke give its photo back');
  check(stepLong < 220, 'no long pause on undo or redo of a stroke', stepLong + ' ms');
  // a strong twirl at the edge sends mesh lines past the photo: the mesh is cut at the artboard
  await A(() => { const S = window.__sungfluence; Object.assign(S.ui.liquify, { mode: 'twirlR', size: 500, mesh: true }); });
  await p.mouse.move(...await scr(0.97, 0.5)); await p.mouse.down(); await p.waitForTimeout(1000); await p.mouse.up(); await wait(p);
  const clip = await A(() => { const g = window.__sungfluence.artGeom(), r = document.querySelector('#overlay #liqClip rect'); return r ? { x: +r.getAttribute('x'), y: +r.getAttribute('y'), w: +r.getAttribute('width'), h: +r.getAttribute('height'), m: g.m, W: g.W, H: g.H } : null; });
  check(!!clip && clip.w > 0 && clip.x >= clip.m - 0.5 && clip.y >= clip.m - 0.5 && clip.x + clip.w <= clip.m + clip.W + 0.5 && clip.y + clip.h <= clip.m + clip.H + 0.5, 'the mesh stays inside the artboard', JSON.stringify(clip));
  await p.screenshot({ path: __dirname + '/out/pt4-liquify-edge-mesh.png' });

  // Trace pressed right after a stroke traces the photo the stroke left. While the photo is worked out after the
  // stroke, the copy Trace reads still shows the photo before it, so Trace waits for it.
  const traced = () => A(() => JSON.stringify(window.__sungfluence.doc.lines.paths.filter((q) => q.traced).map((q) => q.nodes.map((d) => [Math.round(d.x), Math.round(d.y)]))));
  await A(() => { const S = window.__sungfluence; Object.assign(S.ui.liquify, { mode: 'twirlL', size: 400, mesh: false }); S.traceNow(); }); await wait(p);
  const traceBefore = await traced();
  await p.mouse.move(...await scr(0.5, 0.45)); await p.mouse.down(); await p.waitForTimeout(800);
  await A(() => { document.addEventListener('pointerup', () => setTimeout(() => { window.__relJobs = Object.keys(window.__sungfluence.jobs).join(','); window.__sungfluence.traceNow(); }, 0), { once: true, capture: true }); });
  await p.mouse.up(); await wait(p);
  const traceFast = await traced(), relJobs = await A(() => window.__relJobs);
  await A(() => window.__sungfluence.traceNow()); await wait(p);
  check(/liquify/.test(relJobs) && traceFast !== traceBefore && traceFast === await traced(), 'Trace pressed right after a stroke traces the bent photo', 'jobs then: ' + relJobs);

  // a stroke started while an undo of many strokes is still being worked out: the field of the strokes before it is
  // not at hand, so it is worked out in short slices while the stroke waits. Working it out at once stopped the
  // window for about 400 ms. The photo is the same as with every stroke worked out afresh in a new window.
  await A(() => {
    const S = window.__sungfluence; S.doc.photo.liquify = [];
    for (let i = 0; i < 16; i++) {
      const pts = []; for (let j = 0; j < 80; j++) pts.push([+(0.15 + 0.04 * (i % 8) + 0.003 * j).toFixed(5), +(0.25 + 0.15 * (i % 4)).toFixed(5)]);
      S.doc.photo.liquify.push({ m: ['twirlL', 'bloat', 'twirlR', 'pucker'][i % 4], r: 0.2, s: 0.5, pts });
      S.commitHistory();
    }
    S.photoChanged('source');
  }); await wait(p);
  await A(() => { Object.assign(window.__sungfluence.ui.liquify, { mode: 'push', size: 200, strength: 1 }); });
  const [px, py] = await scr(0.5, 0.8);
  await p.mouse.move(px, py);
  // three presses of undo, each its own task as from the keyboard, then the stroke at once
  await A(() => new Promise((res) => { const S = window.__sungfluence; window.__liqLong.length = 0; window.__jl = S.jobLog.length; let n = 0; const u = () => { S.undo(); if (++n < 3) setTimeout(u, 0); else res(); }; setTimeout(u, 0); }));
  await p.mouse.down();
  for (let i = 1; i <= 10; i++) { await p.mouse.move(px + i * 6, py - i * 2); await p.waitForTimeout(40); }
  await p.mouse.up(); await wait(p);
  const deep = await A(() => ({ long: Math.max(0, ...window.__liqLong), jobs: window.__sungfluence.jobLog.slice(window.__jl).join('>'), n: window.__sungfluence.doc.photo.liquify.length }));
  check(deep.n === 14 && deep.long < 220, 'a stroke started while an undo is worked out has no long pause', deep.long + ' ms, ' + deep.n + ' strokes, jobs ' + deep.jobs);
  const look = () => { const S = window.__sungfluence, F = S.liqCurrent(), s = S.src; let a = 0, z = 0, h = 0; for (let i = 0; i < F.dx.length; i++) { a += Math.abs(F.dx[i]) + Math.abs(F.dy[i]); z += F.fz[i]; } for (let i = 0; i < s.lum.length; i += 3) h = (h * 31 + Math.round(s.lum[i] * 1000)) >>> 0; return a.toFixed(4) + '/' + z.toFixed(4) + '/' + h; };
  const here = await A(look), proj = await A(() => JSON.stringify(window.__sungfluence.projectData()));
  const q = await ctx.newPage();
  await q.goto(require('url').pathToFileURL(path.resolve(__dirname, '../src/index.html')).href);
  await q.waitForTimeout(1500);
  await q.evaluate((d) => { window.__sungfluence.prefs.reveal = 'none'; return window.__sungfluence.openProject(JSON.parse(d)); }, proj); await wait(q);
  const fresh = await q.evaluate(look);
  await q.close();
  check(here === fresh, 'the photo after it is the same as every stroke worked out afresh', here + ' / ' + fresh);
  await A(() => { const S = window.__sungfluence; S.ui.liquify.mesh = false; S.setTool('hand'); });

  check(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? fails + ' photo tools checks failed' : 'all photo tools checks passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
