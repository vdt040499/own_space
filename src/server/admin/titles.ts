import "server-only";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/action-result";
import type { TitleInput } from "@/lib/admin-schemas";
import { MAX_UPLOAD_BYTES } from "@/lib/image-limits";
import { slugify } from "@/lib/slug";
import { ALBUM_ART_PHOTOS } from "@/lib/album-art";
import { readyPhotos } from "@/server/catalog/visibility";
import { ImageError, convertCover } from "@/server/images/convert";
import { coverKey, isCoverUploadKeyFor } from "@/server/storage/keys";
import { deleteQuietly } from "@/server/storage/delete-quietly";
import { imageBucket } from "@/server/storage/image-bucket";
import { StorageError, type StorageService } from "@/server/storage/types";
import { deleteVideoQuietly } from "@/server/jobs/video-sync";
import type { VideoService } from "@/server/video/types";
import { isNotFound, isUniqueViolation } from "./genres";
import { lockTitle } from "./lock-title";
import { deletePhotoFiles, photoFiles } from "./photos";

const COVER_CONTENT_TYPE = "image/webp";

/** Finds the genre ids for slugs, or the slugs that do not exist. */
async function resolveGenres(
  slugs: string[],
  db: PrismaClient,
): Promise<{ ids: string[] } | { missing: string[] }> {
  const unique = [...new Set(slugs)];
  const rows = await db.genre.findMany({
    where: { slug: { in: unique } },
    select: { id: true, slug: true },
  });
  const found = new Set(rows.map((r) => r.slug));
  const missing = unique.filter((s) => !found.has(s));
  return missing.length > 0 ? { missing } : { ids: rows.map((r) => r.id) };
}

/** The category id for a form's slug, or the field error. Only videos have one. */
async function resolveCategory(
  input: Pick<TitleInput, "type" | "categorySlug">,
  db: PrismaClient,
): Promise<{ id: string | null } | { error: string }> {
  if (!input.categorySlug) return { id: null };
  if (input.type !== "VIDEO") return { error: "invalid" };
  const row = await db.category.findUnique({
    where: { slug: input.categorySlug },
    select: { id: true },
  });
  return row ? { id: row.id } : { error: "unknown_category" };
}

const badCategory = (code: string) =>
  ({
    ok: false,
    error: "invalid",
    fieldErrors: { categorySlug: code },
  }) as const;

export function listAdminTitles(db: PrismaClient) {
  return db.title.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      slug: true,
      name: true,
      type: true,
      coverKey: true,
      status: true,
      ownerOnly: true,
      video: { select: { status: true, durationSec: true } },
      photos: {
        ...readyPhotos,
        select: { thumbKey: true },
        take: ALBUM_ART_PHOTOS,
      },
      _count: {
        select: { chapters: true, photos: { where: readyPhotos.where } },
      },
    },
  });
}

export function getAdminTitle(id: string, db: PrismaClient) {
  return db.title.findUnique({
    where: { id },
    include: {
      genres: { include: { genre: true } },
      category: true,
      chapters: { orderBy: { number: "asc" } },
      video: true,
      photos: { orderBy: readyPhotos.orderBy },
    },
  });
}

/** @param extra - What only the import API sets (see `src/server/import`). */
export async function createTitle(
  input: TitleInput,
  db: PrismaClient,
  extra: {
    ownerOnly?: boolean;
    importId?: string;
    chapters?: { create: { number: number } };
  } = {},
): Promise<ActionResult<{ id: string; slug: string }>> {
  const slug = input.slug ?? slugify(input.name);
  if (!slug)
    return { ok: false, error: "invalid", fieldErrors: { name: "invalid" } };
  const genres = await resolveGenres(input.genreSlugs, db);
  if ("missing" in genres) {
    return {
      ok: false,
      error: "invalid",
      fieldErrors: { genreSlugs: "unknown" },
    };
  }
  const category = await resolveCategory(input, db);
  if ("error" in category) return badCategory(category.error);
  try {
    const title = await db.title.create({
      data: {
        type: input.type,
        name: input.name,
        slug,
        description: input.description,
        ageRating: input.ageRating,
        rightsNote: input.rightsNote,
        categoryId: category.id,
        genres: { create: genres.ids.map((genreId) => ({ genreId })) },
        // A video title always has its one video row, empty until an upload.
        ...(input.type === "VIDEO" ? { video: { create: {} } } : {}),
        ...extra,
      },
      select: { id: true, slug: true },
    });
    return { ok: true, data: title };
  } catch (error) {
    if (isUniqueViolation(error))
      return { ok: false, error: "conflict", fieldErrors: { slug: "taken" } };
    throw error;
  }
}

