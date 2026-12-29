import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { cleanDatabase } from "../../../test/clean-database";

const baseTitle = {
  type: "COMIC",
  name: "Test Title",
  slug: "test-title",
} as const;

beforeEach(async () => {
  await cleanDatabase(db);
});

describe("publish requires a rights note and an age rating", () => {
  it("rejects a published title with no rights note", async () => {
    await expect(
      db.title.create({
        data: {
          ...baseTitle,
          status: "PUBLISHED",
          ageRating: "ALL",
          rightsNote: null,
        },
      }),
    ).rejects.toThrow();
  });

  it("rejects a published title with a blank rights note", async () => {
    await expect(
      db.title.create({
        data: {
          ...baseTitle,
          status: "PUBLISHED",
          ageRating: "ALL",
          rightsNote: "  ",
        },
      }),
    ).rejects.toThrow();
  });

  it("rejects a published title with no age rating", async () => {
    await expect(
      db.title.create({
        data: {
          ...baseTitle,
          status: "PUBLISHED",
          rightsNote: "Original work",
        },
      }),
    ).rejects.toThrow();
  });

  it("accepts a published title with both", async () => {
    const title = await db.title.create({
      data: {
        ...baseTitle,
        status: "PUBLISHED",
        ageRating: "ALL",
        rightsNote: "Original work",
      },
    });
    expect(title.status).toBe("PUBLISHED");
  });

  it("accepts a draft title with neither", async () => {
    const title = await db.title.create({ data: baseTitle });
    expect(title.status).toBe("DRAFT");
  });
});

describe("size and number constraints", () => {
  it("rejects a page with zero width", async () => {
    const title = await db.title.create({ data: baseTitle });
    const chapter = await db.chapter.create({
      data: { titleId: title.id, number: 1 },
    });
    await expect(
      db.page.create({
        data: {
          chapterId: chapter.id,
          position: 1,
          imageKey: "k",
          width: 0,
          height: 100,
        },
      }),
    ).rejects.toThrow();
  });

  it("rejects a page at position 0", async () => {
    const title = await db.title.create({ data: baseTitle });
    const chapter = await db.chapter.create({
      data: { titleId: title.id, number: 1 },
    });
    await expect(
      db.page.create({
        data: {
          chapterId: chapter.id,
          position: 0,
          imageKey: "k",
          width: 100,
          height: 100,
        },
      }),
    ).rejects.toThrow();
  });

  it("rejects chapter number 0", async () => {
    const title = await db.title.create({ data: baseTitle });
    await expect(
      db.chapter.create({ data: { titleId: title.id, number: 0 } }),
    ).rejects.toThrow();
  });

  it("treats 10.5 and 10.50 as the same chapter of a title", async () => {
    const title = await db.title.create({ data: baseTitle });
    await db.chapter.create({ data: { titleId: title.id, number: "10.5" } });
    await expect(
      db.chapter.create({ data: { titleId: title.id, number: "10.50" } }),
    ).rejects.toThrow();
  });
});

describe("search index", () => {
  it("has a trigram GIN index on Title.name", async () => {
    const rows = await db.$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef FROM pg_indexes WHERE indexname LIKE 'Title_name%'`;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.indexdef).toContain("gin_trgm_ops");
  });
});

describe("album photos", () => {
  const files = { imageKey: "l", thumbKey: "t", width: 3, height: 2 };
  const makePhoto = async (data: object) => {
    const album = await db.title.create({
      data: { ...baseTitle, type: "ALBUM" },
    });
    return db.photo.create({
      data: { titleId: album.id, position: 1, ...data },
    });
  };

  it("accepts a READY photo with both files and a size", async () => {
    await expect(
      makePhoto({ status: "READY", ...files }),
    ).resolves.toMatchObject({ status: "READY" });
  });

  it.each([
    ["a large file", { imageKey: null }],
    ["a small file", { thumbKey: null }],
    ["a width", { width: null }],
    ["a height above 0", { height: 0 }],
  ])("rejects a READY photo without %s", async (_name, missing) => {
    await expect(
      makePhoto({ status: "READY", ...files, ...missing }),
    ).rejects.toThrow();
  });

  it.each(["DRAFT", "PUBLISHED"])("rejects the status %s", async (status) => {
    await expect(makePhoto({ status, ...files })).rejects.toThrow();
  });
});

describe("the colours of a cover", () => {
  const three = ["#501141", "#89433d", "#451a42"];
  const make = (data: object) =>
    db.title.create({ data: { ...baseTitle, ...data } });

  it("may be missing", async () => {
    await expect(make({})).resolves.toMatchObject({
      coverColors: [],
      coverColorsKey: null,
    });
  });

  it("accepts three with the picture they are from", async () => {
    await expect(
      make({ coverColors: three, coverColorsKey: "covers/a/1.webp" }),
    ).resolves.toMatchObject({ coverColors: three });
  });

  it.each([
    ["colours without a picture", { coverColors: three }],
    ["a picture without colours", { coverColorsKey: "k" }],
    ["two colours", { coverColors: three.slice(1), coverColorsKey: "k" }],
  ])("rejects %s", async (_name, data) => {
    await expect(make(data)).rejects.toThrow();
  });
});
