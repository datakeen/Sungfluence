// Builds the GitHub Pages site into pages/:
//   pages/            the website from site/ (index.html, 404.html, sw.js, site.css, site.js, img/, og.jpg)
//   pages/<name>.html the short guide pages, each from site/guides/<name>.html in the frame site/guides/_page.html
//   pages/try/        the web app: a copy of src/, so run `npm run build` first
//   pages/fonts/      the few fonts the website uses, from src/fonts
//   pages/credits.html, NOTICE.md and licenses/   the open-source notices (scripts/notices.js), linked from the footer
//   pages/version.json  the latest released version, its date and its changelog lines, read by the desktop app's
//                       update check. The version comes from site/released.txt, not package.json (see releasedVersion)
// Run: npm run site. GitHub Actions runs it in .github/workflows/web.yml.
// node scripts/site.js --serve [port] builds it, then serves pages/ at http://localhost:8090/Sungfluence/ the way
// GitHub Pages does: folders open their index.html and a missing address gets 404.html.
// SITE_BASE (default /Sungfluence/) is the path the site is served from; SITE_URL is its full address.
// Uses only Node's standard library. SPDX-License-Identifier: AGPL-3.0-or-later
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const SITE_DIR = path.join(root, 'site');
const SRC = path.join(root, 'src');
const OUT = path.join(root, 'pages');
const BASE = (process.env.SITE_BASE || '/Sungfluence/').replace(/\/?$/, '/');
const SITE = process.env.SITE_URL || 'https://datakeen.github.io' + BASE;
const notices = require('./notices.js');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

/* The version file for the desktop app's update check: the released version (see releasedVersion), the date of its CHANGELOG.md
   heading ("## [4.0.0] - 2026-12-18"), and the lines of that version as plain text, without Markdown marks.
   Without a heading for the version, the date is today and there are no lines. */
