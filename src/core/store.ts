/**
 * A Store turns a set of Markdown files into a live list of books.
 * Backends supply the files: an Obsidian vault, a folder on disk opened in the
 * browser, or a library kept in the browser itself.
 */
import { Book, fileNameFor, newBook, parseNote, patchNote, replaceBody, serializeBook } from "./book";
import type { LookupResult } from "./lookup";

export interface Backend {
  /** All candidate Markdown files (Spines keeps the ones tagged #book). */
  list(): Promise<{ path: string; text: string }[]>;
  read(path: string): Promise<string>;
  /** Create or overwrite a file. */
  write(path: string, text: string): Promise<void>;
  /** Atomic read-modify-write where the platform supports it. */
  update?(path: string, fn: (text: string) => string): Promise<void>;
  /** Change properties only, leaving the body untouched (Obsidian's processFrontMatter). */
  patchProperties?(path: string, patch: Partial<Book>): Promise<void>;
  remove(path: string): Promise<void>;
  exists(path: string): Promise<boolean>;
  /** Folder new book notes go into, e.g. "Books". Empty string = root. */
  folder: string;
}

export interface Store {
  readonly label: string;
  readonly readOnly?: boolean;
  list(): Book[];
  subscribe(fn: () => void): () => void;
  create(b: Partial<Book>): Promise<Book>;
  update(id: string, patch: Partial<Book>): Promise<void>;
  remove(id: string): Promise<void>;
  /** Re-create a deleted book (undo). */
  restore(b: Book): Promise<void>;
  lookup?(q: string): Promise<LookupResult[]>;
  /** Resolve a cover property (URL, [[image.png]], vault path) to an <img> src. */
  coverSrc?(b: Book): string | null;
  /** Open the underlying note (Obsidian only). */
  openNote?(b: Book): void;
}

export class NoteStore implements Store {
  private books: Book[] = [];
  private fns = new Set<() => void>();
  private loading: Promise<void> | null = null;

  constructor(
    public backend: Backend,
    public label: string,
    private opts: { requireTag?: boolean; lookup?: (q: string) => Promise<LookupResult[]>; coverSrc?: (b: Book) => string | null; openNote?: (b: Book) => void } = {},
  ) {
    if (opts.lookup) this.lookup = opts.lookup;
    if (opts.coverSrc) this.coverSrc = opts.coverSrc;
    if (opts.openNote) this.openNote = opts.openNote;
  }

  lookup?: (q: string) => Promise<LookupResult[]>;
  coverSrc?: (b: Book) => string | null;
  openNote?: (b: Book) => void;

  /** (Re)read every note. Safe to call often; concurrent calls share one load. */
  load(): Promise<void> {
    if (this.loading) return this.loading;
    this.loading = (async () => {
      try {
        const files = await this.backend.list();
        const out: Book[] = [];
        for (const f of files) {
          const b = parseNote(f.path, f.text, { requireTag: this.opts.requireTag });
          if (b) out.push(b);
        }
        this.books = out;
        this.emit();
      } finally {
        this.loading = null;
      }
    })();
    return this.loading;
  }

  list(): Book[] {
    return this.books;
  }

  subscribe(fn: () => void): () => void {
    this.fns.add(fn);
    return () => this.fns.delete(fn);
  }

  private emit() {
    for (const f of this.fns) f();
  }

  private async freePath(title: string): Promise<string> {
    const dir = this.backend.folder ? this.backend.folder.replace(/\/+$/, "") + "/" : "";
    const name = fileNameFor(title).replace(/\.md$/, "");
    let p = `${dir}${name}.md`;
    for (let i = 2; await this.backend.exists(p); i++) p = `${dir}${name} ${i}.md`;
    return p;
  }

  async create(p: Partial<Book>): Promise<Book> {
    const b = newBook({ ...p, id: "" });
    b.id = await this.freePath(b.title || "Untitled book");
    await this.backend.write(b.id, serializeBook(b));
    this.books = [...this.books, b];
    this.emit();
    return b;
  }

  async update(id: string, patch: Partial<Book>): Promise<void> {
    const i = this.books.findIndex((b) => b.id === id);
    if (i < 0) return;
    this.books = this.books.map((b) => (b.id === id ? { ...b, ...patch, id } : b));
    this.emit();
    if (this.backend.patchProperties && this.backend.update) {
      // Obsidian: properties through processFrontMatter, body through process.
      const { notes, ...props } = patch;
      if (Object.keys(props).length) await this.backend.patchProperties(id, props);
      if ("notes" in patch) await this.backend.update(id, (t) => replaceBody(t, notes || ""));
    } else if (this.backend.update) await this.backend.update(id, (t) => patchNote(t, patch));
    else await this.backend.write(id, patchNote(await this.backend.read(id), patch));
  }

  async remove(id: string): Promise<void> {
    this.books = this.books.filter((b) => b.id !== id);
    this.emit();
    await this.backend.remove(id);
  }

  async restore(b: Book): Promise<void> {
    const path = (await this.backend.exists(b.id)) ? await this.freePath(b.title) : b.id;
    const nb = { ...b, id: path };
    await this.backend.write(path, serializeBook(nb));
    this.books = [...this.books, nb];
    this.emit();
  }
}

/** In-memory backend: demos, tests, and the base of the browser library. */
export class MemoryBackend implements Backend {
  files = new Map<string, string>();
  constructor(public folder = "Books", seed: Record<string, string> = {}) {
    for (const [k, v] of Object.entries(seed)) this.files.set(k, v);
  }
  async list() {
    return [...this.files].map(([path, text]) => ({ path, text }));
  }
  async read(p: string) {
    return this.files.get(p) ?? "";
  }
  async write(p: string, t: string) {
    this.files.set(p, t);
    this.changed();
  }
  async remove(p: string) {
    this.files.delete(p);
    this.changed();
  }
  async exists(p: string) {
    return this.files.has(p);
  }
  /** Hook for subclasses that persist. */
  protected changed() {}
}
