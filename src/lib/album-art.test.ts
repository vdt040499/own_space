import { describe, expect, it } from "vitest";
import { albumArt, cardArt } from "./album-art";

describe("albumArt", () => {
  it("uses the first photo as the cover and the next two beside it", () => {
    expect(albumArt(null, ["a", "b", "c"])).toEqual({
      coverKey: "a",
      previewKeys: ["b", "c"],
    });
  });

  it("never shows the chosen cover twice", () => {
    expect(albumArt("b", ["a", "b", "c"])).toEqual({
      coverKey: "b",
      previewKeys: ["a", "c"],
    });
  });

  it("shows at most two photos beside a cover from further down", () => {
    expect(albumArt("z", ["a", "b", "c"]).previewKeys).toEqual(["a", "b"]);
  });

  it("handles an album without processed photos", () => {
    expect(albumArt(null, [])).toEqual({ coverKey: null, previewKeys: [] });
    expect(albumArt(null, [null, "a"])).toEqual({
      coverKey: "a",
      previewKeys: [],
    });
  });
});

describe("cardArt", () => {
  const photos = [{ thumbKey: "a" }, { thumbKey: "b" }];

  it("takes an album's pictures from its photos", () => {
    expect(cardArt({ type: "ALBUM", coverKey: null, photos })).toEqual({
      coverKey: "a",
      previewKeys: ["b"],
    });
  });

  it("leaves the cover of other titles alone", () => {
    expect(cardArt({ type: "COMIC", coverKey: null, photos: [] })).toEqual({
      coverKey: null,
      previewKeys: [],
    });
  });
});
