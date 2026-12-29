import type { TitleSummary } from "./catalog-schemas";
import type { CoverLight } from "./cover-light";
import { formatDuration } from "./format-duration";
import type { Freshness } from "./freshness";
import type { TitleTypeValue } from "./title-type";

/** The fields a card needs. */
export type CardTitle = {
  slug: string;
  name: string;
  type: TitleTypeValue;
  coverKey: string | null;
  /** Photos beside an album's cover. */
  previewKeys: string[];
  /** Colours for the light behind it; null while they are not known. */
  light: CoverLight | null;
  genres: string[];
  /** Latest published chapter of a comic. */
  latestNumber: number | null;
  /** Length of a video. */
  durationSec: number | null;
  /** Photos in an album. */
  photoCount: number | null;
  fresh: Freshness;
};

/**
 * The card shape for a list. Only comics: 2:3 posters. As soon as there is a
 * video or an album, every card is a 16:9 frame, so one list never mixes two
 * shapes.
 */
export function listShape(
  items: readonly Pick<CardTitle, "type">[],
): "poster" | "frame" {
  return items.every((item) => item.type === "COMIC") ? "poster" : "frame";
}

/** Maps a catalog result to what a card shows. */
export function toCardTitle(t: TitleSummary): CardTitle {
  return {
    slug: t.slug,
    name: t.name,
    type: t.type,
    coverKey: t.coverKey,
    previewKeys: t.previewKeys,
    light: t.light,
    genres: t.genres,
    latestNumber: t.latestNumber,
    durationSec: t.durationSec,
    photoCount: t.photoCount,
    fresh: t.fresh,
  };
}

/** The short line under a title: the latest chapter, or a video's length. */
export function cardMeta(
  title: Pick<CardTitle, "latestNumber" | "durationSec">,
  chapterLabel: string,
): string | null {
  if (title.latestNumber !== null) {
    return `${chapterLabel} ${title.latestNumber}`;
  }
  return title.durationSec ? formatDuration(title.durationSec) : null;
}