function versionInfo(version, changelog) {
  const esc = version.replace(/\./g, '\\.');
  const head = new RegExp('^## \\[' + esc + '\\](?:\\s*-\\s*(\\d{4}-\\d{2}-\\d{2}))?.*$', 'm').exec(changelog || '');
  const notes = [];
  let date = new Date().toISOString().slice(0, 10);
  if (head) {
    if (head[1]) date = head[1];
    const rest = changelog.slice(head.index + head[0].length);
    const end = rest.search(/^## /m);
    const body = end >= 0 ? rest.slice(0, end) : rest;
    let cur = null;
    for (const line of body.split(/\r?\n/)) {
      if (/^[-*] /.test(line)) { cur = line.slice(2); notes.push(cur); continue; }
      if (cur !== null && /^\s+\S/.test(line) && !/^\s*[-*] /.test(line)) { notes[notes.length - 1] += ' ' + line.trim(); continue; }
      cur = null;
    }
  }
  const plain = (t) => t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*|__|`/g, '').replace(/(^|\s)\*([^*\s][^*]*)\*/g, '$1$2').replace(/\s+/g, ' ').trim();
  return { version, date, notes: notes.map(plain).filter(Boolean) };
}

/* The version the desktop app may announce: the one in site/released.txt, set by hand once its installers are on
   SourceForge (docs/RELEASING.md, step 5). package.json is raised before the files exist, and the site is built on
   every push, so it cannot be used here. The version also needs a dated heading in CHANGELOG.md. Otherwise there is
   nothing to announce, and no version.json is written. */
function releasedVersion(text, changelog) {
  const v = String(text || '').trim();
  if (!/^\d+\.\d+\.\d+$/.test(v)) return null;
  const dated = new RegExp('^## \\[' + v.replace(/\./g, '\\.') + '\\]\\s*-\\s*\\d{4}-\\d{2}-\\d{2}', 'm').test(changelog || '');
  return dated ? v : null;
}

// files in site/ that are only for making the pictures, the released version, which only feeds version.json, and
// the guide pages, which are put together below
const SKIP = new Set(['og-card.html', path.join('img', 'lost-cat.txt'), 'released.txt', 'guides']);
const GUIDE_DIR = path.join(SITE_DIR, 'guides');

/* The short guide pages people search for, such as "photo to word cloud". Each file in site/guides (not _page.html)
   starts with a comment of "key: value" lines (title, description, link: the short name in link lists, order),
   followed by the content of the page. They are sorted by order. */
function readGuides() {
  if (!fs.existsSync(GUIDE_DIR)) return [];
  return fs.readdirSync(GUIDE_DIR).filter((f) => /^[a-z0-9-]+\.html$/.test(f)).map((f) => {
    const text = fs.readFileSync(path.join(GUIDE_DIR, f), 'utf8');
    const head = /^<!--([\s\S]*?)-->\r?\n?/.exec(text);
    if (!head) throw new Error('site/guides/' + f + ' has no comment with its title and description');
    const meta = {};
    for (const line of head[1].split(/\r?\n/)) { const m = /^([a-z]+):\s*(.*)$/.exec(line.trim()); if (m) meta[m[1]] = m[2]; }
    for (const k of ['title', 'description', 'link']) if (!meta[k]) throw new Error('site/guides/' + f + ' has no ' + k);
    return { name: f.replace(/\.html$/, ''), title: meta.title, description: meta.description, link: meta.link, order: +meta.order || 99, body: text.slice(head[0].length).replace(/\s+$/, '') };
  }).sort((x, y) => x.order - y.order || x.name.localeCompare(y.name));
}
// the website's own pages, for the sitemap: every page at the top of pages/ that has a canonical address and may be indexed
function sitePages(out) {
  return fs.readdirSync(out).filter((f) => /\.html$/.test(f)).filter((f) => {
    const html = fs.readFileSync(path.join(out, f), 'utf8');
    return /<link rel="canonical"/.test(html) && !/<meta name="robots" content="[^"]*noindex/.test(html);
  }).map((f) => (f === 'index.html' ? '' : f)).sort();
}
const FONTS = ['inter-latin-wght-normal.woff2', 'oswald-latin-wght-normal.woff2', 'playfair-display-latin-wght-normal.woff2', 'jetbrains-mono-latin-400-normal.woff2'];

function build() {
  if (!fs.existsSync(path.join(SRC, 'index.html')) || !fs.existsSync(path.join(SRC, 'app.js'))) throw new Error('src/ is not built. Run npm run build first.');
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const cat = fs.existsSync(path.join(SITE_DIR, 'img', 'lost-cat.txt')) ? fs.readFileSync(path.join(SITE_DIR, 'img', 'lost-cat.txt'), 'utf8').replace(/\n+$/, '') : '';
  // the icon as a data address, for the 404 page: it is served at any depth and also opened from disk, so a file
  // address would miss in one of the two
  const iconData = 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(root, 'app', 'icon.svg'), 'base64');
  // the notice page as HTML: license texts are copied next to it, other files of the project open on GitHub.
  // Wide tables get a box of their own that scrolls on a phone.
  const noticeHtml = notices.noticeHtml((h) => (/^[a-z]+:|^#|^licenses\//.test(h) ? h : 'https://github.com/datakeen/Sungfluence/blob/main/' + h))
    .replace(/<table>/g, '<div class="tbl"><table>').replace(/<\/table>/g, '</table></div>');
  // template-only: what helps only the unbuilt template (site/index.html opened by itself) stays out of pages/
  const guides = readGuides();
  const attr = (s) => esc(s).replace(/"/g, '&quot;');
  // the guide pages as links: in the footer of the home page, and on each guide page the others
  const guideLinks = guides.map((g) => '<a href="' + g.name + '.html">' + esc(g.link) + '</a>').join('');
  const fill = (s) => s.replace(/\{\{GUIDE_LINKS\}\}/g, () => guideLinks).replace(/[ \t]*<!-- template-only[\s\S]*?<!-- \/template-only -->\n?/g, '').replace(/\{\{SITE\}\}/g, SITE).replace(/\{\{BASE\}\}/g, BASE).replace(/\{\{VERSION\}\}/g, pkg.version).replace(/\{\{LOST_CAT\}\}/g, () => esc(cat)).replace(/\{\{ICON_DATA\}\}/g, iconData).replace(/\{\{NOTICE\}\}/g, () => noticeHtml);

  // 1. the website
  let n = 0;
  (function walk(dir, rel) {
    for (const f of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, f), r = rel ? path.join(rel, f) : f;
      if (SKIP.has(r)) continue;
      if (fs.statSync(full).isDirectory()) { walk(full, r); continue; }
      const to = path.join(OUT, r);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      if (/\.(html|xml|txt)$/.test(f)) fs.writeFileSync(to, fill(fs.readFileSync(full, 'utf8')));
      else fs.copyFileSync(full, to);
      n++;
    }
  })(SITE_DIR, '');
  // 1b. the guide pages
  if (guides.length) {
    const frame = fs.readFileSync(path.join(GUIDE_DIR, '_page.html'), 'utf8');
    for (const g of guides) {
      const others = guides.filter((o) => o !== g).map((o) => '<li><a href="' + o.name + '.html">' + esc(o.title) + '</a></li>').join('');
      fs.writeFileSync(path.join(OUT, g.name + '.html'), fill(frame.replace(/\{\{G_BODY\}\}/g, () => g.body).replace(/\{\{GUIDE_LIST\}\}/g, () => others)
        .replace(/\{\{G_TITLE\}\}/g, () => attr(g.title)).replace(/\{\{G_DESC\}\}/g, () => attr(g.description)).replace(/\{\{G_NAME\}\}/g, g.name)));
      n++;
    }
  }
  const left = fs.readdirSync(OUT).filter((f) => /\.html$/.test(f)).filter((f) => /\{\{[A-Z_]+\}\}/.test(fs.readFileSync(path.join(OUT, f), 'utf8')));
  if (left.length) throw new Error('unfilled placeholders in ' + left.join(', '));
  const kept = fs.readdirSync(OUT).filter((f) => /\.html$/.test(f) && /template-only/.test(fs.readFileSync(path.join(OUT, f), 'utf8')));
  if (kept.length) throw new Error('a template-only part was left in ' + kept.join(', '));

  // 2. fonts and icons, from the app
  fs.mkdirSync(path.join(OUT, 'fonts'), { recursive: true });
  for (const f of FONTS) fs.copyFileSync(path.join(SRC, 'fonts', f), path.join(OUT, 'fonts', f));
  fs.copyFileSync(path.join(root, 'app', 'icon.svg'), path.join(OUT, 'icon.svg'));
  fs.copyFileSync(path.join(SRC, 'icons', 'icon-192.png'), path.join(OUT, 'icon-192.png'));
  // the logo in the page header and footer: a small PNG drawn at its real size, much lighter than the full icon
  fs.copyFileSync(path.join(root, 'build', 'icons', '64x64.png'), path.join(OUT, 'icon-64.png'));

  // 2b. the open-source notices and the full license texts, for the fonts above and the web app below
  notices.copyTo(OUT);

  // 3. the web app
  fs.cpSync(SRC, path.join(OUT, 'try'), { recursive: true });
  // on the website, the web app's page gets a title and an address of its own for search engines
  const tryPage = path.join(OUT, 'try', 'index.html');
  fs.writeFileSync(tryPage, fs.readFileSync(tryPage, 'utf8').replace(/<title>[^<]*<\/title>/, () => '<title>SungFluence web app: turn a photo into text art in your browser</title>\n<link rel="canonical" href="' + SITE + 'try/">'));

  // 4. for search engines
  fs.writeFileSync(path.join(OUT, 'robots.txt'), 'User-agent: *\nAllow: /\nSitemap: ' + SITE + 'sitemap.xml\n');
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    sitePages(OUT).reduce((a, u) => a.concat(u ? [u] : ['', 'try/']), []).map((u) => '  <url><loc>' + SITE + u + '</loc></url>\n').join('') + '</urlset>\n');
  // 5. the version file the desktop app reads when update checks are on
  const changelog = fs.existsSync(path.join(root, 'CHANGELOG.md')) ? fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8') : '';
  const relFile = path.join(SITE_DIR, 'released.txt');
  const released = releasedVersion(fs.existsSync(relFile) ? fs.readFileSync(relFile, 'utf8') : '', changelog);
  if (released) fs.writeFileSync(path.join(OUT, 'version.json'), JSON.stringify(versionInfo(released, changelog), null, 2) + '\n');
  else console.log('No version.json: site/released.txt does not name a version with a dated heading in CHANGELOG.md.');
  fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
  console.log('pages/ built: the website (' + n + ' files) at ' + BASE + ', the web app at ' + BASE + 'try/');
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
/* a small static server that answers like GitHub Pages, for trying the site and for tests/site.test.js.
   over: an optional Map of path to text that answers instead of the file, so a test can stand in an old file */
function serve(port, over) {
  const http = require('http');
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let p = decodeURIComponent(url.pathname);
    if (over && over.has(p)) { res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'text/plain', 'Cache-Control': 'no-cache' }); return res.end(over.get(p)); }
    if (p + '/' === BASE) { res.writeHead(301, { Location: BASE }); return res.end(); }
    if (!p.startsWith(BASE)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    let file = path.join(OUT, path.normalize(p.slice(BASE.length)).replace(/^([.][.][\\/])+/, ''));
    if (!file.startsWith(OUT)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
      if (!p.endsWith('/')) { res.writeHead(301, { Location: p + '/' + url.search }); return res.end(); }
      file = path.join(file, 'index.html');
    }
    let status = 200;
    if (!fs.existsSync(file)) { status = 404; file = path.join(OUT, '404.html'); }
    res.writeHead(status, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(port || 0, '127.0.0.1', () => ok(server)));
}

if (require.main === module) {
  build();
  const i = process.argv.indexOf('--serve');
  if (i >= 0) serve(+process.argv[i + 1] || 8090).then((s) => console.log('serving http://localhost:' + s.address().port + BASE));
}
module.exports = { build, serve, versionInfo, releasedVersion, readGuides, sitePages, OUT, BASE, SITE };
