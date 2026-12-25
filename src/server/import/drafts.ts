import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/action-result";
import type {
  DraftFinishInput,
  DraftInput,
  DraftUploadInput,
} from "@/lib/import-schemas";
import { parseProcessingError } from "@/lib/processing-error";
import { slugify } from "@/lib/slug";
import { parseVideoError } from "@/lib/video-error";
import {
  requestPageUploads,
  startProcessing,
  type ProcessingDeps,
} from "@/server/admin/chapters";
import { createTitle } from "@/server/admin/titles";
import { prepareVideoUpload } from "@/server/admin/videos";
import type { CoverDeps } from "@/server/jobs/video-cover";
import { syncVideo } from "@/server/jobs/video-sync";
import { log } from "@/server/log";
import { VideoError, type SignedVideoUpload } from "@/server/video/types";

/**
 * What the owner's app may do: send a draft, upload its file and ask how it is
 * going. A draft made here is owner-only, and nothing here can publish, change
 * or delete a title.
 */

export type ImportDeps = CoverDeps & ProcessingDeps;

/** Photos become the pages of a comic's only chapter. */
const ALBUM_CHAPTER = 1;
/** Statuses in which a draft still takes a file. A finished one is not replaced. */
const OPEN = ["DRAFT", "FAILED"] as const;
const SUFFIX_LENGTH = 8;
const SLUG_LENGTH = 100;

/** The only titles an app can reach. Published ones never have the mark. */
const reachable = {
  importId: { not: null },
  ownerOnly: true,
} satisfies Prisma.TitleWhereInput;

export type DraftState = {
  state: "waiting" | "processing" | "ready" | "failed";
  /** Why it failed: a code from `video-error.ts` or `processing-error.ts`. */
  reason?: string;
  /** Which photo caused it, counted from 1. */
  page?: number;
};

export type DraftUpload =
  | ({ videoId: string } & SignedVideoUpload)
  | {
      uploads: { key: string; url: string; headers: Record<string, string> }[];
    };

const NOT_FOUND = { ok: false, error: "not_found" } as const;
const WRONG_STATUS = { ok: false, error: "wrong_status" } as const;

function findDraft(id: string, db: PrismaClient) {
  return db.title.findFirst({
    where: { id, ...reachable },
    select: {
      type: true,
      video: { select: { status: true, error: true } },
      chapters: {
        where: { number: ALBUM_CHAPTER },
        select: { id: true, status: true, error: true },
      },
    },
  });
}

/** The draft sent earlier with this import id, if there is one. */
async function findSent(
  importId: string,
  db: PrismaClient,
): Promise<ActionResult<{ id: string; created: boolean }> | null> {
  const title = await db.title.findUnique({
    where: { importId },
    select: { id: true, ownerOnly: true },
  });
  if (!title) return null;
  return title.ownerOnly
    ? { ok: true, data: { id: title.id, created: false } }
    : { ok: false, error: "conflict" };
}

/**
 * Makes an owner-only draft, or finds it when it was sent before: the app
 * cannot tell a lost answer from a lost question, so it asks again.
 */
export async function createDraft(
  { importId, ...input }: DraftInput,
  db: PrismaClient,
): Promise<ActionResult<{ id: string; created: boolean }>> {
  const sent = await findSent(importId, db);
  if (sent) return sent;

  const suffix = importId.slice(0, SUFFIX_LENGTH);
  const base = slugify(input.name).slice(0, SLUG_LENGTH).replace(/-+$/, "");
  const slugs = base ? [base, `${base}-${suffix}`] : [`draft-${suffix}`];
  for (const slug of slugs) {
    const made = await createTitle({ ...input, slug }, db, {
      ownerOnly: true,
      importId,
      ...(input.type === "COMIC"
        ? { chapters: { create: { number: ALBUM_CHAPTER } } }
        : {}),
    });
    if (made.ok) return { ok: true, data: { id: made.data.id, created: true } };
    if (made.error !== "conflict") return made;
    // The slug is taken, or the same draft came in twice at the same moment.
    const twin = await findSent(importId, db);
    if (twin) return twin;
  }
  return { ok: false, error: "conflict" };
}

/** How far a draft is. A video that is not finished is looked up first. */
export async function draftState(
  id: string,
  deps: ImportDeps,
): Promise<ActionResult<DraftState>> {
  const { db } = deps;
  let draft = await findDraft(id, db);
  if (!draft) return NOT_FOUND;
  if (draft.type === "VIDEO") {
    try {
      await syncVideo(id, deps);
    } catch (error) {
      if (!(error instanceof VideoError)) throw error;
      log.warn("import.sync_failed", { titleId: id, error });
    }
    draft = await findDraft(id, db);
  }
  const file = draft?.video ?? draft?.chapters[0];
  if (!draft || !file) return NOT_FOUND;

  switch (file.status) {
    case "DRAFT":
      return { ok: true, data: { state: "waiting" } };
    case "PROCESSING":
      return { ok: true, data: { state: "processing" } };
    case "FAILED": {
      const { code, page } =
        draft.type === "VIDEO"
          ? { code: parseVideoError(file.error), page: undefined }
          : { page: undefined, ...parseProcessingError(file.error) };
      return {
        ok: true,
        data: {
          state: "failed",
          reason: code ?? "unknown",
          ...(page === undefined ? {} : { page }),
        },
      };
    }
    default:
      return { ok: true, data: { state: "ready" } };
  }
}

/** Signed addresses to which the app sends the file, or the next few photos. */
export async function requestDraftUpload(
  { id, files }: DraftUploadInput & { id: string },
  { db, video, storage }: ImportDeps,
): Promise<ActionResult<DraftUpload>> {
  const draft = await findDraft(id, db);
  if (!draft) return NOT_FOUND;
  if (draft.type === "VIDEO") {
    return prepareVideoUpload(id, db, video, storage, { replace: false });
  }
  const chapter = draft.chapters[0];
  if (!chapter) return NOT_FOUND;
  if (!OPEN.some((status) => status === chapter.status)) return WRONG_STATUS;
  return requestPageUploads({ chapterId: chapter.id, files }, db, storage);
}

/**
 * The app has uploaded everything. Photos start being converted; a video has
 * already started at the provider. Asking twice is harmless.
 */
export async function finishDraft(
  { id, keys }: DraftFinishInput & { id: string },
  deps: ImportDeps,
): Promise<ActionResult<DraftState>> {
  const draft = await findDraft(id, deps.db);
  if (!draft) return NOT_FOUND;
  if (draft.type === "COMIC") {
    const chapter = draft.chapters[0];
    if (!chapter) return NOT_FOUND;
    const started = await startProcessing(
      { chapterId: chapter.id, keys },
      deps,
      OPEN,
    );
    if (!started.ok && started.error !== "wrong_status") return started;
  }
  return draftState(id, deps);
}
