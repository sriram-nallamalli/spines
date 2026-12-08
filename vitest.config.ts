import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    {
      name: "base-as-text",
      transform(code, id) {
        if (id.endsWith(".base")) return { code: `export default ${JSON.stringify(code)};`, map: null };
      },
    },
  ],
  resolve: { alias: { obsidian: fileURLToPath(new URL("./test/obsidian-mock.ts", import.meta.url)) } },
  define: { __SAMPLE__: "{}", __VERSION__: '"test"' },
  test: { include: ["test/**/*.test.ts"] },
});
