import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/action-result";
import {
  discardFiles,
  listDeletions,
  startDeletions,
  type ListedFile,
} from "@/server/jobs/deletions";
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
      title: { select: { name: true, status: true } },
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
    const deps = { db, storage, video };
    let listed: ListedFile[] | null = null;
    try {
      listed = await db.$transaction(async (tx) => {
        // Publishing takes the same lock, so it cannot slip in between.
        await lockTitle(tx, titleId);
        const title = await tx.title.findUnique({
          where: { id: titleId, status: "DRAFT" },
          select: { coverKey: true, ownerOnly: true },
        });
        if (!title) return null;
        const changed = await tx.video.updateMany({
          where: { titleId, bunnyVideoId, status },
          data: {
            bunnyVideoId: videoId,
            status: "DRAFT",
            error: null,
            durationSec: null,
          },
        });
        if (changed.count === 0) return null;
        const { coverKey } = title;
        const oldCover = coverKey && isAutoCoverKey(coverKey) ? coverKey : null;
        if (oldCover) {
          await tx.title.update({
            where: { id: titleId },
            data: { coverKey: null },
          });
        }
        return listDeletions(tx, [
          { store: "video", key: bunnyVideoId },
          { store: imageBucket(title), key: oldCover },
        ]);
      });
    } finally {
      if (!listed) await discardFiles([{ store: "video", key: videoId }], deps);
    }
    if (!listed) return { ok: false, error: "wrong_status" };
    startDeletions(listed, deps);
    return { ok: true, data: { videoId, ...video.signUpload(videoId) } };
  } catch (error) {
    if (error instanceof VideoError) return { ok: false, error: "storage" };
    throw error;
  }
}

/** The provider's id of a title's finished video, also of a draft. */
export async function readyVideoId(
  titleId: string,
  db: PrismaClient,
): Promise<string | null> {
  const video = await db.video.findFirst({
    where: { titleId, status: "READY" },
    select: { bunnyVideoId: true },
  });
  return video?.bunnyVideoId ?? null;
}
