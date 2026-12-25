import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { seed } from "../../../prisma/seed-core";
import { cleanDatabase } from "../../../test/clean-database";

const MIN_LONG_TITLE_LENGTH = 50;

beforeEach(async () => {
  await cleanDatabase(db);
});

async function counts() {
  return {
    titles: await db.title.count(),
    chapters: await db.chapter.count(),
    pages: await db.page.count(),
    videos: await db.video.count(),
    photos: await db.photo.count(),
    genres: await db.genre.count(),
    links: await db.titleGenre.count(),
  };
}

describe("seed", () => {
  it("reports the same counts as the database holds", async () => {
    const summary = await seed(db);
    const c = await counts();
    expect(summary).toEqual({
      titles: c.titles,
      chapters: c.chapters,
      pages: c.pages,
      videos: c.videos,
      photos: c.photos,
    });
    expect(c.titles).toBeGreaterThan(0);
  });

  it("is idempotent: a second run changes no counts", async () => {
    await seed(db);
    const first = await counts();
    await seed(db);
    expect(await counts()).toEqual(first);
  });

  it("does not touch titles that are not seed titles", async () => {
    await seed(db);
    await db.title.create({
      data: {
        type: "COMIC",
        name: "Not A Seed Title",
        slug: "not-a-seed-title",
      },
    });
    const before = await db.title.findUniqueOrThrow({
      where: { slug: "not-a-seed-title" },
    });
    await seed(db);
    const after = await db.title.findUniqueOrThrow({
      where: { slug: "not-a-seed-title" },
    });
    expect(after).toEqual(before);
  });

  it("creates the draft fixture with a published chapter", async () => {
    await seed(db);
    const draft = await db.title.findUniqueOrThrow({
      where: { slug: "unpublished-draft" },
      include: { chapters: true },
    });
    expect(draft.status).toBe("DRAFT");
    expect(draft.chapters.some((c) => c.status === "PUBLISHED")).toBe(true);
  });

  it("gives Wind Knight a draft and a processing chapter besides published ones", async () => {
    await seed(db);
    const title = await db.title.findUniqueOrThrow({
      where: { slug: "wind-knight" },
      include: { chapters: true },
    });
    const statuses = new Set(title.chapters.map((c) => c.status));
    expect(statuses).toEqual(new Set(["PUBLISHED", "DRAFT", "PROCESSING"]));
  });

  it("includes a chapter numbered 2.5", async () => {
    await seed(db);
    expect(
      await db.chapter.findFirst({ where: { number: "2.5" } }),
    ).not.toBeNull();
  });

  it("includes a title name long enough to test wrapping", async () => {
    await seed(db);
    const names = (await db.title.findMany({ select: { name: true } })).map(
      (t) => t.name,
    );
    expect(Math.max(...names.map((n) => n.length))).toBeGreaterThanOrEqual(
      MIN_LONG_TITLE_LENGTH,
    );
  });

  it("gives one chapter exactly 60 pages for reader testing", async () => {
    await seed(db);
    const chapter = await db.chapter.findFirstOrThrow({
      where: {
        number: 12,
        title: { slug: "the-last-lighthouse-keeper" },
      },
      include: { pages: { orderBy: { position: "asc" } } },
    });
    expect(chapter.pages.map((p) => p.position)).toEqual(
      Array.from({ length: 60 }, (_, i) => i + 1),
    );
  });
});
