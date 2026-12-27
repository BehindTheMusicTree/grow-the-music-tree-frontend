import path from "path";
import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [react(), tsconfigPaths()],
  resolve: {
    alias: {
      "@contexts": path.resolve(__dirname, "src/contexts"),
      "@hooks": path.resolve(__dirname, "src/hooks"),
      "@app-types": path.resolve(__dirname, "src/types"),
      "@components": path.resolve(__dirname, "src/components"),
      "@lib": path.resolve(__dirname, "src/lib"),
    },
  },
  test: {
    environment: "happy-dom",
    environmentOptions: { happyDOM: { settings: { disableIframePageLoading: true } } },
    setupFiles: ["./vitest.setup.ts"],
    testTimeout: 20_000,
    env: { NEXT_PUBLIC_CONTACT_EMAIL: "test@example.com", NEXT_PUBLIC_TILES_BASE_URL: "https://tiles.example.com", NEXT_PUBLIC_GROW_SITE_ORIGIN: "https://grow-staging.example.org" },
    include: ["**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
    exclude: [...configDefaults.exclude, ".claude/**", "e2e/**", "packages/**", "apps/**", "browser/**", "scripts/android-*.test.mjs"],
    server: {
      deps: {
        inline: ["@behindthemusictree/grow-core"],
      },
    },
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      exclude: [
        "**/node_modules/**",
        "src/test/",
        "**/*.d.ts",
        "**/*.config.*",
        "**/mockData",
        "src/lib/sentry.js",
        ".next/**",
        "packages/**",
        "apps/**",
      ],
      thresholds: {
        lines: 21,
        statements: 21,
        functions: 51,
        branches: 71,
      },
    },
  },
});
