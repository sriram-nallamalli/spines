/**
 * The Spines book model and its mapping to Markdown + YAML properties.
 *
 * One book = one Markdown note. Everything Spines knows lives in the note's
 * properties (YAML frontmatter), so the same files work in Obsidian, Bases,
 * Dataview, any text editor, or a script. See docs/FORMAT.md.
 */
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";

export type Status = "to-read" | "reading" | "read" | "wishlist";
export const STATUSES: Status[] = ["to-read", "reading", "read", "wishlist"];
export const STATUS_LABEL: Record<Status, string> = {
  "to-read": "To read",
  reading: "Reading",
  read: "Read",
  wishlist: "Wishlist",
};

export interface Loan {
  to: string;
  on?: string;
  back?: string;
}

export interface Book {
  /** Stable id. In a vault this is the file path. */
  id: string;
  title: string;
  author: string;
  status: Status;
  rating: number;
  genre: string;
  pages?: number;
  page?: number;
  started?: string;
  finished?: string;
  copies: number;
  lentTo?: string;
  lentOn?: string;
  loans: Loan[];
  priority?: "must" | "maybe";
  price?: number;
  isbn?: string;
  cover?: string;
  spine?: string;
  added?: string;
  /** Markdown body of the note (your notes about the book). */
  notes: string;
}

/** Property names as written in the note. Keep in sync with docs/FORMAT.md. */
export const KEYS = {
  title: "title",
  author: "author",
  status: "status",
  rating: "rating",
  genre: "genre",
  pages: "pages",
  page: "page",
  started: "started",
  finished: "finished",
  copies: "copies",
  lentTo: "lent_to",
  lentOn: "lent_on",
  loans: "loans",
  priority: "priority",
  price: "price",
  isbn: "isbn",
  cover: "cover",
  spine: "spine",
  added: "added",
} as const;

export const BOOK_TAG = "book";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function today(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function isDate(s: unknown): s is string {
  return typeof s === "string" && DATE.test(s);
}

/** Obsidian may hand back dates as strings or Date objects; YAML libs too. */
function asDate(v: unknown): string | undefined {
  if (v instanceof Date && !isNaN(+v)) return v.toISOString().slice(0, 10);
  if (typeof v === "string") {
    const s = v.trim().slice(0, 10);
    return DATE.test(s) ? s : undefined;
  }
  return undefined;
}

function asText(v: unknown): string {
  if (v == null) return "";
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).join(", ");
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (v instanceof Date) return isNaN(+v) ? "" : v.toISOString().slice(0, 10);
  return "";
}

function asNum(v: unknown): number | undefined {
  if (v === "" || v == null) return undefined;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[^\d.]/g, "")) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** Strip [[wikilink]] brackets for display, keep alias if present. */
export function unlink(s: string): string {
  return s.replace(/\[\[([^\]|]+)(\|([^\]]+))?\]\]/g, (_m: string, a: string, _b?: string, alias?: string) => alias || a);
}

function normStatus(v: unknown): Status {
  const s = asText(v).toLowerCase().replace(/[\s_]+/g, "-");
  if (s === "read" || s === "finished" || s === "done") return "read";
  if (s === "reading" || s === "in-progress" || s === "current") return "reading";
  if (s === "wishlist" || s === "wish" || s === "want" || s === "to-buy") return "wishlist";
  return "to-read";
}

/** Loans are stored as a list of short strings: "Riya | 2026-01-04 | 2026-02-11". */
export function parseLoan(v: unknown): Loan | null {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    const to = asText(o.to);
    return to ? { to, on: asDate(o.on), back: asDate(o.back) } : null;
  }
  const parts = asText(v).split("|").map((x) => x.trim());
  if (!parts[0]) return null;
  return { to: unlink(parts[0]), on: asDate(parts[1]), back: asDate(parts[2]) };
}

export function formatLoan(l: Loan): string {
  return [l.to, l.on || "", l.back || ""].join(" | ").replace(/( \| )+$/, "");
}

