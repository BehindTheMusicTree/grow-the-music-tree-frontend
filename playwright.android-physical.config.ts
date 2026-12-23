import { isAbsolute } from "node:path";
import { defineConfig } from "@playwright/test";

// `pnpm android:pr` runs this trusted suite against a candidate PR's playground build.
const dist = process.env.ANDROID_REPLAY_DIST;
if (dist !== undefined && !isAbsolute(dist)) throw new Error("ANDROID_REPLAY_DIST must be an absolute path");
const outDir = dist ? ` --outDir ${JSON.stringify(dist)}` : "";

export default defineConfig({
  testDir: "./browser/android/physical",
  workers: 1,
  retries: 0,
  timeout: 60_000,
  outputDir: "android-physical-results",
  webServer: {
    command: `pnpm --filter genre-tree-view-playground exec vite preview --host 127.0.0.1 --port 4174 --strictPort${outDir}`,
    url: "http://127.0.0.1:4174",
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
