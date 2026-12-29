"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  coverProcessInput,
  coverUploadInput,
  idInput,
  publishInput,
  titleInput,
  updateTitleInput,
} from "@/lib/admin-schemas";
import { routes } from "@/lib/routes";
import { adminAction } from "@/server/admin/action";
import { releaseTitle } from "@/server/admin/release";
import {
  createTitle,
  deleteTitle,
  setCover,
  setTitlePublished,
  updateTitle,
} from "@/server/admin/titles";
import { prepareVideoUpload } from "@/server/admin/videos";
import { db } from "@/server/db/client";
import { enqueueCoverColors } from "@/server/jobs/enqueue";
import { syncVideo } from "@/server/jobs/video-sync";
import { getVideoService, VideoError } from "@/server/video";
import { getStorage } from "@/server/storage";
import { newCoverUploadKey } from "@/server/storage/keys";
import { UPLOAD_EXTENSIONS } from "@/server/storage/keys";

export const createTitleAction = adminAction(titleInput, async (input) => {
  const result = await createTitle(input, db);
  if (!result.ok) return result;
  revalidatePath(routes.admin.home);
  redirect(routes.admin.title(result.data.id));
});

export const updateTitleAction = adminAction(
  updateTitleInput,
  async ({ id, ...input }) => {
    const result = await updateTitle(id, input, db);
    if (result.ok) {
      revalidatePath(routes.admin.home);
      revalidatePath(routes.admin.title(id));
    }
    return result;
  },
);

export const setTitlePublishedAction = adminAction(
  publishInput,
  async ({ id, published }) => {
    const result = await setTitlePublished(id, published, db);
    if (result.ok) {
      revalidatePath(routes.admin.home);
      revalidatePath(routes.admin.title(id));
    }
    return result;
  },
);

export const releaseTitleAction = adminAction(idInput, async ({ id }) => {
  const result = await releaseTitle(id, db, getStorage());
  if (result.ok) {
    revalidatePath(routes.admin.home);
    revalidatePath(routes.admin.title(id));
  }
  return result;
});

export const deleteTitleAction = adminAction(idInput, async ({ id }) => {
  const result = await deleteTitle(id, db, getStorage(), getVideoService());
  if (!result.ok) return result;
  revalidatePath(routes.admin.home);
  redirect(routes.admin.home);
});

/** Signed upload headers for the browser. The provider's key stays here. */
export const prepareVideoUploadAction = adminAction(idInput, async ({ id }) =>
  prepareVideoUpload(id, db, getVideoService(), getStorage()),
);

export const refreshVideoAction = adminAction(idInput, async ({ id }) => {
  try {
    await syncVideo(id, {
      db,
      video: getVideoService(),
      storage: getStorage(),
    });
  } catch (error) {
    if (error instanceof VideoError) return { ok: false, error: "storage" };
    throw error;
  }
  revalidatePath(routes.admin.home);
  revalidatePath(routes.admin.title(id));
  return { ok: true, data: null };
});

/** Step 1 of a cover upload: a signed URL the browser PUTs the original to. */
export const requestCoverUploadAction = adminAction(
  coverUploadInput,
  async ({ titleId, file }) => {
    const exists = await db.title.count({ where: { id: titleId } });
    if (!exists) return { ok: false, error: "not_found" };
    const key = newCoverUploadKey(titleId, UPLOAD_EXTENSIONS[file.type]);
    const upload = await getStorage().createUploadUrl(key, file.type);
    return {
      ok: true,
      data: { key, url: upload.url, headers: upload.headers },
    };
  },
);

/** Step 2: the server checks the uploaded original and makes the cover. */
export const processCoverAction = adminAction(
  coverProcessInput,
  async ({ titleId, key, crop, fromVideo }) => {
    const result = await setCover(titleId, key, db, getStorage(), {
      crop,
      fromVideo,
    });
    if (result.ok) {
      enqueueCoverColors(titleId);
      revalidatePath(routes.admin.title(titleId));
      revalidatePath(routes.admin.home);
    }
    return result;
  },
);
