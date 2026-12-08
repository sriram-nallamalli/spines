// Lints the plugin's code with Obsidian's own rules (the ones its automated review uses).
import { defineConfig, globalIgnores } from "eslint/config";
import obsidianmd from "eslint-plugin-obsidianmd";

export default defineConfig([
  // Build output, Node scripts, tests and the web-only shell are not plugin code.
  globalIgnores(["node_modules", "dist", "scripts", "test", "src/web", "vitest.config.ts", "vault-template"]),
  ...obsidianmd.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ["eslint.config.*"] },
      },
    },
  },
]);
