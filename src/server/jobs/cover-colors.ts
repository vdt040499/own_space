import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { ALBUM_ART_PHOTOS, titlePictures } from "@/lib/album-art";
import { MAX_UPLOAD_BYTES } from "@/lib/image-limits";
import { readyPhotos } from "@/server/catalog/visibility";
import { ImageError } from "@/server/images/convert";
import { readCoverColors } from "@/server/images/read-colors";
import { log } from "@/server/log";
import { imageBucket } from "@/server/storage/image-bucket";
import { StorageError, type StorageService } from "@/server/storage/types";

/** Tries per picture, so a broken one is not read forever. */
const MAX_ATTEMPTS = 3;

export interface ColorDeps {
  db: PrismaClient;
  storage: StorageService;
}

/** What decides which picture a title shows, and whose colours it has. */
const coverSelect = {
  id: true,
  type: true,
  coverKey: true,
  coverColorsKey: true,
  ownerOnly: true,
  photos: {
    ...readyPhotos,
    select: { thumbKey: true },
    take: ALBUM_ART_PHOTOS,
  },
} as const;

const findTitles = (db: PrismaClient, id?: string) =>
  db.title.findMany({ where: { id }, select: coverSelect });
type CoverRow = Awaited<ReturnType<typeof findTitles>>[number];

/** The picture whose colours are missing, or `null` when nothing is to do. */
function missingFor(title: CoverRow): string | null {
  const { coverKey } = titlePictures(title);
  return coverKey === title.coverColorsKey ? null : coverKey;
}

/** Failed tries by picture. Kept in memory: a restart tries again. */
const sharedFailures = new Map<string, number>();

/** @returns Whether colours were saved. */
async function readFor(
  title: CoverRow,
  { db, storage }: ColorDeps,
  failures: Map<string, number>,
): Promise<boolean> {
  const key = missingFor(title);
  if (!key || (failures.get(key) ?? 0) >= MAX_ATTEMPTS) return false;
  try {
    const picture = await storage.get(
      imageBucket(title),
      key,
      MAX_UPLOAD_BYTES,
    );
    const coverColors = await readCoverColors(picture);
    // No check of what changed meanwhile: with another cover, these colours
    // do not count, and the next turn reads the new one.
    const saved = await db.title.updateMany({
      where: { id: title.id },
      data: { coverColors, coverColorsKey: key },
    });
    failures.delete(key);
    return saved.count > 0;
  } catch (error) {
    const broken =
      error instanceof ImageError ||
      (error instanceof StorageError && error.code !== "request_failed");
    // Storage or the database is down: not the picture's fault.
    if (!broken) throw error;
    failures.set(key, (failures.get(key) ?? 0) + 1);
    log.error("cover.colors_failed", { titleId: title.id, error });
    return false;
  }
}

/**
 * Reads the colours of one title's cover if they are missing or old. Only this
 * file writes `coverColors` and `coverColorsKey`.
 *
 * @throws When storage or the database cannot be reached.
 */
export async function addCoverColors(
  titleId: string,
  deps: ColorDeps,
  failures: Map<string, number> = sharedFailures,
): Promise<void> {
  const [title] = await findTitles(deps.db, titleId);
  if (title) await readFor(title, deps, failures);
}

/**
 * The same for every title, one at a time. Finds every kind of change by
 * comparing keys, also covers from before this existed. Loads all titles, which
 * suits a site of this size.
 *
 * @throws When storage or the database cannot be reached; the next turn goes on.
 */
export async function addMissingCoverColors(
  deps: ColorDeps,
  failures: Map<string, number> = sharedFailures,
): Promise<void> {
  let count = 0;
  try {
    for (const title of await findTitles(deps.db)) {
      if (await readFor(title, deps, failures)) count++;
    }
  } finally {
    if (count > 0) log.info("cover.colors_read", { count });
  }
}