export function hasBookTag(fm: Record<string, unknown> | null | undefined): boolean {
  if (!fm) return false;
  const t = fm.tags ?? fm.tag;
  const list = Array.isArray(t) ? t : typeof t === "string" ? t.split(/[,\s]+/) : [];
  return list.some((x) => String(x).replace(/^#/, "").toLowerCase() === BOOK_TAG);
}

/** Build a Book from a note's frontmatter object and body. */
export function fromProperties(
  id: string,
  fm: Record<string, unknown>,
  notes = "",
  fallbackTitle = "",
): Book {
  const pr = asText(fm[KEYS.priority]).toLowerCase();
  const loans = (Array.isArray(fm[KEYS.loans]) ? (fm[KEYS.loans] as unknown[]) : fm[KEYS.loans] ? [fm[KEYS.loans]] : [])
    .map(parseLoan)
    .filter((x): x is Loan => !!x);
  const rating = asNum(fm[KEYS.rating]) ?? 0;
  return {
    id,
    title: unlink(asText(fm[KEYS.title])) || fallbackTitle || "Untitled",
    author: unlink(asText(fm[KEYS.author])),
    status: normStatus(fm[KEYS.status]),
    rating: Math.max(0, Math.min(5, Math.round(rating))),
    genre: asText(fm[KEYS.genre]),
    pages: asNum(fm[KEYS.pages]),
    page: asNum(fm[KEYS.page]),
    started: asDate(fm[KEYS.started]),
    finished: asDate(fm[KEYS.finished]),
    copies: Math.max(1, Math.round(asNum(fm[KEYS.copies]) ?? 1)),
    lentTo: unlink(asText(fm[KEYS.lentTo])) || undefined,
    lentOn: asDate(fm[KEYS.lentOn]),
    loans,
    priority: pr === "must" ? "must" : pr === "maybe" ? "maybe" : undefined,
    price: asNum(fm[KEYS.price]),
    isbn: asText(fm[KEYS.isbn]).replace(/[^\dXx]/g, "") || undefined,
    cover: asText(fm[KEYS.cover]) || undefined,
    spine: /^#[0-9a-f]{3,8}$/i.test(asText(fm[KEYS.spine])) ? asText(fm[KEYS.spine]) : undefined,
    added: asDate(fm[KEYS.added]),
    notes,
  };
}

/**
 * Write a Book's fields onto an existing frontmatter object, in place.
 * Unknown properties the user added are left alone. Empty values are removed,
 * so notes stay tidy and `file.hasProperty("lent_to")` works in Bases.
 */
export function applyToProperties(fm: Record<string, unknown>, b: Partial<Book>): void {
  const set = (k: string, v: unknown) => {
    const empty = v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
    if (empty) delete fm[k];
    else fm[k] = v;
  };
  if ("title" in b) set(KEYS.title, b.title);
  if ("author" in b) set(KEYS.author, b.author);
  if ("status" in b) set(KEYS.status, b.status);
  if ("rating" in b) set(KEYS.rating, b.rating ? b.rating : undefined);
  if ("genre" in b) set(KEYS.genre, b.genre);
  if ("pages" in b) set(KEYS.pages, b.pages);
  if ("page" in b) set(KEYS.page, b.page);
  if ("started" in b) set(KEYS.started, b.started);
  if ("finished" in b) set(KEYS.finished, b.finished);
  if ("copies" in b) set(KEYS.copies, b.copies && b.copies > 1 ? b.copies : undefined);
  if ("lentTo" in b) set(KEYS.lentTo, b.lentTo);
  if ("lentOn" in b) set(KEYS.lentOn, b.lentTo || fm[KEYS.lentTo] ? b.lentOn : undefined);
  if ("loans" in b) set(KEYS.loans, (b.loans || []).map(formatLoan));
  if ("priority" in b) set(KEYS.priority, b.priority);
  if ("price" in b) set(KEYS.price, b.price);
  if ("isbn" in b) set(KEYS.isbn, b.isbn);
  if ("cover" in b) set(KEYS.cover, b.cover);
  if ("spine" in b) set(KEYS.spine, b.spine);
  if ("added" in b) set(KEYS.added, b.added);
  const tags: unknown = fm.tags;
  if (!hasBookTag(fm)) {
    fm.tags = Array.isArray(tags) ? [...(tags as unknown[]), BOOK_TAG] : typeof tags === "string" && tags ? [tags, BOOK_TAG] : [BOOK_TAG];
  }
}

/** Preferred property order when Spines writes a brand-new note. */
const ORDER = ["title", "author", "status", "rating", "genre", "pages", "page", "started", "finished", "copies", "lent_to", "lent_on", "loans", "priority", "price", "isbn", "cover", "spine", "added", "tags"];

export function newBook(p: Partial<Book> = {}): Book {
  return {
    id: "",
    title: "",
    author: "",
    status: "to-read",
    rating: 0,
    genre: "",
    copies: 1,
    loans: [],
    notes: "",
    added: today(),
    ...p,
  };
}

const FM = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/** Split a Markdown file into its frontmatter object and body. */
export function splitNote(text: string): { fm: Record<string, unknown>; body: string } {
  const m = text.match(FM);
  if (!m) return { fm: {}, body: text };
  let fm: unknown = {};
  try {
    fm = parseYaml(m[1]) ?? {};
  } catch {
    fm = {};
  }
  return { fm: fm && typeof fm === "object" && !Array.isArray(fm) ? (fm as Record<string, unknown>) : {}, body: text.slice(m[0].length).replace(/^\r?\n/, "") };
}

export function joinNote(fm: Record<string, unknown>, body: string): string {
  const ordered: Record<string, unknown> = {};
  for (const k of ORDER) if (k in fm) ordered[k] = fm[k];
  for (const k of Object.keys(fm)) if (!(k in ordered)) ordered[k] = fm[k];
  const yaml = stringifyYaml(ordered, { lineWidth: 0 }).trimEnd();
  const b = body.trim();
  return `---\n${yaml}\n---\n${b ? `\n${b}\n` : ""}`;
}

/** Parse a whole Markdown file into a Book (or null if it isn't a book note). */
export function parseNote(id: string, text: string, opts: { requireTag?: boolean } = {}): Book | null {
  const { fm, body } = splitNote(text);
  if (opts.requireTag !== false && !hasBookTag(fm)) return null;
  const name = id.split("/").pop()?.replace(/\.md$/i, "") || "";
  return fromProperties(id, fm, body, name);
}

/** Replace only the body of a note, leaving its frontmatter text exactly as it was. */
export function replaceBody(text: string, body: string): string {
  const m = text.match(FM);
  const head = m ? m[0].replace(/\s*$/, "\n") : "";
  const b = body.trim();
  return head + (b ? `\n${b}\n` : "");
}

/** Apply a patch to a full Markdown file, preserving unknown properties. */
export function patchNote(text: string, patch: Partial<Book>): string {
  const { fm, body } = splitNote(text);
  applyToProperties(fm, patch);
  return joinNote(fm, "notes" in patch ? patch.notes || "" : body);
}

export function serializeBook(b: Book): string {
  const fm: Record<string, unknown> = {};
  applyToProperties(fm, b);
  return joinNote(fm, b.notes || "");
}

/** A safe file name for a new note. */
export function fileNameFor(title: string): string {
  const base = title
    .replace(/[\\/:*?"<>|#^[\]]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return (base || "Untitled book") + ".md";
}
