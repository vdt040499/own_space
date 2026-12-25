import { ZodError } from "zod";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { seed } from "../../../prisma/seed-core";
import { cleanDatabase } from "../../../test/clean-database";
import {
  getChapter,
  getTitleBySlug,
  listCategories,
  listGenres,
  listNewest,
  listTitles,
  listTitlesBySlugs,
  similarVideos,
  searchTitles,
} from "./queries";

const LANTERN_SLUGS = [
  "lantern-street",
  "the-lantern-keepers-long-winter-journey-across-the-silent-sea",
  "coloring-lantern-street",
];

beforeAll(async () => {
  await cleanDatabase(db);
  await seed(db);
});

const slugsOf = (page: { items: { slug: string }[] }) =>
  page.items.map((t) => t.slug);

async function allPublishedSlugsNewestFirst(): Promise<string[]> {
  const rows = await db.title.findMany({
    where: { status: "PUBLISHED" },
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    select: { slug: true },
  });
  return rows.map((r) => r.slug);
}

describe("visibility", () => {
  it("never lists, searches or opens the draft title", async () => {
    expect(slugsOf(await listTitles({ limit: 50 }))).not.toContain(
      "unpublished-draft",
    );
    expect((await searchTitles({ q: "unpublished" })).items).toEqual([]);
    expect(await getTitleBySlug("unpublished-draft")).toBeNull();
  });

  it("hides the published chapter of a draft title", async () => {
    expect(
      await getChapter({ titleSlug: "unpublished-draft", number: "1" }),
    ).toBeNull();
  });

  it("hides draft and processing chapters of a published title", async () => {
    const detail = await getTitleBySlug("wind-knight");
    expect(detail?.chapters.map((c) => c.number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(
      await getChapter({ titleSlug: "wind-knight", number: "7" }),
    ).toBeNull();
    expect(
      await getChapter({ titleSlug: "wind-knight", number: "8" }),
    ).toBeNull();
  });

  it("skips hidden chapters for previous and next", async () => {
    const last = await getChapter({ titleSlug: "wind-knight", number: "6" });
    expect(last?.prevNumber).toBe(5);
    expect(last?.nextNumber).toBeNull();
  });
});

describe("listTitles", () => {
  it("returns only videos for type VIDEO", async () => {
    const page = await listTitles({ type: "VIDEO", limit: 50 });
    expect(page.items).toHaveLength(6);
    expect(page.items.every((t) => t.type === "VIDEO")).toBe(true);
  });

  it("filters by genre", async () => {
    const page = await listTitles({ genre: "tutorial", limit: 50 });
    expect(slugsOf(page).sort()).toEqual([
      "coloring-lantern-street",
      "sketching-characters-from-scratch",
    ]);
  });

  it("pages through every visible title once, newest first", async () => {
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 10; i++) {
      const page = await listTitles({ limit: 4, cursor });
      seen.push(...slugsOf(page));
      if (page.nextCursor === null) break;
      cursor = page.nextCursor;
    }
    expect(seen).toEqual(await allPublishedSlugsNewestFirst());
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("returns an empty page for an unknown cursor", async () => {
    expect(await listTitles({ cursor: "does-not-exist" })).toEqual({
      items: [],
      nextCursor: null,
    });
  });

  it("rejects invalid input with a ZodError", async () => {
    await expect(listTitles({ limit: 0 })).rejects.toBeInstanceOf(ZodError);
  });

  it("reports the latest published chapter number", async () => {
    const page = await listTitles({ limit: 50 });
    const wind = page.items.find((t) => t.slug === "wind-knight");
    expect(wind?.latestNumber).toBe(6);
  });
});

describe("listTitlesBySlugs", () => {
  it("returns comics and videos, and leaves out what is not visible", async () => {
    const items = await listTitlesBySlugs([
      "behind-the-pages",
      "unpublished-draft",
      "wind-knight",
      "no-such-title",
    ]);
    expect(items.map((t) => t.slug).sort()).toEqual([
      "behind-the-pages",
      "wind-knight",
    ]);
  });

  it.each([
    ["a bad slug", ["Not A Slug"]],
    ["no slugs", []],
    ["too many slugs", Array.from({ length: 13 }, (_, i) => `t-${i}`)],
  ])("rejects %s with a ZodError", async (_, slugs) => {
    await expect(listTitlesBySlugs(slugs)).rejects.toBeInstanceOf(ZodError);
  });
});

describe("listNewest", () => {
  it("returns the newest titles of one type with descriptions", async () => {
    const newest = await listNewest("COMIC", 2);
    expect(newest.map((t) => t.slug)).toEqual([
      "the-last-lighthouse-keeper",
      "lantern-street",
    ]);
    expect(newest[0]?.description).not.toBe("");
  });
});

describe("the new label", () => {
  it("marks a new chapter of an old title, and only that title", async () => {
    const where = { number: 7, title: { slug: "lantern-street" } };
    const before = await db.chapter.findFirstOrThrow({ where });
    await db.chapter.update({
      where: { id: before.id },
      data: { publishedAt: new Date() },
    });
    await db.title.update({
      where: { slug: "lantern-street" },
      data: { publishedAt: new Date("2020-01-01") },
    });
    const [title] = await listTitlesBySlugs(["lantern-street"]);
    expect(title?.fresh).toBe("CHAPTER");
    expect((await getTitleBySlug("lantern-street"))?.fresh).toBe("CHAPTER");
    // Put the sample dates back for the other tests.
    await seed(db);
  });
});

describe("searchTitles", () => {
  it.each(["lantern", "LANTERN", "  Lantern   "])(
    "finds the Lantern titles with %j",
    async (q) => {
      expect(slugsOf(await searchTitles({ q, limit: 50 })).sort()).toEqual(
        [...LANTERN_SLUGS].sort(),
      );
    },
  );

  it("finds a comic and a video by a shared phrase", async () => {
    expect(
      slugsOf(await searchTitles({ q: "midnight BAKERY" })).sort(),
    ).toEqual(["animating-midnight-bakery-cat", "midnight-bakery-cat"]);
  });

  it("finds a title by a word with an apostrophe", async () => {
    expect(slugsOf(await searchTitles({ q: "keepers'" }))).toEqual([
      LANTERN_SLUGS[1],
    ]);
  });

  it.each(["%", "%%", "_", "\\", "!!!", "   "])(
    "returns nothing for %j",
    async (q) => {
      expect(await searchTitles({ q })).toEqual({
        items: [],
        nextCursor: null,
      });
    },
  );

  it("does not treat % as a wildcard", async () => {
    expect((await searchTitles({ q: "mid%bakery" })).items).toEqual([]);
  });

  it("does not treat _ as a single-character wildcard", async () => {
    expect((await searchTitles({ q: "wind_knight" })).items).toEqual([]);
  });

  it("matches a literal percent sign", async () => {
    await db.title.create({
      data: {
        type: "COMIC",
        name: "100% Cat",
        slug: "100-cat",
        status: "PUBLISHED",
        ageRating: "ALL",
        rightsNote: "Original work",
        publishedAt: new Date(),
      },
    });
    expect(slugsOf(await searchTitles({ q: "100%" }))).toEqual(["100-cat"]);
    expect((await searchTitles({ q: "10_" })).items).toEqual([]);
  });

  it("rejects a query over 100 characters", async () => {
    await expect(searchTitles({ q: "x".repeat(101) })).rejects.toBeInstanceOf(
      ZodError,
    );
  });
});

describe("getTitleBySlug and getChapter", () => {
  it("returns the chapters of a title in ascending order", async () => {
    const detail = await getTitleBySlug("lantern-street");
    expect(detail?.chapters.map((c) => c.number)).toEqual([
      1, 2, 2.5, 3, 4, 5, 6, 7,
    ]);
    expect(detail?.rightsNote).toBe("Original work by Own Space (sample data)");
  });

  it("returns pages ordered by position", async () => {
    const chapter = await getChapter({
      titleSlug: "lantern-street",
      number: "1",
    });
    const positions = chapter?.pages.map((p) => p.position) ?? [];
    expect(positions.length).toBeGreaterThan(0);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(positions[0]).toBe(1);
  });

  it("finds chapter 2.5 by 2.5 and 2.50", async () => {
    for (const number of ["2.5", "2.50"]) {
      const chapter = await getChapter({ titleSlug: "lantern-street", number });
      expect(chapter?.number).toBe(2.5);
      expect(chapter?.prevNumber).toBe(2);
      expect(chapter?.nextNumber).toBe(3);
    }
  });

  it("returns null for a missing chapter or title", async () => {
    expect(
      await getChapter({ titleSlug: "lantern-street", number: "99" }),
    ).toBeNull();
    expect(
      await getChapter({ titleSlug: "no-such-title", number: "1" }),
    ).toBeNull();
    expect(await getTitleBySlug("no-such-title")).toBeNull();
  });

  it("rejects odd chapter numbers with a ZodError", async () => {
    await expect(
      getChapter({ titleSlug: "lantern-street", number: "1e2" }),
    ).rejects.toBeInstanceOf(ZodError);
  });
});

describe("listGenres", () => {
  it("lists only genres that have a visible title, by name", async () => {
    const draft = await db.title.findFirstOrThrow({
      where: { slug: "unpublished-draft" },
    });
    const onlyDraft = await db.genre.create({
      data: { name: "Only On Draft", slug: "only-on-draft" },
    });
    await db.genre.create({ data: { name: "Nobody", slug: "nobody" } });
    await db.titleGenre.create({
      data: { titleId: draft.id, genreId: onlyDraft.id },
    });

    const genres = await listGenres();
    const names = genres.map((g) => g.name);
    expect(names).toContain("Fantasy");
    expect(names).not.toContain("Only On Draft");
    expect(names).not.toContain("Nobody");
    const byName = await db.genre.findMany({
      where: { name: { in: names } },
      orderBy: { name: "asc" },
    });
    expect(names).toEqual(byName.map((g) => g.name));
  });
});

describe("a video", () => {
  it("shows its duration, category, tags and ready file", async () => {
    const detail = await getTitleBySlug("behind-the-pages");
    expect(detail).toMatchObject({
      durationSec: 60,
      latestNumber: null,
      category: { slug: "behind-the-scenes" },
      tags: [{ slug: "behind-the-scenes", name: "Behind the Scenes" }],
      videoId: "seed-behind-the-pages",
    });
  });

  it("gives no video id while the file is not ready", async () => {
    await db.video.updateMany({
      where: { title: { slug: "behind-the-pages" } },
      data: { status: "FAILED" },
    });
    expect((await getTitleBySlug("behind-the-pages"))?.videoId).toBeNull();
  });
});

describe("video filters and suggestions", () => {
  beforeAll(async () => {
    await cleanDatabase(db);
    await seed(db);
  });

  it("filters videos by category and tag together", async () => {
    const both = await listTitles({
      type: "VIDEO",
      category: "tutorial",
      genre: "behind-the-scenes",
    });
    expect(slugsOf(both)).toEqual(["coloring-lantern-street"]);
  });

  it("lists only categories with a visible video", async () => {
    await db.category.create({ data: { name: "Empty", slug: "empty" } });
    expect((await listCategories()).map((c) => c.slug)).toEqual([
      "behind-the-scenes",
      "tutorial",
      "vlog",
    ]);
  });

  it("lists the tags of one category's videos", async () => {
    const tags = await listGenres({ type: "VIDEO", category: "vlog" });
    expect(tags.map((t) => t.slug)).toEqual(["slice-of-life"]);
  });

  it("suggests visible videos that share a tag or the category", async () => {
    const current = await getTitleBySlug("behind-the-pages");
    const slugs = async () =>
      (await similarVideos(current!)).map((t) => t.slug);
    // Both share the tag; the one in the same category comes first.
    expect(await slugs()).toEqual([
      "animating-midnight-bakery-cat",
      "coloring-lantern-street",
    ]);

    await db.title.update({
      where: { slug: "coloring-lantern-street" },
      data: { status: "DRAFT" },
    });
    expect(await slugs()).toEqual(["animating-midnight-bakery-cat"]);
  });
});

describe("an album", () => {
  const ALBUM = "harbor-at-first-light";
  const thumb = (n: number) => `seed/${ALBUM}/photos/${n}/thumb.webp`;
  const update = (data: object) =>
    db.title.update({ where: { slug: ALBUM }, data });
  // The seed is shared by every test in this file.
  afterEach(() => update({ coverKey: null, status: "PUBLISHED" }));

  it("shows its first photo as the cover, two more, and the count", async () => {
    const { items } = await listTitles({ type: "ALBUM" });
    expect(items.map((t) => t.slug)).toEqual([
      ALBUM,
      "notes-from-the-drawing-table",
      "two-evenings-in-the-rain",
    ]);
    expect(items[0]).toMatchObject({
      type: "ALBUM",
      coverKey: thumb(1),
      previewKeys: [thumb(2), thumb(3)],
      photoCount: 24,
      latestNumber: null,
      durationSec: null,
    });
  });

  it("shows the chosen cover, once", async () => {
    await update({ coverKey: thumb(2) });
    const [album] = await listTitlesBySlugs([ALBUM]);
    expect(album).toMatchObject({
      coverKey: thumb(2),
      previewKeys: [thumb(1), thumb(3)],
    });
  });

  it("gives readers the processed photos only, in order", async () => {
    const photos = await db.photo.findMany({
      where: { title: { slug: ALBUM } },
      orderBy: { position: "asc" },
    });
    await db.photo.update({
      where: { id: photos[0]!.id },
      data: { status: "FAILED" },
    });
    await db.photo.update({
      where: { id: photos[1]!.id },
      data: { position: 99 },
    });
    const detail = await getTitleBySlug(ALBUM);
    expect(detail?.photoCount).toBe(23);
    expect(detail?.coverKey).toBe(thumb(3));
    expect(detail?.photos.map((p) => p.id)).toEqual([
      ...photos.slice(2).map((p) => p.id),
      photos[1]!.id,
    ]);
    expect(detail?.photos[0]).toEqual({
      id: photos[2]!.id,
      imageKey: `seed/${ALBUM}/photos/3/large.webp`,
      thumbKey: thumb(3),
      width: 2048,
      height: 1365,
    });
  });

  it("is found by search and by genre, and hidden while it is a draft", async () => {
    const found = async () => [
      ...slugsOf(await searchTitles({ q: "first light" })),
      ...slugsOf(await listTitles({ type: "ALBUM", genre: "slice-of-life" })),
    ];
    expect(await found()).toEqual([ALBUM, ALBUM, "two-evenings-in-the-rain"]);
    await update({ status: "DRAFT" });
    expect(await found()).toEqual(["two-evenings-in-the-rain"]);
    expect(await getTitleBySlug(ALBUM)).toBeNull();
  });

  it("leaves the album fields of other titles empty", async () => {
    const comic = await getTitleBySlug("wind-knight");
    expect(comic).toMatchObject({
      previewKeys: [],
      photoCount: null,
      photos: [],
    });
  });

  it("offers only genres that albums use", async () => {
    expect((await listGenres({ type: "ALBUM" })).map((g) => g.slug)).toEqual([
      "behind-the-scenes",
      "mystery",
      "slice-of-life",
    ]);
  });
});
