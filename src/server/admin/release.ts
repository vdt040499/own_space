import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/action-result";
import { MAX_UPLOAD_BYTES } from "@/lib/image-limits";
import { mapLimit } from "@/server/jobs/map-limit";
import { deleteQuietly } from "@/server/storage/delete-quietly";
import { imageBucket } from "@/server/storage/image-bucket";
import {
  autoCoverKey,
  coverKey,
  isAutoCoverKey,
  pageKey,
} from "@/server/storage/keys";
import { StorageError, type StorageService } from "@/server/storage/types";
import { lockTitle } from "./lock-title";

const COPY_CONCURRENCY = 6;
/** One update per page, at most 300 per chapter. */
const SAVE_TIMEOUT_MS = 60_000;
const IMAGE_CONTENT_TYPE = "image/webp";

const PRIVATE = imageBucket({ ownerOnly: true });
const PUBLIC = imageBucket({ ownerOnly: false });

function readTitle(id: string, db: Prisma.TransactionClient) {
  return db.title.findUnique({
    where: { id },
    select: {
      type: true,
      ownerOnly: true,
      coverKey: true,
      video: { select: { status: true } },
      chapters: {
        select: {
          id: true,
          status: true,
          pages: { select: { id: true, position: true, imageKey: true } },
        },
      },
    },
  });
}
type TitleImages = NonNullable<Awaited<ReturnType<typeof readTitle>>>;

/**
 * A title whose images nothing else is about to write. An album's photos are
 * not moved here, so an album keeps the mark; the import API makes none.
 */
const canRelease = (title: TitleImages) =>
  title.ownerOnly &&
  title.type !== "ALBUM" &&
  title.video?.status !== "PROCESSING" &&
  title.chapters.every((chapter) => chapter.status !== "PROCESSING");

/** Where every image is and where it goes. Two runs never share a new key. */
function planMoves(titleId: string, title: TitleImages) {
  const runId = randomUUID();
  const cover = title.coverKey && {
    from: title.coverKey,
    to: (isAutoCoverKey(title.coverKey) ? autoCoverKey : coverKey)(
      titleId,
      runId,
    ),
  };
  const pages = title.chapters.flatMap((chapter) =>
    chapter.pages.map((page) => ({
      id: page.id,
      from: page.imageKey,
      to: pageKey(titleId, chapter.id, runId, page.position),
    })),
  );
  return { cover, pages };
}

/** The images a title has now, to see whether one changed meanwhile. */
const imageKeys = (title: TitleImages) =>
  [
    title.coverKey ?? "",
    ...title.chapters.flatMap((c) => c.pages.map((p) => p.imageKey)),
  ]
    .sort()
    .join("\n");

/**
 * Takes the owner-only mark off a title, so it can be published. Its images are
 * copied to the public bucket first, then the title changes in one transaction,
 * then the private files go. If anything fails or changes meanwhile, the title
 * keeps the mark and the copies are deleted.
 *
 * There is no way back: public images may be cached or copied by then.
 */
export async function releaseTitle(
  id: string,
  db: PrismaClient,
  storage: StorageService,
): Promise<ActionResult<null>> {
  const title = await readTitle(id, db);
  if (!title) return { ok: false, error: "not_found" };
  if (!canRelease(title)) return { ok: false, error: "wrong_status" };

  const { cover, pages } = planMoves(id, title);
  const moves = [...(cover ? [cover] : []), ...pages];
  const remove = (bucket: typeof PUBLIC, keys: string[]) =>
    mapLimit(keys, COPY_CONCURRENCY, (key) =>
      deleteQuietly(storage, bucket, key),
    );

  let released = false;
  try {
    await mapLimit(moves, COPY_CONCURRENCY, async ({ from, to }) => {
      const body = await storage.get(PRIVATE, from, MAX_UPLOAD_BYTES);
      await storage.put(PUBLIC, to, body, IMAGE_CONTENT_TYPE);
    });
    released = await db.$transaction(
      async (tx) => {
        await lockTitle(tx, id);
        const now = await readTitle(id, tx);
        if (!now || !canRelease(now) || imageKeys(now) !== imageKeys(title)) {
          return false;
        }
        for (const page of pages) {
          await tx.page.update({
            where: { id: page.id },
            data: { imageKey: page.to },
          });
        }
        await tx.title.update({
          where: { id },
          data: { ownerOnly: false, coverKey: cover ? cover.to : null },
        });
        return true;
      },
      { timeout: SAVE_TIMEOUT_MS },
    );
  } catch (error) {
    if (error instanceof StorageError) return { ok: false, error: "storage" };
    throw error;
  } finally {
    if (!released) {
      await remove(
        PUBLIC,
        moves.map((move) => move.to),
      );
    }
  }
  if (!released) return { ok: false, error: "wrong_status" };
  await remove(
    PRIVATE,
    moves.map((move) => move.from),
  );
  return { ok: true, data: null };
}
