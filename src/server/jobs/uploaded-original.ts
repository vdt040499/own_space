import "server-only";
import { MAX_UPLOAD_BYTES } from "@/lib/image-limits";
import type {
  ProcessingError,
  ProcessingErrorCode,
} from "@/lib/processing-error";
import { ImageError } from "@/server/images/convert";
import { log } from "@/server/log";
import { StorageError, type StorageService } from "@/server/storage/types";

/** Content type of every converted file. */
export const CONVERTED_CONTENT_TYPE = "image/webp";

/** A known reason an upload cannot be processed, with the file it came from. */
export class ProcessingFailure extends Error {
  readonly detail: ProcessingError;

  constructor(code: ProcessingErrorCode, page?: number) {
    super(code);
    this.name = "ProcessingFailure";
    this.detail = page ? { code, page } : { code };
  }
}

/**
 * Maps anything thrown while handling one uploaded file to a coded failure.
 *
 * @param page - The file's 1-based number, when there are several.
 */
export function toFailure(error: unknown, page?: number): ProcessingFailure {
  if (error instanceof ProcessingFailure) return error;
  if (error instanceof ImageError)
    return new ProcessingFailure(error.code, page);
  if (error instanceof StorageError) {
    const code =
      error.code === "not_found"
        ? "missing_upload"
        : error.code === "too_large"
          ? "too_large"
          : "storage";
    return new ProcessingFailure(code, page);
  }
  log.error("upload.process_failed", { page, error });
  return new ProcessingFailure("unknown", page);
}

/**
 * Reads an uploaded original, checking its real size first.
 *
 * @throws {StorageError} `not_found`, `too_large`, or when storage cannot be
 *   reached.
 */
export async function readOriginal(
  storage: StorageService,
  key: string,
): Promise<Buffer> {
  const head = await storage.head("private", key);
  if (!head) throw new StorageError("not_found");
  if (head.size > MAX_UPLOAD_BYTES) throw new StorageError("too_large");
  return storage.get("private", key, MAX_UPLOAD_BYTES);
}