export async function updateTitle(
  id: string,
  input: TitleInput,
  db: PrismaClient,
): Promise<ActionResult<{ id: string; slug: string }>> {
  const slug = input.slug ?? slugify(input.name);
  if (!slug)
    return { ok: false, error: "invalid", fieldErrors: { name: "invalid" } };
  const genres = await resolveGenres(input.genreSlugs, db);
  if ("missing" in genres) {
    return {
      ok: false,
      error: "invalid",
      fieldErrors: { genreSlugs: "unknown" },
    };
  }
  const category = await resolveCategory(input, db);
  if ("error" in category) return badCategory(category.error);
  const current = await db.title.findUnique({
    where: { id },
    select: { type: true, status: true },
  });
  if (!current) return { ok: false, error: "not_found" };
  // Each type has its own content, so a title never changes type.
  if (current.type !== input.type) return { ok: false, error: "conflict" };
  if (
    current.status === "PUBLISHED" &&
    (!input.rightsNote?.trim() || !input.ageRating)
  ) {
    return { ok: false, error: "publish_requirements" };
  }
  if (
    current.status === "PUBLISHED" &&
    current.type === "VIDEO" &&
    !category.id
  ) {
    return { ok: false, error: "video_publish_requirements" };
  }
  try {
    const title = await db.$transaction(async (tx) => {
      const updated = await tx.title.update({
        where: { id },
        data: {
          type: input.type,
          name: input.name,
          slug,
          description: input.description,
          ageRating: input.ageRating ?? null,
          rightsNote: input.rightsNote ?? null,
          categoryId: category.id,
        },
        select: { id: true, slug: true },
      });
      await tx.titleGenre.deleteMany({ where: { titleId: id } });
      await tx.titleGenre.createMany({
        data: genres.ids.map((genreId) => ({ titleId: id, genreId })),
      });
      return updated;
    });
    return { ok: true, data: title };
  } catch (error) {
    if (isUniqueViolation(error))
      return { ok: false, error: "conflict", fieldErrors: { slug: "taken" } };
    if (isNotFound(error)) return { ok: false, error: "not_found" };
    throw error;
  }
}

/**
 * Publishes or unpublishes a title. Publishing needs a non-blank rights note
 * and an age rating (project content rules). A video also needs a category and a
 * processed file, and an album at least one processed photo. This is checked
 * here so the admin sees a message, and partly again by database CHECKs as a
 * last guard. `publishedAt` is set on the
 * first publish and kept afterwards.
 */
export async function setTitlePublished(
  id: string,
  published: boolean,
  db: PrismaClient,
  now: Date = new Date(),
): Promise<ActionResult<{ status: "PUBLISHED" | "DRAFT" }>> {
  return db.$transaction(async (tx) => {
    // Replacing a video and deleting a photo take the same lock.
    await lockTitle(tx, id);
    const title = await tx.title.findUnique({
      where: { id },
      select: {
        type: true,
        rightsNote: true,
        ageRating: true,
        categoryId: true,
        ownerOnly: true,
        publishedAt: true,
        video: { select: { status: true, bunnyVideoId: true } },
        _count: { select: { photos: { where: readyPhotos.where } } },
      },
    });
    if (!title) return { ok: false, error: "not_found" };

    if (!published) {
      await tx.title.update({ where: { id }, data: { status: "DRAFT" } });
      return { ok: true, data: { status: "DRAFT" } };
    }
    if (title.ownerOnly) return { ok: false, error: "owner_only" };
    if (
      title.type === "VIDEO" &&
      (!title.categoryId ||
        title.video?.status !== "READY" ||
        !title.video.bunnyVideoId ||
        !title.rightsNote?.trim() ||
        !title.ageRating)
    ) {
      return { ok: false, error: "video_publish_requirements" };
    }
    if (
      title.type === "ALBUM" &&
      (title._count.photos === 0 ||
        !title.rightsNote?.trim() ||
        !title.ageRating)
    ) {
      return { ok: false, error: "album_publish_requirements" };
    }
    if (!title.rightsNote?.trim() || !title.ageRating) {
      return { ok: false, error: "publish_requirements" };
    }
    await tx.title.update({
      where: { id },
      data: { status: "PUBLISHED", publishedAt: title.publishedAt ?? now },
    });
    return { ok: true, data: { status: "PUBLISHED" } };
  });
}

