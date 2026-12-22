import { describe, expect, it } from "vitest";
import {
  type CardTitle,
  continueReading,
  featuredTitle,
  type HomeRow,
  newComics,
  newVideos,
  visibleRows,
} from "./titles";

const item: CardTitle = {
  slug: "x",
  name: "X",
  type: "COMIC",
  latestNumber: 1,
  genres: [],
};

const row = (id: string, items: CardTitle[], hideWhenEmpty: boolean) =>
  ({ id, heading: id, items, hideWhenEmpty }) satisfies HomeRow;

describe("visibleRows", () => {
  it("keeps a row with items", () => {
    expect(visibleRows([row("a", [item], true)]).map((r) => r.id)).toEqual([
      "a",
    ]);
  });

  it("drops an empty row that hides when empty", () => {
    expect(visibleRows([row("a", [], true)])).toEqual([]);
  });

  it("keeps an empty row that shows an empty state", () => {
    expect(visibleRows([row("a", [], false)]).map((r) => r.id)).toEqual(["a"]);
  });

  it("keeps input order", () => {
    const rows = [
      row("a", [item], false),
      row("b", [], false),
      row("c", [item], true),
    ];
    expect(visibleRows(rows).map((r) => r.id)).toEqual(["a", "b", "c"]);
  });
});

describe("placeholder data", () => {
  const all = [featuredTitle, ...newComics, ...newVideos, ...continueReading];

  it("has unique slugs per list", () => {
    for (const list of [newComics, newVideos, continueReading]) {
      const slugs = list.map((t) => t.slug);
      expect(new Set(slugs).size).toBe(slugs.length);
    }
  });

  it("includes a title of 50+ characters to test wrapping", () => {
    expect(newComics.some((t) => t.name.length >= 50)).toBe(true);
  });

  it("has enough items to scroll", () => {
    expect(newComics.length).toBeGreaterThanOrEqual(8);
    expect(newVideos.length).toBeGreaterThanOrEqual(6);
    expect(continueReading).toHaveLength(3);
  });

  it("uses VIDEO only for videos", () => {
    expect(newVideos.every((t) => t.type === "VIDEO")).toBe(true);
    expect(
      all
        .filter((t) => !newVideos.includes(t))
        .every((t) => t.type === "COMIC"),
    ).toBe(true);
  });
});
