import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/action-result";
import type {
  AddPhotosInput,
  MovePhotoInput,
  PhotoUploadRequest,
  ReorderPhotosInput,
} from "@/lib/admin-schemas";
import { MAX_PHOTOS_PER_ALBUM } from "@/lib/image-limits";
import type { AlbumChoice } from "@/lib/photo-review";
import type { UploadTicket } from "@/lib/upload-client";
import { toAlbumPhoto } from "@/server/catalog/queries";
import { readyPhotos } from "@/server/catalog/visibility";
import { mapLimit } from "@/server/jobs/map-limit";
import { deleteQuietly } from "@/server/storage/delete-quietly";
import { imageBucket } from "@/server/storage/image-bucket";
import { isPhotoUploadKeyFor, newPhotoUploadKey } from "@/server/storage/keys";
import { signUploads } from "@/server/storage/sign-uploads";
import type { Bucket, StorageService } from "@/server/storage/types";
import { isUniqueViolation } from "./genres";
import { lockTitle } from "./lock-title";

/** Files of one album deleted at the same time. */
const DELETE_CONCURRENCY = 8;

export interface PhotoDeps {
  db: PrismaClient;
  /** Puts a photo on the background queue. */
  enqueue: (photoId: string) => void;
}

type StoredFile = { bucket: Bucket; key: string | null };

/** Everything stored for one photo, whatever its status. */
export function photoFiles(
  title: { ownerOnly: boolean },
  photo: {
    sourceKey: string | null;
    imageKey: string | null;
    thumbKey: string | null;
  },
): StoredFile[] {
  const bucket = imageBucket(title);
  return [
    { bucket: "private", key: photo.sourceKey },
    { bucket, key: photo.imageKey },
    { bucket, key: photo.thumbKey },
  ];
}

/** Deletes files best effort, a few at a time. Never rejects. */
export async function deletePhotoFiles(
  storage: StorageService,
  files: StoredFile[],
): Promise<void> {
  await mapLimit(files, DELETE_CONCURRENCY, ({ bucket, key }) =>
    deleteQuietly(storage, bucket, key),
  );
}

/** The album's photo count, or `null` when there is no such album. */
async function countPhotos(
  titleId: string,
  db: Prisma.TransactionClient,
): Promise<number | null> {
  const album = await db.title.findUnique({
    where: { id: titleId, type: "ALBUM" },
    select: { _count: { select: { photos: true } } },
  });
  return album?._count.photos ?? null;
}

/** The position behind the album's last photo. Lock the album first. */
async function nextPosition(
  titleId: string,
  tx: Prisma.TransactionClient,
): Promise<number> {
  const last = await tx.photo.aggregate({
    where: { titleId },
    _max: { position: true },
  });
  return (last._max.position ?? 0) + 1;
}

type PhotoWithAlbum = Prisma.PhotoGetPayload<{ include: { title: true } }>;

/** True when readers would find a published album empty without this photo. */
async function isLastForReaders(
  { title, titleId, status }: PhotoWithAlbum,
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  if (title.status !== "PUBLISHED" || status !== "READY") return false;
  const ready = await tx.photo.count({
    where: { titleId, ...readyPhotos.where },
  });
  return ready === 1;
}

/** The album goes back to its first photo if this one was the chosen cover. */
async function forgetCover(
  { title, titleId, thumbKey }: PhotoWithAlbum,
  tx: Prisma.TransactionClient,
): Promise<void> {
  if (title.coverKey === null || title.coverKey !== thumbKey) return;
  await tx.title.update({ where: { id: titleId }, data: { coverKey: null } });
}

/** Step 1 of a photo upload: signed URLs for the originals. */
export async function requestPhotoUploads(
  { titleId, files }: PhotoUploadRequest,
  db: PrismaClient,
  storage: StorageService,
): Promise<ActionResult<{ uploads: UploadTicket[] }>> {
  const count = await countPhotos(titleId, db);
  if (count === null) return { ok: false, error: "not_found" };
  if (count + files.length > MAX_PHOTOS_PER_ALBUM) {
    return { ok: false, error: "too_many_photos" };
  }
  const uploads = await signUploads(
    files,
    (ext) => newPhotoUploadKey(titleId, ext),
    storage,
  );
  return { ok: true, data: { uploads } };
}

