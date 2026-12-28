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
const PHOTO_UPLOAD_PREFIX = "uploads/albums/";

const newKeyUnder = (prefix: string, id: string, ext: UploadExtension) =>
  `${prefix}${id}/${randomUUID()}.${ext}`;

const isKeyUnder = (prefix: string, id: string, key: string) => {
  const folder = `${prefix}${id}/`;
  return key.startsWith(folder) && UPLOAD_FILE.test(key.slice(folder.length));
};

/** Private key for one chapter page original. Only the server creates these. */
export function newUploadKey(chapterId: string, ext: UploadExtension): string {
  return newKeyUnder(UPLOAD_PREFIX, chapterId, ext);
}

/** True only for a key `newUploadKey(chapterId, …)` could have produced. */
export function isUploadKeyFor(chapterId: string, key: string): boolean {
  return isKeyUnder(UPLOAD_PREFIX, chapterId, key);
}

/** Private key for a title's cover original. */
export function newCoverUploadKey(
  titleId: string,
  ext: UploadExtension,
): string {
  return newKeyUnder(COVER_UPLOAD_PREFIX, titleId, ext);
}

export function isCoverUploadKeyFor(titleId: string, key: string): boolean {
  return isKeyUnder(COVER_UPLOAD_PREFIX, titleId, key);
}

/** Private key for one album photo original. */
export function newPhotoUploadKey(
  titleId: string,
  ext: UploadExtension,
): string {
  return newKeyUnder(PHOTO_UPLOAD_PREFIX, titleId, ext);
}

export function isPhotoUploadKeyFor(titleId: string, key: string): boolean {
  return isKeyUnder(PHOTO_UPLOAD_PREFIX, titleId, key);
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

/** Public keys of an album photo. `runId` is new for every processing run. */
export function photoKeys(
  titleId: string,
  photoId: string,
  runId: string,
): { imageKey: string; thumbKey: string } {
  const folder = `albums/${titleId}/${photoId}/${runId}`;
  return {
    imageKey: `${folder}/large.webp`,
    thumbKey: `${folder}/thumb.webp`,
  };
}

/** Private key of an edited photo's large file from before the first edit. */
export function uneditedPhotoKey(
  titleId: string,
  photoId: string,
  runId: string,
): string {
  return `albums/${titleId}/${photoId}/${runId}/unedited.webp`;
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

/** True for a converted cover, page or photo, never for an uploaded original. */
export function isImageKey(key: string): boolean {
  return isSafeKey(key) && /^(covers|comics|albums)\/.+\.webp$/.test(key);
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
