import { fileURLToPath } from "node:url";
import { coverageConfigDefaults, defineConfig } from "vitest/config";

const growCoreSrc = (subpath: string) => fileURLToPath(new URL(`../grow-core/src/${subpath}/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@behindthemusictree\/grow-core\/(transport|popup|player|genre-tree)$/, replacement: growCoreSrc("$1") },
      {
        find: "@behindthemusictree/grow-core/genre-tree/classification-fixture",
        replacement: fileURLToPath(new URL("../grow-core/src/genre-tree/classification-fixture.ts", import.meta.url)),
      },
      {
        find: "@behindthemusictree/grow-core/genre-tree/testing",
        replacement: fileURLToPath(new URL("../grow-core/src/genre-tree/testing.ts", import.meta.url)),
      },
    ],
  },
  test: {
    environment: "jsdom",
    globals: true,
    testTimeout: 20_000,
    setupFiles: ["./vitest.setup.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "cobertura"],
      include: ["src/**"],
      exclude: [...coverageConfigDefaults.exclude, "scripts/**"],
      thresholds: {
        lines: 85,
        functions: 85,
        branches: 85,
        statements: 85,
      },
    },
  },
});
