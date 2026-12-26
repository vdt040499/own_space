import type { PrismaClient } from "../src/generated/prisma/client";

/** Empties every table, children first. Only for use against the test database. */
export async function cleanDatabase(db: PrismaClient): Promise<void> {
  await db.pendingDeletion.deleteMany();
  await db.progress.deleteMany();
  await db.page.deleteMany();
  await db.chapter.deleteMany();
  await db.video.deleteMany();
  await db.photo.deleteMany();
  await db.titleGenre.deleteMany();
  await db.title.deleteMany();
  await db.genre.deleteMany();
  await db.category.deleteMany();
  await db.device.deleteMany();
  await db.session.deleteMany();
  await db.user.deleteMany();
}
