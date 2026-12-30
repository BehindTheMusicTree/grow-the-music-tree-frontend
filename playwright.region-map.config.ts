import { defineConfig, devices } from "@playwright/test";

const url = "http://127.0.0.1:4174";

export default defineConfig({
  testDir: "./apps/region-map-playground/e2e",
  retries: process.env.CI ? 1 : 0,
  expect: { timeout: 30_000 },
  use: {
    baseURL: url,
    trace: "retain-on-failure",
    channel: process.env.PLAYWRIGHT_CHANNEL,
    launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "pnpm --filter region-map-playground exec vite preview --host 127.0.0.1 --port 4174 --strictPort",
    url,
    reuseExistingServer: false,
  },
});
