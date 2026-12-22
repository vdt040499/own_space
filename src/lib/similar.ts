export type SimilarCandidate = {
  id: string;
  /** Tag slugs. */
  tags: string[];
  /** Category slug. */
  category: string | null;
  publishedAt: Date | null;
};

/**
 * Videos like the current one: most shared tags first, then the same category,
 * then the newest. A video sharing neither a tag nor the category is left out.
 */
export function rankSimilar<T extends SimilarCandidate>(
  current: { tags: string[]; category: string | null },
  candidates: T[],
  limit: number,
): T[] {
  const tags = new Set(current.tags);
  return candidates
    .map((video) => ({
      video,
      shared: video.tags.filter((tag) => tags.has(tag)).length,
      sameCategory:
        current.category !== null && video.category === current.category,
    }))
    .filter((c) => c.shared > 0 || c.sameCategory)
    .sort(
      (a, b) =>
        b.shared - a.shared ||
        Number(b.sameCategory) - Number(a.sameCategory) ||
        (b.video.publishedAt?.getTime() ?? 0) -
          (a.video.publishedAt?.getTime() ?? 0) ||
        b.video.id.localeCompare(a.video.id),
    )
    .slice(0, limit)
    .map((c) => c.video);
}
