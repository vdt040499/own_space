import { describe, expect, it } from "vitest";
import { rankSimilar, type SimilarCandidate } from "./similar";

const video = (
  id: string,
  tags: string[],
  category: string | null,
  day = 1,
): SimilarCandidate => ({
  id,
  tags,
  category,
  publishedAt: new Date(Date.UTC(2026, 0, day)),
});

const current = { tags: ["ink", "cat"], category: "vlog" };
const ids = (candidates: SimilarCandidate[], limit = 12) =>
  rankSimilar(current, candidates, limit).map((c) => c.id);

describe("rankSimilar", () => {
  it("puts more shared tags first, then the same category, then newer", () => {
    expect(
      ids([
        video("one-tag-old", ["ink"], "other", 1),
        video("one-tag-new", ["cat"], "other", 9),
        video("one-tag-same-category", ["ink"], "vlog", 1),
        video("two-tags", ["ink", "cat"], "other", 1),
      ]),
    ).toEqual([
      "two-tags",
      "one-tag-same-category",
      "one-tag-new",
      "one-tag-old",
    ]);
  });

  it("tops up with the same category, after every shared tag", () => {
    expect(
      ids([
        video("category-only", [], "vlog", 9),
        video("shares-a-tag", ["cat"], "other", 1),
      ]),
    ).toEqual(["shares-a-tag", "category-only"]);
  });

  it("leaves out videos sharing nothing", () => {
    expect(ids([video("unrelated", ["sea"], "other")])).toEqual([]);
  });

  it("does not treat two missing categories as the same one", () => {
    expect(
      rankSimilar({ tags: [], category: null }, [video("x", [], null)], 12),
    ).toEqual([]);
  });

  it("stops at the limit", () => {
    expect(
      ids([video("a", ["ink"], null), video("b", ["ink"], null)], 1),
    ).toHaveLength(1);
  });
});
