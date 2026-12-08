/** Pure helpers: duplicate checks, stats, dates, sorting, list import/export. */
import { Book, Status, STATUS_LABEL, isDate, today } from "./book";

/** Lowercase, strip accents, punctuation and leading articles. */
export function key(s: string | undefined): string {
  return (" " + String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ") + " ")
    .replace(/ (the|a|an) /g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Books that look like the same book as `q` (title, author or ISBN). */
export function findMatches(books: Book[], q: string, skipId?: string): Book[] {
  const k = key(q);
  const digits = q.replace(/[^\dXx]/g, "");
  if (k.length < 3 && digits.length < 10) return [];
  return books.filter((b) => {
    if (b.id === skipId) return false;
    if (digits.length >= 10 && b.isbn && b.isbn === digits) return true;
    const t = key(b.title);
    return t.includes(k) || key(b.author).includes(k) || (k.length >= 6 && k.includes(t));
  });
}

/** Exact-ish title match, for "you already own this" when adding. */
export function sameTitle(books: Book[], title: string, skipId?: string): Book | undefined {
  const k = key(title.split(":")[0]);
  if (k.length < 2) return undefined;
  return books.find((b) => b.id !== skipId && key(b.title.split(":")[0]) === k);
}

export const owned = (bs: Book[]) => bs.filter((b) => b.status !== "wishlist");
export const wishlist = (bs: Book[]) => bs.filter((b) => b.status === "wishlist");
export const lent = (bs: Book[]) => owned(bs).filter((b) => !!b.lentTo);

export function parseDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function daysSince(s?: string, now = today()): number | null {
  if (!isDate(s)) return null;
  return Math.max(0, Math.round((+parseDate(now) - +parseDate(s)) / 864e5));
}

export function niceDate(s?: string, locale?: string): string {
  if (!isDate(s)) return "";
  return parseDate(s).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
}

export interface Stats {
  owned: number;
  read: number;
  reading: number;
  toRead: number;
  readThisYear: number;
  lent: number;
  wishlist: number;
  wishlistBudget: number;
}

export function stats(bs: Book[], year = new Date().getFullYear()): Stats {
  const o = owned(bs);
  const w = wishlist(bs);
  return {
    owned: o.length,
    read: o.filter((b) => b.status === "read").length,
    reading: o.filter((b) => b.status === "reading").length,
    toRead: o.filter((b) => b.status === "to-read").length,
    readThisYear: o.filter((b) => b.status === "read" && (b.finished || "").startsWith(String(year))).length,
    lent: o.filter((b) => b.lentTo).length,
    wishlist: w.length,
    wishlistBudget: w.reduce((s, b) => s + (b.price || 0), 0),
  };
}

export type SortKey = "title" | "author" | "recent" | "rating" | "progress";
export const SORTS: [SortKey, string][] = [
  ["title", "Title A to Z"],
  ["author", "Author"],
  ["recent", "Recently added"],
  ["rating", "Highest rated"],
  ["progress", "Most progress"],
];

const surname = (a: string) => a.split(",")[0].trim().split(/\s+/).pop() || "";
const progress = (b: Book) => (b.pages && b.page ? b.page / b.pages : 0);

export function sortBooks(bs: Book[], by: SortKey): Book[] {
  const t = (a: Book, b: Book) => key(a.title).localeCompare(key(b.title));
  const f: Record<SortKey, (a: Book, b: Book) => number> = {
    title: t,
    author: (a, b) => surname(a.author).localeCompare(surname(b.author)) || t(a, b),
    recent: (a, b) => (b.added || "").localeCompare(a.added || "") || t(a, b),
    rating: (a, b) => b.rating - a.rating || t(a, b),
    progress: (a, b) => progress(b) - progress(a) || t(a, b),
  };
  return [...bs].sort(f[by] || t);
}

export function searchBooks(bs: Book[], q: string): Book[] {
  const k = key(q);
  if (!k) return bs;
  return bs.filter((b) => key(`${b.title} ${b.author} ${b.genre} ${b.lentTo || ""} ${b.isbn || ""}`).includes(k));
}

/** "Title - Author (read)" per line → partial books. */
export function parseList(text: string): Partial<Book>[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      let status: Status = "to-read";
      let l = line.replace(/^[-*•\d.)\s]+/, "");
      const m = l.match(/\((read|reading|wish|wishlist|to[ -]?read|unread)\)\s*$/i);
      if (m) {
        const t = m[1].toLowerCase();
        status = t.startsWith("wish") ? "wishlist" : t === "read" ? "read" : t === "reading" ? "reading" : "to-read";
        l = l.slice(0, m.index).trim();
      }
      const [title, author] = l.split(/\s+[-–—]\s+|\s+by\s+/i);
      return { title: (title || "").trim(), author: (author || "").trim(), status };
    })
    .filter((b) => b.title);
}

export function listText(bs: Book[]): string {
  const line = (b: Book) =>
    `${b.title}${b.author ? " - " + b.author : ""}${b.status === "to-read" ? "" : ` (${STATUS_LABEL[b.status].toLowerCase()})`}`;
  const o = owned(bs).sort((a, b) => key(a.title).localeCompare(key(b.title)));
  const w = wishlist(bs);
  return [
    "My books",
    ...o.map((b) => line(b) + (b.lentTo ? ` [with ${b.lentTo}]` : "")),
    "",
    "Wishlist",
    ...(w.length ? w.map(line) : ["(empty)"]),
  ].join("\n");
}

/** Deterministic 32-bit hash for colours and sizes. */
export function hash(s: string): number {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}
