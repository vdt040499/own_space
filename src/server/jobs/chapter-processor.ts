import "server-only";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  encodeProcessingError,
  type ProcessingError,
} from "@/lib/processing-error";
import { lockTitle } from "@/server/admin/lock-title";
import { convertPage, type ConvertedImage } from "@/server/images/convert";
import { imageBucket } from "@/server/storage/image-bucket";
import { pageKey } from "@/server/storage/keys";
import type { StorageService } from "@/server/storage/types";
import {
  discardFiles,
  listDeletions,
  runDeletions,
  type ListedFile,
} from "./deletions";
import { mapLimit } from "./map-limit";
import {
  CONVERTED_CONTENT_TYPE,
  ProcessingFailure,
  readOriginal,
  toFailure,
} from "./uploaded-original";

/** Pages of one chapter that are checked and converted at the same time. */
const PAGE_CONCURRENCY = 2;

export interface ProcessorDeps {
  db: PrismaClient;
  storage: StorageService;
  /** Overridable so tests can count or fake conversions. */
  convert?: typeof convertPage;
  newRunId?: () => string;
}

/**
 * Turns a chapter's uploaded originals into WebP pages.
 *
 * The chapter must be PROCESSING (set by `startProcessing`); anything else is
 * ignored. For each original the server checks the real size, then the real
 * file type, then decodes and converts it. Pages go under a new run id, so they
 * never change once written, and into the private bucket for an owner-only
 * title. In one transaction the old `Page` rows are replaced and the chapter
 * becomes READY, and the originals and the previous run's files are listed for
 * deletion. If the title stopped being owner-only meanwhile, the job fails,
 * because its pages are in the wrong bucket.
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
  let listed: ListedFile[];
  try {
    const converted = await mapLimit(
      chapter.sourceKeys,
      PAGE_CONCURRENCY,
      async (key, index) => {
        try {
          return (await convert(await readOriginal(storage, key))).slices;
        } catch (error) {
          throw toFailure(error, index + 1);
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
      await storage.put(bucket, key, slice.data, CONVERTED_CONTENT_TYPE);
      written.push(key);
    });

    listed = await db.$transaction(async (tx) => {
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
      return listDeletions(tx, [
        ...chapter.sourceKeys.map(
          (key) => ({ store: "private", key }) as const,
        ),
        ...old.map((page) => ({ store: bucket, key: page.imageKey })),
      ]);
    });
  } catch (error) {
    const detail: ProcessingError = toFailure(error).detail;
    await db.chapter.updateMany({
      where: { id: chapterId, status: "PROCESSING" },
      data: { status: "FAILED", error: encodeProcessingError(detail) },
    });
    await discardFiles(
      written.map((key) => ({ store: bucket, key })),
      { db, storage },
    );
    return;
  }
  // Outside the `try`: the new pages are in use now and must stay.
  await runDeletions(listed, { db, storage });
}
