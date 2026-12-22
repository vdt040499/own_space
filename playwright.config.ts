import { defineConfig, devices } from "@playwright/test";

const PORT = 3200;

/** The three widths from PLAN.md section 4. */
const WIDTHS = [
  { name: "w360", width: 360, height: 780 },
  { name: "w768", width: 768, height: 1024 },
  { name: "w1280", width: 1280, height: 800 },
] as const;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
  },
  projects: WIDTHS.map(({ name, width, height }) => ({
    name,
    use: { ...devices["Desktop Chrome"], viewport: { width, height } },
  })),
  webServer: {
    // Next reads .env itself; the database is not needed for these pages.
    command: `pnpm exec next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/health`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
