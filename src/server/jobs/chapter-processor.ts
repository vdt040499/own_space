import "server-only";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { MAX_UPLOAD_BYTES } from "@/lib/image-limits";
import { log } from "@/server/log";
import {
  encodeProcessingError,
  type ProcessingError,
  type ProcessingErrorCode,
} from "@/lib/processing-error";
import {
  ImageError,
  convertPage,
  type ConvertedImage,
} from "@/server/images/convert";
import { lockTitle } from "@/server/admin/lock-title";
import { deleteQuietly } from "@/server/storage/delete-quietly";
import { imageBucket } from "@/server/storage/image-bucket";
import { pageKey } from "@/server/storage/keys";
import { StorageError, type StorageService } from "@/server/storage/types";

/** Pages of one chapter that are checked and converted at the same time. */
const PAGE_CONCURRENCY = 2;
const PAGE_CONTENT_TYPE = "image/webp";

export interface ProcessorDeps {
  db: PrismaClient;
  storage: StorageService;
  /** Overridable so tests can count or fake conversions. */
  convert?: typeof convertPage;
  newRunId?: () => string;
}

/** A known reason a chapter cannot be processed, with the page it came from. */
class ProcessingFailure extends Error {
  readonly detail: ProcessingError;

  constructor(code: ProcessingErrorCode, page?: number) {
    super(code);
    this.name = "ProcessingFailure";
    this.detail = page === undefined ? { code } : { code, page };
  }
}

/**
 * Runs `fn` over `items` with at most `limit` in flight; results keep the input
 * order. After a failure no new item starts, and the error is thrown only once
 * the items already running have finished, so the caller can clean up safely.
 */
