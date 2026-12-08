/** Web storage backends: a real folder on disk, or a library kept in this browser. */
import type { Backend } from "../core/store";
import { MemoryBackend } from "../core/store";

/* ---------- File System Access API (Chrome, Edge, Arc, Opera; Brave behind a flag) ---------- */

type DirHandle = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemHandle>;
  queryPermission?(o: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission?(o: { mode: "readwrite" }): Promise<PermissionState>;
};

export const canOpenFolders = typeof window !== "undefined" && "showDirectoryPicker" in window;

export async function pickFolder(): Promise<DirHandle> {
  const w = window as unknown as { showDirectoryPicker(o?: object): Promise<DirHandle> };
  return w.showDirectoryPicker({ id: "spines", mode: "readwrite" });
}

export async function ensurePermission(dir: DirHandle): Promise<boolean> {
  if (!dir.queryPermission) return true;
  if ((await dir.queryPermission({ mode: "readwrite" })) === "granted") return true;
  return (await dir.requestPermission?.({ mode: "readwrite" })) === "granted";
}

const SKIP = new Set([".obsidian", ".trash", ".git", "node_modules", ".github"]);

export class FolderBackend implements Backend {
  folder = "";
  constructor(public root: DirHandle) {}

  /** Vault root or a folder with a Books/ subfolder → new notes go in Books/. */
  async init(): Promise<this> {
    let hasBooks = false;
    let isVault = false;
    for await (const e of this.root.values()) {
      if (e.kind === "directory" && e.name === "Books") hasBooks = true;
      if (e.kind === "directory" && e.name === ".obsidian") isVault = true;
    }
    this.folder = hasBooks || isVault ? "Books" : "";
    return this;
  }

  async list() {
    const out: { path: string; text: string }[] = [];
    const walk = async (dir: DirHandle, prefix: string, depth: number) => {
      if (depth > 8) return;
      for await (const e of dir.values()) {
        if (e.name.startsWith(".") || SKIP.has(e.name)) continue;
        const p = prefix + e.name;
        if (e.kind === "directory") await walk(e as DirHandle, p + "/", depth + 1);
        else if (e.name.toLowerCase().endsWith(".md")) {
          const f = await (e as FileSystemFileHandle).getFile();
          if (f.size < 2_000_000) out.push({ path: p, text: await f.text() });
        }
      }
    };
    await walk(this.root, "", 0);
    return out;
  }

  private async dirOf(path: string, create: boolean): Promise<[DirHandle, string]> {
    const parts = path.split("/");
    const name = parts.pop()!;
    let d = this.root;
    for (const p of parts) d = (await d.getDirectoryHandle(p, { create })) as DirHandle;
    return [d, name];
  }

  async read(path: string) {
    const [d, name] = await this.dirOf(path, false);
    return (await (await d.getFileHandle(name)).getFile()).text();
  }

  async write(path: string, text: string) {
    const [d, name] = await this.dirOf(path, true);
    const fh = await d.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(text);
    await w.close();
  }

  async remove(path: string) {
    const [d, name] = await this.dirOf(path, false);
    await d.removeEntry(name);
  }

  async exists(path: string) {
    try {
      const [d, name] = await this.dirOf(path, false);
      await d.getFileHandle(name);
      return true;
    } catch {
      return false;
    }
  }
}

/* ---------- Remember the chosen folder between visits (IndexedDB holds the handle) ---------- */

function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("spines", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("kv");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("kv", mode);
      const req = fn(tx.objectStore("kv"));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    };
  });
}

export const saveHandle = (h: DirHandle) => idb("readwrite", (s) => s.put(h, "folder")).catch(() => undefined);
export const loadHandle = () => idb<DirHandle | undefined>("readonly", (s) => s.get("folder")).catch(() => undefined);

/* ---------- A library kept in this browser (localStorage), exportable as Markdown ---------- */

const LS = "spines:library:v1";

export class LocalBackend extends MemoryBackend {
  constructor() {
    super("Books");
    try {
      const raw = JSON.parse(localStorage.getItem(LS) || "{}") as Record<string, string>;
      for (const [k, v] of Object.entries(raw)) this.files.set(k, v);
    } catch {
      /* empty library */
    }
  }
  protected override changed() {
    try {
      localStorage.setItem(LS, JSON.stringify(Object.fromEntries(this.files)));
    } catch (e) {
      console.error("[Spines] Could not save to this browser", e);
      throw new Error("This browser's storage is full or blocked.");
    }
  }
}
