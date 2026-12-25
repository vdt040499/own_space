import { describe, expect, it } from "vitest";
import { hasContent, pickFeatured, withoutFeatured } from "./featured";

const titles = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => ({ slug: `${prefix}${i + 1}` }));
const slugs = (items: { slug: string }[]) => items.map((i) => i.slug);

describe("hasContent", () => {
  it("needs a published chapter for a comic, and nothing more for a video", () => {
    expect(hasContent({ type: "COMIC", latestNumber: null })).toBe(false);
    expect(hasContent({ type: "COMIC", latestNumber: 0 })).toBe(true);
    expect(hasContent({ type: "VIDEO", latestNumber: null })).toBe(true);
  });
});

describe("pickFeatured", () => {
  it("takes turns between comics and videos", () => {
    expect(slugs(pickFeatured(titles("c", 9), titles("v", 9)))).toEqual([
      "c1",
      "v1",
      "c2",
      "v2",
      "c3",
    ]);
  });

  it("fills up from one list when the other is short", () => {
    expect(slugs(pickFeatured(titles("c", 4), titles("v", 1)))).toEqual([
      "c1",
      "v1",
      "c2",
      "c3",
      "c4",
    ]);
  });

  it("is empty with no titles", () => {
    expect(pickFeatured([], [])).toEqual([]);
  });
});

describe("withoutFeatured", () => {
  it("drops the featured titles from a long row", () => {
    const row = withoutFeatured(titles("c", 9), [{ slug: "c1" }], 6);
    expect(slugs(row)).toEqual(slugs(titles("c", 9).slice(1)));
  });

  it("keeps every title when too few would be left", () => {
    expect(withoutFeatured(titles("c", 6), [{ slug: "c1" }], 6)).toHaveLength(
      6,
    );
  });
});
