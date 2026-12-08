<p align="center">
  <img src="src/web/icon.svg" width="72" alt="" />
</p>

<h1 align="center">Spines</h1>

<p align="center">
  A cozy bookshelf for the books you own, read, lend and want.<br />
  Every book is a plain Markdown note, so it works in Obsidian, in any text editor, and in the browser.
</p>

<p align="center">
  <a href="https://sriram-nallamalli.github.io/spines/"><b>Open the web app</b></a> ·
  <a href="#obsidian-plugin">Install the Obsidian plugin</a> ·
  <a href="docs/FORMAT.md">Note format</a>
</p>

<p align="center">
  <img src="docs/screenshots/shelf.jpg" alt="The Spines shelf: a wooden bookshelf of coloured spines above a grid of book cards with covers, statuses and ratings" width="900" />
</p>

## Why

Spines started as a small app for a friend who had about 30 books, bought one of them twice, lent a few out and forgot to whom, and lost her wishlist every year. It answers four questions:

1. **Do I already own this?** Type a title, author or ISBN before you buy.
2. **What have I read?** To read, Reading (with the page you're on), Read, with ratings and notes.
3. **Who has my books?** Lend a book, see how many days it's been gone, send a polite WhatsApp reminder, keep a history of loans.
4. **What do I want next?** A wishlist with priorities and prices that stays until you tap *Bought it*.

Your books are yours. Nothing goes to a server. Spines stores each book as a Markdown note with properties, the same files Obsidian, Bases, Dataview and plain scripts can read.

## Two ways to use it

| | Web app | Obsidian plugin |
| --- | --- | --- |
| Where | [sriram-nallamalli.github.io/spines](https://sriram-nallamalli.github.io/spines/) | Inside your vault |
| Storage | A folder you pick (your vault works), or this browser with Markdown export | Your vault |
| Install | Nothing | BRAT or manual, see below |
| Covers and lookup | Open Library | Open Library |

Both use the same note format, so you can switch any time or use both on the same vault.

<p align="center">
  <img src="docs/screenshots/book.jpg" alt="A book's detail sheet with cover, status buttons, star rating, reading progress, notes and a lend form" width="640" />
</p>

## Web app

Open **https://sriram-nallamalli.github.io/spines/** and pick one:

- **Open a folder.** Choose your Obsidian vault (or any folder). Spines reads every note tagged `#book` and creates new ones in `Books/`. Works in Chrome, Edge, Arc and Opera on a computer. In Brave, turn on `brave://flags/#file-system-access-api` first.
- **Keep it in this browser.** No setup. Use *Export as Markdown (.zip)* to take your notes anywhere, and *Import* to bring them back.
- **Try the demo.** Fourteen public-domain classics. Nothing is saved.

You can also [download the starter vault](https://sriram-nallamalli.github.io/spines/spines-starter-vault.zip): open it as a vault in Obsidian and everything is set up, including a Bases view.

<p align="center">
  <img src="docs/screenshots/phone.jpg" alt="Spines on a phone" width="260" />
  &nbsp;
  <img src="docs/screenshots/shelf-dark.jpg" alt="Spines in dark mode" width="560" />
</p>

## Obsidian plugin

The plugin adds a **Bookshelf** view to Obsidian (ribbon icon or the command *Spines: Open bookshelf*). It follows your theme's colours and fonts and works on desktop and mobile. Requires Obsidian 1.8.7 or newer.

### Install with BRAT (recommended until it's in the community store)

1. Install **BRAT** from *Settings → Community plugins → Browse*.
2. Run the command *BRAT: Add a beta plugin for testing*.
3. Paste `sriram-nallamalli/spines` and confirm.
4. Turn on **Spines** in *Settings → Community plugins*.

### Install manually

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/sriram-nallamalli/spines/releases/latest).
2. Put them in `<your vault>/.obsidian/plugins/spines/`.
3. Reload Obsidian and turn on **Spines** in *Settings → Community plugins*.

### Commands

| Command | What it does |
| --- | --- |
| Open bookshelf | Opens the shelf in a tab |
| Add a book | Opens the add form, with Open Library search |
| Check if I already own a book | Jumps to the "do I own it?" box |
| Create a Bases view of my books | Writes `Books.base` with Shelf, Reading now, To read, Read, Lent out and Wishlist views |

### Settings

- **Shelf name.** The heading on your shelf, e.g. *Our Books*.
- **Books folder.** Where new notes go (default `Books`). Notes in this folder with an `author` or `status` property count as books even without the tag.
- **Find books anywhere.** Also include `#book` notes outside the folder.
- **Currency.** For wishlist prices (`INR`, `USD`, `EUR`…).
- **Overdue after (days).** Loans older than this turn red.

## The note format

One book is one note. Here is a complete example:

```markdown
---
title: Jane Eyre
author: Charlotte Brontë
status: reading
rating: 4
genre: Gothic romance
pages: 624
page: 212
started: 2026-11-20
lent_to: Riya
lent_on: 2026-12-01
loans:
  - Arjun | 2026-03-01 | 2026-04-11
isbn: "9780141441146"
cover: https://covers.openlibrary.org/b/isbn/9780141441146-L.jpg
added: 2026-01-01
tags:
  - book
---

Thornfield chapters are the best so far.
```

Every property is optional except the `book` tag. `status` is one of `to-read`, `reading`, `read` or `wishlist`. `cover` can be a URL or a vault image like `"[[jane-eyre.jpg]]"`. Spines leaves any other properties you add alone. The full spec is in [docs/FORMAT.md](docs/FORMAT.md).

### Bases

Run *Create a Bases view of my books* (or copy [`vault-template/Spines.base`](vault-template/Spines.base)) to get a database of the same notes in Obsidian 1.9+: covers as cards, tables for what you're reading, what's lent out and what's on the wishlist.

## Privacy

- No accounts, no analytics, no server. The web app is static files on GitHub Pages.
- Your notes stay in your vault, your folder, or your browser's storage.
- When you search for a book, the search text goes to [Open Library](https://openlibrary.org) and covers load from their image server. Nothing else leaves your device.

## FAQ

**Can I use it on my phone?** Yes. The Obsidian plugin works in Obsidian mobile. The web app works in any mobile browser with *Keep it in this browser*; opening a folder needs a desktop Chromium browser.

**Does it sync?** Spines doesn't sync by itself. If your vault syncs (Obsidian Sync, iCloud, Syncthing, git), your books sync with it.

**I already track books in Obsidian.** If your notes use different property names, rename them to the ones above, or tag them `#book` and add `status`. Spines ignores properties it doesn't know and never removes them.

**Where do the spine colours come from?** From the cover image when the browser can read it, otherwise from a calm palette. Set `spine: "#1f4d3a"` on a note to choose your own.

## Development

Requires Node 20+.

```bash
npm install
npm run dev:web        # web app on http://localhost:5173 with live rebuild
npm run build          # dist/plugin (Obsidian) and dist/web (static site)
npm test               # unit tests for the format, shelf logic and the plugin
npm run lint           # Obsidian's official plugin lint rules
npm run check          # typecheck + lint + tests + build
```

To try the plugin in a vault, build and copy `dist/plugin/*` into `<vault>/.obsidian/plugins/spines/`.

Project layout:

```
src/core      Book model, Markdown/YAML mapping, shelf logic, Open Library lookup, storage
src/ui        The shelf interface (no framework, safe DOM only) and its stylesheet
src/obsidian  Plugin entry, vault storage, settings
src/web       Web app shell, folder and browser storage, import/export
vault-template  Starter vault: example notes and the Bases file
docs          Note format spec and screenshots
```

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

- Book data and covers from [Open Library](https://openlibrary.org), a project of the Internet Archive.
- Typefaces in the web app: [Fraunces](https://fonts.google.com/specimen/Fraunces) and [DM Sans](https://fonts.google.com/specimen/DM+Sans).
- Built for a friend who bought the same book twice.

## License

[MIT](LICENSE) © 2026 Sriram Nallamalli
