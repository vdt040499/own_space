import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/action-result";
import type {
  ChapterInput,
  PageUploadRequest,
  ProcessInput,
} from "@/lib/admin-schemas";
import {
  MAX_PAGES_PER_CHAPTER,
  MAX_UPLOADS_PER_REQUEST,
} from "@/lib/image-limits";
import type { UploadTicket } from "@/lib/upload-client";
import {
  listDeletions,
  startDeletions,
  type StoredFile,
} from "@/server/jobs/deletions";
import { imageBucket } from "@/server/storage/image-bucket";
import { isUploadKeyFor, newUploadKey } from "@/server/storage/keys";
import { signUploads } from "@/server/storage/sign-uploads";
import type { StorageService } from "@/server/storage/types";
import { isMissingParent, isNotFound, isUniqueViolation } from "./genres";
import { lockTitle } from "./lock-title";

/** Statuses from which a chapter may start (or restart) processing. */
const STARTABLE = ["DRAFT", "READY", "FAILED"] as const;

export interface ProcessingDeps {
  db: PrismaClient;
  /** Puts the chapter on the background queue. */
  enqueue: (chapterId: string) => void;
}

export function getAdminChapter(id: string, db: PrismaClient) {
  return db.chapter.findUnique({
    where: { id },
    include: {
      title: {
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          ownerOnly: true,
        },
      },
      pages: { orderBy: { position: "asc" } },
    },
  });
}

export function listAttentionChapters(db: PrismaClient) {
  return db.chapter.findMany({
    where: { status: { in: ["FAILED", "PROCESSING"] } },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      number: true,
      status: true,
      error: true,
      title: { select: { id: true, name: true } },
    },
  });
}

export async function createChapter(
  input: ChapterInput,
  db: PrismaClient,
): Promise<ActionResult<{ id: string }>> {
  // A video has one file, not chapters.
  const title = await db.title.findUnique({
    where: { id: input.titleId, type: "COMIC" },
    select: { id: true },
  });
  if (!title) return { ok: false, error: "not_found" };
  try {
    const chapter = await db.chapter.create({
      data: { titleId: input.titleId, number: input.number, name: input.name },
      select: { id: true },
    });
    return { ok: true, data: chapter };
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: false, error: "conflict", fieldErrors: { number: "taken" } };
    }
    // The comic was deleted after it was found above.
    if (isMissingParent(error)) return { ok: false, error: "not_found" };
    throw error;
  }
}

export async function updateChapter(
  input: Omit<ChapterInput, "titleId"> & { id: string },
  db: PrismaClient,
): Promise<ActionResult<{ id: string }>> {
  try {
    const chapter = await db.chapter.update({
      where: { id: input.id },
      data: { number: input.number, name: input.name ?? null },
      select: { id: true },
    });
    return { ok: true, data: chapter };
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: false, error: "conflict", fieldErrors: { number: "taken" } };
    }
    if (isNotFound(error)) return { ok: false, error: "not_found" };
    throw error;
  }
}

/** Everything stored for one chapter, whatever its status. */
export function chapterFiles(
  title: { ownerOnly: boolean },
  chapter: { sourceKeys: string[]; pages: { imageKey: string }[] },
): StoredFile[] {
  const store = imageBucket(title);
  return [
    ...chapter.sourceKeys.map((key) => ({ store: "private", key }) as const),
    ...chapter.pages.map((page) => ({ store, key: page.imageKey })),
  ];
}

/**
 * Deletes a chapter in any status. The rows go at once; the stored files go
 * after the answer. Under the title's lock nothing can take off "Only me" and
 * move the pages meanwhile.
 */
export async function deleteChapter(
  id: string,
  db: PrismaClient,
  storage: StorageService,
): Promise<ActionResult<{ titleId: string }>> {
  const deleted = await db.$transaction(async (tx) => {
    const found = await tx.chapter.findUnique({
      where: { id },
      select: { titleId: true },
    });
    if (!found) return null;
    await lockTitle(tx, found.titleId);
    const chapter = await tx.chapter.findUnique({
      where: { id },
      select: {
        sourceKeys: true,
        title: { select: { ownerOnly: true } },
        pages: { select: { imageKey: true } },
      },
    });
    // Deleted while this waited for the lock.
    if (!chapter) return null;
    await tx.chapter.delete({ where: { id } });
    const files = chapterFiles(chapter.title, chapter);
    return { ...found, listed: await listDeletions(tx, files) };
  });
  if (!deleted) return { ok: false, error: "not_found" };
  startDeletions(deleted.listed, { db, storage });
  return { ok: true, data: { titleId: deleted.titleId } };
}

