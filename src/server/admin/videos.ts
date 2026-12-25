import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/action-result";
import { deleteVideoQuietly } from "@/server/jobs/video-sync";
import { deleteQuietly } from "@/server/storage/delete-quietly";
import { imageBucket } from "@/server/storage/image-bucket";
import { isAutoCoverKey } from "@/server/storage/keys";
import type { StorageService } from "@/server/storage/types";
import {
  VideoError,
  type SignedVideoUpload,
  type VideoService,
} from "@/server/video/types";
import { lockTitle } from "./lock-title";

export function listAttentionVideos(db: PrismaClient) {
  return db.video.findMany({
    where: { status: { in: ["FAILED", "PROCESSING"] } },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      titleId: true,
      status: true,
      title: { select: { name: true } },
    },
  });
}

/**
 * Gives the browser what it needs to upload a title's video. A video still
 * waiting for its file is signed again, so an interrupted upload resumes.
 * Otherwise a new video is made and the old one deleted. A published title
 * keeps its file: unpublish it first. A cover made from the old video goes with
 * it; one the admin picked stays.
 *
 * @param options.replace - False refuses once the title has a finished file.
 */
export async function prepareVideoUpload(
  titleId: string,
  db: PrismaClient,
  video: VideoService,
  storage: StorageService,
  { replace = true }: { replace?: boolean } = {},
): Promise<ActionResult<{ videoId: string } & SignedVideoUpload>> {
  const row = await db.video.findUnique({
    where: { titleId },
    include: {
      title: { select: { name: true, status: true, ownerOnly: true } },
    },
  });
  if (!row) return { ok: false, error: "not_found" };
  const { status, bunnyVideoId } = row;
  if (row.title.status === "PUBLISHED" || status === "PROCESSING") {
    return { ok: false, error: "wrong_status" };
  }
  if (status === "READY" && !replace) {
    return { ok: false, error: "wrong_status" };
  }

  try {
    if (status === "DRAFT" && bunnyVideoId) {
      const info = await video.get(bunnyVideoId);
      if (info?.state === "waiting") {
        // Touch the row so the unused-video cleanup starts counting again,
        // unless a sync has moved it on meanwhile.
        const touched = await db.video.updateMany({
          where: { titleId, bunnyVideoId, status: "DRAFT" },
          data: { status: "DRAFT" },
        });
        if (touched.count === 0) return { ok: false, error: "wrong_status" };
        const signed = video.signUpload(bunnyVideoId);
        return { ok: true, data: { videoId: bunnyVideoId, ...signed } };
      }
      // The file is already there; the sync will move the status on.
      if (info && info.state !== "failed") {
        return { ok: false, error: "wrong_status" };
      }
    }

    const videoId = await video.create(row.title.name);
    // Claim the row only if nothing changed while the video was being made.
    let claimed = 0;
    let oldCover: string | null = null;
    try {
      claimed = await db.$transaction(async (tx) => {
        // Publishing takes the same lock, so it cannot slip in between.
        await lockTitle(tx, titleId);
        const unpublished = await tx.title.count({
          where: { id: titleId, status: "DRAFT" },
        });
        if (!unpublished) return 0;
        const changed = await tx.video.updateMany({
          where: { titleId, bunnyVideoId, status },
          data: {
            bunnyVideoId: videoId,
            status: "DRAFT",
            error: null,
            durationSec: null,
          },
        });
        if (changed.count > 0) {
          const { coverKey } = await tx.title.findUniqueOrThrow({
            where: { id: titleId },
            select: { coverKey: true },
          });
          if (coverKey && isAutoCoverKey(coverKey)) {
            const removed = await tx.title.updateMany({
              where: { id: titleId, coverKey },
              data: { coverKey: null },
            });
            if (removed.count > 0) oldCover = coverKey;
          }
        }
        return changed.count;
      });
    } finally {
      if (claimed === 0) await deleteVideoQuietly(video, videoId);
    }
    if (claimed === 0) return { ok: false, error: "wrong_status" };
    if (bunnyVideoId) await deleteVideoQuietly(video, bunnyVideoId);
    await deleteQuietly(storage, imageBucket(row.title), oldCover);
    return { ok: true, data: { videoId, ...video.signUpload(videoId) } };
  } catch (error) {
    if (error instanceof VideoError) return { ok: false, error: "storage" };
    throw error;
  }
}
