/**
 * Book lookup via Open Library (free, no key, CORS-enabled).
 * The fetcher is injected so the Obsidian plugin can use requestUrl
 * and the web app can use fetch.
 */
export type JsonFetcher = (url: string) => Promise<unknown>;

export interface LookupResult {
  title: string;
  author: string;
  year?: number;
  pages?: number;
  isbn?: string;
  genre?: string;
  cover?: string;
}

const FIELDS = "title,author_name,first_publish_year,number_of_pages_median,isbn,cover_i,subject";

export const coverFromId = (id: number, size: "S" | "M" | "L" = "L") => `https://covers.openlibrary.org/b/id/${id}-${size}.jpg`;
export const coverFromIsbn = (isbn: string, size: "S" | "M" | "L" = "L") => `https://covers.openlibrary.org/b/isbn/${isbn}-${size}.jpg`;

const GENRES = ["fantasy", "science fiction", "romance", "mystery", "thriller", "horror", "historical fiction", "biography", "memoir", "poetry", "classics", "philosophy", "history", "science", "self-help", "business", "economics", "young adult", "children's fiction", "graphic novels", "fiction"];

function pickGenre(subjects: unknown): string | undefined {
  if (!Array.isArray(subjects)) return undefined;
  const s = subjects.map((x) => String(x).toLowerCase());
  for (const g of GENRES) if (s.some((x) => x === g || x.startsWith(g + ",") || x.includes(g))) return g[0].toUpperCase() + g.slice(1);
  return undefined;
}

export async function lookupBooks(fetchJson: JsonFetcher, query: string, limit = 8): Promise<LookupResult[]> {
  const q = query.trim();
  if (!q) return [];
  const digits = q.replace(/[^\dXx]/g, "");
  const param = digits.length === 10 || digits.length === 13 ? `isbn=${digits}` : `q=${encodeURIComponent(q)}`;
  const data = (await fetchJson(`https://openlibrary.org/search.json?${param}&limit=${limit}&fields=${FIELDS}`)) as {
    docs?: Record<string, unknown>[];
  };
  return (data?.docs || []).map((d) => {
    const isbns = Array.isArray(d.isbn) ? (d.isbn as string[]) : [];
    const isbn = (digits.length >= 10 ? digits : isbns.find((x) => x.length === 13) || isbns[0]) || undefined;
    return {
      title: typeof d.title === "string" ? d.title : "",
      author: Array.isArray(d.author_name) ? (d.author_name as string[]).slice(0, 2).join(", ") : "",
      year: typeof d.first_publish_year === "number" ? d.first_publish_year : undefined,
      pages: typeof d.number_of_pages_median === "number" ? d.number_of_pages_median : undefined,
      isbn,
      genre: pickGenre(d.subject),
      cover: typeof d.cover_i === "number" ? coverFromId(d.cover_i) : undefined,
    };
  }).filter((r) => r.title);
}
