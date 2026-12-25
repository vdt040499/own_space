import type { TitleSummary } from "./catalog-schemas";

/** How many titles the home banner rotates through. */
export const FEATURED_MAX = 5;
/** A home row keeps its featured titles when fewer than this would be left. */
export const ROW_MIN_WITHOUT_FEATURED = 6;

/** A comic without a published chapter has nothing to read yet. */
export function hasContent(
  title: Pick<TitleSummary, "type" | "latestNumber">,
): boolean {
  return title.type !== "COMIC" || title.latestNumber !== null;
}

/**
 * Picks the banner titles from two newest-first lists, taking turns so comics
 * and videos both appear: comic, video, comic, video, and so on. When one list
 * runs out the other fills the rest.
 */
export function pickFeatured<T>(
  comics: readonly T[],
  videos: readonly T[],
  max: number = FEATURED_MAX,
): T[] {
  const picked: T[] = [];
  const longest = Math.max(comics.length, videos.length);
  for (let i = 0; i < longest; i++) {
    picked.push(...comics.slice(i, i + 1), ...videos.slice(i, i + 1));
  }
  return picked.slice(0, max);
}

/**
 * Leaves out titles the banner already shows, so the first row does not repeat
 * it. A small library keeps them all: a nearly empty row looks worse.
 */
export function withoutFeatured<T extends { slug: string }>(
  items: readonly T[],
  featured: readonly { slug: string }[],
  min: number = ROW_MIN_WITHOUT_FEATURED,
): T[] {
  const shown = new Set(featured.map((f) => f.slug));
  const rest = items.filter((item) => !shown.has(item.slug));
  return rest.length >= min ? rest : [...items];
}
