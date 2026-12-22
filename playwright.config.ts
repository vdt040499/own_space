import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";
import { READER_STATE } from "./e2e/support/accounts";

const PORT = 3200;

/** The three widths from PLAN.md section 4. */
const WIDTHS = [
  { name: "w360", width: 360, height: 780 },
  { name: "w768", width: 768, height: 1024 },
  { name: "w1280", width: 1280, height: 800 },
] as const;

/** Dev placeholder pages are served by the app itself (see Task 3). */
const CDN_URL = `http://localhost:${PORT}/dev-images`;

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  // One retry: a dev server that compiles on demand can stall under load.
  // A test that needed it is reported as "flaky", never silently passed.
  retries: 1,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    ...WIDTHS.map(({ name, width, height }) => ({
      name,
      dependencies: ["setup"],
      testIgnore: /auth\.setup\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width, height },
        storageState: READER_STATE,
      },
    })),
  ],
  webServer: {
    // Always the _test database; the dev database is never touched by e2e.
    command: `pnpm exec next dev -p ${PORT}`,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
      NEXT_PUBLIC_CDN_URL: CDN_URL,
      NEXT_DIST_DIR: ".next-e2e",
    },
    url: `http://localhost:${PORT}/health`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
