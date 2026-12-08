/**
 * The Spines shelf UI. Framework-free and host-agnostic: give it a container
 * and a Store, and it renders the shelf, lists and every edit flow.
 */
import { Book, STATUS_LABEL, Status, isDate, today } from "../core/book";
import type { LookupResult } from "../core/lookup";
import { SORTS, SortKey, daysSince, findMatches, hash, key, lent, listText, niceDate, owned, parseList, sameTitle, searchBooks, sortBooks, stats, wishlist } from "../core/shelf";
import type { Store } from "../core/store";
import { cachedColor, coverColor, fallbackColor, setColorStorage } from "./color";
import { Child, append, clear, h, icon, swap } from "./dom";

export interface SpinesOptions {
  /** Shelf heading, e.g. "My Shelf" or "Our Books". */
  title: string;
  /** ISO 4217 code for wishlist prices (e.g. "INR", "USD"). Empty = plain numbers. */
  currency?: string;
  /** Element overlays (sheets, toasts) attach to. Defaults to document.body. */
  layer?: HTMLElement;
  /** Extra classes on root and layer, e.g. "is-obsidian". */
  themeClass?: string;
  /** Extra buttons for the footer row (host-specific tools). */
  tools?: () => Child;
  /** Lent books older than this many days are highlighted. */
  lateDays?: number;
  /** Where small UI preferences and the cover-colour cache are kept. */
  storage?: KeyValue;
}

