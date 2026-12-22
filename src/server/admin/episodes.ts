import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/action-result";
import type { EpisodeInput } from "@/lib/admin-schemas";
import { deleteVideoQuietly } from "@/server/jobs/episode-sync";
import {
  VideoError,
  type SignedVideoUpload,
  type VideoService,
} from "@/server/video/types";
import { isNotFound, isUniqueViolation } from "./genres";

const TAKEN = {
  ok: false,
  error: "conflict",
  fieldErrors: { number: "taken" },
} as const;

export function getAdminEpisode(id: string, db: PrismaClient) {
  return db.episode.findUnique({
    where: { id },
    include: {
      title: { select: { id: true, name: true, slug: true, status: true } },
    },
  });
}

export function listAttentionEpisodes(db: PrismaClient) {
  return db.episode.findMany({
    where: { status: { in: ["FAILED", "PROCESSING"] } },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      number: true,
      status: true,
      title: { select: { id: true, name: true } },
    },
  });
}

export async function createEpisode(
  input: EpisodeInput,
  db: PrismaClient,
): Promise<ActionResult<{ id: string }>> {
  // Comics have chapters, not episodes.
  const title = await db.title.findUnique({
    where: { id: input.titleId, type: "VIDEO" },
    select: { id: true },
  });
  if (!title) return { ok: false, error: "not_found" };
  try {
    const episode = await db.episode.create({
      data: { titleId: input.titleId, number: input.number, name: input.name },
      select: { id: true },
    });
    return { ok: true, data: episode };
  } catch (error) {
    if (isUniqueViolation(error)) return TAKEN;
    throw error;
  }
}

export async function updateEpisode(
  input: Omit<EpisodeInput, "titleId"> & { id: string },
  db: PrismaClient,
): Promise<ActionResult<{ id: string }>> {
  try {
    const episode = await db.episode.update({
      where: { id: input.id },
      data: { number: input.number, name: input.name ?? null },
      select: { id: true },
    });
    return { ok: true, data: episode };
  } catch (error) {
    if (isUniqueViolation(error)) return TAKEN;
    if (isNotFound(error)) return { ok: false, error: "not_found" };
    throw error;
  }
}

export async function deleteEpisode(
  id: string,
  db: PrismaClient,
  video: VideoService,
): Promise<ActionResult<{ titleId: string }>> {
  const episode = await db.episode.findUnique({
    where: { id },
    select: { titleId: true, bunnyVideoId: true },
  });
  if (!episode) return { ok: false, error: "not_found" };
  await db.episode.delete({ where: { id } });
  if (episode.bunnyVideoId) {
    await deleteVideoQuietly(video, episode.bunnyVideoId);
  }
  return { ok: true, data: { titleId: episode.titleId } };
}

/**
 * Gives the browser what it needs to upload an episode's file. A video still
 * waiting for its file is signed again, so an interrupted upload resumes.
 * Otherwise a new video is made and the old one deleted.
 */
export async function prepareEpisodeUpload(
  id: string,
  db: PrismaClient,
  video: VideoService,
): Promise<ActionResult<{ videoId: string } & SignedVideoUpload>> {
  const episode = await db.episode.findUnique({
    where: { id },
    include: { title: { select: { name: true } } },
  });
  if (!episode) return { ok: false, error: "not_found" };
  const { status, bunnyVideoId } = episode;
  if (status === "PUBLISHED" || status === "PROCESSING") {
    return { ok: false, error: "wrong_status" };
  }

  try {
    if (status === "DRAFT" && bunnyVideoId) {
      const info = await video.get(bunnyVideoId);
      if (info?.state === "waiting") {
        // Touch the row so the unused-video cleanup starts counting again.
        await db.episode.updateMany({
          where: { id, bunnyVideoId },
          data: { status: "DRAFT" },
        });
        const signed = video.signUpload(bunnyVideoId);
        return { ok: true, data: { videoId: bunnyVideoId, ...signed } };
      }
      // The file is already there; the sync will move the status on.
      if (info && info.state !== "failed") {
        return { ok: false, error: "wrong_status" };
      }
    }

    const videoId = await video.create(
      `${episode.title.name} - ${episode.number}`,
    );
    // Claim the row only if nothing changed while the video was being made.
    let claimed = 0;
    try {
      claimed = (
        await db.episode.updateMany({
          where: { id, bunnyVideoId, status },
          data: {
            bunnyVideoId: videoId,
            status: "DRAFT",
            error: null,
            durationSec: null,
          },
        })
      ).count;
    } finally {
      if (claimed === 0) await deleteVideoQuietly(video, videoId);
    }
    if (claimed === 0) return { ok: false, error: "wrong_status" };
    if (bunnyVideoId) await deleteVideoQuietly(video, bunnyVideoId);
    return { ok: true, data: { videoId, ...video.signUpload(videoId) } };
  } catch (error) {
    if (error instanceof VideoError) return { ok: false, error: "storage" };
    throw error;
  }
}

/** READY to PUBLISHED, or PUBLISHED back to READY. */
export async function setEpisodePublished(
  input: { id: string; published: boolean },
  db: PrismaClient,
  now: Date = new Date(),
): Promise<ActionResult<null>> {
  const changed = await db.episode.updateMany({
    where: { id: input.id, status: input.published ? "READY" : "PUBLISHED" },
    data: input.published
      ? { status: "PUBLISHED", publishedAt: now }
      : { status: "READY" },
  });
  if (changed.count === 0) {
    const exists = await db.episode.count({ where: { id: input.id } });
    return { ok: false, error: exists ? "wrong_status" : "not_found" };
  }
  return { ok: true, data: null };
}
