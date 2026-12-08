import { App, ItemView, Notice, Plugin, PluginSettingTab, Setting, TFile, WorkspaceLeaf, debounce, normalizePath, requestUrl } from "obsidian";
import { Book, applyToProperties, hasBookTag } from "../core/book";
import { lookupBooks } from "../core/lookup";
import { Backend, NoteStore } from "../core/store";
import { SpinesHandle, mountSpines } from "../ui/app";
import BASE_TEMPLATE from "../../vault-template/Spines.base";

export const VIEW_TYPE = "spines-shelf";

interface SpinesSettings {
  title: string;
  folder: string;
  anywhere: boolean;
  currency: string;
  lateDays: number;
}

const DEFAULTS: SpinesSettings = {
  title: "My Shelf",
  folder: "Books",
  anywhere: true,
  currency: "",
  lateDays: 30,
};

class VaultBackend implements Backend {
  constructor(private plugin: SpinesPlugin) {}
  get app(): App {
    return this.plugin.app;
  }
  get folder(): string {
    return normalizePath(this.plugin.prefs.folder || "").replace(/^\/$/, "");
  }

  private inFolder(f: TFile): boolean {
    const d = this.folder;
    return !d || f.path.startsWith(d + "/");
  }

  /** A note is a book if it's tagged #book, or it sits in the books folder and has book-like properties. */
  private isBook(f: TFile): boolean {
    const fm = this.app.metadataCache.getFileCache(f)?.frontmatter;
    if (!fm) return false;
    if (hasBookTag(fm)) return this.plugin.prefs.anywhere || this.inFolder(f);
    return !!this.folder && this.inFolder(f) && ("author" in fm || "status" in fm);
  }

  async list() {
    const files = this.app.vault.getMarkdownFiles().filter((f) => this.isBook(f));
    return Promise.all(files.map(async (f) => ({ path: f.path, text: await this.app.vault.cachedRead(f) })));
  }

  private file(path: string): TFile {
    const f = this.app.vault.getFileByPath(normalizePath(path));
    if (!(f instanceof TFile)) throw new Error(`Note not found: ${path}`);
    return f;
  }

  async read(path: string) {
    return this.app.vault.cachedRead(this.file(path));
  }

  async write(path: string, text: string) {
    const p = normalizePath(path);
    const f = this.app.vault.getFileByPath(p);
    if (f) {
      await this.app.vault.process(f, () => text);
      return;
    }
    const dir = p.split("/").slice(0, -1).join("/");
    if (dir && !this.app.vault.getFolderByPath(dir)) await this.app.vault.createFolder(dir);
    await this.app.vault.create(p, text);
  }

  async update(path: string, fn: (t: string) => string) {
    await this.app.vault.process(this.file(path), fn);
  }

  async patchProperties(path: string, patch: Partial<Book>) {
    await this.app.fileManager.processFrontMatter(this.file(path), (fm: Record<string, unknown>) => applyToProperties(fm, patch));
  }

  async remove(path: string) {
    await this.app.fileManager.trashFile(this.file(path));
  }

  async exists(path: string) {
    return !!this.app.vault.getAbstractFileByPath(normalizePath(path));
  }
}

class ShelfView extends ItemView {
  handle: SpinesHandle | null = null;
  constructor(leaf: WorkspaceLeaf, private plugin: SpinesPlugin) {
    super(leaf);
  }
  override getViewType() {
    return VIEW_TYPE;
  }
  override getDisplayText() {
    return this.plugin.prefs.title || "Spines";
  }
  override getIcon() {
    return "library";
  }
  override async onOpen() {
    this.contentEl.empty();
    this.contentEl.addClass("spines-view");
    const root = this.contentEl.createDiv();
    const s = this.plugin.prefs;
    this.handle = mountSpines(root, this.plugin.store, {
      title: s.title,
      currency: s.currency,
      lateDays: s.lateDays,
      themeClass: "is-obsidian",
      layer: this.contentEl.ownerDocument.body,
      storage: {
        get: (k) => {
          const v: unknown = this.app.loadLocalStorage(k);
          return typeof v === "string" ? v : null;
        },
        set: (k, v) => this.app.saveLocalStorage(k, v),
      },
    });
  }
  override async onClose() {
    this.handle?.destroy();
    this.handle = null;
  }
}

export default class SpinesPlugin extends Plugin {
  prefs: SpinesSettings = { ...DEFAULTS };
  store!: NoteStore;

