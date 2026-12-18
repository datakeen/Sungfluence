// Telling the desktop app's user that a new version is out (app/parts/06e-update.js, main.js update:check,
// scripts/site.js version.json). The page runs with a stand-in for the desktop bridge, so no request leaves the test.
// Checks: nothing is asked of the website before the person says yes; the first start asks once, in a small note;
// No turns it off; Yes checks; a newer version shows a note with what is new, Download opens the SourceForge files
// page and Later hides it until the next version; the automatic check runs at most once a day; Help > Check for
// updates says what it found; Settings has the switch; the web version has none of it; the version file is built
// from package.json and the changelog. Run `npm run build` first.
// SPDX-License-Identifier: AGPL-3.0-or-later
const { launch } = require('./browser');
const fs = require('fs');
const path = require('path');
fs.mkdirSync(__dirname + '/out', { recursive: true });
let fails = 0;
const check = (ok, msg, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg + (extra !== undefined ? '  (' + extra + ')' : '')); if (!ok) fails++; };
const ROOT = path.resolve(__dirname, '..');
const URL_ = require('url').pathToFileURL(path.join(ROOT, 'src/index.html')).href;
const pkg = require('../package.json');

// a stand-in for preload.js: counts the checks and answers with window.__fakeVersion
const BRIDGE = () => {
  window.__checks = 0; window.__opened = [];
  window.__fakeVersion = null;
  window.sungfluenceDesktop = { setMenu: () => {}, checkVersion: () => { window.__checks++; return Promise.resolve(window.__fakeVersion); } };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.target === '_blank') { window.__opened.push(this.href); return; } return click.call(this); };
};

