# Releasing a new version

A checklist for maintainers, so every release is complete. Version numbers follow [Semantic Versioning](https://semver.org/): a bug fix raises the last number (3.1.1), a new feature the middle one (3.2.0), and a change that can break old projects or plugins the first one (4.0.0).

## 1. Prepare

1. Pull the latest code: `git pull`.
2. In `CHANGELOG.md`, rename **Unreleased** to the new version and today's date, for example `## [3.2.0] - 2026-12-01`. Add a fresh, empty **Unreleased** section above it, and update the compare links at the bottom.
3. In `package.json`, set `"version"` to the same number.
4. If the app looks different, retake the tutorial pictures: `npm run build`, then `npm run help:shots`.
5. Check that the help pages still match the app (`docs/help`). The style reference and shortcuts are written from the code on every build, so they are always current.
6. If anything from someone else was added or updated (a library, a font, a plugin, data), check that `licenses/third-party.json`, its text in `licenses/` and `NOTICE.md` say so, with the new version. `npm run test:notices` checks it.
7. If a style looks different, redraw the pictures on the website: `npm run build`, then `npm run site:images`. Look at the files in `site/img` and `site/og.jpg` and commit them.

## 2. Check

```bash
npm run build
```

```bash
npm test
```

```bash
npm run test:smoke
```

```bash
npm run test:site
```

Look at the screenshots in `tests/out/`. Open the app (`npm start`) and try the new features once by hand.

## 3. Publish

```bash
git add .
```

```bash
git commit -m "Release 3.2.0"
```

```bash
git push
```

```bash
git tag -a v3.2.0 -m "SungFluence 3.2.0"
```

```bash
git push origin v3.2.0
```

GitHub builds the installers for Windows, macOS and Linux (about 15 minutes) and makes a **draft** release. More about the build: [BUILDING.md](BUILDING.md).

## 4. Announce

1. Open the draft release on GitHub. Paste the version's part of `CHANGELOG.md` as the description. Download one installer and try it.
2. Click **Publish release**.
3. The website and the web app update by themselves after the push to `main` (**Actions → Web app**). The website shows the version from `package.json`.
4. On SourceForge, upload the installers (or let it mirror the GitHub release). Upload `docs/downloads/README.md` into the same folder: SourceForge shows it under the file list. Update the summary if needed.
5. Tell the desktop app that the version is out. Do this only after the installers are on SourceForge. In `site/released.txt`, write the new version number, for example `3.2.0`, then commit and push:

   ```bash
   git commit -am "Announce 3.2.0"
   ```

   ```bash
   git push
   ```

   The website then publishes `version.json`, and desktop apps with update checks on show a note about the new version. Until this step, they see nothing new. `scripts/site.js` skips the file when the version has no dated heading in `CHANGELOG.md`.