  override async onload() {
    await this.loadSettings();
    const backend = new VaultBackend(this);
    this.store = new NoteStore(backend, "Obsidian vault", {
      requireTag: false,
      lookup: (q) => lookupBooks(async (url) => (await requestUrl({ url })).json as unknown, q),
      coverSrc: (b) => this.coverSrc(b),
      openNote: (b) => {
        const f = this.app.vault.getFileByPath(b.id);
        if (f) void this.app.workspace.getLeaf("tab").openFile(f);
      },
    });

    this.registerView(VIEW_TYPE, (leaf) => new ShelfView(leaf, this));
    this.addRibbonIcon("library", "Open bookshelf", () => this.activate());

    this.addCommand({ id: "open-shelf", name: "Open bookshelf", callback: () => this.activate() });
    this.addCommand({ id: "add-book", name: "Add a book", callback: async () => (await this.activate())?.handle?.openAdd() });
    this.addCommand({ id: "check-owned", name: "Check if I already own a book", callback: async () => (await this.activate())?.handle?.focusCheck() });
    this.addCommand({ id: "create-base", name: "Create a Bases view of my books", callback: () => this.createBase() });

    const reload = debounce(() => void this.store.load(), 400, true);
    this.app.workspace.onLayoutReady(() => {
      void this.store.load();
      this.registerEvent(this.app.metadataCache.on("changed", reload));
      this.registerEvent(this.app.vault.on("delete", reload));
      this.registerEvent(this.app.vault.on("rename", reload));
    });

    this.addSettingTab(new SpinesSettingTab(this.app, this));
  }

  coverSrc(b: Book): string | null {
    const c = (b.cover || "").trim();
    if (!c) return null;
    if (/^https?:\/\//i.test(c)) return c;
    const link = c.replace(/^!?\[\[/, "").replace(/(\|.*)?\]\]$/, "").trim();
    const f = this.app.metadataCache.getFirstLinkpathDest(link, b.id) ?? this.app.vault.getAbstractFileByPath(normalizePath(link));
    return f instanceof TFile ? this.app.vault.getResourcePath(f) : null;
  }

  async activate(): Promise<ShelfView | null> {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
    await workspace.revealLeaf(leaf);
    return leaf.view instanceof ShelfView ? leaf.view : null;
  }

  async createBase() {
    const dir = normalizePath(this.prefs.folder || "");
    const path = normalizePath(`${dir ? dir + "/" : ""}Books.base`);
    let f = this.app.vault.getAbstractFileByPath(path);
    if (!f) {
      if (dir && !this.app.vault.getAbstractFileByPath(dir)) await this.app.vault.createFolder(dir);
      f = await this.app.vault.create(path, BASE_TEMPLATE);
      new Notice(`Created ${path}`);
    }
    if (f instanceof TFile) await this.app.workspace.getLeaf("tab").openFile(f);
  }

  refreshViews() {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      const v = leaf.view;
      if (v instanceof ShelfView) v.handle?.setOptions({ title: this.prefs.title, currency: this.prefs.currency, lateDays: this.prefs.lateDays });
    }
  }

  async loadSettings() {
    this.prefs = { ...DEFAULTS, ...((await this.loadData()) as Partial<SpinesSettings>) };
  }

  async saveSettings() {
    await this.saveData(this.prefs);
    this.refreshViews();
  }
}

class SpinesSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: SpinesPlugin) {
    super(app, plugin);
  }

  override display(): void {
    const { containerEl } = this;
    const s = this.plugin.prefs;
    const save = async () => this.plugin.saveSettings();
    containerEl.empty();

    new Setting(containerEl)
      .setName("Shelf name")
      .setDesc("The heading on your shelf.")
      .addText((t) => t.setPlaceholder("My Shelf").setValue(s.title).onChange(async (v) => ((s.title = v.trim() || DEFAULTS.title), await save())));

    new Setting(containerEl)
      .setName("Books folder")
      .setDesc("New book notes are created here. Notes in this folder with an author or status property count as books.")
      .addText((t) =>
        t.setPlaceholder("Books").setValue(s.folder).onChange(async (v) => {
          s.folder = normalizePath(v.trim() || "/").replace(/^\/$/, "");
          await save();
          await this.plugin.store.load();
        }),
      );

    new Setting(containerEl)
      .setName("Find books anywhere")
      .setDesc("Also show notes tagged #book outside the books folder.")
      .addToggle((t) =>
        t.setValue(s.anywhere).onChange(async (v) => {
          s.anywhere = v;
          await save();
          await this.plugin.store.load();
        }),
      );

    new Setting(containerEl)
      .setName("Currency")
      .setDesc("Three-letter code for wishlist prices, like INR, USD or EUR. Leave empty for plain numbers.")
      .addText((t) => t.setPlaceholder("INR").setValue(s.currency).onChange(async (v) => ((s.currency = v.trim().toUpperCase().slice(0, 3)), await save())));

    new Setting(containerEl)
      .setName("Overdue after (days)")
      .setDesc("Lent books older than this are highlighted.")
      .addText((t) =>
        t.setValue(String(s.lateDays)).onChange(async (v) => {
          const n = parseInt(v, 10);
          if (n > 0) {
            s.lateDays = n;
            await save();
          }
        }),
      );

    new Setting(containerEl)
      .setName("Bases view")
      .setDesc("Create Books.base with Shelf, Reading, To read, Lent out and Wishlist views over the same notes.")
      .addButton((b) => b.setButtonText("Create Books.base").onClick(() => this.plugin.createBase()));
  }
}
