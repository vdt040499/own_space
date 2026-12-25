import { describe, expect, it } from "vitest";
import { FRESH_DAYS, freshness } from "./freshness";

const NOW = Date.UTC(2026, 11, 25);
const daysAgo = (days: number) => new Date(NOW - days * 24 * 60 * 60 * 1000);

describe("freshness", () => {
  it.each([
    ["a new title", daysAgo(1), null, "TITLE"],
    ["a new title with a new chapter", daysAgo(2), daysAgo(1), "TITLE"],
    ["an old title with a new chapter", daysAgo(90), daysAgo(1), "CHAPTER"],
    ["an old title with an old chapter", daysAgo(90), daysAgo(30), null],
    ["an old video", daysAgo(90), null, null],
    ["no dates at all", null, null, null],
  ] as const)("%s", (_, publishedAt, latestChapterAt, expected) => {
    expect(freshness({ publishedAt, latestChapterAt }, NOW)).toBe(expected);
  });

  it("ends exactly after the fresh period", () => {
    const at = (ms: number) =>
      freshness(
        {
          publishedAt: new Date(daysAgo(FRESH_DAYS).getTime() + ms),
          latestChapterAt: null,
        },
        NOW,
      );
    expect(at(1)).toBe("TITLE");
    expect(at(0)).toBeNull();
  });
});
