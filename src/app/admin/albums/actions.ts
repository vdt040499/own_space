"use server";

import { revalidatePath } from "next/cache";
import {
  addPhotosInput,
  editPhotoInput,
  idInput,
  movePhotoInput,
  photoUploadRequest,
  reorderPhotosInput,
} from "@/lib/admin-schemas";
import { routes } from "@/lib/routes";
import { adminAction } from "@/server/admin/action";
import { editPhoto } from "@/server/admin/photo-edits";
import {
  addPhotos,
  deletePhoto,
  movePhoto,
  reorderPhotos,
  requestPhotoUploads,
  retryPhoto,
  setCoverPhoto,
} from "@/server/admin/photos";
import { db } from "@/server/db/client";
import { enqueueCoverColors, enqueuePhoto } from "@/server/jobs/enqueue";
import { getStorage } from "@/server/storage";

/**
 * The album's page shows every photo; the library its cover and count. Any of
 * these changes may also give the album another cover.
 */
function refreshAlbum(titleId: string): void {
  enqueueCoverColors(titleId);
  revalidatePath(routes.admin.title(titleId));
  revalidatePath(routes.admin.home);
}

/** Step 1 of a photo upload: signed URLs for one batch of originals. */
export const requestPhotoUploadsAction = adminAction(
  photoUploadRequest,
  async (input) => requestPhotoUploads(input, db, getStorage()),
);

/** Step 2: the originals are uploaded; add them to the album and convert them. */
export const addPhotosAction = adminAction(addPhotosInput, async (input) => {
  const result = await addPhotos(input, { db, enqueue: enqueuePhoto });
  if (result.ok) refreshAlbum(input.titleId);
  return result;
});

export const retryPhotoAction = adminAction(idInput, async (input) => {
  const result = await retryPhoto(input, { db, enqueue: enqueuePhoto });
  if (result.ok) refreshAlbum(result.data.titleId);
  return result;
});

export const deletePhotoAction = adminAction(idInput, async (input) => {
  const result = await deletePhoto(input, db, getStorage());
  if (result.ok) refreshAlbum(result.data.titleId);
  return result;
});

export const editPhotoAction = adminAction(editPhotoInput, async (input) => {
  const result = await editPhoto(input, db, getStorage());
  if (result.ok) refreshAlbum(result.data.titleId);
  return result;
});

export const setCoverPhotoAction = adminAction(idInput, async (input) => {
  const result = await setCoverPhoto(input, db);
  if (result.ok) refreshAlbum(result.data.titleId);
  return result;
});

export const reorderPhotosAction = adminAction(
  reorderPhotosInput,
  async (input) => {
    const result = await reorderPhotos(input, db);
    if (result.ok) refreshAlbum(input.titleId);
    return result;
  },
);

export const movePhotoAction = adminAction(movePhotoInput, async (input) => {
  const result = await movePhoto(input, db);
  if (result.ok) {
    refreshAlbum(result.data.fromId);
    refreshAlbum(input.titleId);
  }
  return result;
});
