import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import type {
  ProgressEntryInput,
  ServerProgressEntry,
} from "@/lib/progress-schemas";
import { PROGRESS_MAX_ENTRIES } from "@/lib/reading-progress";
import { visibleTitle } from "@/server/catalog/visibility";

/** The newest entry per title; a time in the future counts as `now`. */
function newestPerSlug(
  entries: ProgressEntryInput[],
  now: Date,
): Map<string, ProgressEntryInput> {
  const newest = new Map<string, ProgressEntryInput>();
  for (const entry of entries) {
    const updatedAt = Math.min(entry.updatedAt, now.getTime());
    const kept = newest.get(entry.slug);
    if (!kept || updatedAt > kept.updatedAt)
      newest.set(entry.slug, { ...entry, updatedAt });
  }
  return newest;
}

/**
 * Saves what a browser knows about one user's reading, and gives back what
 * the server knows. Per title the newest view wins, not the furthest page:
 * reading again from the start is normal. Titles that are not published are
 * neither saved nor returned.
 *
 * @param now - Upper limit for entry times, so a phone whose clock is ahead
 *   cannot block later saves.
 * @returns The user's newest entries, newest first.
 */
export async function mergeUserProgress(
  userId: string,
  entries: ProgressEntryInput[],
  db: PrismaClient,
  now: Date = new Date(),
): Promise<ServerProgressEntry[]> {
  const newest = newestPerSlug(entries, now);
  if (newest.size > 0) {
    const titles = await db.title.findMany({
      where: { ...visibleTitle, slug: { in: [...newest.keys()] } },
      select: { id: true, slug: true },
      // One order for everyone, so two saves at once cannot deadlock.
      orderBy: { id: "asc" },
    });
    const rows = titles.map(({ id, slug }) => {
      const entry = newest.get(slug)!;
      return {
        userId,
        titleId: id,
        chapterNumber: entry.chapterNumber,
        page: entry.page,
        pageCount: entry.pageCount ?? null,
        viewedAt: new Date(entry.updatedAt),
      };
    });
    await db.progress.createMany({ data: rows, skipDuplicates: true });

    const saved = await db.progress.findMany({
      where: { userId, titleId: { in: rows.map((row) => row.titleId) } },
      select: { titleId: true, viewedAt: true },
    });
    const savedAt = new Map(saved.map((row) => [row.titleId, row.viewedAt]));
    for (const row of rows) {
      const before = savedAt.get(row.titleId);
      if (!before || before >= row.viewedAt) continue;
      // The database compares again: another device may have saved since.
      await db.progress.updateMany({
        where: {
          userId,
          titleId: row.titleId,
          viewedAt: { lt: row.viewedAt },
        },
        data: {
          chapterNumber: row.chapterNumber,
          page: row.page,
          pageCount: row.pageCount,
          viewedAt: row.viewedAt,
        },
      });
    }
  }

  const history = await db.progress.findMany({
    where: { userId, title: visibleTitle },
    orderBy: [{ viewedAt: "desc" }, { titleId: "asc" }],
    take: PROGRESS_MAX_ENTRIES,
    include: { title: { select: { slug: true, name: true, type: true } } },
  });
  return history.map((row) => ({
    slug: row.title.slug,
    titleName: row.title.name,
    type: row.title.type,
    chapterNumber: row.chapterNumber.toNumber(),
    page: row.page,
    pageCount: row.pageCount ?? undefined,
    updatedAt: row.viewedAt.getTime(),
  }));
}
