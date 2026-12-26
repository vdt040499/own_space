import "dotenv/config";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { seed } from "../prisma/seed-core";
import { upsertUser } from "../src/server/auth/users";
import { makeImage } from "../test/fixtures/images";
import { resetTestDatabase } from "../test/reset-test-database";
import {
  ACCOUNTS_FILE,
  AUTH_DIR,
  FIXTURES_DIR,
  FIXTURE_PAGE_COUNT,
  type E2eAccounts,
} from "./support/accounts";

const PASSWORD_BYTES = 18;
const newPassword = () => randomBytes(PASSWORD_BYTES).toString("base64url");

/** Upload files for the admin tests: page images, a cover and a fake image. */
async function writeFixtures(): Promise<void> {
  mkdirSync(FIXTURES_DIR, { recursive: true });
  for (let n = 1; n <= FIXTURE_PAGE_COUNT; n++) {
    // Sizes vary, and some are wider than the 1600 px output limit.
    const width = 800 + (n % 5) * 300;
    const page = await makeImage({ width, height: 1200 + (n % 3) * 400 });
    writeFileSync(`${FIXTURES_DIR}/${n}.png`, page);
  }
  writeFileSync(
    `${FIXTURES_DIR}/cover.png`,
    await makeImage({ width: 800, height: 1200 }),
  );
  writeFileSync(`${FIXTURES_DIR}/fake.jpg`, "this is text, not a picture");
  // The local video driver only counts bytes; "fail…" names a broken file.
  writeFileSync(`${FIXTURES_DIR}/clip.mp4`, Buffer.alloc(1024 * 1024));
  writeFileSync(`${FIXTURES_DIR}/fail.mp4`, Buffer.alloc(1024));
}

/**
 * Run by global-setup.ts with tsx (Playwright's own loader cannot read the
 * generated Prisma client). Prepares the `_test` database (never the dev one): fresh schema, seed data,
 * and one ADMIN and one shared READER with passwords made for this run.
 */
async function prepare(): Promise<void> {
  const testUrl = await resetTestDatabase();
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: testUrl }),
  });
  try {
    await seed(db);
    // Ready but not published: readers must not be able to watch it.
    await db.title.create({
      data: {
        type: "VIDEO",
        name: "Unpublished Video",
        slug: "unpublished-video",
        video: {
          create: { status: "READY", bunnyVideoId: "e2e-unpublished" },
        },
      },
    });
    // Two files that storage would not delete. The far date keeps the job
    // away, so the admin home mentions them during the whole run.
    const HOUR_MS = 3_600_000;
    await db.pendingDeletion.createMany({
      data: ["e2e/left-1.webp", "e2e/left-2.webp"].map((key) => ({
        store: "PUBLIC" as const,
        key,
        attempts: 5,
        createdAt: new Date(Date.now() - 2 * HOUR_MS),
        nextTryAt: new Date(Date.now() + 24 * HOUR_MS),
      })),
    });
    const accounts: E2eAccounts = {
      reader: { email: "e2e-reader@example.com", password: newPassword() },
      admin: { email: "e2e-admin@example.com", password: newPassword() },
    };
    const reader = await upsertUser(
      { role: "READER", name: "E2E Reader", ...accounts.reader },
      db,
    );
    // The tests of all widths use this login at once, so it must not have one
    // progress for all of them. Tests of personal accounts make their own.
    await db.user.update({ where: { id: reader.id }, data: { shared: true } });
    await upsertUser(
      { role: "ADMIN", name: "E2E Admin", ...accounts.admin },
      db,
    );
    mkdirSync(AUTH_DIR, { recursive: true });
    writeFileSync(ACCOUNTS_FILE, JSON.stringify(accounts));
    await writeFixtures();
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