/**
 * Step 2: the browser has uploaded these originals. They become photos at the
 * end of the album, in the given order, and are converted in the background.
 * The real file checks happen there. Allowed while the album is published:
 * readers only see a photo once it is READY.
 */
export async function addPhotos(
  { titleId, keys }: AddPhotosInput,
  { db, enqueue }: PhotoDeps,
): Promise<ActionResult<null>> {
  if (!keys.every((key) => isPhotoUploadKeyFor(titleId, key))) {
    return { ok: false, error: "invalid", fieldErrors: { keys: "invalid" } };
  }
  try {
    const added = await db.$transaction(async (tx) => {
      // Two batches at once must not get the same positions.
      await lockTitle(tx, titleId);
      const count = await countPhotos(titleId, tx);
      if (count === null) return "not_found" as const;
      if (count + keys.length > MAX_PHOTOS_PER_ALBUM) {
        return "too_many_photos" as const;
      }
      const start = await nextPosition(titleId, tx);
      return tx.photo.createManyAndReturn({
        data: keys.map((sourceKey, index) => ({
          titleId,
          sourceKey,
          position: start + index,
        })),
        select: { id: true, position: true },
      });
    });
    if (typeof added === "string") return { ok: false, error: added };
    added
      .sort((a, b) => a.position - b.position)
      .forEach((photo) => enqueue(photo.id));
    return { ok: true, data: null };
  } catch (error) {
    // The same upload was sent twice.
    if (isUniqueViolation(error)) return { ok: false, error: "conflict" };
    throw error;
  }
}

/**
 * Gives an album all its photos at once, for the import API. Only an album
 * without photos takes them, or one in which some failed: then they replace
 * what is there. `wrong_status` means that it has its photos already, also when
 * the same keys come in twice.
 */
export async function fillAlbum(
  { titleId, keys }: AddPhotosInput,
  { db, storage, enqueue }: PhotoDeps & { storage: StorageService },
): Promise<ActionResult<null>> {
  if (
    keys.length < 1 ||
    keys.length > MAX_PHOTOS_PER_ALBUM ||
    new Set(keys).size !== keys.length ||
    !keys.every((key) => isPhotoUploadKeyFor(titleId, key))
  ) {
    return { ok: false, error: "invalid", fieldErrors: { keys: "invalid" } };
  }
  const result = await db.$transaction(async (tx) => {
    await lockTitle(tx, titleId);
    const album = await tx.title.findUnique({
      where: { id: titleId, type: "ALBUM" },
      select: { ownerOnly: true, photos: true },
    });
    if (!album) return "not_found" as const;
    const old = album.photos;
    if (
      !takesPhotos(old) ||
      old.some(({ sourceKey }) => sourceKey && keys.includes(sourceKey))
    ) {
      return "wrong_status" as const;
    }
    await tx.photo.deleteMany({ where: { titleId } });
    // The chosen cover was one of them.
    await tx.title.update({
      where: { id: titleId },
      data: { coverKey: null },
    });
    const added = await tx.photo.createManyAndReturn({
      data: keys.map((sourceKey, index) => ({
        titleId,
        sourceKey,
        position: index + 1,
      })),
      select: { id: true, position: true },
    });
    return { added, files: old.flatMap((photo) => photoFiles(album, photo)) };
  });
  if (typeof result === "string") return { ok: false, error: result };
  result.added
    .sort((a, b) => a.position - b.position)
    .forEach((photo) => enqueue(photo.id));
  await deletePhotoFiles(storage, result.files);
  return { ok: true, data: null };
}

/** Whether `fillAlbum` may still fill an album with these photos. */
export const takesPhotos = (photos: readonly { status: string }[]): boolean =>
  photos.length === 0 ||
  (photos.some(({ status }) => status === "FAILED") &&
    photos.every(({ status }) => status !== "PROCESSING"));

