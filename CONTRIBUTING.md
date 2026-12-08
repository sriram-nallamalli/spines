# Contributing to Spines

Thanks for helping. Spines is small on purpose, so the bar for a change is: does it help someone keep track of their own books, and does it keep their notes plain and portable?

## Getting set up

```bash
git clone https://github.com/sriram-nallamalli/spines
cd spines
npm install
npm run dev:web   # http://localhost:5173
```

For the plugin, run `npm run build:plugin` and copy `dist/plugin/*` into `<vault>/.obsidian/plugins/spines/` (a test vault is safest).

Before opening a pull request, run:

```bash
npm run check
```

That runs the typechecker, Obsidian's plugin lint rules (`eslint-plugin-obsidianmd`), the tests and both builds. CI runs the same thing.

## Ground rules

- **The note format is a promise.** Don't rename or repurpose a property in `docs/FORMAT.md`. New optional properties are fine; document them in the same pull request.
- **Never lose user data.** Writes must keep properties Spines doesn't know about, and must not touch the note body unless the user edited notes.
- **No HTML strings.** Build DOM with `h()` from `src/ui/dom.ts`. Book data is always set as text. Obsidian's plugin review requires this, and it keeps everyone safe from odd note contents.
- **No new runtime dependencies** without a good reason. The plugin ships as one file.
- **Accessible by default.** Real buttons, labels on inputs, 44px touch targets, visible focus.
- **Plain words in the UI.** "Lend", "Got it back", "Bought it". No jargon.

## Reporting bugs

Open an issue with what you did, what you expected, and what happened. Mention whether you were in the web app or Obsidian, and your browser or Obsidian version. If a note was involved, paste its properties (remove anything private).

## Releasing (maintainers)

1. Bump `version` in `package.json` and `manifest.json`, add the version to `versions.json`, update `CHANGELOG.md`.
2. Commit, then tag with the bare version: `git tag 1.1.0 && git push --tags`.
3. The release workflow builds the plugin and attaches `main.js`, `manifest.json` and `styles.css` to a GitHub release. BRAT users get the update automatically.
