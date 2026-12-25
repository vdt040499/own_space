/** The part of an album's address that says which photo is open. */
const PHOTO_HASH = /^#photo-([1-9]\d*)$/;

/** "#photo-5" for the fifth photo; `index` counts from 0. */
export function photoHash(index: number): string {
  return `#photo-${index + 1}`;
}

/**
 * The index of the open photo.
 *
 * @returns `null` when the hash names no photo of an album with `count` photos.
 */
export function photoIndexFromHash(hash: string, count: number): number | null {
  const number = Number(PHOTO_HASH.exec(hash)?.[1] ?? 0);
  return number >= 1 && number <= count ? number - 1 : null;
}