/** Converts a FAILED photo again from the original it kept. */
export async function retryPhoto(
  { id }: { id: string },
  { db, enqueue }: PhotoDeps,
): Promise<ActionResult<{ titleId: string }>> {
  const photo = await db.photo.findUnique({
    where: { id },
    select: { titleId: true },
  });
  if (!photo) return { ok: false, error: "not_found" };
  const started = await db.photo.updateMany({
    where: { id, status: "FAILED", sourceKey: { not: null } },
    data: { status: "PROCESSING", error: null },
  });
  if (started.count === 0) return { ok: false, error: "wrong_status" };
  enqueue(id);
  return { ok: true, data: photo };
}

/**
 * Runs `change` on a photo while its album is locked, so the cover, the order
 * and "at least one photo when published" stay true with several requests.
 */
async function withLockedPhoto<T>(
  id: string,
  db: PrismaClient,
  change: (
    photo: PhotoWithAlbum,
    tx: Prisma.TransactionClient,
  ) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  return db.$transaction(async (tx) => {
    const found = await tx.photo.findUnique({
      where: { id },
      select: { titleId: true },
    });
    if (found) await lockTitle(tx, found.titleId);
    const photo = await tx.photo.findUnique({
      where: { id },
      include: { title: true },
    });
    // Deleted, or moved to an album that is not locked, while this waited.
    if (!photo || photo.titleId !== found?.titleId) {
      return { ok: false, error: "not_found" };
    }
    return change(photo, tx);
  });
}

/**
 * Deletes a photo in any status and its files. If it was the chosen cover, the
 * album goes back to its first photo. A published album keeps at least one.
 */
export async function deletePhoto(
  { id }: { id: string },
  db: PrismaClient,
  storage: StorageService,
): Promise<ActionResult<{ titleId: string }>> {
  const result = await withLockedPhoto(id, db, async (photo, tx) => {
    if (await isLastForReaders(photo, tx)) {
      return { ok: false, error: "last_photo" };
    }
    await tx.photo.delete({ where: { id } });
    await forgetCover(photo, tx);
    return { ok: true, data: photo };
  });
  if (!result.ok) return result;
  await deletePhotoFiles(storage, photoFiles(result.data.title, result.data));
  return { ok: true, data: { titleId: result.data.titleId } };
}

/** Makes a processed photo the album's cover. */
export async function setCoverPhoto(
  { id }: { id: string },
  db: PrismaClient,
): Promise<ActionResult<{ titleId: string }>> {
  return withLockedPhoto(id, db, async ({ titleId, status, thumbKey }, tx) => {
    if (status !== "READY") return { ok: false, error: "wrong_status" };
    await tx.title.update({
      where: { id: titleId },
      data: { coverKey: thumbKey },
    });
    return { ok: true, data: { titleId } };
  });
}

/**
 * Moves a processed photo to the end of another album. Its files stay where
 * they are: they are always found by the keys saved on the photo, in the bucket
 * for the album's kind. So an owner-only album only exchanges photos with
 * another one, and a private image never ends up in a public album.
 */
export async function movePhoto(
  { id, titleId: targetId }: MovePhotoInput,
  db: PrismaClient,
): Promise<ActionResult<{ fromId: string }>> {
  return db.$transaction(async (tx) => {
    const found = await tx.photo.findUnique({
      where: { id },
      select: { titleId: true },
    });
    if (!found) return { ok: false, error: "not_found" };
    const fromId = found.titleId;
    if (fromId === targetId) {
      return {
        ok: false,
        error: "invalid",
        fieldErrors: { titleId: "invalid" },
      };
    }
    // Always in the same order, or two opposite moves would wait for each other.
    for (const albumId of [fromId, targetId].sort()) {
      await lockTitle(tx, albumId);
    }
    const photo = await tx.photo.findUnique({
      where: { id },
      include: { title: true },
    });
    // Deleted or moved while this request waited for the locks.
    if (photo?.titleId !== fromId) return { ok: false, error: "not_found" };
    if (photo.status !== "READY") return { ok: false, error: "wrong_status" };
    const target = await tx.title.findUnique({
      where: { id: targetId, type: "ALBUM" },
      select: { ownerOnly: true, _count: { select: { photos: true } } },
    });
    if (!target) return { ok: false, error: "not_found" };
    if (target.ownerOnly !== photo.title.ownerOnly) {
      return { ok: false, error: "album_kind" };
    }
    if (target._count.photos >= MAX_PHOTOS_PER_ALBUM) {
      return { ok: false, error: "too_many_photos" };
    }
    if (await isLastForReaders(photo, tx)) {
      return { ok: false, error: "last_photo" };
    }
    await tx.photo.update({
      where: { id },
      data: { titleId: targetId, position: await nextPosition(targetId, tx) },
    });
    await forgetCover(photo, tx);
    return { ok: true, data: { fromId } };
  });
}

