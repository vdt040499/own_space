import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";
import { ADMIN_STATE, READER_STATE } from "./e2e/support/accounts";
import { E2E_CONTACT_EMAIL } from "./e2e/support/contact";

const PORT = 3200;
const ADMIN_CONTENT =
  /admin-(albums|comics|cover|video|import|downloads)\.spec\.ts/;

/** The three widths from PLAN.md section 4. */
const WIDTHS = [
  { name: "w360", width: 360, height: 780 },
  { name: "w768", width: 768, height: 1024 },
  { name: "w1280", width: 1280, height: 800 },
] as const;

const ORIGIN = `http://localhost:${PORT}`;

/** Public files come from the app itself (local storage driver, dev only). */
const CDN_URL = `${ORIGIN}/dev-storage/public`;

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  // One retry: a dev server that compiles on demand can stall under load.
  // A test that needed it is reported as "flaky", never silently passed.
  retries: 1,
  reporter: "list",
  use: {
    baseURL: ORIGIN,
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    ...WIDTHS.map(({ name, width, height }) => ({
      name,
      dependencies: ["setup"],
      testIgnore: [/auth\.setup\.ts/, ADMIN_CONTENT],
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width, height },
        storageState: READER_STATE,
      },
    })),
    // Publishes titles into the shared test database, which would move the
    // cards the catalog tests look for. So it runs after them, at one width:
    // uploading is desktop-first.
    {
      name: "admin-content",
      testMatch: ADMIN_CONTENT,
      dependencies: WIDTHS.map(({ name }) => name),
      use: { ...devices["Desktop Chrome"], storageState: ADMIN_STATE },
    },
  ],
  webServer: {
    // Always the _test database; the dev database is never touched by e2e.
    command: `pnpm exec next dev -p ${PORT}`,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
      // Never the owner's real storage, whatever .env says.
      STORAGE_DRIVER: "local",
      // Never the owner's Bunny library. Check often, so tests do not wait.
      VIDEO_DRIVER: "local",
      VIDEO_RECHECK_SECONDS: "1",
      CONTACT_EMAIL: E2E_CONTACT_EMAIL,
      APP_ORIGIN: ORIGIN,
      NEXT_PUBLIC_CDN_URL: CDN_URL,
      NEXT_DIST_DIR: ".next-e2e",
    },
    url: `http://localhost:${PORT}/health`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
