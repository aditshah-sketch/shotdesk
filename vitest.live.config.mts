import { defineConfig } from "vitest/config";
import fs from "node:fs";
import path from "node:path";

// Live tests call real providers (Gemini, ScrapingBee, Commons, Openverse).
// Keys are read from .env.local; results are recorded, never mocked.
const env: Record<string, string> = {};
try {
  for (const line of fs.readFileSync(path.join(import.meta.dirname, ".env.local"), "utf8").split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) env[m[1]] = m[2].replace(/^"|"$/g, "");
  }
} catch {
  /* no .env.local: live tests will report missing credentials */
}

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
      "server-only": path.resolve(import.meta.dirname, "./tests/server-only-stub.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/live/**/*.test.ts"],
    testTimeout: 600_000,
    hookTimeout: 600_000,
    fileParallelism: false,
    env: { ...env, SHOTDESK_DATA_DIR: ".data-live-test", SHOTDESK_DISABLE_LIVE: "" },
  },
});
