import sharp, { type Region, type ResizeOptions, type Sharp } from "sharp";
import {
  COVER_MAX_WIDTH,
  MAX_INPUT_PIXELS,
  MAX_PAGE_HEIGHT,
  PAGE_MAX_WIDTH,
  PHOTO_MAX_EDGE,
  PHOTO_THUMB_EDGE,
  WEBP_QUALITY,
} from "@/lib/image-limits";
import type { Crop } from "@/lib/cover-crop";
import { detectImageType, DETECT_BYTES } from "./detect-type";

export type ImageErrorCode =
  "invalid_type" | "decode_failed" | "too_many_pixels";

/** Thrown for any input the server will not convert. */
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

/** Opens an input with the safety limits every conversion shares, upright. */
export function openUpright(input: Buffer): Sharp {
  if (!detectImageType(input.subarray(0, DETECT_BYTES))) {
    throw new ImageError("invalid_type");
  }
  return sharp(input, {
    limitInputPixels: MAX_INPUT_PIXELS,
    failOn: "error",
    sequentialRead: true,
  }).rotate(); // apply EXIF orientation; metadata is dropped on output
}

/** Like `openUpright`, scaled down to `size` (never up). */
const open = (input: Buffer, size: ResizeOptions): Sharp =>
  openUpright(input).resize({ ...size, withoutEnlargement: true });

/** The chosen part in whole pixels, at least one and inside the picture. */
export function toRegion(
  crop: Crop,
  image: { width: number; height: number },
): Region {
  const part = (start: number, size: number, total: number) => {
    const from = Math.min(Math.round(start * total), total - 1);
    return [
      from,
      Math.max(1, Math.min(Math.round(size * total), total - from)),
    ] as const;
  };
  const [left, width] = part(crop.left, crop.width, image.width);
  const [top, height] = part(crop.top, crop.height, image.height);
  return { left, top, width, height };
}

/** Turns anything thrown while converting into a coded error. */
export function toImageError(error: unknown): ImageError {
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
    const pipeline = open(input, { width: PAGE_MAX_WIDTH });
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
    throw toImageError(error);
  }
}

/**
 * Converts a cover to WebP, at most 600 px wide.
 *
 * @param crop - The part to keep, of the upright picture. All of it without one.
 * @throws {ImageError} `invalid_type`, `decode_failed` or `too_many_pixels`.
 */
export async function convertCover(
  input: Buffer,
  crop?: Crop,
): Promise<ConvertedImage> {
  try {
    const image = openUpright(input);
    if (crop) {
      image.extract(toRegion(crop, (await image.metadata()).autoOrient));
    }
    const { data, info } = await image
      .resize({ width: COVER_MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch (error) {
    throw toImageError(error);
  }
}

/** The whole picture inside a square of this many pixels. */
const longEdge = (edge: number): ResizeOptions => ({
  width: edge,
  height: edge,
  fit: "inside",
});

/** Pixels without a file format, as sharp reads and writes them. */
export interface RawImage {
  data: Buffer;
  info: { width: number; height: number; channels: 1 | 2 | 3 | 4 };
}

/** An album photo's files: for the full-screen viewer, and for grids and cards. */
export interface PhotoFiles {
  large: ConvertedImage;
  thumb: ConvertedImage;
}

/** Writes both files of an album photo from its pixels, never enlarged. */
export async function encodePhoto({
  data: pixels,
  info,
}: RawImage): Promise<PhotoFiles> {
  const { width, height, channels } = info;
  const encode = async (edge: number): Promise<ConvertedImage> => {
    const out = await sharp(pixels, { raw: { width, height, channels } })
      .resize({ ...longEdge(edge), withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer({ resolveWithObject: true });
    return {
      data: out.data,
      width: out.info.width,
      height: out.info.height,
    };
  };
  return {
    large: await encode(PHOTO_MAX_EDGE),
    thumb: await encode(PHOTO_THUMB_EDGE),
  };
}

/**
 * Converts an album photo to two WebP files, both uncropped: a large one for
 * the full-screen viewer and a small one for grids and cards. Metadata such as
 * the GPS position is removed. The original is decoded once.
 *
 * @throws {ImageError} `invalid_type`, `decode_failed` or `too_many_pixels`.
 */
export async function convertPhoto(input: Buffer): Promise<PhotoFiles> {
  try {
    return await encodePhoto(
      await open(input, longEdge(PHOTO_MAX_EDGE))
        .raw()
        .toBuffer({ resolveWithObject: true }),
    );
  } catch (error) {
    throw toImageError(error);
  }
}
