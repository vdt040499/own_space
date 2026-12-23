import type { TitleSummary } from "./catalog-schemas";
import { formatDuration } from "./format-duration";

/** The fields a card needs. */
export type CardTitle = {
  slug: string;
  name: string;
  type: "COMIC" | "VIDEO";
  coverKey: string | null;
  genres: string[];
  /** Latest published chapter of a comic. */
  latestNumber: number | null;
  /** Length of a video. */
  durationSec: number | null;
};

/** One horizontal row on the home page. */
export type HomeRow = {
  id: string;
  heading: string;
  items: CardTitle[];
  /** true: drop the row when empty; false: show the empty-state message. */
  hideWhenEmpty: boolean;
  /** Card shape for the row. */
  variant?: "cover" | "video";
};

/** Rows to render, in order: empty rows are dropped only if they ask to be. */
export function visibleRows(rows: HomeRow[]): HomeRow[] {
  return rows.filter((row) => row.items.length > 0 || !row.hideWhenEmpty);
}

/** Maps a catalog result to what a card shows. */
export function toCardTitle(t: TitleSummary): CardTitle {
  return {
    slug: t.slug,
    name: t.name,
    type: t.type,
    coverKey: t.coverKey,
    genres: t.genres,
    latestNumber: t.latestNumber,
    durationSec: t.durationSec,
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
