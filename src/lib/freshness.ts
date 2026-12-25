/** What is new about a title: the title itself, its latest chapter, or nothing. */
export type Freshness = "TITLE" | "CHAPTER" | null;

export const FRESH_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Decides which "new" label a card shows. A new title wins over a new chapter,
 * because every chapter of a new title is new too.
 *
 * @param dates.publishedAt - When the title was first published.
 * @param dates.latestChapterAt - When its latest chapter was published; null
 *   for a video or a comic with no chapters.
 * @param now - Milliseconds since epoch; the current time by default.
 */
export function freshness(
  dates: { publishedAt: Date | null; latestChapterAt: Date | null },
  now: number = Date.now(),
): Freshness {
  const isFresh = (date: Date | null) =>
    date !== null && now - date.getTime() < FRESH_DAYS * MS_PER_DAY;
  if (isFresh(dates.publishedAt)) return "TITLE";
  return isFresh(dates.latestChapterAt) ? "CHAPTER" : null;
}
