// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";

const { FakeApp, Notice } = await import("./obsidian-mock");
const { default: SpinesPlugin } = await import("../src/obsidian/main");

const tick = () => new Promise((r) => setTimeout(r, 20));

describe("Obsidian plugin", () => {
  let app: InstanceType<typeof FakeApp>;
  let plugin: InstanceType<typeof SpinesPlugin>;

  beforeEach(async () => {
    document.body.replaceChildren();
    app = new FakeApp();
    app.files.set("Books/Emma.md", "---\ntitle: Emma\nauthor: Jane Austen\nstatus: reading\ncustom: stays\ntags: [book]\n---\nNice.\n");
    app.files.set("Books/Old.md", "---\nauthor: Someone\nstatus: read\n---\n");
    app.files.set("Reading/Dune.md", "---\ntitle: Dune\ncover: \"[[dune.jpg]]\"\ntags: [book]\n---\n");
    app.files.set("Attachments/dune.jpg", "");
    app.files.set("Daily/today.md", "---\nmood: good\n---\n");
    plugin = new SpinesPlugin(app as never, {} as never);
    await plugin.onload();
    await plugin.store.load();
  });

  it("finds tagged notes anywhere plus book-like notes in the folder", () => {
    expect(plugin.store.list().map((b) => b.title).sort()).toEqual(["Dune", "Emma", "Old"]);
  });

  it("resolves vault image covers", () => {
    const dune = plugin.store.list().find((b) => b.title === "Dune")!;
    expect(plugin.coverSrc(dune)).toBe("app://local/Attachments/dune.jpg");
  });

  it("registers commands", () => {
    expect((plugin as unknown as { commands: { id: string }[] }).commands.map((c) => c.id)).toEqual(["open-shelf", "add-book", "check-owned", "create-base"]);
  });

  it("opens the shelf view and renders books", async () => {
    const view = await plugin.activate();
    expect(view).toBeTruthy();
    const root = (view as unknown as { contentEl: HTMLElement }).contentEl;
    expect(root.querySelector(".sp-title")?.textContent).toBe("My Shelf");
    expect(root.querySelectorAll(".sp-spine").length).toBe(3);
    expect(root.querySelector(".spines")?.classList.contains("is-obsidian")).toBe(true);
  });

  it("edits properties through processFrontMatter, keeping other fields and the body", async () => {
    await plugin.store.update("Books/Emma.md", { status: "read", rating: 4, lentTo: "Riya", lentOn: "2026-12-01" });
    const t = app.files.get("Books/Emma.md")!;
    expect(t).toContain("status: read");
    expect(t).toContain("rating: 4");
    expect(t).toContain("lent_to: Riya");
    expect(t).toContain("custom: stays");
    expect(t).toContain("Nice.");
  });

  it("edits notes and properties together without disturbing the frontmatter text", async () => {
    await plugin.store.update("Books/Emma.md", { rating: 5, notes: "Changed my mind." });
    const t = app.files.get("Books/Emma.md")!;
    expect(t).toContain("rating: 5");
    expect(t).toContain("custom: stays");
    expect(t.trim().endsWith("Changed my mind.")).toBe(true);
    expect(t).not.toContain("Nice.");
  });

  it("creates notes in the books folder and trashes on delete", async () => {
    const b = await plugin.store.create({ title: "Piranesi", author: "Susanna Clarke" });
    expect(b.id).toBe("Books/Piranesi.md");
    expect(app.files.get("Books/Piranesi.md")).toContain("tags:\n  - book");
    await plugin.store.remove(b.id);
    expect(app.files.has("Books/Piranesi.md")).toBe(false);
  });

  it("creates the Bases file", async () => {
    await plugin.createBase();
    expect(app.files.get("Books/Books.base")).toContain('file.hasTag("book")');
    expect(Notice.last).toContain("Books.base");
  });

  it("adds a book through the UI", async () => {
    const view = (await plugin.activate())!;
    view.handle!.openAdd({ title: "Circe" });
    await tick();
    const form = document.querySelector(".sp-sheet form") as HTMLFormElement;
    (form.querySelector("input[name=author]") as HTMLInputElement).value = "Madeline Miller";
    form.requestSubmit();
    await tick();
    expect(app.files.get("Books/Circe.md")).toContain("author: Madeline Miller");
  });
});