async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed) {
      const index = next++;
      if (index >= items.length) return;
      try {
        results[index] = await fn(items[index] as T, index);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  const settled = await Promise.allSettled(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  const rejected = settled.find((outcome) => outcome.status === "rejected");
  if (rejected) throw rejected.reason;
  return results;
}

/** Maps anything thrown while handling one uploaded file to a coded failure. */
function toFailure(error: unknown, page: number): ProcessingFailure {
  if (error instanceof ProcessingFailure) return error;
  if (error instanceof ImageError)
    return new ProcessingFailure(error.code, page);
  if (error instanceof StorageError) {
    const code =
      error.code === "not_found"
        ? "missing_upload"
        : error.code === "too_large"
          ? "too_large"
          : "storage";
    return new ProcessingFailure(code, page);
  }
  log.error("chapter.page_failed", { page, error });
  return new ProcessingFailure("unknown", page);
}

/**
 * Turns a chapter's uploaded originals into WebP pages.
 *
 * The chapter must be PROCESSING (set by `startProcessing`); anything else is
 * ignored. For each original the server checks the real size, then the real
 * file type, then decodes and converts it. Pages go under a new run id, so they
 * never change once written, and into the private bucket for an owner-only
 * title. In one transaction the old `Page` rows are replaced and the chapter
 * becomes READY; then the originals and the previous run's files are deleted
 * (best effort). If the title stopped being owner-only meanwhile, the job
 * fails, because its pages are in the wrong bucket.
 *
 * On any error the chapter becomes FAILED with a coded error, the originals
 * are kept for a retry, and the pages written so far are removed.
 */
export async function processChapter(
  chapterId: string,
  deps: ProcessorDeps,
): Promise<void> {
  const { db, storage } = deps;
  const convert = deps.convert ?? convertPage;
  const runId = (deps.newRunId ?? randomUUID)();

  const chapter = await db.chapter.findUnique({
    where: { id: chapterId },
    select: {
      status: true,
      titleId: true,
      sourceKeys: true,
      title: { select: { ownerOnly: true } },
    },
  });
  if (!chapter || chapter.status !== "PROCESSING") return;
  const { ownerOnly } = chapter.title;
  const bucket = imageBucket(chapter.title);

  const written: string[] = [];
  try {
    const converted = await mapLimit(
      chapter.sourceKeys,
      PAGE_CONCURRENCY,
      async (key, index) => {
        const page = index + 1;
        try {
          const head = await storage.head("private", key);
          if (!head) throw new ProcessingFailure("missing_upload", page);
          if (head.size > MAX_UPLOAD_BYTES) {
            throw new ProcessingFailure("too_large", page);
          }
          const original = await storage.get("private", key, MAX_UPLOAD_BYTES);
          return (await convert(original)).slices;
        } catch (error) {
          throw toFailure(error, page);
        }
      },
    );

    const slices: ConvertedImage[] = converted.flat();
    const pages = slices.map((slice, index) => ({
      position: index + 1,
      imageKey: pageKey(chapter.titleId, chapterId, runId, index + 1),
      width: slice.width,
      height: slice.height,
    }));
    await mapLimit(slices, PAGE_CONCURRENCY, async (slice, index) => {
      const key = pages[index]!.imageKey;
      try {
        await storage.put(bucket, key, slice.data, PAGE_CONTENT_TYPE);
        written.push(key);
      } catch (error) {
        throw toFailure(error, 0);
      }
    });

    const previousKeys = await db.$transaction(async (tx) => {
      await lockTitle(tx, chapter.titleId);
      const unchanged = await tx.title.count({
        where: { id: chapter.titleId, ownerOnly },
      });
      if (unchanged === 0) throw new ProcessingFailure("unknown");
      const claimed = await tx.chapter.updateMany({
        where: { id: chapterId, status: "PROCESSING" },
        data: { status: "READY", error: null, sourceKeys: [] },
      });
      if (claimed.count === 0) throw new ProcessingFailure("unknown");
      const old = await tx.page.findMany({
        where: { chapterId },
        select: { imageKey: true },
      });
      await tx.page.deleteMany({ where: { chapterId } });
      await tx.page.createMany({
        data: pages.map((page) => ({ ...page, chapterId })),
      });
      return old.map((page) => page.imageKey);
    });

    await Promise.all([
      ...chapter.sourceKeys.map((key) =>
        deleteQuietly(storage, "private", key),
      ),
      ...previousKeys.map((key) => deleteQuietly(storage, bucket, key)),
    ]);
  } catch (error) {
    const failure = toFailure(error, 0);
    const detail: ProcessingError =
      failure.detail.page === 0
        ? { code: failure.detail.code }
        : failure.detail;
    await db.chapter.updateMany({
      where: { id: chapterId, status: "PROCESSING" },
      data: { status: "FAILED", error: encodeProcessingError(detail) },
    });
    await Promise.all(
      written.map((key) => deleteQuietly(storage, bucket, key)),
    );
  }
}

export interface ChapterQueue {
  /**
   * Adds a chapter. Ignored if it is already waiting. A running chapter is
   * added again: its job may be past the status change and only deleting files.
   */
  enqueue(chapterId: string): void;
  /** Resolves when nothing is waiting or running. For tests. */
  waitForIdle(): Promise<void>;
}

/**
 * A FIFO that runs one chapter at a time inside this Node process (no job
 * queue service: the site has one admin). A job that throws is logged and the
 * queue goes on; the chapter's own status already says FAILED.
 */
export function createChapterQueue(
  run: (chapterId: string) => Promise<void>,
): ChapterQueue {
  const waiting: string[] = [];
  const queued = new Set<string>();
  let draining: Promise<void> | null = null;

  async function drain(): Promise<void> {
    await Promise.resolve();
    for (let id = waiting.shift(); id !== undefined; id = waiting.shift()) {
      queued.delete(id);
      try {
        await run(id);
      } catch (error) {
        log.error("chapter.process_threw", { chapterId: id, error });
      }
    }
    draining = null;
  }

  return {
    enqueue(chapterId) {
      if (queued.has(chapterId)) return;
      queued.add(chapterId);
      waiting.push(chapterId);
      draining ??= drain();
    },
    async waitForIdle() {
      while (draining) await draining;
    },
  };
}