/**
 * The albums a photo of this album can go to, newest first: the others that
 * keep their images in the same bucket.
 */
export async function listOtherAlbums(
  { id: ownId, ownerOnly }: { id: string; ownerOnly: boolean },
  db: PrismaClient,
): Promise<AlbumChoice[]> {
  const albums = await db.title.findMany({
    where: { type: "ALBUM", ownerOnly, id: { not: ownId } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      name: true,
      status: true,
      _count: { select: { photos: true } },
    },
  });
  return albums.map(({ id, name, status, _count }) => ({
    id,
    name,
    published: status === "PUBLISHED",
    photoCount: _count.photos,
  }));
}

/**
 * Puts the album's photos in the given order. Photos that are not in the list,
 * such as those added by an upload that finished meanwhile, stay behind the
 * others in their old order. Ids that are not in this album are ignored.
 */
export async function reorderPhotos(
  { titleId, ids }: ReorderPhotosInput,
  db: PrismaClient,
): Promise<ActionResult<null>> {
  return db.$transaction(async (tx) => {
    await lockTitle(tx, titleId);
    const photos = await tx.photo.findMany({
      where: { titleId },
      orderBy: readyPhotos.orderBy,
      select: { id: true },
    });
    const existing = new Set(photos.map((photo) => photo.id));
    // A photo deleted in another tab is no reason to refuse the rest.
    const wanted = ids.filter((id) => existing.has(id));
    if (wanted.length === 0) return { ok: false, error: "not_found" };
    const listed = new Set(wanted);
    const order = [
      ...wanted,
      ...photos.flatMap(({ id }) => (listed.has(id) ? [] : [id])),
    ];
    // One statement, however many photos there are.
    await tx.$executeRaw`
      UPDATE "Photo" AS p
      SET "position" = o."position"::int
      FROM unnest(${order}::text[]) WITH ORDINALITY AS o("id", "position")
      WHERE p."id" = o."id" AND p."titleId" = ${titleId}`;
    return { ok: true, data: null };
  });
}

/** An album in any status with its processed photos, for the ADMIN. */
export async function getAlbumPreview(titleId: string, db: PrismaClient) {
  const album = await db.title.findUnique({
    where: { id: titleId, type: "ALBUM" },
    select: { name: true, slug: true, ownerOnly: true, photos: readyPhotos },
  });
  return album && { ...album, photos: album.photos.flatMap(toAlbumPhoto) };
}

/** Albums with photos that failed or are still being processed. */
export async function listAttentionAlbums(db: PrismaClient) {
  const waiting = {
    status: { in: ["FAILED", "PROCESSING"] },
  } satisfies Prisma.PhotoWhereInput;
  const albums = await db.title.findMany({
    where: { photos: { some: waiting } },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      name: true,
      photos: { where: waiting, select: { status: true } },
    },
  });
  return albums.map(({ id, name, photos }) => {
    const failed = photos.filter((photo) => photo.status === "FAILED").length;
    return {
      id,
      name,
      status: failed > 0 ? ("FAILED" as const) : ("PROCESSING" as const),
      count: failed || photos.length,
    };
  });
}
