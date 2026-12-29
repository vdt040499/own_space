import { pickPalette } from "./cover-palette";
import { chroma, fromHex, luminance, toHex, toLab, toRgb } from "./oklab";

/** Three colours for the gradient of `.cover-light`: left, right, ground. */
export type CoverLight = readonly [string, string, string];

/** How many colours are read from a cover (also a database CHECK). */
export const COVER_COLOR_COUNT = 3;

/** A night scene still glows, and a white page does not dazzle. */
const MIN_LIGHTNESS = 0.3;
const MAX_LIGHTNESS = 0.5;
const DIM = 0.8;
/**
 * Text of 80% strength on this has 4.6 : 1. Mixing two colours never gives a
 * brighter one, so the limit also holds between the colours of the gradient.
 */
export const MAX_LUMINANCE = 0.1;
/** Below this a colour counts as grey and is not made stronger. */
const GREY_CHROMA = 0.02;
const MAX_CHROMA = 0.15;
const STRONGER = 1.25;
const CHROMA_STEP = 0.004;
const LIGHTNESS_STEP = 0.005;

/** A colour of a cover as light behind text. */
export function toLight(hex: string): string {
  const lab = toLab(fromHex(hex));
  const strength = chroma(lab);
  const hue = Math.atan2(lab[2], lab[1]);
  let lightness = Math.min(
    MAX_LIGHTNESS,
    Math.max(MIN_LIGHTNESS, lab[0] * DIM),
  );
  let strong =
    strength < GREY_CHROMA
      ? strength
      : Math.min(MAX_CHROMA, strength * STRONGER);
  // Ends: grey is always a real colour, and it gets darker with every step.
  for (;;) {
    const rgb = toRgb([
      lightness,
      strong * Math.cos(hue),
      strong * Math.sin(hue),
    ]);
    if (!rgb) strong = Math.max(0, strong - CHROMA_STEP);
    else if (luminance(rgb) > MAX_LUMINANCE) lightness -= LIGHTNESS_STEP;
    else return toHex(rgb);
  }
}

/**
 * The light of the cover a title shows.
 *
 * @param title.coverKey - The picture shown now; for an album, one of its photos.
 * @param title.coverColorsKey - The picture the colours were read from. They
 *   count only while both are the same.
 * @returns `null` while the colours of the cover are not known yet.
 */
export function coverLight(title: {
  slug: string;
  coverKey: string | null;
  coverColors: readonly string[];
  coverColorsKey: string | null;
}): CoverLight | null {
  if (!title.coverKey) {
    // The generated cover (`PlaceholderCover`) is drawn from these two.
    const { from, to } = pickPalette(title.slug);
    return [toLight(from), toLight(from), toLight(to)];
  }
  const [left, right, ground] = title.coverColors;
  if (title.coverColorsKey !== title.coverKey) return null;
  if (!left || !right || !ground) return null;
  return [toLight(left), toLight(right), toLight(ground)];
}
