import { describe, expect, it } from "vitest";
import {
  coverProcessInput,
  coverUploadInput,
  genreInput,
  movePhotoInput,
  publishInput,
  titleInput,
} from "./admin-schemas";

describe("genreInput", () => {
  it("trims the name and rejects an empty or long one", () => {
    expect(genreInput.parse({ name: "  Sci-Fi " })).toEqual({ name: "Sci-Fi" });
    expect(genreInput.safeParse({ name: "   " }).success).toBe(false);
    expect(genreInput.safeParse({ name: "x".repeat(51) }).success).toBe(false);
  });
});

describe("titleInput", () => {
  const base = { type: "COMIC", name: "Harbor Lights" };

  it("fills defaults for a name-only title", () => {
    expect(titleInput.parse(base)).toEqual({
      type: "COMIC",
      name: "Harbor Lights",
      description: "",
      genreSlugs: [],
    });
  });

  it("treats empty form fields as not set", () => {
    const parsed = titleInput.parse({
      ...base,
      slug: "",
      ageRating: "",
      rightsNote: "  ",
    });
    expect(parsed.slug).toBeUndefined();
    expect(parsed.ageRating).toBeUndefined();
    expect(parsed.rightsNote).toBeUndefined();
  });

  it("turns one genre value from a form into a list", () => {
    expect(
      titleInput.parse({ ...base, genreSlugs: "fantasy" }).genreSlugs,
    ).toEqual(["fantasy"]);
    expect(
      titleInput.parse({ ...base, genreSlugs: ["a", "b"] }).genreSlugs,
    ).toEqual(["a", "b"]);
  });

  it("rejects a bad type, slug, rating and long text", () => {
    expect(titleInput.safeParse({ ...base, type: "BOOK" }).success).toBe(false);
    expect(titleInput.safeParse({ ...base, slug: "Not A Slug" }).success).toBe(
      false,
    );
    expect(titleInput.safeParse({ ...base, ageRating: "AGE_99" }).success).toBe(
      false,
    );
    expect(
      titleInput.safeParse({ ...base, name: "x".repeat(201) }).success,
    ).toBe(false);
    expect(
      titleInput.safeParse({ ...base, description: "x".repeat(2001) }).success,
    ).toBe(false);
    expect(
      titleInput.safeParse({ ...base, rightsNote: "x".repeat(2001) }).success,
    ).toBe(false);
  });
});

describe("publishInput", () => {
  it("reads true and false from form strings", () => {
    expect(publishInput.parse({ id: "t1", published: "true" }).published).toBe(
      true,
    );
    expect(publishInput.parse({ id: "t1", published: "false" }).published).toBe(
      false,
    );
    expect(
      publishInput.safeParse({ id: "t1", published: "maybe" }).success,
    ).toBe(false);
  });
});

describe("cover inputs", () => {
  it("accepts only image types and sizes within the limit", () => {
    const file = { name: "cover.png", size: 1000, type: "image/png" };
    expect(coverUploadInput.safeParse({ titleId: "t1", file }).success).toBe(
      true,
    );
    expect(
      coverUploadInput.safeParse({
        titleId: "t1",
        file: { ...file, type: "image/gif" },
      }).success,
    ).toBe(false);
    expect(
      coverUploadInput.safeParse({
        titleId: "t1",
        file: { ...file, size: 31 * 1024 * 1024 },
      }).success,
    ).toBe(false);
    expect(
      coverUploadInput.safeParse({ titleId: "t1", file: { ...file, size: 0 } })
        .success,
    ).toBe(false);
  });

  it("needs a title id, a key and a part inside the picture", () => {
    const input = {
      titleId: "t1",
      key: "uploads/covers/t1/a.png",
      crop: { left: 0, top: 0.25, width: 1, height: 0.5 },
      fromVideo: false,
    };
    const accepts = (change: object) =>
      coverProcessInput.safeParse({ ...input, ...change }).success;
    expect(accepts({})).toBe(true);
    expect(accepts({ key: "" })).toBe(false);
    expect(accepts({ crop: undefined })).toBe(false);
    expect(accepts({ crop: { ...input.crop, left: -0.1 } })).toBe(false);
    expect(accepts({ crop: { ...input.crop, height: 0 } })).toBe(false);
    expect(accepts({ crop: { ...input.crop, width: NaN } })).toBe(false);
  });
});

describe("movePhotoInput", () => {
  it("needs a photo and an album", () => {
    const input = { id: "p1", titleId: "a1" };
    expect(movePhotoInput.parse(input)).toEqual(input);
    for (const bad of [
      { id: "p1" },
      { ...input, titleId: "" },
      { ...input, id: 1 },
    ]) {
      expect(movePhotoInput.safeParse(bad).success).toBe(false);
    }
  });
});
