# Spines note format, version 1

Spines stores each book as one Markdown file. Everything it knows lives in the note's YAML properties (frontmatter). The body is yours: Spines shows it as the book's notes and only changes it when you edit notes in Spines.

The format is meant to be read and written by other tools too: Obsidian Bases, Dataview, scripts, other apps. If you build something on it, you don't need to ask.

## Which notes are books

A note is a book if its `tags` property includes `book` (`#book` also works).

The Obsidian plugin also treats notes inside the configured books folder (default `Books/`) as books when they have an `author` or `status` property.

## Properties

| Property | Type | Meaning |
| --- | --- | --- |
| `title` | text | Title. Falls back to the file name. |
| `author` | text | One or more authors, comma-separated. `[[Wikilinks]]` are fine. |
| `status` | text | `to-read`, `reading`, `read` or `wishlist`. Anything else reads as `to-read`. Spines also understands `finished`, `done`, `in-progress`, `current`, `want`, `wish`. |
| `rating` | number | 1 to 5. Absent means not rated. |
| `genre` | text | Free text. |
| `pages` | number | Total pages. |
| `page` | number | The page you're on. |
| `started` | date | `YYYY-MM-DD`. Set automatically when you start reading. |
| `finished` | date | `YYYY-MM-DD`. Set automatically when you mark it read. |
| `copies` | number | How many copies you own. Absent means one. |
| `lent_to` | text | Who has it now. Absent means it's home. |
| `lent_on` | date | When they borrowed it. |
| `loans` | list of text | Past loans, one per item: `Name \| lent-date \| returned-date`. |
| `priority` | text | Wishlist only: `must` or `maybe`. |
| `price` | number | Wishlist only. Currency is a display setting, not stored. |
| `isbn` | text | ISBN-10 or ISBN-13. Quote it so YAML keeps leading zeros. |
| `cover` | text | An image URL, or a vault image like `"[[covers/jane-eyre.jpg]]"`. |
| `spine` | text | Optional hex colour for the spine, e.g. `"#1f4d3a"`. |
| `added` | date | When the book joined your shelf. |
| `tags` | list | Must include `book`. Other tags are kept. |

Rules Spines follows when it writes:

- It only touches the properties above. Anything else you add stays exactly as it is.
- Empty values are removed rather than written as blanks, so `file.hasProperty("lent_to")` means "currently lent out".
- Dates are always `YYYY-MM-DD` in local time.
- New notes are named after the title (unsafe characters removed) and placed in the books folder. Renaming a note never breaks anything; Spines identifies notes by path only for the current session.

## Example

```markdown
---
title: Pride and Prejudice
author: Jane Austen
status: read
rating: 5
genre: Classic romance
pages: 480
started: 2026-01-30
finished: 2026-02-14
copies: 2
loans:
  - Arjun | 2026-03-01 | 2026-04-11
isbn: "9780141439518"
cover: https://covers.openlibrary.org/b/isbn/9780141439518-L.jpg
added: 2026-01-01
tags:
  - book
  - classics
---

Re-read every winter.
```

## Bases

`vault-template/Spines.base` is a ready-made [Bases](https://obsidian.md/help/bases) file over these notes, with these views:

- **Shelf**: cards with covers, everything except the wishlist.
- **Reading now**: page, pages and a progress formula.
- **To read**
- **Read**: ratings and finish dates.
- **Lent out**: who has what, since when.
- **Wishlist**: cards with priority and price.

## Versioning

This is version 1. Future versions will only add optional properties; existing notes will keep working.
