import { defineConfig, devices } from "@playwright/test";

// Browser tests run against a fixture-mode server on its own data directory.
const port = Number(process.env.E2E_PORT ?? 3410);

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: "test-results/e2e-results.json" }]],
  use: { baseURL: `http://localhost:${port}`, channel: process.env.PW_CHANNEL ?? "chrome", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: process.env.PW_CHANNEL ?? "chrome" } },
    { name: "mobile", use: { ...devices["Pixel 7"], channel: process.env.PW_CHANNEL ?? "chrome" }, testMatch: /reader|contributor|mobile/ },
  ],
  webServer: {
    command: `SHOTDESK_DATA_DIR=.data-e2e SHOTDESK_DISABLE_LIVE=1 npx next dev -p ${port}`,
    url: `http://localhost:${port}/api/health`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
