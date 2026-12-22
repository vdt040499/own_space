import "server-only";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/action-result";
import type { TitleInput } from "@/lib/admin-schemas";
import { MAX_UPLOAD_BYTES } from "@/lib/image-limits";
import { slugify } from "@/lib/slug";
import { ImageError, convertCover } from "@/server/images/convert";
import { coverKey, isCoverUploadKeyFor } from "@/server/storage/keys";
import { deleteQuietly } from "@/server/storage/delete-quietly";
import { StorageError, type StorageService } from "@/server/storage/types";
import { isNotFound, isUniqueViolation } from "./genres";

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

/** The category id for a form's slug, or the field error. Comics have none. */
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
      name: true,
      type: true,
      status: true,
      _count: { select: { chapters: true, episodes: true } },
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
      episodes: { orderBy: { number: "asc" } },
    },
  });
}

export async function createTitle(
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
    select: {
      type: true,
      status: true,
      _count: { select: { chapters: true, episodes: true } },
    },
  });
  if (!current) return { ok: false, error: "not_found" };
  // Chapters and episodes belong to one type; changing it would hide them.
  if (
    current.type !== input.type &&
    current._count.chapters + current._count.episodes > 0
  ) {
    return { ok: false, error: "conflict" };
  }
  if (
    current.status === "PUBLISHED" &&
    (!input.rightsNote?.trim() || !input.ageRating)
  ) {
    return { ok: false, error: "publish_requirements" };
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
 * and an age rating (project content rules); this is checked here so the admin
 * sees a message, and again by a database CHECK as a last guard.
 * `publishedAt` is set on the first publish and kept afterwards.
 */
export async function setTitlePublished(
  id: string,
  published: boolean,
  db: PrismaClient,
  now: Date = new Date(),
): Promise<ActionResult<{ status: "PUBLISHED" | "DRAFT" }>> {
  const title = await db.title.findUnique({
    where: { id },
    select: { rightsNote: true, ageRating: true, publishedAt: true },
  });
  if (!title) return { ok: false, error: "not_found" };

  if (!published) {
    await db.title.update({ where: { id }, data: { status: "DRAFT" } });
    return { ok: true, data: { status: "DRAFT" } };
  }
  if (!title.rightsNote?.trim() || !title.ageRating) {
    return { ok: false, error: "publish_requirements" };
  }
  await db.title.update({
    where: { id },
    data: { status: "PUBLISHED", publishedAt: title.publishedAt ?? now },
  });
  return { ok: true, data: { status: "PUBLISHED" } };
}

/** Deletes a title with nothing under it. The cover file is removed best effort. */
export async function deleteTitle(
  id: string,
  db: PrismaClient,
  storage: StorageService,
): Promise<ActionResult<null>> {
  const title = await db.title.findUnique({
    where: { id },
    select: {
      coverKey: true,
      _count: { select: { chapters: true, episodes: true } },
    },
  });
  if (!title) return { ok: false, error: "not_found" };
  if (title._count.chapters > 0 || title._count.episodes > 0) {
    return { ok: false, error: "conflict" };
  }
  await db.title.delete({ where: { id } });
  await deleteQuietly(storage, "public", title.coverKey);
  return { ok: true, data: null };
}

/**
 * Turns an uploaded cover original into the title's cover. Runs inside the
 * action because it is one small image. The server re-checks the key, the real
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
    where: { id: titleId },
    select: { coverKey: true },
  });
  if (!title) return { ok: false, error: "not_found" };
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
    await storage.put("public", newKey, cover.data, COVER_CONTENT_TYPE);
    await db.title.update({
      where: { id: titleId },
      data: { coverKey: newKey },
    });

    await deleteQuietly(storage, "public", title.coverKey);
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
