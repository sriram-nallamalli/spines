import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { parseNote, today } from "../core/book";
import { lookupBooks } from "../core/lookup";
import { MemoryBackend, NoteStore } from "../core/store";
import { SpinesHandle, mountSpines } from "../ui/app";
import { Child, h, icon, swap } from "../ui/dom";
import { FolderBackend, LocalBackend, canOpenFolders, ensurePermission, loadHandle, pickFolder, saveHandle } from "./backends";

const REPO = "https://github.com/sriram-nallamalli/spines";
const SRC = "spines:web:source";
const SET = "spines:web:settings";

type Source = "demo" | "local" | "folder";
interface WebSettings {
  title: string;
  currency: string;
}

const app = document.getElementById("app")!;
const chip = document.getElementById("source")!;
const switchBtn = document.getElementById("switch") as HTMLButtonElement;
let handle: SpinesHandle | null = null;
let store: NoteStore | null = null;

const ls = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  },
};

function settings(): WebSettings {
  try {
    return { title: "My Shelf", currency: "", ...JSON.parse(ls.get(SET) || "{}") };
  } catch {
    return { title: "My Shelf", currency: "" };
  }
}

const lookup = (q: string) =>
  lookupBooks(async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Open Library ${r.status}`);
    return r.json();
  }, q);

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = h("a", { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function exportZip() {
  if (!store) return;
  const files: Record<string, Uint8Array> = {};
  const be = store.backend as MemoryBackend;
  for (const [p, t] of be.files) files[p] = strToU8(t);
  download(`spines-library-${today()}.zip`, zipSync(files, { level: 6 }), "application/zip");
}

async function importFiles(list: FileList | null) {
  if (!list || !store) return;
  const be = store.backend as MemoryBackend;
  let n = 0;
  const add = async (name: string, text: string) => {
    const path = `Books/${name.split("/").pop()}`;
    if (!parseNote(path, text)) return;
    await be.write((await be.exists(path)) ? path.replace(/\.md$/, ` ${Date.now() % 1000}.md`) : path, text);
    n++;
  };
  for (const f of Array.from(list)) {
    if (f.name.endsWith(".zip")) {
      const z = unzipSync(new Uint8Array(await f.arrayBuffer()));
      for (const [p, data] of Object.entries(z)) if (p.endsWith(".md") && !p.startsWith("__MACOSX")) await add(p, strFromU8(data));
    } else if (f.name.endsWith(".md")) await add(f.name, await f.text());
  }
  await store.load();
  alertBar(n ? `Imported ${n} book note${n === 1 ? "" : "s"}.` : "No book notes found. Spines looks for Markdown notes tagged #book.");
}

function alertBar(msg: string) {
  const el = h("div", { class: "web-flash", role: "status" }, msg);
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

function openSettings() {
  const s = settings();
  const title = h("input", { class: "sp-input", value: s.title, "aria-label": "Shelf name" });
  const cur = h("input", { class: "sp-input", value: s.currency, placeholder: "INR, USD, EUR…", maxlength: "3", "aria-label": "Currency code" });
  const dlg = h(
    "dialog",
    { class: "web-dialog spines-layer" },
    h(
      "form",
      { method: "dialog" },
      h("h2", null, "Settings"),
      h("label", { class: "sp-field" }, h("span", { class: "sp-label-t" }, "Shelf name"), title),
      h("label", { class: "sp-field" }, h("span", { class: "sp-label-t" }, "Currency for wishlist prices"), cur),
      h("div", { class: "sp-form-actions" }, h("button", { class: "sp-btn", value: "cancel" }, "Cancel"), h("button", { class: "sp-btn pri grow", value: "ok" }, "Save")),
    ),
  );
  dlg.addEventListener("close", () => {
    if (dlg.returnValue === "ok") {
      const n = { title: title.value.trim() || "My Shelf", currency: cur.value.trim().toUpperCase().slice(0, 3) };
      ls.set(SET, JSON.stringify(n));
      handle?.setOptions(n);
      document.title = `${n.title} · Spines`;
    }
    dlg.remove();
  });
  document.body.appendChild(dlg);
  dlg.showModal();
}

function tools(src: Source): () => Child {
  return () => {
    const common = h("button", { type: "button", class: "sp-btn sm", onclick: openSettings }, "Settings");
    if (src === "demo") return [h("button", { type: "button", class: "sp-btn sm pri", onclick: () => welcome() }, "Start my own library"), common];
    if (src === "folder") return [h("button", { type: "button", class: "sp-btn sm", onclick: () => store?.load() }, "Reload from folder"), common];
    const file = h("input", { type: "file", accept: ".md,.zip", multiple: true, hidden: true });
    file.addEventListener("change", () => importFiles(file.files));
    return [
      h("button", { type: "button", class: "sp-btn sm", onclick: exportZip }, "Export as Markdown (.zip)"),
      h("label", { class: "sp-btn sm" }, "Import .md or .zip", file),
      common,
    ];
  };
}

async function open(src: Source, folder?: FolderBackend) {
  handle?.destroy();
  const s = settings();
  let label = "";
  if (src === "demo") {
    store = new NoteStore(new MemoryBackend("Books", __SAMPLE__), "Demo", { lookup });
    label = "Demo shelf · nothing is saved";
  } else if (src === "local") {
    store = new NoteStore(new LocalBackend(), "This browser", { lookup });
    label = "Saved in this browser";
  } else {
    store = new NoteStore(folder!, folder!.root.name, { lookup });
    label = `Folder: ${folder!.root.name}${folder!.folder ? ` / ${folder!.folder}` : ""}`;
  }
  ls.set(SRC, src);
  chip.textContent = label;
  switchBtn.hidden = false;
  await store.load();
  swap(app);
  const root = h("div");
  app.appendChild(root);
  handle = mountSpines(root, store, { title: s.title, currency: s.currency, tools: tools(src), storage: { get: ls.get, set: ls.set } });
  window.scrollTo(0, 0);
  document.title = `${s.title} · Spines`;
}

async function openFolder(existing?: FileSystemDirectoryHandle) {
  try {
    const dir = (existing as Awaited<ReturnType<typeof pickFolder>>) || (await pickFolder());
    if (!(await ensurePermission(dir))) return alertBar("Spines needs permission to read and write that folder.");
    await saveHandle(dir);
    await open("folder", await new FolderBackend(dir).init());
  } catch (e) {
    if ((e as Error)?.name !== "AbortError") alertBar("Couldn't open that folder. " + ((e as Error)?.message || ""));
  }
}

const NOTE_SAMPLE = `---
title: Jane Eyre
author: Charlotte Brontë
status: reading
page: 212
pages: 624
lent_to: Riya
lent_on: 2026-10-12
cover: https://covers.openlibrary.org/b/isbn/9780141441146-L.jpg
tags:
  - book
---

Thornfield chapters are the best so far.`;

async function welcome() {
  handle?.destroy();
  handle = null;
  store = null;
  chip.textContent = "";
  switchBtn.hidden = true;
  document.title = "Spines · a bookshelf in plain Markdown";
  window.scrollTo(0, 0);
  const prev = ls.get(SRC) === "folder" && canOpenFolders ? await loadHandle() : undefined;
  const card = (title: string, text: Child, action: Child, primary = false) => h("div", { class: ["web-card", primary && "primary"] }, h("h3", null, title), h("p", null, text), action);
  swap(
    app,
    h(
      "section",
      { class: "web-hero" },
      h("div", { class: "web-hero-text" }, h("h1", null, "Your bookshelf, in plain Markdown."), h("p", { class: "lede" }, "Track the books you own, the ones you've read, who borrowed what, and what to buy next. Every book is a small Markdown note, so it opens in Obsidian or any text editor and stays yours.")),
      h("div", { class: "web-mini-shelf", "aria-hidden": "true" }, ["#1f4d3a", "#8a2f3c", "#d9c7a3", "#2b4166", "#9a6a22", "#55663a", "#5e3a5a", "#e9e0cf", "#a0522d"].map((c, i) => h("span", { style: { "--bg": c, height: `${120 + ((i * 37) % 50)}px`, width: `${24 + ((i * 13) % 16)}px` } }))),
    ),
    h(
      "section",
      { class: "web-choices" },
      prev ? card(`Reopen “${prev.name}”`, "Pick up where you left off.", h("button", { type: "button", class: "sp-btn pri", onclick: () => openFolder(prev) }, "Reopen folder"), true) : null,
      card(
        "Open a folder",
        canOpenFolders ? "Choose your Obsidian vault or any folder. Spines reads and writes Markdown notes right there." : "Needs Chrome, Edge or Arc on a computer. In Brave, turn on brave://flags/#file-system-access-api first.",
        h("button", { type: "button", class: `sp-btn ${prev ? "" : "pri"}`, disabled: !canOpenFolders || undefined, onclick: () => openFolder() }, "Choose folder"),
        !prev,
      ),
      card("Keep it in this browser", "No setup. Export everything as Markdown whenever you like.", h("button", { type: "button", class: "sp-btn", onclick: () => open("local") }, "Start here")),
      card("Try the demo", "Fourteen classics with covers, loans and a wishlist. Nothing is saved.", h("button", { type: "button", class: "sp-btn", onclick: () => open("demo") }, "Open demo")),
    ),
    h(
      "section",
      { class: "web-how" },
      h(
        "div",
        null,
        h("h2", null, "One book, one note"),
        h("p", null, "Spines keeps everything in the note's properties. Bases, Dataview, scripts and other apps can read the same files."),
        h("ul", null, h("li", null, "Check if you already own a book before buying it again."), h("li", null, "See who has your books, and for how long."), h("li", null, "Keep a wishlist that doesn't disappear."), h("li", null, "Look up covers, pages and ISBNs from Open Library.")),
        h("p", null, h("a", { class: "sp-btn sm", href: "spines-starter-vault.zip", download: "" }, icon("book", 15), "Download the starter vault"), " ", h("a", { class: "sp-btn sm", href: `${REPO}#obsidian-plugin` }, "Get the Obsidian plugin")),
      ),
      h("pre", { class: "web-code", "aria-label": "Example book note" }, h("code", null, NOTE_SAMPLE)),
    ),
  );
}

switchBtn.addEventListener("click", () => welcome());
window.addEventListener("focus", () => {
  if (ls.get(SRC) === "folder") store?.load();
});

(async () => {
  const last = ls.get(SRC);
  if (last === "local" || last === "demo") await open(last);
  else await welcome();
})();
