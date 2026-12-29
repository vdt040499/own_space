import { describe, expect, it } from "vitest";
import { cardMeta, listShape, toCardTitle } from "./card-title";

describe("toCardTitle", () => {
  it("keeps a missing latest number as null", () => {
    const card = toCardTitle({
      slug: "a",
      name: "A",
      type: "COMIC",
      coverKey: null,
      previewKeys: [],
      light: ["#501141", "#89433d", "#451a42"],
      ageRating: "ALL",
      genres: ["Fantasy"],
      latestNumber: null,
      durationSec: null,
      photoCount: null,
      fresh: null,
    });
    expect(card).toEqual({
      slug: "a",
      name: "A",
      type: "COMIC",
      coverKey: null,
      previewKeys: [],
      light: ["#501141", "#89433d", "#451a42"],
      genres: ["Fantasy"],
      latestNumber: null,
      durationSec: null,
      photoCount: null,
      fresh: null,
    });
  });
});

describe("cardMeta", () => {
  it.each([
    [{ latestNumber: 3, durationSec: null }, "Chapter 3"],
    [{ latestNumber: null, durationSec: 65 }, "1:05"],
    [{ latestNumber: null, durationSec: null }, null],
  ])("describes %o", (title, text) => {
    expect(cardMeta(title, "Chapter")).toBe(text);
  });
});

describe("listShape", () => {
  it.each([
    [["COMIC", "COMIC"], "poster"],
    [["VIDEO", "VIDEO"], "frame"],
    [["COMIC", "VIDEO", "COMIC"], "frame"],
    [["ALBUM"], "frame"],
    [["COMIC", "ALBUM"], "frame"],
  ] as const)("%j is a list of %ss", (types, shape) => {
    expect(listShape(types.map((type) => ({ type })))).toBe(shape);
  });
});
