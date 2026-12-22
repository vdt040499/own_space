"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  chapterInput,
  idInput,
  pageUploadRequest,
  processInput,
  publishInput,
  updateChapterInput,
} from "@/lib/admin-schemas";
import { routes } from "@/lib/routes";
import { adminAction } from "@/server/admin/action";
import {
  createChapter,
  deleteChapter,
  requestPageUploads,
  retryProcessing,
  setChapterPublished,
  startProcessing,
  updateChapter,
} from "@/server/admin/chapters";
import { db } from "@/server/db/client";
import { enqueueChapter } from "@/server/jobs/enqueue";
import { getStorage } from "@/server/storage";

/** The chapter page and the "needs attention" list both show the status. */
function refreshChapter(id: string): void {
  revalidatePath(routes.admin.chapter(id));
  revalidatePath(routes.admin.home);
}

export const createChapterAction = adminAction(chapterInput, async (input) => {
  const result = await createChapter(input, db);
  if (!result.ok) return result;
  revalidatePath(routes.admin.title(input.titleId));
  redirect(routes.admin.chapter(result.data.id));
});

export const updateChapterAction = adminAction(
  updateChapterInput,
  async (input) => {
    const result = await updateChapter(input, db);
    if (result.ok) refreshChapter(input.id);
    return result;
  },
);

export const deleteChapterAction = adminAction(idInput, async ({ id }) => {
  const result = await deleteChapter(id, db, getStorage());
  if (!result.ok) return result;
  revalidatePath(routes.admin.home);
  redirect(routes.admin.title(result.data.titleId));
});

/** Step 1 of a page upload: signed URLs for up to one batch of originals. */
export const requestPageUploadsAction = adminAction(
  pageUploadRequest,
  async (input) => requestPageUploads(input, db, getStorage()),
);

/** Step 2: the originals are uploaded; queue them in the given page order. */
export const startProcessingAction = adminAction(
  processInput,
  async (input) => {
    const result = await startProcessing(input, {
      db,
      enqueue: enqueueChapter,
    });
    if (result.ok) refreshChapter(input.chapterId);
    return result;
  },
);

export const retryProcessingAction = adminAction(idInput, async (input) => {
  const result = await retryProcessing(input, { db, enqueue: enqueueChapter });
  if (result.ok) refreshChapter(input.id);
  return result;
});

export const setChapterPublishedAction = adminAction(
  publishInput,
  async (input) => {
    const result = await setChapterPublished(input, db);
    if (result.ok) refreshChapter(input.id);
    return result;
  },
);
