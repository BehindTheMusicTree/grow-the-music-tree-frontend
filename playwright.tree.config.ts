import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./browser",
  testIgnore: "android/**",
  fullyParallel: false,
  workers: 1,
  use: { baseURL: "http://127.0.0.1:4173", trace: "retain-on-failure", channel: process.env.PLAYWRIGHT_CHANNEL },
  projects: [
    { name: "chromium-touch", use: { ...devices["Pixel 5"] } },
    { name: "chromium-desktop", use: { browserName: "chromium" as const } },
    // Full Chromium (not the headless shell) rasterizes on a real GPU; only hosts with one opt in (macOS CI job).
    ...(process.env.GTV_GPU_TESTS === "1"
      ? [{ name: "chromium-gpu", testMatch: /(drag-latency|pinch-raster|pinch-jank|zoom-settle-raster)\.spec\.ts$/, use: { browserName: "chromium" as const, channel: "chromium" } }]
      : []),
  ],
  webServer: {
    command: "pnpm --filter genre-tree-view-playground exec vite preview --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: false,
  },
});
