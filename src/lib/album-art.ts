import { coverLight, type CoverLight } from "./cover-light";
import type { TitleTypeValue } from "./title-type";

/** Photos an album's card shows beside its cover. */
const PREVIEW_COUNT = 2;
/** Photos to load for a card: enough even when the cover is one of them. */
export const ALBUM_ART_PHOTOS = PREVIEW_COUNT + 1;

/**
 * The pictures on an album's card.
 *
 * @param coverKey - The photo the admin chose, or null for the first one.
 * @param thumbKeys - The album's first processed photos, in order.
 */
export function albumArt(
  coverKey: string | null,
  thumbKeys: readonly (string | null)[],
): { coverKey: string | null; previewKeys: string[] } {
  const keys = thumbKeys.filter((key) => key !== null);
  const cover = coverKey ?? keys[0] ?? null;
  return {
    coverKey: cover,
    previewKeys: keys.filter((key) => key !== cover).slice(0, PREVIEW_COUNT),
  };
}

/** What decides which picture a title shows. */
export type CoverSource = {
  type: TitleTypeValue;
  coverKey: string | null;
  photos: readonly { thumbKey: string | null }[];
};

/** The pictures of any title; only an album has more than its cover. */
export function titlePictures(title: CoverSource): ReturnType<typeof albumArt> {
  return title.type === "ALBUM"
    ? albumArt(
        title.coverKey,
        title.photos.map((photo) => photo.thumbKey),
      )
    : { coverKey: title.coverKey, previewKeys: [] };
}

/** What any title's card shows: its pictures and the light of its cover. */
export function cardArt(
  title: CoverSource & {
    slug: string;
    coverColors: readonly string[];
    coverColorsKey: string | null;
  },
): ReturnType<typeof albumArt> & { light: CoverLight | null } {
  const pictures = titlePictures(title);
  return {
    ...pictures,
    light: coverLight({ ...title, coverKey: pictures.coverKey }),
  };
}
