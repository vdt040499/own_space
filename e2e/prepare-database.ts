import "dotenv/config";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { seed } from "../prisma/seed-core";
import { upsertUser } from "../src/server/auth/users";
import { resetTestDatabase } from "../test/reset-test-database";
import { ACCOUNTS_FILE, AUTH_DIR, type E2eAccounts } from "./support/accounts";

const PASSWORD_BYTES = 18;
const newPassword = () => randomBytes(PASSWORD_BYTES).toString("base64url");

/**
 * Run by global-setup.ts with tsx (Playwright's own loader cannot read the
 * generated Prisma client). Prepares the `_test` database (never the dev one): fresh schema, seed data,
 * and one ADMIN and one READER with passwords made for this run.
 */
async function prepare(): Promise<void> {
  const testUrl = await resetTestDatabase();
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: testUrl }),
  });
  try {
    await seed(db);
    const accounts: E2eAccounts = {
      reader: { email: "e2e-reader@example.com", password: newPassword() },
      admin: { email: "e2e-admin@example.com", password: newPassword() },
    };
    await upsertUser(
      { role: "READER", name: "E2E Reader", ...accounts.reader },
      db,
    );
    await upsertUser(
      { role: "ADMIN", name: "E2E Admin", ...accounts.admin },
      db,
    );
    mkdirSync(AUTH_DIR, { recursive: true });
    writeFileSync(ACCOUNTS_FILE, JSON.stringify(accounts));
  } finally {
    await db.$disconnect();
  }
}

prepare().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "E2E database setup failed.",
  );
  process.exit(1);
});
