/** Why an episode ended up FAILED. The admin screen maps each code to Vietnamese text. */
export const VIDEO_ERROR_CODES = [
  "encode_failed",
  "upload_failed",
  "missing",
  "timeout",
] as const;

export type VideoErrorCode = (typeof VIDEO_ERROR_CODES)[number];

/** Reads `Episode.error`. Never throws: anything unknown becomes `encode_failed`. */
export function parseVideoError(raw: string | null): VideoErrorCode | null {
  if (!raw) return null;
  return (VIDEO_ERROR_CODES as readonly string[]).includes(raw)
    ? (raw as VideoErrorCode)
    : "encode_failed";
}
