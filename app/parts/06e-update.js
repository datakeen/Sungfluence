/* ===================== Part 6e: telling the desktop app's user that a new version is out ===================== */
/* Desktop app only. Anything that contacts the internet is opt-in, so on the first start a small note asks once.
   With Yes, the app reads the small version file the website publishes (pages/version.json, written by
   scripts/site.js from site/released.txt and CHANGELOG.md, once the files can be downloaded) at most once a day. The desktop shell does the reading
   (main.js, update:check): it asks one fixed address and sends nothing about the user. When the website has a newer
   version, a quiet note says so, with what is new, Download (the SourceForge files page, in the browser) and Later
   (hidden until the version after that). The app never downloads or installs anything.
   Settings > Updates has the switch; Help > Check for updates runs it by hand.
   prefs.updates: 'ask' (not answered yet), 'on' or 'off'. prefs.updateChecked: when the last automatic check ran.
   prefs.updateLater: the version Later hid. The web version at /try has its own notice (pwa.js) and none of this. */
const UPDATE_DOWNLOAD_URL = 'https://sourceforge.net/projects/sungfluence/files/';
const UPDATE_DAY = 24 * 3600 * 1000;
const updateBridge = () => (window.sungfluenceDesktop && typeof window.sungfluenceDesktop.checkVersion === 'function' ? window.sungfluenceDesktop : null);
const updatesWanted = () => prefs.updates === 'on';

