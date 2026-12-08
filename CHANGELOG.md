# Changelog

## 1.0.1 (2026-12-09)

- Passes Obsidian's official plugin lint rules (eslint-plugin-obsidianmd) with no errors; CI now runs them.
- Note edits in Obsidian go through Vault.process and FileManager.processFrontMatter only, so your frontmatter formatting is never rewritten.
- Pop-out window support: elements, timers and focus use the active window.
- UI preferences and the cover-colour cache use Obsidian's per-vault storage.
- Requires Obsidian 1.8.7 or newer.

## 1.0.0 (2026-12-09)

First public release.

- Bookshelf view with spines coloured from each book's cover.
- "Do I already own it?" check by title, author or ISBN.
- To read, Reading (with page progress) and Read, with ratings and notes.
- Lending: who has which book, days out, overdue highlight, WhatsApp reminder, loan history.
- Wishlist with priority, price and a running budget; "Bought it" moves a book to the shelf.
- Add, edit and delete every field, with undo for deletes. Paste many books at once.
- Open Library search for authors, pages, ISBNs and covers.
- Obsidian plugin: shelf view, commands, settings, Bases file generator.
- Web app: open a vault folder, keep a library in the browser with Markdown export and import, or try the demo.
- Note format version 1 (docs/FORMAT.md) and a starter vault.
