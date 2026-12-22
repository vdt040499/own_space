import sharp, { type Sharp } from "sharp";
import {
  COVER_MAX_WIDTH,
  MAX_INPUT_PIXELS,
  MAX_PAGE_HEIGHT,
  PAGE_MAX_WIDTH,
  WEBP_QUALITY,
} from "@/lib/image-limits";
import { detectImageType, DETECT_BYTES } from "./detect-type";

export type ImageErrorCode =
  "invalid_type" | "decode_failed" | "too_many_pixels";

/** Thrown for any input the server will not turn into a page or cover. */
export class ImageError extends Error {
  readonly code: ImageErrorCode;

  constructor(code: ImageErrorCode, options?: { cause?: unknown }) {
    super(code, options);
    this.name = "ImageError";
    this.code = code;
  }
}

export interface ConvertedImage {
  data: Buffer;
  width: number;
  height: number;
}

/** sharp reports its pixel guard with this wording. */
const PIXEL_LIMIT_MESSAGE = /pixel limit/i;

/** Opens an input with the safety limits every conversion shares. */
function open(input: Buffer): Sharp {
  if (!detectImageType(input.subarray(0, DETECT_BYTES))) {
    throw new ImageError("invalid_type");
  }
  return sharp(input, {
    limitInputPixels: MAX_INPUT_PIXELS,
    failOn: "error",
    sequentialRead: true,
  })
    .rotate() // apply EXIF orientation; metadata is dropped on output
    .resize({ width: PAGE_MAX_WIDTH, withoutEnlargement: true });
}

function wrap(error: unknown): ImageError {
  if (error instanceof ImageError) return error;
  const message = error instanceof Error ? error.message : "";
  return new ImageError(
    PIXEL_LIMIT_MESSAGE.test(message) ? "too_many_pixels" : "decode_failed",
    { cause: error },
  );
}

/** Splits `total` into the fewest equal parts of at most `max`. */
function sliceHeights(total: number, max: number): number[] {
  const count = Math.ceil(total / max);
  const base = Math.floor(total / count);
  const extra = total % count;
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
}

/**
 * Converts one uploaded page to WebP: at most 1600 px wide (never enlarged),
 * rotated by EXIF, metadata removed. A result taller than 4096 px is cut
 * into equal slices, so a long vertical strip becomes several pages.
 *
 * @param input - The original file.
 * @returns The slices in reading order.
 * @throws {ImageError} `invalid_type`, `decode_failed` or `too_many_pixels`.
 */
export async function convertPage(
  input: Buffer,
): Promise<{ slices: ConvertedImage[] }> {
  try {
    const pipeline = open(input);
    const { data: raw, info } = await pipeline
      .raw()
      .toBuffer({ resolveWithObject: true });

    const slices: ConvertedImage[] = [];
    let top = 0;
    for (const height of sliceHeights(info.height, MAX_PAGE_HEIGHT)) {
      const data = await sharp(raw, {
        raw: {
          width: info.width,
          height: info.height,
          channels: info.channels,
        },
      })
        .extract({ left: 0, top, width: info.width, height })
        .webp({ quality: WEBP_QUALITY })
        .toBuffer();
      slices.push({ data, width: info.width, height });
      top += height;
    }
    return { slices };
  } catch (error) {
    throw wrap(error);
  }
}

/**
 * Converts a cover to WebP, at most 600 px wide.
 *
 * @throws {ImageError} `invalid_type`, `decode_failed` or `too_many_pixels`.
 */
export async function convertCover(input: Buffer): Promise<ConvertedImage> {
  try {
    const { data, info } = await open(input)
      .resize({ width: COVER_MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch (error) {
    throw wrap(error);
  }
}
