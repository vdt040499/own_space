import { chroma, toHex, toLab, toRgb, type Lab, type Rgb } from "@/lib/oklab";
import { COVER_COLOR_COUNT } from "@/lib/cover-light";
import { openUpright, toImageError } from "./convert";

/** Enough to see the colours. Each third of the longer side is 12 pixels. */
const LONG_EDGE = 36;
const SHORT_EDGE = 24;
/** The page behind a cover that is partly transparent (--background). */
const BEHIND = "#0b0b0f";
/** A grey pixel counts this much; a strong colour up to about ten times more. */
const GREY_WEIGHT = 0.02;

/** The average colour, in which strong colours count more than grey ones. */
function average(pixels: readonly Lab[]): string {
  let total = 0;
  const sum = [0, 0, 0] as [number, number, number];
  for (const pixel of pixels) {
    const weight = GREY_WEIGHT + chroma(pixel) ** 1.5;
    total += weight;
    pixel.forEach((value, i) => (sum[i]! += value * weight));
  }
  const mean = [sum[0] / total, sum[1] / total, sum[2] / total] as const;
  // Between real colours the average is nearly always real too; if not, grey.
  return toHex(toRgb(mean) ?? toRgb([mean[0], 0, 0])!);
}

/**
 * Three colours of a cover, one from each third of its longer side: top, middle
 * and bottom of a poster, or left, middle and right of a wide picture.
 *
 * @throws {ImageError} `invalid_type`, `decode_failed` or `too_many_pixels`.
 */
export async function readCoverColors(input: Buffer): Promise<string[]> {
  try {
    const image = openUpright(input);
    const { width, height } = (await image.metadata()).autoOrient;
    const wide = width > height;
    const size = wide
      ? { width: LONG_EDGE, height: SHORT_EDGE }
      : { width: SHORT_EDGE, height: LONG_EDGE };
    const { data, info } = await image
      .flatten({ background: BEHIND })
      .resize({ ...size, fit: "fill" })
      .toColourspace("srgb")
      .raw()
      .toBuffer({ resolveWithObject: true });

    const parts = Array.from({ length: COVER_COLOR_COUNT }, (): Lab[] => []);
    for (let i = 0; i < info.width * info.height; i++) {
      const at = i * info.channels;
      const rgb: Rgb = [data[at]!, data[at + 1]!, data[at + 2]!];
      const along = wide ? i % info.width : Math.floor(i / info.width);
      const part = Math.floor((along * COVER_COLOR_COUNT) / LONG_EDGE);
      parts[part]!.push(toLab(rgb));
    }
    return parts.map(average);
  } catch (error) {
    throw toImageError(error);
  }
}