/* 3.10.0 is newer than 3.9.2; anything that is not a plain version number is never newer */
function versionCmp(a, b) {
  const pa = /^\d+\.\d+\.\d+$/.test(a || '') ? a.split('.').map(Number) : null, pb = /^\d+\.\d+\.\d+$/.test(b || '') ? b.split('.').map(Number) : null;
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  return 0;
}
/* the version file as the app uses it, whatever the website sent */
function cleanVersionInfo(j) {
  if (!j || typeof j !== 'object' || typeof j.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(j.version)) return null;
  const date = typeof j.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(j.date) ? j.date : '';
  const notes = Array.isArray(j.notes) ? j.notes.filter((s) => typeof s === 'string' && s.trim()).slice(0, 60).map((s) => s.trim().slice(0, 600)) : [];
  return { version: j.version, date, notes };
}
/* the first sentence of a changelog line: its bold lead, such as "Open-source credits." */
function noteHead(s) {
  const m = /^(.+?[.!?])(\s|$)/.exec(s);
  let h = m ? m[1] : s;
  if (h.length > 110) h = h.slice(0, 106).replace(/\s+\S*$/, '') + '…';
  return h;
}
function updateDateText(d) {
  if (!d) return '';
  const t = new Date(d + 'T12:00:00Z');
  return isNaN(t) ? '' : t.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

/* ---------- the note ---------- */
function closeUpdateNote() {
  const n = $('updNote');
  if (!n) return;
  n.classList.remove('on');
  setTimeout(() => n.remove(), 220);
}
function updateNote(kind, build) {
  const old = $('updNote'); if (old) old.remove();
  const n = el('div', 'upd-note'); n.id = 'updNote'; n.dataset.kind = kind;
  n.setAttribute('role', 'status'); n.setAttribute('aria-live', 'polite');
  build(n);
  ($('viewport') || document.body).appendChild(n);
  requestAnimationFrame(() => requestAnimationFrame(() => n.classList.add('on')));
  return n;
}
/* first start: one calm question */
function askUpdates() {
  return updateNote('ask', (n) => {
    n.appendChild(el('p', 'upd-text', 'Check for new versions now and then? SungFluence asks the website for its latest version number and sends nothing about you.'));
    const row = el('div', 'upd-row');
    const yes = optBtn('Yes', () => { prefs.updates = 'on'; savePrefs(); closeUpdateNote(); checkForUpdates(false); }, true);
    const no = optBtn('No', () => { prefs.updates = 'off'; savePrefs(); closeUpdateNote(); toast('No checks. Help → Check for updates runs one when you want.'); });
    yes.id = 'updYes'; no.id = 'updNo';
    row.append(yes, no);
    n.append(row, el('span', 'upd-small', 'You can change this in Settings.'));
  });
}
/* a newer version is out */
function showUpdate(info) {
  return updateNote('new', (n) => {
    n.appendChild(el('b', 'upd-title', 'SungFluence ' + info.version + ' is out'));
    const when = updateDateText(info.date);
    n.appendChild(el('span', 'upd-small', (when ? when + '. ' : '') + 'You have ' + (window.SUNGFLUENCE_VERSION || 'an older version') + '.'));
    if (info.notes.length) {
      const heads = info.notes.map(noteHead);
      const ul = el('ul', 'upd-list');
      heads.slice(0, 3).forEach((h) => ul.appendChild(el('li', null, h)));
      n.appendChild(ul);
      if (heads.length > 3) {
        const more = el('details', 'upd-more');
        more.appendChild(el('summary', null, 'What else is new (' + (heads.length - 3) + ')'));
        const ul2 = el('ul', 'upd-list');
        info.notes.slice(3).forEach((s) => ul2.appendChild(el('li', null, s)));
        more.appendChild(ul2);
        n.appendChild(more);
      }
    }
    const row = el('div', 'upd-row');
    const dl = optBtn('Download', () => { openURL(UPDATE_DOWNLOAD_URL); closeUpdateNote(); }, true);
    dl.id = 'updDownload'; dl.title = 'Opens the SungFluence download page in your browser';
    const later = optBtn('Later', () => { prefs.updateLater = info.version; savePrefs(); closeUpdateNote(); });
    later.id = 'updLater'; later.title = 'Hide this until the next version';
    row.append(dl, later);
    n.appendChild(row);
  });
}

/* ---------- the check ---------- */
let updateBusy = false;
/* byHand: from Help or Settings. It always says what it found; the automatic check only speaks up about news. */
function checkForUpdates(byHand) {
  const bridge = updateBridge();
  if (!bridge || updateBusy) return Promise.resolve(null);
  updateBusy = true;
  if (byHand) toast('Checking for a new version…');
  else { prefs.updateChecked = Date.now(); savePrefs(); }
  return Promise.resolve().then(() => bridge.checkVersion()).catch(() => null).then((raw) => {
    updateBusy = false;
    const info = cleanVersionInfo(raw);
    const mine = window.SUNGFLUENCE_VERSION || '0.0.0';
    if (!info) { if (byHand) toast('Could not reach the SungFluence website. Try again later.'); return null; }
    if (byHand) { prefs.updateChecked = Date.now(); savePrefs(); }
    const newer = versionCmp(info.version, mine) > 0;
    if (newer && (byHand || !prefs.updateLater || versionCmp(info.version, prefs.updateLater) > 0)) { if (byHand) dismissToast(); showUpdate(info); }
    else if (byHand) toast('SungFluence ' + mine + ' is the latest version.');
    return info;
  });
}
/* the automatic check: on, and a day since the last one */
function updateDue(now) { return updatesWanted() && !!updateBridge() && (!(prefs.updateChecked > 0) || (now || Date.now()) - prefs.updateChecked >= UPDATE_DAY || prefs.updateChecked > (now || Date.now())); }
/* The question is not urgent, so it waits for a calm moment: no window open, no job running, and the first-use
   card (Turn this into text art) answered, so a first-time user never sees two new things at once. If that moment
   does not come, the question waits for a later start. */
function updateAskCalm() {
  const shown = (id) => { const e = $(id); return !!e && !e.hidden; };
  return !shown('dlgScrim') && !shown('hud') && !shown('cta') && !Object.keys(jobs).length && !$('updNote');
}
/* at start, after the app has settled */
function updateStart() {
  if (!updateBridge()) return;
  if (prefs.updates !== 'on' && prefs.updates !== 'off') {
    const tryAsk = () => { if (prefs.updates === 'on' || prefs.updates === 'off') return; if (!updateAskCalm()) { setTimeout(tryAsk, 4000); return; } askUpdates(); };
    tryAsk();
  } else if (updateDue()) checkForUpdates(false);
}
if (updateBridge()) {
  command('help.updates', 'Check for updates', () => checkForUpdates(true));
  setTimeout(updateStart, 6000);
  // left open for days, it still checks once a day
  setInterval(() => { if (updateDue()) checkForUpdates(false); }, 3600 * 1000);
}
/* Settings > Updates, in the desktop app only */
function updateSettings(body) {
  if (!updateBridge()) return;
  const s = sec(body, 'Updates');
  const box = { on: updatesWanted() };
  s.appendChild(makeControl(box, T('on', 'Check for new versions now and then', { idp: 'pf-upd-' }), () => {
    prefs.updates = box.on ? 'on' : 'off'; savePrefs();
    const q = $('updNote'); if (q && q.dataset.kind === 'ask') closeUpdateNote();
    if (updateDue()) checkForUpdates(false);
  }));
  s.appendChild(el('span', 'note', 'At most once a day, SungFluence asks its website for the latest version number. It sends nothing about you or your pictures, and never downloads anything by itself.'));
  const b = optBtn('Check now', () => checkForUpdates(true)); b.classList.add('btn-quiet'); b.id = 'updCheckNow';
  s.appendChild(b);
}
if (window.__sungfluence) Object.assign(window.__sungfluence, { checkForUpdates, updateAskCalm, versionCmp, cleanVersionInfo, noteHead, askUpdates, showUpdate, updateDue, updateStart, closeUpdateNote, UPDATE_DOWNLOAD_URL });
