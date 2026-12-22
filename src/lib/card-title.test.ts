import { describe, expect, it } from "vitest";
import { toCardTitle, visibleRows, type HomeRow } from "./card-title";

describe("toCardTitle", () => {
  it("keeps a missing latest number as null", () => {
    const card = toCardTitle({
      slug: "a",
      name: "A",
      type: "COMIC",
      coverKey: null,
      ageRating: "ALL",
      genres: ["Fantasy"],
      latestNumber: null,
    });
    expect(card).toEqual({
      slug: "a",
      name: "A",
      type: "COMIC",
      coverKey: null,
      genres: ["Fantasy"],
      latestNumber: null,
    });
  });
});

describe("visibleRows", () => {
  const row = (id: string, count: number, hideWhenEmpty: boolean): HomeRow => ({
    id,
    heading: id,
    items: Array.from({ length: count }, (_, i) => ({
      slug: `${id}${i}`,
      name: id,
      type: "COMIC" as const,
      coverKey: null,
      genres: [],
      latestNumber: 1,
    })),
    hideWhenEmpty,
  });

  it("drops empty rows only when they ask to be hidden", () => {
    const ids = visibleRows([
      row("keep-empty", 0, false),
      row("hide-empty", 0, true),
      row("full", 2, true),
    ]).map((r) => r.id);
    expect(ids).toEqual(["keep-empty", "full"]);
  });
});
