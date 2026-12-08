import { describe, expect, it } from "vitest";
import { applyToProperties, fileNameFor, fromProperties, joinNote, parseNote, patchNote, serializeBook, splitNote, newBook } from "../src/core/book";
import { daysSince, findMatches, key, parseList, sameTitle, sortBooks, stats } from "../src/core/shelf";
import { MemoryBackend, NoteStore } from "../src/core/store";
import { lookupBooks } from "../src/core/lookup";

const NOTE = `---
title: Pride and Prejudice
author: "[[Jane Austen]]"
status: read
rating: 5
copies: 2
lent_to: Riya
lent_on: 2026-11-01
loans:
  - Arjun | 2026-01-04 | 2026-02-11
my_own_field: keep me
tags:
  - book
  - classics
---

Loved Lizzie.
`;

describe("note format", () => {
  it("parses properties, wikilinks, loans and body", () => {
    const b = parseNote("Books/Pride and Prejudice.md", NOTE)!;
    expect(b.title).toBe("Pride and Prejudice");
    expect(b.author).toBe("Jane Austen");
    expect(b.status).toBe("read");
    expect(b.rating).toBe(5);
    expect(b.copies).toBe(2);
    expect(b.lentTo).toBe("Riya");
    expect(b.lentOn).toBe("2026-11-01");
    expect(b.loans).toEqual([{ to: "Arjun", on: "2026-01-04", back: "2026-02-11" }]);
    expect(b.notes.trim()).toBe("Loved Lizzie.");
  });

  it("skips notes without the book tag", () => {
    expect(parseNote("x.md", "---\ntitle: Groceries\n---\nmilk")).toBeNull();
    expect(parseNote("x.md", "no frontmatter")).toBeNull();
  });

  it("accepts a single string tag and #hash form", () => {
    expect(parseNote("x.md", "---\ntags: \"#book\"\n---\n")).not.toBeNull();
  });

  it("patches without losing unknown properties or the body", () => {
    const out = patchNote(NOTE, { status: "reading", page: 40, lentTo: undefined, lentOn: undefined });
    const { fm, body } = splitNote(out);
    expect(fm.status).toBe("reading");
    expect(fm.page).toBe(40);
    expect(fm.my_own_field).toBe("keep me");
    expect("lent_to" in fm).toBe(false);
    expect("lent_on" in fm).toBe(false);
    expect(fm.tags).toEqual(["book", "classics"]);
    expect(body.trim()).toBe("Loved Lizzie.");
  });

  it("replaces the body when notes are patched", () => {
    expect(splitNote(patchNote(NOTE, { notes: "New thoughts" })).body.trim()).toBe("New thoughts");
  });

  it("round-trips a new book and adds the tag", () => {
    const b = newBook({ id: "Books/Dune.md", title: "Dune", author: "Frank Herbert", pages: 412, loans: [{ to: "Sam", on: "2026-01-01" }] });
    const text = serializeBook(b);
    expect(text.startsWith("---\ntitle: Dune\nauthor: Frank Herbert\nstatus: to-read\n")).toBe(true);
    const back = parseNote(b.id, text)!;
    expect(back.title).toBe("Dune");
    expect(back.pages).toBe(412);
    expect(back.loans[0]).toEqual({ to: "Sam", on: "2026-01-01", back: undefined });
  });

  it("normalises loose status words and clamps ratings", () => {
    const b = fromProperties("a", { status: "Finished", rating: 9, copies: 0 });
    expect(b.status).toBe("read");
    expect(b.rating).toBe(5);
    expect(b.copies).toBe(1);
    expect(fromProperties("a", { status: "want" }).status).toBe("wishlist");
  });

  it("keeps an existing tag list when adding book", () => {
    const fm: Record<string, unknown> = { tags: ["fiction"] };
    applyToProperties(fm, { title: "X" });
    expect(fm.tags).toEqual(["fiction", "book"]);
  });

  it("makes safe file names", () => {
    expect(fileNameFor('What/If? "Really": Yes')).toBe("What If Really Yes.md");
    expect(fileNameFor("")).toBe("Untitled book.md");
  });

  it("joins with properties in a friendly order", () => {
    expect(joinNote({ tags: ["book"], title: "A", zzz: 1 }, "")).toBe("---\ntitle: A\ntags:\n  - book\nzzz: 1\n---\n");
  });
});

