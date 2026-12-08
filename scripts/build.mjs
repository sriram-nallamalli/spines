// Build the Obsidian plugin and/or the web app.
//   node scripts/build.mjs plugin | web | all [--watch] [--serve]
import { build, context } from "esbuild";
import { zipSync, strToU8 } from "fflate";
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [, , target = "all", ...flags] = process.argv;
const watch = flags.includes("--watch");
const serve = flags.includes("--serve");
const pkg = JSON.parse(readFileSync("package.json", "utf8"));

function sampleVault() {
  const files = {};
  for (const f of readdirSync("vault-template/Books")) if (f.endsWith(".md")) files[`Books/${f}`] = readFileSync(join("vault-template/Books", f), "utf8");
  return files;
}

async function plugin() {
  const out = "dist/plugin";
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const opts = {
    entryPoints: ["src/obsidian/main.ts"],
    bundle: true,
    outfile: `${out}/main.js`,
    format: "cjs",
    platform: "browser",
    target: "es2020",
    external: ["obsidian", "electron", "@codemirror/*", "@lezer/*"],
    loader: { ".base": "text" },
    define: { __VERSION__: JSON.stringify(pkg.version), __SAMPLE__: "{}" },
    logLevel: "info",
    sourcemap: watch ? "inline" : false,
    treeShaking: true,
  };
  cpSync("manifest.json", `${out}/manifest.json`);
  writeFileSync(`${out}/styles.css`, readFileSync("src/ui/spines.css", "utf8") + "\n" + readFileSync("src/obsidian/view.css", "utf8"));
  if (watch) await (await context(opts)).watch();
  else await build(opts);
}

async function web() {
  const out = "dist/web";
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const sample = sampleVault();
  const opts = {
    entryPoints: ["src/web/main.ts"],
    bundle: true,
    outfile: `${out}/app.js`,
    format: "esm",
    target: "es2020",
    minify: !watch,
    loader: { ".base": "text" },
    define: { __VERSION__: JSON.stringify(pkg.version), __SAMPLE__: JSON.stringify(sample) },
    logLevel: "info",
    sourcemap: watch ? "inline" : false,
  };
  cpSync("src/web/index.html", `${out}/index.html`);
  cpSync("src/web/icon.svg", `${out}/icon.svg`);
  cpSync("src/web/og.png", `${out}/og.png`);
  cpSync("src/web/manifest.webmanifest", `${out}/manifest.webmanifest`);
  writeFileSync(`${out}/app.css`, readFileSync("src/ui/spines.css", "utf8") + "\n" + readFileSync("src/web/web.css", "utf8"));
  // Downloadable starter vault: the example notes plus the Bases file.
  const zip = { "Spines starter vault/Books.base": strToU8(readFileSync("vault-template/Spines.base", "utf8")) };
  for (const [p, t] of Object.entries(sample)) zip[`Spines starter vault/${p}`] = strToU8(t);
  zip["Spines starter vault/README.md"] = strToU8(readFileSync("vault-template/README.md", "utf8"));
  writeFileSync(`${out}/spines-starter-vault.zip`, zipSync(zip, { level: 9 }));
  writeFileSync(`${out}/.nojekyll`, "");
  if (watch) {
    const ctx = await context(opts);
    await ctx.watch();
    if (serve) {
      const { port } = await ctx.serve({ servedir: out, port: 5173 });
      console.log(`Spines web app on http://localhost:${port}`);
    }
  } else await build(opts);
}

if (target === "plugin" || target === "all") await plugin();
if (target === "web" || target === "all") await web();