export interface KeyValue {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

type Tab = "books" | "lent" | "wishlist";
type Filter = "all" | "to-read" | "reading" | "read";

const PREFS = "spines:ui:v1";

export interface SpinesHandle {
  destroy(): void;
  render(): void;
  openAdd(prefill?: Partial<Book>): void;
  focusCheck(): void;
  setOptions(o: Partial<SpinesOptions>): void;
}

export function mountSpines(root: HTMLElement, store: Store, options: SpinesOptions): SpinesHandle {
  let opts: SpinesOptions = { lateDays: 30, ...options };
  let tab: Tab = "books";
  let filter: Filter = "all";
  let sort: SortKey = "title";
  let search = "";
  let lastDeleted: Book | null = null;
  const kv = opts.storage;
  try {
    const p = JSON.parse(kv?.get(PREFS) || "{}") as { sort?: SortKey; filter?: Filter };
    if (p.sort) sort = p.sort;
    if (p.filter) filter = p.filter;
  } catch {
    /* ignore */
  }
  const savePrefs = () => kv?.set(PREFS, JSON.stringify({ sort, filter }));
  setColorStorage(kv);

  const doc = root.ownerDocument;
  const layerHost = () => opts.layer || doc.body;
  root.classList.add("spines");
  if (opts.themeClass) root.classList.add(...opts.themeClass.split(" "));

  // ---------- skeleton ----------
  const statsEl = h("p", { class: "sp-stats" });
  const titleEl = h("h1", { class: "sp-title" });
  const checkInput = h("input", { class: "sp-input sp-check-input", type: "search", placeholder: "Type a title, author or ISBN", autocomplete: "off", "aria-label": "Check if you already own a book" });
  const checkRes = h("div", { class: "sp-check-res", "aria-live": "polite" });
  const shelfEl = h("div", { class: "sp-shelf", role: "list", "aria-label": "Bookshelf" });
  const tabsEl = h("div", { class: "sp-tabs", role: "tablist" });
  const toolsEl = h("div", { class: "sp-tools" });
  const listEl = h("div", { class: "sp-list" });
  const footEl = h("div", { class: "sp-foot" });

  append(root, [
    h("header", { class: "sp-head" }, titleEl, statsEl),
    h("section", { class: "sp-check" }, h("label", { class: "sp-label" }, "Before you buy: do I already own it?", checkInput), checkRes),
    h("section", { class: "sp-shelf-wrap" }, shelfEl, h("div", { class: "sp-plank" }), h("div", { class: "sp-legend" }, h("span", null, h("i", { class: "dot" }), "Read"), h("span", null, h("i", { class: "dash" }), "Lent out"), h("span", null, "Tap a book to open it"))),
    h("nav", null, tabsEl),
    toolsEl,
    listEl,
    footEl,
    store.readOnly ? null : h("button", { class: "sp-fab", type: "button", onclick: () => openForm(null, tab === "wishlist" ? { status: "wishlist", priority: "must" } : {}) }, icon("plus"), "Add a book"),
  ]);
  checkInput.addEventListener("input", renderCheck);

  // ---------- helpers ----------
  const find = (id: string) => store.list().find((b) => b.id === id);
  const fmtMoney = (n: number) => {
    try {
      return opts.currency ? new Intl.NumberFormat(undefined, { style: "currency", currency: opts.currency, maximumFractionDigits: 0 }).format(n) : n.toLocaleString();
    } catch {
      return n.toLocaleString();
    }
  };
  const stars = (n: number) => (n ? h("span", { class: "sp-stars", "aria-label": `${n} of 5 stars` }, "★".repeat(n) + "☆".repeat(5 - n)) : null);
  const pill = (text: string, kind = "") => h("span", { class: `sp-pill ${kind}` }, text);
  const btn = (label: Child, on: () => unknown, kind = "", extra: Record<string, unknown> = {}) =>
    h("button", { type: "button", class: `sp-btn ${kind}`, onclick: () => void on(), ...extra }, label);

  /** Run a store change; report success or failure, then run `after`. */
  function act(p: Promise<unknown>, ok?: string, after?: () => void): void {
    const run = async () => {
      try {
        await p;
        if (ok) toast(ok);
        after?.();
      } catch (e) {
        console.error("[Spines]", e);
        toast("Couldn't save that change. " + (e instanceof Error ? e.message : ""));
      }
    };
    void run();
  }

  function coverSrc(b: Book): string | null {
    if (store.coverSrc) return store.coverSrc(b);
    return b.cover && /^https?:\/\//.test(b.cover) ? b.cover : null;
  }

  function cover(b: Book, size: "s" | "l" = "s"): HTMLElement {
    const c = cachedColor(coverSrc(b)) || fallbackColor(b);
    const gen = () =>
      h("div", { class: `sp-cover gen ${size}`, style: { "--bg": c.bg, "--ink": c.ink }, "aria-hidden": "true" }, h("span", { class: "t" }, b.title), size === "l" && b.author ? h("span", { class: "a" }, b.author) : null);
    const src = coverSrc(b);
    if (!src) return gen();
    const box = h("div", { class: `sp-cover ${size}`, style: { "--bg": c.bg } });
    const img = h("img", { alt: "", loading: "lazy", decoding: "async", src });
    img.addEventListener("error", () => box.replaceWith(gen()));
    img.addEventListener("load", () => {
      if (img.naturalWidth <= 2) box.replaceWith(gen());
    });
    box.appendChild(img);
    return box;
  }

  // ---------- render ----------
  function render() {
    const all = store.list();
    const s = stats(all);
    titleEl.textContent = opts.title || "My Shelf";
    swap(
      statsEl,
      h("b", null, s.owned), s.owned === 1 ? " book · " : " books · ",
      h("b", null, s.read), " read", s.readThisYear ? ` (${s.readThisYear} this year)` : "", " · ",
      h("b", null, s.reading), " reading · ",
      h("b", null, s.lent), " lent out · ",
      h("b", null, s.wishlist), " on the wishlist",
    );
    renderShelf(all);
    renderTabs(all);
    renderTools(all);
    renderList(all);
    renderCheck();
    swap(footEl, store.readOnly ? null : btn([icon("plus", 16), "Add many at once"], openPaste, "sm"), btn([icon("copy", 16), "Copy my list"], copyList, "sm"), opts.tools ? opts.tools() : null);
  }

  function renderShelf(all: Book[]) {
    const books = sortBooks(owned(all), "author");
    if (!books.length) {
      swap(shelfEl, h("p", { class: "sp-empty-shelf" }, "Your shelf is empty. Add your first book."));
      return;
    }
    const few = books.length < 14;
    swap(
      shelfEl,
      books.map((b) => {
        const hh = hash(b.title);
        const H = (few ? 168 : 156) + (hh % 34);
        const W = b.pages ? Math.round(Math.min(46, Math.max(24, 16 + b.pages / 22))) : (few ? 34 : 28) + Math.min(10, Math.round(b.title.length * 0.3)) + (hh % 5);
        const src = coverSrc(b);
        const col = (src && cachedColor(src)) || fallbackColor(b);
        const el = h(
          "button",
          {
            type: "button",
            role: "listitem",
            class: ["sp-spine", b.status === "read" && "read", b.lentTo && "lent"],
            style: { "--sp-h": `${H}px`, "--sp-w": `${W}px`, "--bg": col.bg, "--ink": col.ink, "--band": col.band },
            title: `${b.title}${b.author ? " by " + b.author : ""}${b.lentTo ? ` (with ${b.lentTo})` : ""}`,
            onclick: () => openBook(b.id),
          },
          h("span", null, b.title.split(":")[0]),
        );
        if (src && !b.spine && !cachedColor(src))
          void coverColor(src).then((c) => {
            if (c) {
              el.style.setProperty("--bg", c.bg);
              el.style.setProperty("--ink", c.ink);
              el.style.setProperty("--band", c.band);
            }
          });
        return el;
      }),
      h("span", { class: "sp-bookend", "aria-hidden": "true" }),
    );
  }

  function renderTabs(all: Book[]) {
    const s = stats(all);
    const t = (id: Tab, label: string, n: number) =>
      h("button", { type: "button", role: "tab", class: "sp-tab", "aria-selected": String(tab === id), onclick: () => ((tab = id), render()) }, label, h("small", null, ` ${n}`));
    swap(tabsEl, t("books", "My books", s.owned), t("lent", "Lent out", s.lent), t("wishlist", "Wishlist", s.wishlist));
  }

  function renderTools(all: Book[]) {
    if (tab !== "books") return clear(toolsEl);
    const o = owned(all);
    const q = h("input", { class: "sp-input", type: "search", placeholder: "Search my books", value: search, "aria-label": "Search my books" });
    q.addEventListener("input", () => {
      search = q.value;
      renderList(store.list());
    });
    const sel = h("select", { class: "sp-input sp-select", "aria-label": "Sort books" }, SORTS.map(([k, l]) => h("option", { value: k, selected: k === sort ? true : undefined }, l)));
    sel.addEventListener("change", () => {
      sort = sel.value as SortKey;
      savePrefs();
      renderList(store.list());
    });
    const chip = (f: Filter, label: string) =>
      h("button", { type: "button", class: "sp-chip", "aria-pressed": String(filter === f), onclick: () => ((filter = f), savePrefs(), render()) }, label, " ", h("span", null, f === "all" ? o.length : o.filter((b) => b.status === f).length));
    swap(toolsEl, h("div", { class: "sp-toolbar" }, q, sel), h("div", { class: "sp-chips" }, chip("all", "All"), chip("to-read", "To read"), chip("reading", "Reading"), chip("read", "Read")));
  }

  function renderList(all: Book[]) {
    if (tab === "books") return swap(listEl, booksList(all));
    if (tab === "lent") return swap(listEl, lentList(all));
    swap(listEl, wishList(all));
  }

  function booksList(all: Book[]): Child {
    const o = owned(all);
    if (!o.length) return empty("No books yet. Tap Add a book, or paste a list with Add many at once.");
    const l = sortBooks(searchBooks(o.filter((b) => filter === "all" || b.status === filter), search), sort);
    if (!l.length) return empty("No books match. Try another search or filter.");
    return h(
      "div",
      { class: "sp-grid" },
      l.map((b) =>
        h(
          "button",
          { type: "button", class: "sp-card", onclick: () => openBook(b.id) },
          cover(b),
          h(
            "div",
            { class: "sp-card-body" },
            h("h3", null, b.title),
            h("div", { class: "sp-by" }, b.author || "Unknown author"),
            h(
              "div",
              { class: "sp-meta" },
              pill(STATUS_LABEL[b.status] + (b.status === "reading" && b.page ? ` · p. ${b.page}${b.pages ? "/" + b.pages : ""}` : ""), b.status === "read" ? "ok" : ""),
              stars(b.rating),
              b.copies > 1 ? pill(`${b.copies} copies`) : null,
              b.lentTo ? pill(`With ${b.lentTo}`, "warn") : null,
            ),
          ),
        ),
      ),
    );
  }

  function reminderText(b: Book) {
    return `Hi ${b.lentTo}! Hope you're enjoying "${b.title}". Could you give it back when you're done? Just keeping track of my books :)`;
  }
  function nudge(b: Book): Child {
    return [
      h("a", { class: "sp-btn sm", href: `https://wa.me/?text=${encodeURIComponent(reminderText(b))}`, target: "_blank", rel: "noopener" }, "Remind on WhatsApp"),
      btn("Copy reminder", () => copy(reminderText(b), "Reminder copied."), "sm"),
    ];
  }

  function lentList(all: Book[]): Child {
    const l = [...lent(all)].sort((a, b) => (daysSince(b.lentOn) ?? 1e9) - (daysSince(a.lentOn) ?? 1e9));
    const returned = all
      .flatMap((b) => b.loans.map((x) => ({ ...x, title: b.title })))
      .sort((a, b) => (b.back || "").localeCompare(a.back || ""))
      .slice(0, 12);
    return [
      l.length
        ? [
            h("p", { class: "sp-note" }, `Longest first. Over ${opts.lateDays} days turns red.`),
            l.map((b) => {
              const d = daysSince(b.lentOn);
              return h(
                "div",
                { class: "sp-row" },
                cover(b),
                h(
                  "div",
                  { class: "sp-row-body" },
                  h("b", null, b.lentTo),
                  h("div", null, b.title),
                  h("div", { class: "sp-note" }, d === null ? "Date not noted" : [`Since ${niceDate(b.lentOn)} · `, h("span", { class: d > (opts.lateDays || 30) ? "sp-late" : "" }, `${d} day${d === 1 ? "" : "s"}`)]),
                ),
                h("div", { class: "sp-acts" }, nudge(b), btn("Edit", () => openForm(b.id), "sm"), btn("Got it back", () => giveBack(b), "sm pri")),
              );
            }),
          ]
        : empty("Nothing lent out. All your books are home. Open a book and use Lend when a friend borrows one."),
      returned.length
        ? [h("h3", { class: "sp-sub" }, "Returned"), returned.map((x) => h("p", { class: "sp-note" }, `${x.title}: ${x.to}${x.on ? `, ${niceDate(x.on)}` : ""}${x.back ? ` to ${niceDate(x.back)}` : ""}`))]
        : null,
    ];
  }

  function wishList(all: Book[]): Child {
    const l = [...wishlist(all)].sort((a, b) => (a.priority === "must" ? 0 : 1) - (b.priority === "must" ? 0 : 1) || key(a.title).localeCompare(key(b.title)));
    if (!l.length) return empty("Your wishlist is empty. Add books you want to buy; they stay here until you mark them bought.");
    const budget = stats(all).wishlistBudget;
    return [
      h("p", { class: "sp-note" }, "Books stay here until you tap Bought it.", budget ? [" Budget: ", h("b", null, fmtMoney(budget)), " for the priced ones."] : null),
      l.map((b) =>
        h(
          "div",
          { class: "sp-row" },
          cover(b),
          h(
            "div",
            { class: "sp-row-body" },
            h("b", { class: "sp-serif" }, b.title),
            h("div", { class: "sp-note" }, [b.author, b.notes.split("\n")[0]].filter(Boolean).join(" · ")),
            h("div", { class: "sp-meta" }, pill(b.priority === "must" ? "Must buy" : "Maybe", b.priority === "must" ? "warn" : ""), b.price ? pill(fmtMoney(b.price)) : null),
          ),
          h("div", { class: "sp-acts" }, btn("Edit", () => openForm(b.id), "sm"), delBtn(b), btn("Bought it", () => bought(b), "sm pri")),
        ),
      ),
    ];
  }

  const empty = (text: string) => h("div", { class: "sp-emptybox" }, text);

  function renderCheck() {
    const q = checkInput.value.trim();
    if (key(q).length < 3 && q.replace(/\D/g, "").length < 10) return clear(checkRes);
    const m = findMatches(store.list(), q);
    if (!m.length)
      return swap(checkRes, h("div", { class: "sp-hit ok" }, h("span", null, h("b", null, "Not on your shelf."), " Safe to buy."), store.readOnly ? null : btn("Add it", () => openForm(null, { title: q }), "sm")));
    swap(
      checkRes,
      m.slice(0, 4).map((b) =>
        h("div", { class: "sp-hit" }, cover(b), h("span", { class: "grow" }, h("b", null, b.status === "wishlist" ? "Not bought yet. " : "Don't buy it! "), `"${b.title}" ${where(b)}.`), btn("Open", () => openBook(b.id), "sm")),
      ),
    );
  }

  function where(b: Book): string {
    if (b.status === "wishlist") return "is on your wishlist";
    if (b.lentTo) return `is yours, but ${b.lentTo} has it right now`;
    return `is on your shelf${b.copies > 1 ? ` (${b.copies} copies)` : ""}, ${STATUS_LABEL[b.status].toLowerCase()}`;
  }

  // ---------- actions ----------
  function setStatus(b: Book, s: Status, after?: () => void) {
    const patch: Partial<Book> = { status: s };
    if (s === "read" && !b.finished) patch.finished = today();
    if (s !== "to-read" && s !== "wishlist" && !b.started) patch.started = today();
    act(store.update(b.id, patch), undefined, after);
  }

  function giveBack(b: Book) {
    const who = b.lentTo;
    act(store.update(b.id, { loans: [...b.loans, { to: b.lentTo || "", on: b.lentOn, back: today() }], lentTo: undefined, lentOn: undefined }), `"${b.title}" is back from ${who}.`, () => refreshSheet(b.id));
  }

  function bought(b: Book) {
    act(store.update(b.id, { status: "to-read", priority: undefined, price: undefined, added: today() }), `"${b.title}" moved to your shelf.`, () => closeSheet());
  }

  function delBtn(b: Book, label = "Delete") {
    let armed = false;
    const el = btn(
      [icon("trash", 15), label],
      () => {
        if (!armed) {
          armed = true;
          el.classList.add("armed");
          el.lastChild!.textContent = "Tap again to delete";
          window.setTimeout(() => {
            armed = false;
            el.classList.remove("armed");
            if (el.lastChild) el.lastChild.textContent = label;
          }, 4000);
          return;
        }
        lastDeleted = { ...b };
        closeSheet();
        act(store.remove(b.id), undefined, () => toast(`Deleted "${b.title}".`, () => undo()));
      },
      "sm danger",
    );
    return el;
  }

  function undo() {
    if (!lastDeleted) return;
    const b = lastDeleted;
    lastDeleted = null;
    act(store.restore(b), `Restored "${b.title}".`);
  }

  async function copy(text: string, ok: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(ok);
    } catch {
      openSheet("Copy this", h("textarea", { class: "sp-input sp-area tall", readonly: true }, text));
    }
  }
  const copyList = () => copy(listText(store.list()), "Copied. Paste it anywhere to keep a backup.");

