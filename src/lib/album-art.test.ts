import { describe, expect, it } from "vitest";
import { albumArt, cardArt, titlePictures } from "./album-art";
import { toLight } from "./cover-light";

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

describe("titlePictures", () => {
  const photos = [{ thumbKey: "a" }, { thumbKey: "b" }];

  it("takes an album's pictures from its photos", () => {
    expect(titlePictures({ type: "ALBUM", coverKey: null, photos })).toEqual({
      coverKey: "a",
      previewKeys: ["b"],
    });
  });

  it("leaves the cover of other titles alone", () => {
    expect(
      titlePictures({ type: "COMIC", coverKey: null, photos: [] }),
    ).toEqual({ coverKey: null, previewKeys: [] });
  });
});

describe("cardArt", () => {
  const album = {
    type: "ALBUM",
    slug: "harbor",
    coverKey: null,
    coverColors: ["#d8102a", "#2f7f7a", "#3a6ea5"],
    coverColorsKey: "a",
  } as const;

  it("has the light of the photo that is the cover", () => {
    const photos = [{ thumbKey: "a" }, { thumbKey: "b" }];
    expect(cardArt({ ...album, photos })).toEqual({
      coverKey: "a",
      previewKeys: ["b"],
      light: album.coverColors.map(toLight),
    });
  });

  it("has no light once another photo comes first", () => {
    const photos = [{ thumbKey: "b" }, { thumbKey: "a" }];
    expect(cardArt({ ...album, photos }).light).toBeNull();
  });
});