(async () => {
  // ---- the version file ----
  const site = require('../scripts/site.js');
  const log = '## [Unreleased]\n\n- Not out yet.\n\n## [3.6.0] - 2027-01-10\n\n### Added\n\n- **Bricks.** Art made of\n  bricks, see [Help](docs/help/x.md).\n- `Ctrl` *Shift* B\n\n### Fixed\n\n- A fix.\n\n## [3.5.0] - 2026-12-20\n\n- Older.\n';
  const vi = site.versionInfo('3.6.0', log);
  check(vi.version === '3.6.0' && vi.date === '2027-01-10', 'the version file has the version and the date of its changelog heading', vi.date);
  check(JSON.stringify(vi.notes) === JSON.stringify(['Bricks. Art made of bricks, see Help.', 'Ctrl Shift B', 'A fix.']), 'it has the changelog lines of that version only, as plain text', JSON.stringify(vi.notes));
  check(/^\d{4}-\d{2}-\d{2}$/.test(site.versionInfo('9.9.9', log).date) && !site.versionInfo('9.9.9', log).notes.length, 'a version with no changelog heading gets today and no lines');
  site.build();
  const vf = JSON.parse(fs.readFileSync(path.join(site.OUT, 'version.json'), 'utf8'));
  const rel = fs.readFileSync(path.join(ROOT, 'site', 'released.txt'), 'utf8').trim();
  check(vf.version === rel && Array.isArray(vf.notes), 'npm run site writes pages/version.json for the version in site/released.txt', vf.version + ', ' + vf.notes.length + ' lines');
  check(!fs.existsSync(path.join(site.OUT, 'released.txt')), 'released.txt itself stays off the website');
  check(site.releasedVersion('3.6.0\n', log) === '3.6.0' && site.releasedVersion('3.7.0', log + '## [3.7.0]\n') === null && site.releasedVersion('', log) === null,
    'only a released version with a dated changelog heading is announced');
  const server = await site.serve(0);
  const port = server.address().port;
  const res = await fetch('http://127.0.0.1:' + port + site.BASE + 'version.json');
  check(res.ok && /json/.test(res.headers.get('content-type') || ''), 'the website serves it as JSON');
  server.close();

  // ---- the desktop shell ----
  const main = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8'), preload = fs.readFileSync(path.join(ROOT, 'preload.js'), 'utf8');
  check(/VERSION_URL = 'https:\/\/datakeen\.github\.io\/Sungfluence\/version\.json'/.test(main) && (main.match(/net\.fetch\(/g) || []).length === 1 && /net\.fetch\(VERSION_URL/.test(main),
    'the desktop app reads one fixed address, the website\'s version file');
  check(/credentials: 'omit'/.test(main) && !/headers:[^}]*(Cookie|Authorization)/i.test(main), 'it sends no cookies and nothing about the person');
  check(/headers: \{ Accept: 'application\/json', 'User-Agent': 'SungFluence' \}/.test(main), 'it sends a plain User-Agent, without the system, the processor or the app version');
  check(/checkVersion: \(\) => ipcRenderer\.invoke\('update:check'\)/.test(preload) && !/checkVersion: \([a-z]/.test(preload), 'the page can only ask for the check, with nothing to pass');

  const b = await launch();
  const errs = [];
  const open = async (desktop, theme) => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: theme || 'light' });
    await ctx.route('https://**', (r) => r.abort());
    if (desktop) await ctx.addInitScript(BRIDGE);
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(URL_); await p.waitForTimeout(2200);
    return { ctx, p, A: (fn, arg) => p.evaluate(fn, arg) };
  };

  // ---- first start: one calm question ----
  {
    const { ctx, p, A } = await open(true);
    check(await A(() => !document.getElementById('updNote') && window.__checks === 0), 'nothing shows and nothing is asked in the first seconds');
    await p.waitForTimeout(5500);
    // a first-time user never sees two new things at once: the question waits for the Turn this into text art card
    const cardUp = await A(() => !document.getElementById('cta').hidden);
    check(!cardUp || await A(() => !document.getElementById('updNote')), 'while the first-use card is up, the question waits');
    if (cardUp) { await A(() => [...document.querySelectorAll('#cta button')].find((x) => x.textContent === 'Not now').click()); await p.waitForTimeout(4500); }
    const ask = await A(() => { const n = document.getElementById('updNote'); return n && { kind: n.dataset.kind, text: n.querySelector('.upd-text').textContent, btns: [...n.querySelectorAll('button')].map((x) => x.textContent), checks: window.__checks, inView: n.closest('#viewport') !== null }; });
    check(ask && ask.kind === 'ask' && ask.text === 'Check for new versions now and then? SungFluence asks the website for its latest version number and sends nothing about you.',
      'on the first start a small note asks once, in these words', ask && ask.text);
    check(ask && ask.btns.join() === 'Yes,No' && ask.checks === 0 && ask.inView, 'it has Yes and No, sits over the canvas area, and no check runs before an answer');
    await p.waitForTimeout(400);
    await p.screenshot({ path: __dirname + '/out/updates-ask.png' });
    // while a job runs, the note moves below the progress bar, so Cancel stays in reach, also on a laptop screen
    await p.setViewportSize({ width: 1280, height: 720 }); await p.waitForTimeout(200);
    await A(() => { document.getElementById('hud').hidden = false; }); await p.waitForTimeout(400);
    const hud = await A(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(), n = r('updNote'), h = r('hud');
      return { clear: n.top >= h.bottom || n.left >= h.right || n.right <= h.left, n: [Math.round(n.left), Math.round(n.top)], h: [Math.round(h.right), Math.round(h.bottom)] }; });
    check(hud.clear, 'the note never covers the progress bar and its Cancel button', JSON.stringify(hud));
    await A(() => { document.getElementById('hud').hidden = true; });
    await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(300);
    await p.click('#updNo'); await p.waitForTimeout(400);
    check(await A(() => window.__sungfluence.prefs.updates === 'off' && window.__checks === 0 && !document.getElementById('updNote')), 'No turns checks off and checks nothing');
    // the answer is kept: no question on the next start
    await p.reload(); await p.waitForTimeout(8000);
    check(await A(() => !document.getElementById('updNote') && window.__checks === 0), 'after No, the next start neither asks nor checks');
    // Help > Check for updates still works by hand
    await A(() => { window.__fakeVersion = { version: window.SUNGFLUENCE_VERSION, date: '2026-12-01', notes: [] }; window.__sungfluence.runCommand('help.updates'); });
    await p.waitForTimeout(500);
    check(await A(() => window.__checks === 1 && /is the latest version\./.test(document.getElementById('toast').textContent)), 'Help > Check for updates says when this is the latest version',
      await A(() => document.getElementById('toast').textContent));
    await A(() => { window.__fakeVersion = null; window.__sungfluence.runCommand('help.updates'); }); await p.waitForTimeout(500);
    check(await A(() => /Could not reach the SungFluence website/.test(document.getElementById('toast').textContent)), 'and says so calmly when the website cannot be reached');
    const helpItems = await A(() => { const m = window.__sungfluence.COMMANDS; return m.has('help.updates') && m.get('help.updates').label; });
    check(helpItems === 'Check for updates', 'Help has Check for updates', helpItems);
    await A(() => window.__sungfluence.openAbout ? window.__sungfluence.openAbout() : window.__sungfluence.runCommand('help.about')); await p.waitForTimeout(300);
    check(await A(() => { const b = document.getElementById('aboutUpdates'); return !!b && b.textContent === 'Check for updates'; }), 'About, next to the version, has Check for updates too');
    await A(() => document.getElementById('dlgScrim').click());
    await ctx.close();
  }

  // ---- Yes, a newer version, Download and Later ----
  {
    const { ctx, p, A } = await open(true);
    await A(() => { window.__fakeVersion = { version: '9.9.9', date: '2027-03-04', notes: ['Bricks. Art made of bricks and stones, with mortar.', 'Faster export. PNG export is twice as fast.', 'Calmer start.', 'Fourth thing. More words here.', 'Fifth thing.'] }; });
    await p.waitForTimeout(5500);
    if (await A(() => !document.getElementById('cta').hidden)) { await A(() => [...document.querySelectorAll('#cta button')].find((x) => x.textContent === 'Not now').click()); await p.waitForTimeout(4500); }
    await p.click('#updYes'); await p.waitForTimeout(700);
    const n = await A(() => { const n = document.getElementById('updNote'); return n && { kind: n.dataset.kind, title: n.querySelector('.upd-title').textContent, small: n.querySelector('.upd-small').textContent,
      list: [...n.querySelectorAll(':scope > .upd-list li')].map((x) => x.textContent), more: n.querySelector('details summary') && n.querySelector('details summary').textContent,
      btns: [...n.querySelectorAll('.upd-row button')].map((x) => x.textContent), on: window.__sungfluence.prefs.updates, checks: window.__checks }; });
    check(n && n.on === 'on' && n.checks === 1, 'Yes turns checks on and checks right away');
    check(n && n.kind === 'new' && n.title === 'SungFluence 9.9.9 is out', 'a newer version shows "SungFluence X.Y.Z is out"', n && n.title);
    check(n && /^March 4, 2027\. You have /.test(n.small), 'with its date and the version in use', n && n.small);
    check(n && n.list.join('|') === 'Bricks.|Faster export.|Calmer start.' && n.more === 'What else is new (2)', 'what is new shows as three short lines, the rest folded', n && (n.list.join('|') + ' / ' + n.more));
    check(n && n.btns.join() === 'Download,Later', 'with two buttons: Download and Later');
    await p.screenshot({ path: __dirname + '/out/updates-new.png' });
    await p.click('#updDownload'); await p.waitForTimeout(400);
    check(await A(() => window.__opened.join() === 'https://sourceforge.net/projects/sungfluence/files/' && !document.getElementById('updNote')), 'Download opens the SourceForge files page in the browser and nothing is downloaded',
      await A(() => window.__opened.join()));
    // once a day at most
    check(await A(() => !window.__sungfluence.updateDue()), 'right after a check, the next one is not due');
    check(await A(() => window.__sungfluence.updateDue(window.__sungfluence.prefs.updateChecked + 25 * 3600 * 1000)), 'a day later it is');
    await A(() => { const k = 'sungfluence-prefs-v1', o = JSON.parse(localStorage.getItem(k)); o.updateChecked = Date.now() - 2 * 3600 * 1000; localStorage.setItem(k, JSON.stringify(o)); });
    await p.reload(); await p.waitForTimeout(7500);
    check(await A(() => window.__checks === 0), 'a start within the same day does not check again');
    // Later hides it until the next version
    await A(() => { window.__fakeVersion = { version: '9.9.9', date: '2027-03-04', notes: [] }; return window.__sungfluence.checkForUpdates(false); }); await p.waitForTimeout(400);
    await p.click('#updLater'); await p.waitForTimeout(400);
    check(await A(() => window.__sungfluence.prefs.updateLater === '9.9.9' && !document.getElementById('updNote')), 'Later hides the note');
    await A(() => window.__sungfluence.checkForUpdates(false)); await p.waitForTimeout(400);
    check(await A(() => !document.getElementById('updNote')), 'the same version does not come back');
    await A(() => { window.__fakeVersion = { version: '9.10.0', date: '', notes: [] }; return window.__sungfluence.checkForUpdates(false); }); await p.waitForTimeout(400);
    check(await A(() => { const n = document.getElementById('updNote'); return n && n.querySelector('.upd-title').textContent === 'SungFluence 9.10.0 is out' && !n.querySelector('.upd-list'); }), 'the next version shows again, even without notes');
    // a broken or odd file shows nothing
    await A(() => { window.__sungfluence.closeUpdateNote(); window.__fakeVersion = { version: '<b>10</b>', notes: 'x' }; return window.__sungfluence.checkForUpdates(false); }); await p.waitForTimeout(400);
    check(await A(() => !document.getElementById('updNote')), 'a version file that is not a plain version number is ignored');
    check(await A(() => { const s = window.__sungfluence; return s.versionCmp('3.10.0', '3.9.2') === 1 && s.versionCmp('3.5.0', '3.5.0') === 0 && s.versionCmp('3.4.1', '3.5.0') === -1; }), 'versions compare by number, so 3.10.0 is newer than 3.9.2');
    // Settings has the switch
    await A(() => window.__sungfluence.openSettings()); await p.waitForTimeout(300);
    const st = await A(() => { const t = [...document.querySelectorAll('#dlg .sec-t')].find((x) => x.textContent === 'Updates'); const s = t && t.closest('.sec'); const box = document.getElementById('c-pf-upd-on');
      return s && { on: box && box.checked, note: s.querySelector('.note').textContent, check: !!document.getElementById('updCheckNow') }; });
    check(st && st.on === true && /sends nothing about you/.test(st.note) && st.check, 'Settings > Updates has the switch, says what it sends, and a Check now button');
    await p.evaluate(() => document.getElementById('c-pf-upd-on').scrollIntoView());
    await p.screenshot({ path: __dirname + '/out/updates-settings.png' });
    await p.click('#c-pf-upd-on'); await p.waitForTimeout(200);
    check(await A(() => window.__sungfluence.prefs.updates === 'off'), 'the switch turns checks off');
    await ctx.close();
  }

  // ---- dark theme, on a picture ----
  {
    const { ctx, p, A } = await open(true, 'dark');
    await A(() => { window.__sungfluence.prefs.updates = 'on'; window.__sungfluence.useSample('cat'); });
    await p.waitForTimeout(2500);
    await A(() => window.__sungfluence.showUpdate({ version: '3.6.0', date: '2027-01-10', notes: ['Bricks. Art made of bricks.', 'Stones. Art made of stones.', 'Tiles. Art made of tiles.', 'A fix.'] }));
    await p.waitForTimeout(500);
    const r = await A(() => { const n = document.getElementById('updNote').getBoundingClientRect(), v = document.getElementById('viewport').getBoundingClientRect(); const c = document.getElementById('cta'), cr = c && !c.hidden ? c.getBoundingClientRect() : null;
      return { w: n.width, inside: n.right <= v.right && n.bottom <= v.bottom && n.left >= v.left && n.top >= v.top, cta: !!cr, clear: !cr || n.bottom <= cr.top || n.left >= cr.right || n.right <= cr.left }; });
    check(r.inside && r.w <= 331, 'the note is small and stays inside the canvas area', JSON.stringify(r));
    check(r.cta && r.clear, 'it never covers the Turn this into text art card');
    await p.screenshot({ path: __dirname + '/out/updates-dark-cat.png' });
    await ctx.close();
  }

  // ---- the web version has none of it ----
  {
    const { ctx, p, A } = await open(false);
    await p.waitForTimeout(6500);
    const w = await A(() => ({ note: !!document.getElementById('updNote'), cmd: window.__sungfluence.COMMANDS.has('help.updates') }));
    await A(() => window.__sungfluence.openSettings()); await p.waitForTimeout(200);
    const sec = await A(() => [...document.querySelectorAll('#dlg .sec-t')].some((x) => x.textContent === 'Updates'));
    await A(() => window.__sungfluence.runCommand('help.about')); await p.waitForTimeout(200);
    const aboutBtn = await A(() => !!document.getElementById('aboutUpdates'));
    check(!w.note && !w.cmd && !sec && !aboutBtn, 'the web version shows no question, no Check for updates and no Updates settings');
    await ctx.close();
  }

  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'all update checks passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
