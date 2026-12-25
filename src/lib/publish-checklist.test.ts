import { describe, expect, it } from "vitest";
import { publishChecklist } from "./publish-checklist";

const missing = (title: Parameters<typeof publishChecklist>[0]) =>
  publishChecklist(title).flatMap((i) => (i.done ? [] : [i.key]));

const EMPTY = {
  rightsNote: null,
  ageRating: null,
  categoryId: null,
  video: null,
};
const FULL = {
  rightsNote: "Original work by the owner",
  ageRating: "ALL",
  categoryId: "c1",
  video: { status: "READY", bunnyVideoId: "b1" },
};

describe("publishChecklist", () => {
  it("asks a comic for a rights note and an age rating only", () => {
    expect(missing({ type: "COMIC", ...EMPTY })).toEqual([
      "rightsNote",
      "ageRating",
    ]);
  });

  it("asks a video for a category and a processed file too", () => {
    expect(missing({ type: "VIDEO", ...EMPTY })).toEqual([
      "rightsNote",
      "ageRating",
      "category",
      "file",
    ]);
  });

  it("has nothing left for a complete title", () => {
    expect(missing({ type: "VIDEO", ...FULL })).toEqual([]);
    expect(missing({ type: "COMIC", ...FULL })).toEqual([]);
  });

  it("does not accept a blank rights note or an unfinished file", () => {
    expect(
      missing({
        type: "VIDEO",
        ...FULL,
        rightsNote: "  ",
        video: { status: "PROCESSING", bunnyVideoId: "b1" },
      }),
    ).toEqual(["rightsNote", "file"]);
  });
});
