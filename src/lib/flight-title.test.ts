import { describe, expect, it } from "vitest";
import type { CardTitle } from "./card-title";
import { toFlightTitle } from "./flight-title";

const CARD: CardTitle = {
  slug: "harbor",
  name: "Harbor",
  type: "ALBUM",
  coverKey: "covers/a.webp",
  previewKeys: ["photos/b.webp"],
  light: ["rgb(1 2 3)", "rgb(4 5 6)", "rgb(7 8 9)"],
  genres: ["Slice of Life"],
  latestNumber: null,
  durationSec: null,
  photoCount: 24,
  fresh: null,
};

describe("toFlightTitle", () => {
  it("keeps only what the skeleton of the page shows", () => {
    expect(toFlightTitle(CARD)).toEqual({
      slug: "harbor",
      name: "Harbor",
      type: "ALBUM",
      coverKey: "covers/a.webp",
      light: CARD.light,
      photoCount: 24,
    });
  });
});