/**
 * Deletes a video with its file, an album with its photos, or a comic with no
 * chapters. Stored files and the provider's video are removed best effort.
 */
export async function deleteTitle(
  id: string,
  db: PrismaClient,
  storage: StorageService,
  video: VideoService,
): Promise<ActionResult<null>> {
  // Under the lock an upload cannot attach a new video or photo between reading
  // what belongs to the title and deleting its row.
  const deleted = await db.$transaction(async (tx) => {
    await lockTitle(tx, id);
    const title = await tx.title.findUnique({
      where: { id },
      select: {
        coverKey: true,
        ownerOnly: true,
        video: { select: { bunnyVideoId: true } },
        photos: { select: { sourceKey: true, imageKey: true, thumbKey: true } },
        _count: { select: { chapters: true } },
      },
    });
    if (!title) return "not_found" as const;
    if (title._count.chapters > 0) return "conflict" as const;
    await tx.title.delete({ where: { id } });
    return title;
  });
  if (typeof deleted === "string") return { ok: false, error: deleted };
  await deleteQuietly(storage, imageBucket(deleted), deleted.coverKey);
  // Not awaited: an album can have hundreds of files.
  void deletePhotoFiles(
    storage,
    deleted.photos.flatMap((photo) => photoFiles(deleted, photo)),
  );
  if (deleted.video?.bunnyVideoId) {
    await deleteVideoQuietly(video, deleted.video.bunnyVideoId);
  }
  return { ok: true, data: null };
}

/**
 * Turns an uploaded cover original into the title's cover. Not for an album:
 * its cover is one of its photos. Runs inside the action because it is one
 * small image. The server re-checks the key, the real
 * size and the real file type; nothing the browser said is trusted.
 *
 * @param uploadKey - A key from `newCoverUploadKey(titleId, …)`.
 */
export async function setCover(
  titleId: string,
  uploadKey: string,
  db: PrismaClient,
  storage: StorageService,
): Promise<ActionResult<{ coverKey: string }>> {
  const title = await db.title.findUnique({
    where: { id: titleId, type: { not: "ALBUM" } },
    select: { coverKey: true, ownerOnly: true },
  });
  if (!title) return { ok: false, error: "not_found" };
  const { ownerOnly } = title;
  const bucket = imageBucket(title);
  if (!isCoverUploadKeyFor(titleId, uploadKey)) {
    return { ok: false, error: "invalid", fieldErrors: { file: "key" } };
  }

  try {
    const head = await storage.head("private", uploadKey);
    if (!head || head.size > MAX_UPLOAD_BYTES) {
      await deleteQuietly(storage, "private", uploadKey);
      return {
        ok: false,
        error: "invalid",
        fieldErrors: { file: head ? "too_large" : "missing" },
      };
    }
    const original = await storage.get("private", uploadKey, MAX_UPLOAD_BYTES);
    const cover = await convertCover(original);

    const newKey = coverKey(titleId, randomUUID());
    await storage.put(bucket, newKey, cover.data, COVER_CONTENT_TYPE);
    // If others may see the title by now, the cover is in the wrong bucket.
    const saved = await db.title.updateMany({
      where: { id: titleId, ownerOnly },
      data: { coverKey: newKey },
    });
    if (saved.count === 0) {
      await deleteQuietly(storage, bucket, newKey);
      return { ok: false, error: "wrong_status" };
    }

    await deleteQuietly(storage, bucket, title.coverKey);
    await deleteQuietly(storage, "private", uploadKey);
    return { ok: true, data: { coverKey: newKey } };
  } catch (error) {
    if (error instanceof ImageError) {
      await deleteQuietly(storage, "private", uploadKey);
      return { ok: false, error: "invalid", fieldErrors: { file: error.code } };
    }
    if (error instanceof StorageError) return { ok: false, error: "storage" };
    throw error;
  }
}
