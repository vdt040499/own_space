import { defineConfig, devices } from "@playwright/test";
import { requireEnv } from "./e2e-prod/env";

/**
 * Read-only checks against the live site. Nothing starts a server and no
 * `.env` is loaded: the URL and accounts come from the shell.
 */
export default defineConfig({
  testDir: "e2e-prod",
  // One browser at a time: the live site rate-limits per client IP.
  workers: 1,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: requireEnv("PROD_URL"),
    // Most readers are on phones.
    ...devices["Pixel 7"],
  },
});
