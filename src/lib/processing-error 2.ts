/** Why a chapter ended up FAILED. The admin screen maps each code to Vietnamese text. */
export const PROCESSING_ERROR_CODES = [
  "missing_upload",
  "too_large",
  "invalid_type",
  "decode_failed",
  "too_many_pixels",
  "storage",
  "interrupted",
  "unknown",
] as const;

export type ProcessingErrorCode = (typeof PROCESSING_ERROR_CODES)[number];

export type ProcessingError = {
  code: ProcessingErrorCode;
  /** 1-based number of the uploaded file that caused it, when known. */
  page?: number;
};

/** The text stored in `Chapter.error`. */
export function encodeProcessingError(error: ProcessingError): string {
  return JSON.stringify(error);
}

const isCode = (value: unknown): value is ProcessingErrorCode =>
  typeof value === "string" &&
  (PROCESSING_ERROR_CODES as readonly string[]).includes(value);

/**
 * Reads `Chapter.error`. Never throws: anything unreadable becomes the
 * `unknown` code, so the admin screen always has something to show.
 *
 * @returns `null` when there is no error.
 */
export function parseProcessingError(
  raw: string | null | undefined,
): ProcessingError | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return { code: "unknown" };
    }
    const { code, page } = value as { code?: unknown; page?: unknown };
    if (!isCode(code)) return { code: "unknown" };
    return Number.isInteger(page) && (page as number) >= 1
      ? { code, page: page as number }
      : { code };
  } catch {
    return { code: "unknown" };
  }
}
