import { describe, expect, it } from "vitest";
import { slugify } from "./slug";

describe("slugify", () => {
  it("keeps English names as before", () => {
    expect(slugify("The Lantern Keepers' Long Winter")).toBe(
      "the-lantern-keepers-long-winter",
    );
  });

  it.each([
    ["Hài", "hai"],
    ["Hồi", "hoi"],
    ["Đảo Rồng", "dao-rong"],
    ["Ơ", "o"],
    ["Truyện Tình Cảm", "truyen-tinh-cam"],
  ])("removes Vietnamese marks from %s", (name, expected) => {
    expect(slugify(name)).toBe(expected);
    // macOS file names and some keyboards send the decomposed form.
    expect(slugify(name.normalize("NFD"))).toBe(expected);
  });
});
