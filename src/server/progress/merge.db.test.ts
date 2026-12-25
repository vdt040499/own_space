import { beforeEach, describe, expect, it } from "vitest";
import type { TitleTypeValue } from "@/lib/title-type";
import { db } from "@/server/db/client";
import { cleanDatabase } from "../../../test/clean-database";
import { mergeUserProgress } from "./merge";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const NOW = new Date("2026-12-26T12:00:00.123Z");
const at = (msAgo: number) => NOW.getTime() - msAgo;

let userId: string;
let otherId: string;

async function addTitles(
  slugs: string[],
  data: { type?: TitleTypeValue; status?: "PUBLISHED" | "DRAFT" } = {},
) {
  await db.title.createMany({
    data: slugs.map((slug) => ({
      type: "COMIC" as const,
      status: "PUBLISHED" as const,
      slug,
      name: `Name of ${slug}`,
      ageRating: "ALL" as const,
      rightsNote: "Test data",
      ...data,
    })),
  });
}

const entry = (slug: string, updatedAt: number, page = 1) => ({
  slug,
  chapterNumber: 1,
  page,
  pageCount: 8,
  updatedAt,
});

const merge = (
  entries: Parameters<typeof mergeUserProgress>[1],
  now: Date = NOW,
) => mergeUserProgress(userId, entries, db, now);

beforeEach(async () => {
  await cleanDatabase(db);
  const user = (email: string) =>
    db.user.create({
      data: { email, displayName: email, role: "READER", passwordHash: "x" },
    });
  ({ id: userId } = await user("minh@example.com"));
  ({ id: otherId } = await user("lan@example.com"));
  await addTitles(["comic-a", "comic-b"]);
});

describe("mergeUserProgress", () => {
  it("gives a saved entry back with the title's name and type", async () => {
    await addTitles(["an-album"], { type: "ALBUM" });
    const comic = { ...entry("comic-a", at(MINUTE), 3), chapterNumber: 10.5 };
    const album = {
      slug: "an-album",
      chapterNumber: 1,
      page: 1,
      updatedAt: at(2 * MINUTE),
    };
    const expected = [
      { ...comic, titleName: "Name of comic-a", type: "COMIC" },
      { ...album, titleName: "Name of an-album", type: "ALBUM" },
    ];
    expect(await merge([comic, album])).toEqual(expected);
    // From the database too, without sending anything.
    expect(await merge([])).toEqual(expected);
  });

  it("keeps the newest view of a title, not the furthest page", async () => {
    await merge([entry("comic-a", at(MINUTE), 5)]);
    expect(await merge([entry("comic-a", at(DAY), 8)])).toMatchObject([
      { page: 5, updatedAt: at(MINUTE) },
    ]);
    expect(await merge([entry("comic-a", at(0), 1)])).toMatchObject([
      { page: 1, updatedAt: at(0) },
    ]);
  });

  it("counts a time in the future as now, so it cannot block later saves", async () => {
    expect(await merge([entry("comic-a", at(-DAY), 5)])).toMatchObject([
      { page: 5, updatedAt: at(0) },
    ]);
    const later = new Date(NOW.getTime() + MINUTE);
    expect(
      await merge([entry("comic-a", later.getTime(), 6)], later),
    ).toMatchObject([{ page: 6, updatedAt: later.getTime() }]);
  });

  it("accepts a time too large for a date", async () => {
    expect(
      await merge([entry("comic-a", Number.MAX_SAFE_INTEGER)]),
    ).toMatchObject([{ updatedAt: at(0) }]);
  });

  it("stores the newest when a title is sent twice", async () => {
    expect(
      await merge([
        entry("comic-a", at(3 * MINUTE), 3),
        entry("comic-a", at(MINUTE), 1),
        entry("comic-a", at(2 * MINUTE), 2),
      ]),
    ).toMatchObject([{ page: 1, updatedAt: at(MINUTE) }]);
  });

  it("survives two devices that save at the same moment", async () => {
    const slugs = Array.from({ length: 50 }, (_, i) => `many-${i}`);
    await addTitles(slugs);
    // Each device is newer for every second title.
    const phone = slugs.map((slug, i) =>
      entry(slug, at(i % 2 ? MINUTE : 2 * MINUTE), i % 2 ? 1 : 2),
    );
    const laptop = slugs
      .map((slug, i) =>
        entry(slug, at(i % 2 ? 2 * MINUTE : MINUTE), i % 2 ? 2 : 1),
      )
      .reverse();
    // Once with no rows yet, and once more with all of them there.
    for (let round = 0; round < 2; round++) {
      await Promise.all([merge(phone), merge(laptop)]);
      const saved = await merge([]);
      expect(saved).toHaveLength(slugs.length);
      expect(saved.every((e) => e.updatedAt === at(MINUTE))).toBe(true);
      expect(saved.every((e) => e.page === 1)).toBe(true);
    }
  });

  it("ignores titles that do not exist or are not published", async () => {
    await addTitles(["a-draft"], { status: "DRAFT" });
    expect(
      await merge([
        entry("no-such-title", at(0)),
        entry("a-draft", at(0)),
        entry("comic-a", at(0)),
      ]),
    ).toMatchObject([{ slug: "comic-a" }]);
    expect(await db.progress.count()).toBe(1);
  });

  it("hides an unpublished title and shows it again later", async () => {
    await merge([entry("comic-a", at(0), 4)]);
    const setStatus = (status: "READY" | "PUBLISHED") =>
      db.title.update({ where: { slug: "comic-a" }, data: { status } });
    await setStatus("READY");
    expect(await merge([])).toEqual([]);
    await setStatus("PUBLISHED");
    expect(await merge([])).toMatchObject([{ slug: "comic-a", page: 4 }]);
  });

  it("gives the newest 50, newest first", async () => {
    const slugs = Array.from({ length: 60 }, (_, i) => `many-${i}`);
    await addTitles(slugs);
    const all = slugs.map((slug, i) => entry(slug, at(i * MINUTE)));
    await merge(all.slice(30));
    const saved = await merge(all.slice(0, 30));
    expect(saved.map((e) => e.slug)).toEqual(slugs.slice(0, 50));
  });

  it("keeps each friend's history apart", async () => {
    await merge([entry("comic-a", at(0), 4)]);
    expect(await mergeUserProgress(otherId, [], db, NOW)).toEqual([]);
    await mergeUserProgress(otherId, [entry("comic-a", at(0), 7)], db, NOW);
    expect(await merge([])).toMatchObject([{ page: 4 }]);
  });
});
