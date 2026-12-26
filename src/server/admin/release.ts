import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/action-result";
import { MAX_UPLOAD_BYTES } from "@/lib/image-limits";
import {
  discardFiles,
  listDeletions,
  startDeletions,
  type ListedFile,
} from "@/server/jobs/deletions";
import { mapLimit } from "@/server/jobs/map-limit";
import { imageBucket } from "@/server/storage/image-bucket";
import {
  autoCoverKey,
  coverKey,
  isAutoCoverKey,
  pageKey,
  photoKeys,
} from "@/server/storage/keys";
import { StorageError, type StorageService } from "@/server/storage/types";
import { lockTitle } from "./lock-title";

const COPY_CONCURRENCY = 6;
/** One update per page or photo, at most 300 per chapter or album. */
const SAVE_TIMEOUT_MS = 60_000;
const IMAGE_CONTENT_TYPE = "image/webp";

const PRIVATE = imageBucket({ ownerOnly: true });
const PUBLIC = imageBucket({ ownerOnly: false });

function readTitle(id: string, db: Prisma.TransactionClient) {
  return db.title.findUnique({
    where: { id },
    select: {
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
      photos: {
        select: { id: true, status: true, imageKey: true, thumbKey: true },
      },
    },
  });
}
type TitleImages = NonNullable<Awaited<ReturnType<typeof readTitle>>>;

/** A title whose images nothing else is about to write. */
const canRelease = (title: TitleImages) =>
  title.ownerOnly &&
  title.video?.status !== "PROCESSING" &&
  title.chapters.every((chapter) => chapter.status !== "PROCESSING") &&
  title.photos.every((photo) => photo.status !== "PROCESSING");

/** Where every image is and where it goes. Two runs never share a new key. */
function planMoves(titleId: string, title: TitleImages) {
  const runId = randomUUID();
  // A failed photo has no files yet; its original stays private.
  const photos = title.photos.flatMap(({ id, imageKey, thumbKey }) =>
    imageKey && thumbKey
      ? [
          {
            id,
            from: { imageKey, thumbKey },
            to: photoKeys(titleId, id, runId),
          },
        ]
      : [],
  );
  const chosen = photos.find(({ from }) => from.thumbKey === title.coverKey);
  // The cover of an album is one of its photos, which is moved anyway.
  const cover =
    title.coverKey && !chosen
      ? {
          from: title.coverKey,
          to: (isAutoCoverKey(title.coverKey) ? autoCoverKey : coverKey)(
            titleId,
            runId,
          ),
        }
      : null;
  const pages = title.chapters.flatMap((chapter) =>
    chapter.pages.map((page) => ({
      id: page.id,
      from: page.imageKey,
      to: pageKey(titleId, chapter.id, runId, page.position),
    })),
  );
  const files = [
    ...(cover ? [cover] : []),
    ...pages,
    ...photos.flatMap(({ from, to }) => [
      { from: from.imageKey, to: to.imageKey },
      { from: from.thumbKey, to: to.thumbKey },
    ]),
  ];
  return {
    pages,
    photos,
    files,
    newCover: chosen?.to.thumbKey ?? cover?.to ?? null,
  };
}

/** The images a title has now, to see whether one changed meanwhile. */
const imageKeys = (title: TitleImages) =>
  [
    title.coverKey ?? "",
    ...title.chapters.flatMap((c) => c.pages.map((p) => p.imageKey)),
    ...title.photos.flatMap((p) => [p.imageKey ?? "", p.thumbKey ?? ""]),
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

  const { files: moves, pages, photos, newCover } = planMoves(id, title);
  const deps = { db, storage };
  /** The private files, listed once the title uses the public ones. */
  let listed: ListedFile[] | null = null;
  try {
    await mapLimit(moves, COPY_CONCURRENCY, async ({ from, to }) => {
      const body = await storage.get(PRIVATE, from, MAX_UPLOAD_BYTES);
      await storage.put(PUBLIC, to, body, IMAGE_CONTENT_TYPE);
    });
    listed = await db.$transaction(
      async (tx) => {
        await lockTitle(tx, id);
        const now = await readTitle(id, tx);
        if (!now || !canRelease(now) || imageKeys(now) !== imageKeys(title)) {
          return null;
        }
        for (const page of pages) {
          await tx.page.update({
            where: { id: page.id },
            data: { imageKey: page.to },
          });
        }
        for (const photo of photos) {
          await tx.photo.update({ where: { id: photo.id }, data: photo.to });
        }
        await tx.title.update({
          where: { id },
          data: { ownerOnly: false, coverKey: newCover },
        });
        return listDeletions(
          tx,
          moves.map(({ from }) => ({ store: PRIVATE, key: from })),
        );
      },
      { timeout: SAVE_TIMEOUT_MS },
    );
  } catch (error) {
    if (error instanceof StorageError) return { ok: false, error: "storage" };
    throw error;
  } finally {
    if (!listed) {
      await discardFiles(
        moves.map(({ to }) => ({ store: PUBLIC, key: to })),
        deps,
      );
    }
  }
  if (!listed) return { ok: false, error: "wrong_status" };
  startDeletions(listed, deps);
  return { ok: true, data: null };
}
