import { describe, expect, it } from "vitest";
import {
  chapterRefInput,
  listTitlesInput,
  PAGE_SIZE,
  SEARCH_MAX_LENGTH,
  searchInput,
  slug,
} from "./catalog-schemas";

describe("chapterRefInput", () => {
  it.each(["10", "10.5", "10.50", "010.5", "1"])(
    "accepts number %j",
    (number) => {
      expect(
        chapterRefInput.safeParse({ titleSlug: "a", number }).success,
      ).toBe(true);
    },
  );

  it.each(["-1", "1e2", "abc", "10.555", "", " 10", "10.", ".5"])(
    "rejects number %j",
    (number) => {
      expect(
        chapterRefInput.safeParse({ titleSlug: "a", number }).success,
      ).toBe(false);
    },
  );

  it("rejects a bad slug", () => {
    expect(
      chapterRefInput.safeParse({ titleSlug: "Bad Slug", number: "1" }).success,
    ).toBe(false);
  });
});

describe("searchInput", () => {
  it("accepts the longest allowed query", () => {
    expect(
      searchInput.safeParse({ q: "x".repeat(SEARCH_MAX_LENGTH) }).success,
    ).toBe(true);
  });

  it("rejects a query over the limit", () => {
    expect(
      searchInput.safeParse({ q: "x".repeat(SEARCH_MAX_LENGTH + 1) }).success,
    ).toBe(false);
  });

  it("defaults the page size", () => {
    expect(searchInput.parse({ q: "a" }).limit).toBe(PAGE_SIZE.default);
  });
});

describe("listTitlesInput", () => {
  it("defaults limit to 24", () => {
    expect(PAGE_SIZE.default).toBe(24);
    expect(listTitlesInput.parse({}).limit).toBe(24);
  });

  it("rejects limit 0 and limit above the maximum", () => {
    expect(listTitlesInput.safeParse({ limit: 0 }).success).toBe(false);
    expect(
      listTitlesInput.safeParse({ limit: PAGE_SIZE.max + 1 }).success,
    ).toBe(false);
  });

  it("rejects an unknown type", () => {
    expect(listTitlesInput.safeParse({ type: "BOOK" }).success).toBe(false);
  });
});

describe("slug", () => {
  it("accepts kebab-case", () => {
    expect(slug.safeParse("wind-knight").success).toBe(true);
  });

  it.each(["Bad Slug", "UPPER", "-a", "a-", "a--b", ""])(
    "rejects %j",
    (value) => {
      expect(slug.safeParse(value).success).toBe(false);
    },
  );
});
