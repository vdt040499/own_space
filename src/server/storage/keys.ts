import { randomUUID } from "node:crypto";

/** Accepted upload content types and the extension each gets in a key. */
export const UPLOAD_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

export type UploadExtension =
  (typeof UPLOAD_EXTENSIONS)[keyof typeof UPLOAD_EXTENSIONS];

const UPLOAD_FILE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

const UPLOAD_PREFIX = "uploads/";
const COVER_UPLOAD_PREFIX = "uploads/covers/";

/** Private key for one chapter page original. Only the server creates these. */
export function newUploadKey(chapterId: string, ext: UploadExtension): string {
  return `${UPLOAD_PREFIX}${chapterId}/${randomUUID()}.${ext}`;
}

/** True only for a key `newUploadKey(chapterId, …)` could have produced. */
export function isUploadKeyFor(chapterId: string, key: string): boolean {
  const prefix = `${UPLOAD_PREFIX}${chapterId}/`;
  return key.startsWith(prefix) && UPLOAD_FILE.test(key.slice(prefix.length));
}

/** Private key for a title's cover original. */
export function newCoverUploadKey(
  titleId: string,
  ext: UploadExtension,
): string {
  return `${COVER_UPLOAD_PREFIX}${titleId}/${randomUUID()}.${ext}`;
}

export function isCoverUploadKeyFor(titleId: string, key: string): boolean {
  const prefix = `${COVER_UPLOAD_PREFIX}${titleId}/`;
  return key.startsWith(prefix) && UPLOAD_FILE.test(key.slice(prefix.length));
}

/** Public key of one converted page. `runId` is new for every processing run. */
export function pageKey(
  titleId: string,
  chapterId: string,
  runId: string,
  position: number,
): string {
  return `comics/${titleId}/${chapterId}/${runId}/${position}.webp`;
}

export function coverKey(titleId: string, runId: string): string {
  return `covers/${titleId}/${runId}.webp`;
}

const AUTO_COVER_PREFIX = "auto-";

/** Public key of a cover made from the video, not picked by the admin. */
export function autoCoverKey(titleId: string, runId: string): string {
  return coverKey(titleId, `${AUTO_COVER_PREFIX}${runId}`);
}

export function isAutoCoverKey(key: string): boolean {
  return key.split("/").at(-1)!.startsWith(AUTO_COVER_PREFIX);
}

/** True for a converted cover or page, never for an uploaded original. */
export function isImageKey(key: string): boolean {
  return isSafeKey(key) && /^(covers|comics)\/.+\.webp$/.test(key);
}

/**
 * Rejects keys that could escape a storage root or confuse a signature:
 * empty, absolute, `..` segments, backslashes, drive letters and control
 * characters. Real keys never contain any of these.
 */
export function isSafeKey(key: string): boolean {
  if (key.length === 0 || key.length > 1024) return false;
  if (key.startsWith("/")) return false;
  if (/[\\:\u0000-\u001f]/.test(key)) return false;
  return key
    .split("/")
    .every((part) => part !== "" && part !== "." && part !== "..");
}
