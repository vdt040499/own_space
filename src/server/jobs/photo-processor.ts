import "server-only";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { encodeProcessingError } from "@/lib/processing-error";
import { lockTitle } from "@/server/admin/lock-title";
import { convertPhoto } from "@/server/images/convert";
import { deleteQuietly } from "@/server/storage/delete-quietly";
import { imageBucket } from "@/server/storage/image-bucket";
import { photoKeys } from "@/server/storage/keys";
import type { StorageService } from "@/server/storage/types";
import {
  CONVERTED_CONTENT_TYPE,
  ProcessingFailure,
  readOriginal,
  toFailure,
} from "./uploaded-original";

export interface PhotoProcessorDeps {
  db: PrismaClient;
  storage: StorageService;
}

/**
 * Turns one uploaded original into an album photo: a large and a small WebP.
 *
 * The photo must be PROCESSING; anything else is ignored. It becomes READY and
 * the original is deleted, or FAILED with a coded error and the original kept
 * for a retry. A photo deleted in the meantime leaves no files behind. Photos
 * are separate jobs, so one bad file never holds up the rest of the album.
 */
export async function processPhoto(
  photoId: string,
  { db, storage }: PhotoProcessorDeps,
): Promise<void> {
  const photo = await db.photo.findUnique({
    where: { id: photoId },
    select: {
      status: true,
      titleId: true,
      sourceKey: true,
      title: { select: { ownerOnly: true } },
    },
  });
  if (!photo || photo.status !== "PROCESSING") return;

  const { ownerOnly } = photo.title;
  const bucket = imageBucket(photo.title);
  const keys = photoKeys(photo.titleId, photoId, randomUUID());
  const put = (key: string, data: Buffer) =>
    storage.put(bucket, key, data, CONVERTED_CONTENT_TYPE);
  try {
    if (!photo.sourceKey) throw new ProcessingFailure("missing_upload");
    const { large, thumb } = await convertPhoto(
      await readOriginal(storage, photo.sourceKey),
    );
    await put(keys.imageKey, large.data);
    await put(keys.thumbKey, thumb.data);
    const saved = await db.$transaction(async (tx) => {
      // If the mark came off meanwhile, the files are in the wrong bucket.
      await lockTitle(tx, photo.titleId);
      return tx.photo.updateMany({
        where: { id: photoId, status: "PROCESSING", title: { ownerOnly } },
        data: {
          ...keys,
          width: large.width,
          height: large.height,
          status: "READY",
          error: null,
          sourceKey: null,
        },
      });
    });
    if (saved.count === 0) throw new ProcessingFailure("unknown");
    await deleteQuietly(storage, "private", photo.sourceKey);
  } catch (error) {
    await db.photo.updateMany({
      where: { id: photoId, status: "PROCESSING" },
      data: {
        status: "FAILED",
        error: encodeProcessingError(toFailure(error).detail),
      },
    });
    await deleteQuietly(storage, bucket, keys.imageKey);
    await deleteQuietly(storage, bucket, keys.thumbKey);
  }
}
