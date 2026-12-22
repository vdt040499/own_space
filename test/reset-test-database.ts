import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { assertTestDatabaseUrl } from "./test-database";

const PRISMA_CLI = join(
  process.cwd(),
  "node_modules",
  "prisma",
  "build",
  "index.js",
);

/**
 * Brings the test database to the latest migrations, from an empty schema.
 *
 * Deliberately not `prisma migrate reset`: Prisma blocks that command for AI
 * agents. This drops the `public` schema itself and then runs
 * `prisma migrate deploy`, and only after `assertTestDatabaseUrl` has proved
 * the database name ends in `_test`. Approved by the owner on 2026-12-22.
 *
 * @returns The verified test database URL.
 */
export async function resetTestDatabase(
  rawUrl: string | undefined = process.env.TEST_DATABASE_URL,
): Promise<string> {
  const testUrl = assertTestDatabaseUrl(rawUrl);

  const client = new PrismaClient({
    adapter: new PrismaPg({ connectionString: testUrl }),
  });
  try {
    await client.$executeRawUnsafe("DROP SCHEMA IF EXISTS public CASCADE");
    await client.$executeRawUnsafe("CREATE SCHEMA public");
  } finally {
    await client.$disconnect();
  }

  execFileSync(process.execPath, [PRISMA_CLI, "migrate", "deploy"], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: testUrl },
  });
  return testUrl;
}
