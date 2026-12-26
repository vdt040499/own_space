import "server-only";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { convertCover } from "@/server/images/convert";
import { log } from "@/server/log";
import { imageBucket } from "@/server/storage/image-bucket";
import { autoCoverKey } from "@/server/storage/keys";
import type { StorageService } from "@/server/storage/types";
import { VideoError, type VideoService } from "@/server/video/types";
import { discardFiles } from "./deletions";

const COVER_CONTENT_TYPE = "image/webp";
/** Tries per video in the periodic check, so a broken one is not asked forever. */
const MAX_ATTEMPTS = 3;

export interface CoverDeps {
  db: PrismaClient;
  video: VideoService;
  storage: StorageService;
}

/** A finished video whose title still has no cover. */
const NEEDS_COVER = {
  type: "VIDEO",
  coverKey: null,
  video: { status: "READY", bunnyVideoId: { not: null } },
} as const;

/**
 * Gives a finished video the provider's thumbnail as its cover, unless the
 * title already has one. Never throws: a video works without a cover.
 *
 * @returns False when a cover was needed but could not be made.
 */
export async function addVideoCover(
  titleId: string,
  { db, video, storage }: CoverDeps,
): Promise<boolean> {
  try {
    const title = await db.title.findFirst({
      where: { id: titleId, ...NEEDS_COVER },
      select: { ownerOnly: true, video: { select: { bunnyVideoId: true } } },
    });
    const videoId = title?.video?.bunnyVideoId;
    if (!videoId) return true;
    const { ownerOnly } = title;
    const bucket = imageBucket(title);

    const thumbnail = await video.thumbnail(videoId);
    if (!thumbnail) throw new VideoError("the video has no thumbnail");
    const cover = await convertCover(thumbnail);
    const coverKey = autoCoverKey(titleId, randomUUID());
    await storage.put(bucket, coverKey, cover.data, COVER_CONTENT_TYPE);

    // Meanwhile the admin may have picked a cover, replaced the video or let
    // others see the title. The next periodic check makes a new cover then.
    const saved = await db.title.updateMany({
      where: {
        id: titleId,
        ownerOnly,
        coverKey: null,
        video: { bunnyVideoId: videoId },
      },
      data: { coverKey },
    });
    if (saved.count === 0) {
      await discardFiles([{ store: bucket, key: coverKey }], { db, storage });
    }
    return true;
  } catch (error) {
    log.error("video.cover_failed", { titleId, error });
    return false;
  }
}

const sharedFailures = new Map<string, number>();

/**
 * Makes the covers that are still missing, one at a time.
 *
 * @param failures - Failed tries per title. Kept in memory: a restart tries again.
 */
export async function addMissingVideoCovers(
  deps: CoverDeps,
  failures: Map<string, number> = sharedFailures,
): Promise<void> {
  const titles = await deps.db.title.findMany({
    where: NEEDS_COVER,
    select: { id: true },
  });
  for (const { id } of titles) {
    const failed = failures.get(id) ?? 0;
    if (failed >= MAX_ATTEMPTS) continue;
    if (await addVideoCover(id, deps)) failures.delete(id);
    else failures.set(id, failed + 1);
  }
}
