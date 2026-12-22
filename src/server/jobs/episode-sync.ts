import "server-only";
import type { ContentStatus, PrismaClient } from "@/generated/prisma/client";
import type { VideoErrorCode } from "@/lib/video-error";
import { PROCESSING_LIMIT_MS, UNUSED_VIDEO_MS } from "@/lib/video-limits";
import type { VideoInfo, VideoService } from "@/server/video/types";

/** Statuses the provider's answer may still change. */
const SYNCABLE = ["DRAFT", "PROCESSING", "FAILED"] as const;

export interface SyncDeps {
  db: PrismaClient;
  video: VideoService;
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
    console.error(`Could not delete video ${videoId}`, error);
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
 * moves an episode out of DRAFT or PROCESSING.
 *
 * @returns The status afterwards, or `null` when there is no episode or video.
 * @throws {VideoError} When the provider cannot be asked; nothing changes then.
 */
export async function syncEpisode(
  id: string,
  { db, video, now = () => new Date() }: SyncDeps,
): Promise<ContentStatus | null> {
  const episode = await db.episode.findUnique({ where: { id } });
  if (!episode?.bunnyVideoId) return null;
  const { bunnyVideoId, status } = episode;
  if (status === "READY" || status === "PUBLISHED") return status;

  const info = await video.get(bunnyVideoId);
  const age = now().getTime() - episode.updatedAt.getTime();

  if (info?.state === "waiting") {
    // No file yet. Give up on the video only when nobody can still be uploading.
    if (status !== "DRAFT" || age < UNUSED_VIDEO_MS) return status;
    const cleared = await db.episode.updateMany({
      where: { id, bunnyVideoId, status },
      data: { bunnyVideoId: null },
    });
    if (cleared.count > 0) await deleteVideoQuietly(video, bunnyVideoId);
    return status;
  }

  const next = decide(info, status, age);
  // Write only on a change, so `updatedAt` says how long a status has lasted.
  if (next.status === status) return status;
  // Matching the video id drops an answer about a video replaced meanwhile.
  const changed = await db.episode.updateMany({
    where: { id, bunnyVideoId, status: { in: [...SYNCABLE] } },
    data: next,
  });
  return changed.count > 0 ? next.status : status;
}

export async function syncEpisodeByVideoId(
  videoId: string,
  deps: SyncDeps,
): Promise<ContentStatus | null> {
  const episode = await deps.db.episode.findUnique({
    where: { bunnyVideoId: videoId },
    select: { id: true },
  });
  return episode ? syncEpisode(episode.id, deps) : null;
}

/** Checks every episode that is waiting for the provider, one at a time. */
export async function recheckEpisodes(deps: SyncDeps): Promise<void> {
  const episodes = await deps.db.episode.findMany({
    where: {
      status: { in: ["DRAFT", "PROCESSING"] },
      bunnyVideoId: { not: null },
    },
    select: { id: true },
  });
  for (const { id } of episodes) {
    try {
      await syncEpisode(id, deps);
    } catch (error) {
      console.error(`Could not check episode ${id}`, error);
    }
  }
}

/**
 * Calls `run` every `seconds`, skipping a turn while the last one is going.
 *
 * @returns Stops the timer.
 */
export function startEpisodeRecheck(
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
      console.error("Video recheck failed", error);
    } finally {
      running = false;
    }
  }, seconds * 1000);
  // Do not keep the process alive just for this.
  timer.unref?.();
  return () => clearInterval(timer);
}
