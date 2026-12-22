import "dotenv/config";
import { execFileSync } from "node:child_process";
import { assertTestDatabaseUrl } from "./test-database";

/** Resets the test database to the latest migrations before DB tests run. */
export default function setup(): void {
  const testUrl = assertTestDatabaseUrl(process.env.TEST_DATABASE_URL);
  execFileSync(
    "pnpm",
    ["exec", "prisma", "migrate", "reset", "--force", "--skip-generate"],
    {
      stdio: "inherit",
      shell: true,
      env: { ...process.env, DATABASE_URL: testUrl },
    },
  );
}
