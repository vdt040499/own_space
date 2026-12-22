import { execFileSync } from "node:child_process";
import { join } from "node:path";

const TSX_CLI = join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");

/** Playwright globalSetup: prepare the _test database in a tsx child process. */
export default function globalSetup(): void {
  execFileSync(process.execPath, [TSX_CLI, "e2e/prepare-database.ts"], {
    stdio: "inherit",
  });
}