  // ---------- overlays ----------
  let sheet: { el: HTMLElement; id?: string; render?: () => void } | null = null;
  let lastFocus: Element | null = null;

  function openSheet(title: string, body: Child, idForRefresh?: string, headerExtra?: Child) {
    closeSheet(false);
    lastFocus = doc.activeElement;
    const panel = h(
      "div",
      { class: "sp-sheet", role: "dialog", "aria-modal": "true", "aria-label": title },
      h("div", { class: "sp-sheet-head" }, h("h2", null, title), h("div", { class: "sp-acts" }, headerExtra, h("button", { type: "button", class: "sp-x", "aria-label": "Close", onclick: () => closeSheet() }, icon("x")))),
      body,
    );
    const ov = h("div", { class: ["spines-layer sp-overlay", opts.themeClass || ""], onclick: (e: Event) => e.target === ov && closeSheet() }, panel);
    ov.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeSheet();
      }
    });
    layerHost().appendChild(ov);
    sheet = { el: ov, id: idForRefresh };
    window.setTimeout(() => panel.querySelector<HTMLElement>("input:not([type=file]),textarea,select,button")?.focus(), 30);
  }

  function closeSheet(restore = true) {
    if (!sheet) return;
    sheet.el.remove();
    sheet = null;
    if (restore) (lastFocus as HTMLElement | null)?.focus?.();
  }

  function refreshSheet(id: string) {
    if (sheet && sheet.id === id) openBook(id);
  }

  let toastEl: HTMLElement | null = null;
  let toastTimer = 0;
  function toast(msg: string, onUndo?: () => void) {
    toastEl?.remove();
    toastEl = h("div", { class: ["spines-layer sp-toast", opts.themeClass || ""], role: "status" }, h("span", null, msg), onUndo ? h("button", { type: "button", onclick: () => (toastEl?.remove(), onUndo()) }, icon("undo", 15), "Undo") : null);
    layerHost().appendChild(toastEl);
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl?.remove(), onUndo ? 8000 : 3500);
  }

  // ---------- book detail ----------
  function openBook(id: string) {
    const b = find(id);
    if (!b) return closeSheet();
    const wish = b.status === "wishlist";
    const rows: [string, Child][] = [];
    if (b.genre) rows.push(["Genre", b.genre]);
    if (b.pages) rows.push(["Pages", String(b.pages)]);
    if (b.status === "reading" && b.page) rows.push(["On page", `${b.page}${b.pages ? ` (${Math.round((b.page / b.pages) * 100)}%)` : ""}`]);
    if (b.started) rows.push(["Started", niceDate(b.started)]);
    if (b.finished && b.status === "read") rows.push(["Finished", niceDate(b.finished)]);
    if (b.copies > 1) rows.push(["Copies", String(b.copies)]);
    if (wish && b.price) rows.push(["Price", fmtMoney(b.price)]);
    if (b.isbn) rows.push(["ISBN", b.isbn]);
    if (b.added) rows.push(["Added", niceDate(b.added)]);

    const starRow = h(
      "div",
      { class: "sp-starsin", role: "group", "aria-label": "Rating" },
      [1, 2, 3, 4, 5].map((i) =>
        h("button", { type: "button", class: i <= b.rating ? "on" : "", "aria-label": `${i} star${i > 1 ? "s" : ""}`, onclick: () => act(store.update(b.id, { rating: b.rating === i ? 0 : i }), undefined, () => refreshSheet(b.id)) }, "★"),
      ),
    );
    const statusRow = h(
      "div",
      { class: "sp-seg", role: "group", "aria-label": "Status" },
      (["to-read", "reading", "read"] as Status[]).map((s) => h("button", { type: "button", "aria-pressed": String(b.status === s), onclick: () => setStatus(b, s, () => refreshSheet(b.id)) }, STATUS_LABEL[s])),
    );

    let lendBox: Child = null;
    if (!wish) {
      if (b.lentTo) {
        lendBox = h("div", { class: "sp-box" }, h("b", null, `With ${b.lentTo}`), b.lentOn ? ` since ${niceDate(b.lentOn)} (${daysSince(b.lentOn)} days)` : " (date not noted)", h("div", { class: "sp-inline" }, nudge(b), btn("Got it back", () => giveBack(b), "sm pri")));
      } else if (!store.readOnly) {
        const who = h("input", { class: "sp-input", placeholder: "Friend's name", "aria-label": "Lend to" });
        const go = () => {
          const n = who.value.trim();
          if (!n) return who.focus();
          act(store.update(b.id, { lentTo: n, lentOn: today() }), `Lent "${b.title}" to ${n}.`, () => refreshSheet(b.id));
        };
        who.addEventListener("keydown", (e) => e.key === "Enter" && go());
        lendBox = h("div", { class: "sp-box" }, h("b", null, "Lend this book"), h("div", { class: "sp-inline" }, who, btn("Lend", go, "pri")));
      }
      if (b.loans.length)
        lendBox = [lendBox, h("ul", { class: "sp-history" }, [...b.loans].reverse().map((l) => h("li", null, `${l.to}${l.on ? `: ${niceDate(l.on)}` : ""}${l.back ? ` to ${niceDate(l.back)}` : ""}`)))];
    }

    openSheet(
      wish ? "Wishlist" : "My books",
      [
        h(
          "div",
          { class: "sp-detail-top" },
          cover(b, "l"),
          h("div", { class: "grow" }, h("h3", { class: "sp-detail-title" }, b.title), h("div", { class: "sp-by big" }, b.author || "Unknown author"), wish ? h("div", { class: "sp-meta" }, pill(b.priority === "must" ? "Must buy" : "Maybe", b.priority === "must" ? "warn" : "")) : starRow),
        ),
        wish ? null : h("div", { class: "sp-field" }, h("span", { class: "sp-label-t" }, "Status"), statusRow),
        rows.length ? h("dl", { class: "sp-dl" }, rows.map(([k, v]) => [h("dt", null, k), h("dd", null, v)])) : null,
        b.notes.trim() ? h("div", { class: "sp-notes" }, b.notes.trim()) : h("p", { class: "sp-note" }, "No notes yet. Use Edit to add some."),
        wish ? btn("Bought it, move to my shelf", () => bought(b), "pri wide") : lendBox,
      ],
      b.id,
      [store.openNote ? btn([icon("note", 15), "Open note"], () => (closeSheet(), store.openNote!(b)), "sm") : null, store.readOnly ? null : btn([icon("edit", 15), "Edit"], () => openForm(b.id), "sm"), store.readOnly ? null : delBtn(b)],
    );
  }

  // ---------- add / edit ----------
  function openForm(id: string | null, prefill: Partial<Book> = {}) {
    const old = id ? find(id) : undefined;
    const d: Partial<Book> = old ? { ...old } : { status: "to-read", rating: 0, copies: 1, ...prefill };
    const field = (label: string, input: HTMLElement, cls = "") => h("label", { class: `sp-field ${cls}` }, h("span", { class: "sp-label-t" }, label), input);
    const inp = (name: string, v: unknown, attrs: Record<string, unknown> = {}) => h("input", { class: "sp-input", name, value: v ?? "", ...attrs });
    const f = {
      title: inp("title", d.title, { required: true, autocomplete: "off", placeholder: "e.g. The Remains of the Day" }),
      author: inp("author", d.author),
      genre: inp("genre", d.genre, { placeholder: "Optional" }),
      pages: inp("pages", d.pages, { type: "number", min: "1", inputmode: "numeric" }),
      page: inp("page", d.page, { type: "number", min: "0", inputmode: "numeric" }),
      started: inp("started", d.started, { type: "date" }),
      finished: inp("finished", d.finished, { type: "date" }),
      copies: inp("copies", d.copies ?? 1, { type: "number", min: "1", max: "50" }),
      isbn: inp("isbn", d.isbn, { inputmode: "numeric", placeholder: "Optional" }),
      cover: inp("cover", d.cover, { placeholder: "Image URL, or [[cover.jpg]] in your vault" }),
      lentTo: inp("lentTo", d.lentTo, { placeholder: "Leave empty if it's home" }),
      lentOn: inp("lentOn", d.lentOn, { type: "date" }),
      price: inp("price", d.price, { type: "number", min: "0", step: "any", inputmode: "decimal", placeholder: "Optional" }),
      notes: h("textarea", { class: "sp-input sp-area", name: "notes", placeholder: "What you thought, a favourite line, who recommended it…" }, d.notes ?? ""),
    };
    let status: Status = (d.status as Status) || "to-read";
    let rating = d.rating || 0;
    let priority = d.priority || "maybe";

    const dup = h("div", { "aria-live": "polite" });
    const checkDup = () => {
      const m = sameTitle(store.list(), f.title.value, id || undefined);
      swap(dup, m ? h("p", { class: "sp-warn" }, `Careful: "${m.title}" ${where(m)}.`) : null);
    };
    f.title.addEventListener("input", checkDup);

    const seg = (items: [string, string][], get: () => string, setv: (v: string) => void) => {
      const g = h("div", { class: "sp-seg" });
      const draw = () =>
        swap(g, items.map(([v, l]) => h("button", { type: "button", "aria-pressed": String(get() === v), onclick: () => (setv(v), draw(), sync()) }, l)));
      draw();
      return g;
    };
    const statusSeg = seg((["to-read", "reading", "read", "wishlist"] as Status[]).map((s) => [s, STATUS_LABEL[s]]), () => status, (v) => (status = v as Status));
    const prioSeg = seg([["must", "Must buy"], ["maybe", "Maybe"]], () => priority, (v) => (priority = v as "must" | "maybe"));
    const starRow = h("div", { class: "sp-starsin" });
    const drawStars = () => swap(starRow, [1, 2, 3, 4, 5].map((i) => h("button", { type: "button", class: i <= rating ? "on" : "", "aria-label": `${i} star${i > 1 ? "s" : ""}`, onclick: () => ((rating = rating === i ? 0 : i), drawStars()) }, "★")));
    drawStars();

    const ownBlock = h(
      "div",
      null,
      field("Rating", starRow),
      h("div", { class: "sp-two" }, field("Page I'm on", f.page), field("Copies I own", f.copies)),
      h("div", { class: "sp-two" }, field("Started", f.started), field("Finished", f.finished)),
      h("div", { class: "sp-two" }, field("Lent to", f.lentTo), field("Lent on", f.lentOn)),
    );
    const wishBlock = h("div", null, field("Priority", prioSeg), field(`Price${opts.currency ? ` (${opts.currency})` : ""}`, f.price));
    const sync = () => {
      ownBlock.hidden = status === "wishlist";
      wishBlock.hidden = status !== "wishlist";
    };

    // Open Library lookup
    let lookupBox: Child = null;
    if (store.lookup) {
      const q = h("input", { class: "sp-input", type: "search", placeholder: "Search by title, author or ISBN", "aria-label": "Search Open Library" });
      const res = h("div", { class: "sp-results", "aria-live": "polite" });
      const run = async () => {
        const term = q.value.trim() || f.title.value.trim();
        if (!term) return q.focus();
        swap(res, h("p", { class: "sp-note" }, "Searching Open Library…"));
        try {
          const r = await store.lookup!(term);
          swap(res, r.length ? r.map((x) => resultRow(x)) : h("p", { class: "sp-note" }, "No matches. Fill it in yourself below."));
        } catch {
          swap(res, h("p", { class: "sp-note" }, "Couldn't reach Open Library. Fill it in yourself below."));
        }
      };
      const resultRow = (x: LookupResult) =>
        h(
          "button",
          {
            type: "button",
            class: "sp-result",
            onclick: () => {
              f.title.value = x.title;
              f.author.value = x.author;
              if (x.genre && !f.genre.value) f.genre.value = x.genre;
              if (x.pages) f.pages.value = String(x.pages);
              if (x.isbn) f.isbn.value = x.isbn;
              if (x.cover) f.cover.value = x.cover;
              clear(res);
              checkDup();
              toast("Filled in from Open Library.");
            },
          },
          x.cover ? h("img", { src: x.cover.replace("-L.jpg", "-S.jpg"), alt: "", loading: "lazy" }) : h("span", { class: "sp-result-ph" }),
          h("span", null, h("b", null, x.title), h("small", null, [x.author, x.year].filter(Boolean).join(" · "))),
        );
      q.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          void run();
        }
      });
      lookupBox = h("div", { class: "sp-box" }, h("b", null, "Find it on Open Library"), h("p", { class: "sp-note" }, "Fills in author, pages, ISBN and cover."), h("div", { class: "sp-inline" }, q, btn([icon("search", 15), "Search"], run, "sm")), res);
    }

    const form = h(
      "form",
      { class: "sp-form", novalidate: true },
      id ? null : lookupBox,
      field("Status", statusSeg),
      field("Title", f.title),
      dup,
      h("div", { class: "sp-two" }, field("Author", f.author), field("Genre", f.genre)),
      h("div", { class: "sp-two" }, field("Pages", f.pages), field("ISBN", f.isbn)),
      ownBlock,
      wishBlock,
      field("Cover", f.cover),
      field("Notes", f.notes),
      h("div", { class: "sp-form-actions" }, btn("Cancel", () => (id ? openBook(id) : closeSheet()), ""), h("button", { type: "submit", class: "sp-btn pri grow" }, id ? "Save changes" : "Add book")),
    );
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const title = f.title.value.trim();
      if (!title) {
        swap(dup, h("p", { class: "sp-warn" }, "Add a title first."));
        return f.title.focus();
      }
      const num = (el: HTMLInputElement) => (el.value.trim() === "" ? undefined : Number(el.value));
      const date = (el: HTMLInputElement) => (isDate(el.value) ? el.value : undefined);
      const lentTo = f.lentTo.value.trim() || undefined;
      const p: Partial<Book> = {
        title,
        author: f.author.value.trim(),
        genre: f.genre.value.trim(),
        pages: num(f.pages),
        isbn: f.isbn.value.replace(/[^\dXx]/g, "") || undefined,
        cover: f.cover.value.trim() || undefined,
        notes: f.notes.value,
        status,
      };
      if (status === "wishlist") Object.assign(p, { priority, price: num(f.price), lentTo: undefined, lentOn: undefined });
      else {
        Object.assign(p, {
          rating,
          page: num(f.page),
          copies: Math.max(1, num(f.copies) || 1),
          started: date(f.started),
          finished: date(f.finished) || (status === "read" && !old?.finished ? today() : date(f.finished)),
          lentTo,
          lentOn: lentTo ? date(f.lentOn) || (old?.lentTo === lentTo ? old?.lentOn : today()) : undefined,
          priority: undefined,
          price: undefined,
        });
        if (old?.lentTo && old.lentTo !== lentTo) p.loans = [...old.loans, { to: old.lentTo, on: old.lentOn, back: today() }];
      }
      if (old) act(store.update(old.id, p), "Saved.", () => openBook(old.id));
      else
        act(
          store.create(p).then((nb) => {
            tab = nb.status === "wishlist" ? "wishlist" : "books";
            closeSheet();
            render();
            toast(`Added "${nb.title}".`);
          }),
        );
    });
    sync();
    checkDup();
    openSheet(old ? "Edit book" : "Add a book", form, undefined);
  }

  // ---------- paste many ----------
  function openPaste() {
    const area = h("textarea", { class: "sp-input sp-area tall", placeholder: "The Remains of the Day - Kazuo Ishiguro (read)\nEmma - Jane Austen\nPiranesi - Susanna Clarke (wish)" });
    const count = h("p", { class: "sp-note" });
    area.addEventListener("input", () => (count.textContent = `${parseList(area.value).length} books found`));
    const go = async () => {
      const items = parseList(area.value);
      if (!items.length) return area.focus();
      let n = 0;
      let skipped = 0;
      for (const it of items) {
        if (sameTitle(store.list(), it.title || "")) {
          skipped++;
          continue;
        }
        try {
          await store.create({ ...it, finished: it.status === "read" ? today() : undefined });
          n++;
        } catch (e) {
          console.error("[Spines]", e);
        }
      }
      closeSheet();
      render();
      toast(`Added ${n} book${n === 1 ? "" : "s"}${skipped ? `, skipped ${skipped} already on your shelf` : ""}.`);
    };
    openSheet("Add many at once", [
      h("p", { class: "sp-note" }, "One book per line. Put the author after a dash. Add (read), (reading) or (wish) at the end if you like. Books already on your shelf are skipped."),
      area,
      count,
      btn("Add these books", go, "pri wide"),
    ]);
  }

  const unsub = store.subscribe(() => {
    render();
    if (sheet?.id && !find(sheet.id)) closeSheet(false);
  });
  render();

  return {
    destroy() {
      unsub();
      closeSheet(false);
      toastEl?.remove();
      clear(root);
    },
    render,
    openAdd: (p) => openForm(null, p),
    focusCheck: () => checkInput.focus(),
    setOptions(o) {
      opts = { ...opts, ...o };
      render();
    },
  };
}
