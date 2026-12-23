import { log } from "@/server/log";
import type { Bucket, StorageService } from "./types";

/**
 * Deletes a stored file and ignores a failure: a leftover file costs a little
 * space, but a failed cleanup must never undo work that already succeeded.
 */
export async function deleteQuietly(
  storage: StorageService,
  bucket: Bucket,
  key: string | null | undefined,
): Promise<void> {
  if (!key) return;
  try {
    await storage.delete(bucket, key);
  } catch (error) {
    log.error("storage.delete_failed", { bucket, key, error });
  }
}
