/** A photo's file name; `number` counts the album's processed photos from 1. */
export const photoFileName = (slug: string, number: number): string =>
  `${slug}-${String(number).padStart(3, "0")}.webp`;
