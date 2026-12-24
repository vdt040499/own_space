import "server-only";
import type { ContentStatus } from "@/generated/prisma/client";
import type { VideoErrorCode } from "@/lib/video-error";
import { PROCESSING_LIMIT_MS, UNUSED_VIDEO_MS } from "@/lib/video-limits";
import { log } from "@/server/log";
import type { VideoInfo, VideoService } from "@/server/video/types";
import {
  addMissingVideoCovers,
  addVideoCover,
  type CoverDeps,
} from "./video-cover";

/** Statuses the provider's answer may still change. */
const SYNCABLE = ["DRAFT", "PROCESSING", "FAILED"] as const;

export interface SyncDeps extends CoverDeps {
  now?: () => Date;
}

/** Deletes at the provider, best effort: a failure only leaves an unused video. */
export async function deleteVideoQuietly(
  video: VideoService,
  videoId: string,
): Promise<void> {
  try {
    await video.delete(videoId);
  } catch (error) {
    log.error("video.delete_failed", { videoId, error });
  }
}

function decide(
  info: VideoInfo | null,
  status: ContentStatus,
  age: number,
): {
  status: ContentStatus;
  error: VideoErrorCode | null;
  durationSec?: number;
} {
  const failed = (error: VideoErrorCode) => ({
    status: "FAILED" as const,
    error,
  });
  if (!info) return failed("missing");
  if (info.state === "ready") {
    return { status: "READY", error: null, durationSec: info.durationSec };
  }
  if (info.state === "failed") return failed(info.code);
  return status === "PROCESSING" && age > PROCESSING_LIMIT_MS
    ? failed("timeout")
    : { status: "PROCESSING", error: null };
}

/**
 * Asks the provider what a video's real status is and saves it. The webhook,
 * the "refresh" button and the periodic check all come here, and nothing else
 * moves a video out of DRAFT or PROCESSING. A video that becomes READY also
 * gets a cover when its title has none.
 *
 * @returns The status afterwards, or `null` when the title has no video file.
 * @throws {VideoError} When the provider cannot be asked; nothing changes then.
 */
export async function syncVideo(
  titleId: string,
  { db, video, storage, now = () => new Date() }: SyncDeps,
): Promise<ContentStatus | null> {
  const row = await db.video.findUnique({ where: { titleId } });
  if (!row?.bunnyVideoId) return null;
  const { bunnyVideoId, status } = row;
  if (status === "READY") return status;

  const info = await video.get(bunnyVideoId);
  const age = now().getTime() - row.updatedAt.getTime();

  if (info?.state === "waiting") {
    // No file yet. Give up on the video only when nobody can still be uploading.
    if (status !== "DRAFT" || age < UNUSED_VIDEO_MS) return status;
    const cleared = await db.video.updateMany({
      where: { titleId, bunnyVideoId, status },
      data: { bunnyVideoId: null },
    });
    if (cleared.count > 0) await deleteVideoQuietly(video, bunnyVideoId);
    return status;
  }

  const next = decide(info, status, age);
  // Write only on a change, so `updatedAt` says how long a status has lasted.
  if (next.status === status) return status;
  // Matching the video id drops an answer about a video replaced meanwhile.
  const changed = await db.video.updateMany({
    where: { titleId, bunnyVideoId, status: { in: [...SYNCABLE] } },
    data: next,
  });
  if (changed.count === 0) return status;
  if (next.status === "READY") {
    await addVideoCover(titleId, { db, video, storage });
  }
  return next.status;
}

export async function syncVideoByProviderId(
  videoId: string,
  deps: SyncDeps,
): Promise<ContentStatus | null> {
  const row = await deps.db.video.findUnique({
    where: { bunnyVideoId: videoId },
    select: { titleId: true },
  });
  return row ? syncVideo(row.titleId, deps) : null;
}

/**
 * Checks every video that is waiting for the provider, one at a time, then
 * makes the covers that are missing.
 */
export async function recheckVideos(deps: SyncDeps): Promise<void> {
  const rows = await deps.db.video.findMany({
    where: {
      status: { in: ["DRAFT", "PROCESSING"] },
      bunnyVideoId: { not: null },
    },
    select: { titleId: true },
  });
  for (const { titleId } of rows) {
    try {
      await syncVideo(titleId, deps);
    } catch (error) {
      log.error("video.check_failed", { titleId, error });
    }
  }
  await addMissingVideoCovers(deps);
}

/**
 * Calls `run` every `seconds`, skipping a turn while the last one is going.
 *
 * @returns Stops the timer.
 */
export function startVideoRecheck(
  run: () => Promise<void>,
  seconds: number,
): () => void {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await run();
    } catch (error) {
      log.error("video.recheck_failed", { error });
    } finally {
      running = false;
    }
  }, seconds * 1000);
  // Do not keep the process alive just for this.
  timer.unref?.();
  return () => clearInterval(timer);
}
