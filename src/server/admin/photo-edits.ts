import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/action-result";
import type { EditPhotoInput } from "@/lib/admin-schemas";
import { MAX_UPLOAD_BYTES } from "@/lib/image-limits";
import { isUnedited } from "@/lib/photo-edit";
import { convertPhoto, ImageError } from "@/server/images/convert";
import { renderEdit } from "@/server/images/edit-photo";
import {
  discardFiles,
  listDeletions,
  startDeletions,
  type ListedFile,
  type StoredFile,
} from "@/server/jobs/deletions";
import { CONVERTED_CONTENT_TYPE } from "@/server/jobs/uploaded-original";
import { imageBucket } from "@/server/storage/image-bucket";
import { photoKeys, uneditedPhotoKey } from "@/server/storage/keys";
import { StorageError, type StorageService } from "@/server/storage/types";
import { withLockedPhoto } from "./photos";

/** The files of a processed photo, or `null` when it has none to edit. */
async function findReadyPhoto(id: string, db: PrismaClient) {
  const photo = await db.photo.findUnique({
    where: { id },
    include: { title: { select: { ownerOnly: true } } },
  });
  if (photo?.status !== "READY" || !photo.imageKey) return null;
  return { ...photo, imageKey: photo.imageKey };
}
type ReadyPhoto = NonNullable<Awaited<ReturnType<typeof findReadyPhoto>>>;

/** The large file as it was before any edit. */
const readUnedited = (
  { title, imageKey, uneditedKey }: ReadyPhoto,
  storage: StorageService,
): Promise<Buffer> =>
  uneditedKey
    ? storage.get("private", uneditedKey, MAX_UPLOAD_BYTES)
    : storage.get(imageBucket(title), imageKey, MAX_UPLOAD_BYTES);

/**
 * The picture an edit starts from, for the canvas of the editor.
 *
 * @returns `null` when there is no such processed photo.
 * @throws {StorageError} When storage cannot give the file.
 */
export async function photoSource(
  id: string,
  db: PrismaClient,
  storage: StorageService,
): Promise<Buffer | null> {
  const photo = await findReadyPhoto(id, db);
  return photo && readUnedited(photo, storage);
}

/**
 * Edits a processed photo. The settings replace those of the last edit and
 * always start from the unedited file, which the first edit puts aside in the
 * private bucket. Settings that change nothing bring that file back.
 *
 * Runs inside the action, like a cover: it is one image of at most 2048 px. The
 * photo changes only if it still has the files this started from; otherwise the
 * answer is `photo_changed` and the new files are deleted.
 */
export async function editPhoto(
  { id, edit }: EditPhotoInput,
  db: PrismaClient,
  storage: StorageService,
): Promise<ActionResult<{ titleId: string }>> {
  const photo = await findReadyPhoto(id, db);
  if (!photo) {
    const exists = await db.photo.count({ where: { id } });
    return { ok: false, error: exists ? "wrong_status" : "not_found" };
  }
  const { titleId, imageKey, uneditedKey, title } = photo;
  const restore = isUnedited(edit);
  if (restore && !uneditedKey) return { ok: true, data: { titleId } };

  const deps = { db, storage };
  const bucket = imageBucket(title);
  const runId = randomUUID();
  const keys = photoKeys(titleId, id, runId);
  const aside = uneditedKey ?? uneditedPhotoKey(titleId, id, runId);
  /** Everything this run may have stored. */
  const stored: StoredFile[] = [
    { store: bucket, key: keys.imageKey },
    { store: bucket, key: keys.thumbKey },
    { store: "private", key: uneditedKey ? null : aside },
  ];
  /** The files no longer used, listed once the photo has its new ones. */
  let listed: ListedFile[] | null = null;
  try {
    const unedited = await readUnedited(photo, storage);
    const { large, thumb } = await (restore
      ? convertPhoto(unedited)
      : renderEdit(unedited, edit));
    const put = (to: typeof bucket, key: string, data: Buffer) =>
      storage.put(to, key, data, CONVERTED_CONTENT_TYPE);
    await put(bucket, keys.imageKey, restore ? unedited : large.data);
    await put(bucket, keys.thumbKey, thumb.data);
    if (!uneditedKey) await put("private", aside, unedited);

    const result = await withLockedPhoto(id, db, async (now, tx) => {
      // Edited in another tab, or its files went to the other bucket.
      if (
        now.imageKey !== imageKey ||
        now.title.ownerOnly !== title.ownerOnly
      ) {
        return { ok: false, error: "photo_changed" };
      }
      await tx.photo.update({
        where: { id },
        data: {
          ...keys,
          width: large.width,
          height: large.height,
          uneditedKey: restore ? null : aside,
          edit: restore ? Prisma.DbNull : edit,
        },
      });
      if (now.title.coverKey !== null && now.title.coverKey === now.thumbKey) {
        await tx.title.update({
          where: { id: now.titleId },
          data: { coverKey: keys.thumbKey },
        });
      }
      const files = await listDeletions(tx, [
        { store: bucket, key: now.imageKey },
        { store: bucket, key: now.thumbKey },
        { store: "private", key: restore ? uneditedKey : null },
      ]);
      return { ok: true, data: { titleId: now.titleId, files } };
    });
    if (!result.ok) return result;
    listed = result.data.files;
    startDeletions(listed, deps);
    return { ok: true, data: { titleId: result.data.titleId } };
  } catch (error) {
    if (error instanceof StorageError) return { ok: false, error: "storage" };
    if (error instanceof ImageError) {
      return { ok: false, error: "invalid", fieldErrors: { id: error.code } };
    }
    throw error;
  } finally {
    if (!listed) await discardFiles(stored, deps);
  }
}
