import { describe, expect, it } from "vitest";
import {
  coverProcessInput,
  coverUploadInput,
  genreInput,
  publishInput,
  titleInput,
  episodeInput,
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
      titleInput.safeParse({ ...base, rightsNote: "x".repeat(301) }).success,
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

  it("needs a title id and a key to process", () => {
    expect(
      coverProcessInput.safeParse({
        titleId: "t1",
        key: "uploads/covers/t1/a.png",
      }).success,
    ).toBe(true);
    expect(
      coverProcessInput.safeParse({ titleId: "t1", key: "" }).success,
    ).toBe(false);
  });
});

describe("episodeInput", () => {
  it("takes a whole number from a form", () => {
    expect(episodeInput.parse({ titleId: "t", number: "3", name: "" })).toEqual(
      { titleId: "t", number: 3 },
    );
  });

  it.each(["0", "1.5", "-1", "", "100000"])("refuses %j", (number) => {
    expect(episodeInput.safeParse({ titleId: "t", number }).success).toBe(
      false,
    );
  });
});