/**
 * Step 1 of a page upload: signed URLs for the originals. The server picks
 * every key, so the browser can only write under this chapter's prefix.
 */
export async function requestPageUploads(
  input: PageUploadRequest,
  db: PrismaClient,
  storage: StorageService,
): Promise<ActionResult<{ uploads: UploadTicket[] }>> {
  if (input.files.length < 1 || input.files.length > MAX_UPLOADS_PER_REQUEST) {
    return { ok: false, error: "invalid", fieldErrors: { files: "invalid" } };
  }
  const chapter = await db.chapter.findUnique({
    where: { id: input.chapterId },
    select: { status: true },
  });
  if (!chapter) return { ok: false, error: "not_found" };
  if (chapter.status === "PUBLISHED" || chapter.status === "PROCESSING") {
    return { ok: false, error: "wrong_status" };
  }

  const uploads = await signUploads(
    input.files,
    (ext) => newUploadKey(input.chapterId, ext),
    storage,
  );
  return { ok: true, data: { uploads } };
}

/** Accepts only a list of distinct keys that the server issued for this chapter. */
function validKeys(chapterId: string, keys: string[]): boolean {
  return (
    keys.length >= 1 &&
    keys.length <= MAX_PAGES_PER_CHAPTER &&
    new Set(keys).size === keys.length &&
    keys.every((key) => isUploadKeyFor(chapterId, key))
  );
}

/**
 * Step 2: the browser has uploaded the originals, in page order. The keys are
 * checked before anything changes. The status flips in one conditional update,
 * so pressing the button twice starts one job; the second call gets
 * `wrong_status`. The real file checks happen later, in the background.
 */
export async function startProcessing(
  input: ProcessInput,
  deps: ProcessingDeps,
): Promise<ActionResult<null>> {
  if (!validKeys(input.chapterId, input.keys)) {
    return { ok: false, error: "invalid", fieldErrors: { keys: "invalid" } };
  }
  const started = await deps.db.chapter.updateMany({
    where: { id: input.chapterId, status: { in: [...STARTABLE] } },
    data: { status: "PROCESSING", error: null, sourceKeys: input.keys },
  });
  if (started.count === 0) {
    const exists = await deps.db.chapter.count({
      where: { id: input.chapterId },
    });
    return { ok: false, error: exists ? "wrong_status" : "not_found" };
  }
  deps.enqueue(input.chapterId);
  return { ok: true, data: null };
}

/** Runs a FAILED chapter again with the originals it kept. */
export async function retryProcessing(
  input: { id: string },
  deps: ProcessingDeps,
): Promise<ActionResult<null>> {
  const started = await deps.db.chapter.updateMany({
    where: { id: input.id, status: "FAILED", sourceKeys: { isEmpty: false } },
    data: { status: "PROCESSING", error: null },
  });
  if (started.count === 0) {
    const exists = await deps.db.chapter.count({ where: { id: input.id } });
    return { ok: false, error: exists ? "wrong_status" : "not_found" };
  }
  deps.enqueue(input.id);
  return { ok: true, data: null };
}

/** READY to PUBLISHED, or PUBLISHED back to READY. */
export async function setChapterPublished(
  input: { id: string; published: boolean },
  db: PrismaClient,
  now: Date = new Date(),
): Promise<ActionResult<null>> {
  const changed = await db.chapter.updateMany({
    where: { id: input.id, status: input.published ? "READY" : "PUBLISHED" },
    data: input.published
      ? { status: "PUBLISHED", publishedAt: now }
      : { status: "READY" },
  });
  if (changed.count === 0) {
    const exists = await db.chapter.count({ where: { id: input.id } });
    return { ok: false, error: exists ? "wrong_status" : "not_found" };
  }
  return { ok: true, data: null };
}
