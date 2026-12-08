/* A small stand-in for the Obsidian API, enough to run the plugin headless. */
import { joinNote, splitNote } from "../src/core/book";

const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
proto.empty = function (this: HTMLElement) {
  this.replaceChildren();
};
proto.addClass = function (this: HTMLElement, ...c: string[]) {
  this.classList.add(...c);
};
proto.createDiv = function (this: HTMLElement) {
  const d = document.createElement("div");
  this.appendChild(d);
  return d;
};

export class TFile {
  constructor(public path: string) {}
  get basename() {
    return this.path.split("/").pop()!.replace(/\.md$/, "");
  }
}
export class Notice {
  static last = "";
  constructor(m: string) {
    Notice.last = m;
  }
}
export const normalizePath = (p: string) => p.replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/|\/$/g, "") || "/";
export const debounce = <T extends (...a: unknown[]) => unknown>(fn: T) => fn;
export const requestUrl = async () => ({ json: { docs: [{ title: "Dune", author_name: ["Frank Herbert"], cover_i: 1 }] } });

export class FakeApp {
  files = new Map<string, string>();
  listeners: Record<string, ((...a: unknown[]) => void)[]> = {};
  views = new Map<string, (leaf: unknown) => unknown>();
  leaves: { view: unknown; setViewState(s: { type: string }): Promise<void>; openFile(f: TFile): Promise<void> }[] = [];
  opened: string[] = [];
  ls = new Map<string, unknown>();
  loadLocalStorage = (k: string) => this.ls.get(k) ?? null;
  saveLocalStorage = (k: string, v: unknown) => void this.ls.set(k, v);
  vault = {
    getMarkdownFiles: () => [...this.files.keys()].filter((p) => p.endsWith(".md")).map((p) => new TFile(p)),
    cachedRead: async (f: TFile) => this.files.get(f.path) ?? "",
    modify: async (f: TFile, t: string) => void this.files.set(f.path, t),
    create: async (p: string, t: string) => (this.files.set(p, t), new TFile(p)),
    createFolder: async () => undefined,
    process: async (f: TFile, fn: (t: string) => string) => void this.files.set(f.path, fn(this.files.get(f.path) ?? "")),
    getAbstractFileByPath: (p: string) => (this.files.has(p) ? new TFile(p) : null),
    getFileByPath: (p: string) => (this.files.has(p) ? new TFile(p) : null),
    getFolderByPath: (p: string) => ([...this.files.keys()].some((k) => k.startsWith(p + "/")) ? { path: p } : null),
    getResourcePath: (f: TFile) => `app://local/${f.path}`,
    on: () => ({}),
  };
  metadataCache = {
    getFileCache: (f: TFile) => ({ frontmatter: splitNote(this.files.get(f.path) ?? "").fm }),
    getFirstLinkpathDest: (link: string) => {
      const hit = [...this.files.keys()].find((p) => p.endsWith("/" + link) || p === link);
      return hit ? new TFile(hit) : null;
    },
    on: () => ({}),
  };
  fileManager = {
    processFrontMatter: async (f: TFile, fn: (fm: Record<string, unknown>) => void) => {
      const { fm, body } = splitNote(this.files.get(f.path) ?? "");
      fn(fm);
      this.files.set(f.path, joinNote(fm, body));
    },
    trashFile: async (f: TFile) => void this.files.delete(f.path),
  };
  workspace = {
    onLayoutReady: (cb: () => void) => cb(),
    getLeavesOfType: (t: string) => this.leaves.filter((l) => (l.view as { getViewType?: () => string })?.getViewType?.() === t),
    getLeaf: () => {
      const leaf = {
        view: null as unknown,
        setViewState: async (s: { type: string }) => {
          leaf.view = this.views.get(s.type)!(leaf);
          await (leaf.view as { onOpen(): Promise<void> }).onOpen();
        },
        openFile: async (f: TFile) => void this.opened.push(f.path),
      };
      this.leaves.push(leaf);
      return leaf;
    },
    revealLeaf: async () => undefined,
  };
}

export class Plugin {
  commands: { id: string; callback: () => unknown }[] = [];
  data: unknown = null;
  constructor(public app: FakeApp, public manifest: unknown) {}
  async loadData() {
    return this.data;
  }
  async saveData(d: unknown) {
    this.data = d;
  }
  registerView(type: string, f: (leaf: unknown) => unknown) {
    this.app.views.set(type, f);
  }
  addRibbonIcon() {}
  addCommand(c: { id: string; callback: () => unknown }) {
    this.commands.push(c);
  }
  registerEvent() {}
  addSettingTab() {}
}
export class ItemView {
  contentEl = document.createElement("div");
  constructor(public leaf: unknown) {}
}
export class PluginSettingTab {
  containerEl = document.createElement("div");
  constructor(public app: unknown, public plugin: unknown) {}
}
export class Setting {
  constructor(public el: HTMLElement) {}
  setName() { return this; }
  setDesc() { return this; }
  addText() { return this; }
  addToggle() { return this; }
  addButton() { return this; }
}
export type WorkspaceLeaf = unknown;
export type App = FakeApp;
