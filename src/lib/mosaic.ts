/** Fewer posters than this look better in one plain line. */
export const MOSAIC_MIN_ITEMS = 5;

/**
 * Which posters of a two-line mosaic are large, by index. A large one fills
 * both lines, so the small ones must come in pairs or a hole is left: the first
 * is always large, and with an even count the last one is too.
 *
 * @returns An empty set when there are too few posters for a mosaic.
 */
export function largePosters(count: number): ReadonlySet<number> {
  if (count < MOSAIC_MIN_ITEMS) return new Set();
  return new Set(count % 2 === 0 ? [0, count - 1] : [0]);
}