describe("shelf helpers", () => {
  const books = [
    newBook({ id: "1", title: "The Alchemist", author: "Paulo Coelho", status: "read", finished: "2026-03-02", rating: 3 }),
    newBook({ id: "2", title: "One Hundred Years of Solitude", author: "Gabriel García Márquez", status: "reading", pages: 400, page: 200 }),
    newBook({ id: "3", title: "Pachinko", author: "Min Jin Lee", lentTo: "Jeevan" }),
    newBook({ id: "4", title: "Voyager", author: "Diana Gabaldon", status: "wishlist", price: 499 }),
    newBook({ id: "5", title: "Emma", author: "Jane Austen", isbn: "9780141439587" }),
  ];

  it("normalises keys", () => {
    expect(key("The Alchémist!")).toBe("alchemist");
  });

  it("finds duplicates by title, accent-free author and ISBN", () => {
    expect(findMatches(books, "alchemist").map((b) => b.id)).toEqual(["1"]);
    expect(findMatches(books, "marquez").map((b) => b.id)).toEqual(["2"]);
    expect(findMatches(books, "978-0-14-143958-7").map((b) => b.id)).toEqual(["5"]);
    expect(findMatches(books, "zz")).toEqual([]);
    expect(sameTitle(books, "pachinko")?.id).toBe("3");
  });

  it("counts stats", () => {
    const s = stats(books, 2026);
    expect(s).toMatchObject({ owned: 4, read: 1, reading: 1, toRead: 2, readThisYear: 1, lent: 1, wishlist: 1, wishlistBudget: 499 });
  });

  it("sorts", () => {
    expect(sortBooks(books, "title")[0].title).toBe("The Alchemist");
    expect(sortBooks(books, "progress")[0].id).toBe("2");
    expect(sortBooks(books, "author")[0].author).toBe("Jane Austen");
  });

  it("counts days", () => {
    expect(daysSince("2026-01-01", "2026-01-31")).toBe(30);
    expect(daysSince(undefined)).toBeNull();
  });

  it("parses pasted lists", () => {
    expect(parseList("1. Dune - Frank Herbert (read)\nEmma by Jane Austen\nVoyager – Diana Gabaldon (wish)")).toEqual([
      { title: "Dune", author: "Frank Herbert", status: "read" },
      { title: "Emma", author: "Jane Austen", status: "to-read" },
      { title: "Voyager", author: "Diana Gabaldon", status: "wishlist" },
    ]);
  });
});

describe("NoteStore", () => {
  it("creates, updates, removes and restores notes", async () => {
    const be = new MemoryBackend("Books", { "Books/Emma.md": "---\ntitle: Emma\ntags: [book]\n---\n", "Daily/2026-01-01.md": "hi" });
    const s = new NoteStore(be, "test");
    await s.load();
    expect(s.list().map((b) => b.title)).toEqual(["Emma"]);
    const b = await s.create({ title: "Emma", author: "Jane Austen" });
    expect(b.id).toBe("Books/Emma 2.md");
    await s.update(b.id, { status: "read", rating: 4 });
    expect(be.files.get(b.id)).toContain("status: read");
    await s.remove(b.id);
    expect(be.files.has(b.id)).toBe(false);
    await s.restore({ ...b, status: "read" });
    expect(be.files.get(b.id)).toContain("status: read");
  });
});

describe("lookup", () => {
  it("maps Open Library results", async () => {
    const r = await lookupBooks(async () => ({
      docs: [{ title: "Dune", author_name: ["Frank Herbert"], first_publish_year: 1965, number_of_pages_median: 412, isbn: ["0441013597", "9780441013593"], cover_i: 11481354, subject: ["Science fiction", "Deserts"] }],
    }), "dune");
    expect(r[0]).toEqual({ title: "Dune", author: "Frank Herbert", year: 1965, pages: 412, isbn: "9780441013593", genre: "Science fiction", cover: "https://covers.openlibrary.org/b/id/11481354-L.jpg" });
  });
});
