export type Bucket = "private" | "public";

export type StorageErrorCode = "too_large" | "not_found" | "request_failed";

/** Thrown by every storage driver, so callers handle one error type. */
export class StorageError extends Error {
  readonly code: StorageErrorCode;

  constructor(code: StorageErrorCode, message?: string) {
    super(message ?? code);
    this.name = "StorageError";
    this.code = code;
  }
}

export interface SignedUpload {
  url: string;
  /** Headers the browser must send with the PUT. */
  headers: Record<string, string>;
  expiresAt: Date;
}

/** Everything the app needs from file storage. Providers sit behind this. */
export interface StorageService {
  /** Signed URL for one browser PUT into the private bucket. */
  createUploadUrl(key: string, contentType: string): Promise<SignedUpload>;
  /** Size of an object, or `null` when it does not exist. */
  head(bucket: Bucket, key: string): Promise<{ size: number } | null>;
  /** Reads an object. Throws `too_large` past `maxBytes`, `not_found` if missing. */
  get(bucket: Bucket, key: string, maxBytes: number): Promise<Buffer>;
  /** Writes an object. Public objects get an immutable Cache-Control. */
  put(
    bucket: Bucket,
    key: string,
    body: Buffer,
    contentType: string,
  ): Promise<void>;
  /** Deletes an object. A missing object is not an error. */
  delete(bucket: Bucket, key: string): Promise<void>;
}

/** Cache-Control for public objects: their keys never change content. */
export const PUBLIC_CACHE_CONTROL = "public, max-age=31536000, immutable";
