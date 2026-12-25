import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { autoCoverKey, isAutoCoverKey, pageKey } from "@/server/storage/keys";
import { createLocalDriver } from "@/server/storage/local-driver";
import { StorageError, type StorageService } from "@/server/storage/types";
import { cleanDatabase } from "../../../test/clean-database";
import { releaseTitle } from "./release";
import { setTitlePublished } from "./titles";

let root: string;
let storage: StorageService;

beforeEach(async () => {
  await cleanDatabase(db);
  root = await mkdtemp(join(tmpdir(), "os-release-"));
  storage = createLocalDriver({
    rootDir: root,
    baseUrl: "http://localhost:3000",
    secret: "s".repeat(32),
  });
});
afterEach(() => rm(root, { recursive: true, force: true }));

/** Files in a bucket, without the folders. */
async function files(bucket: "private" | "public"): Promise<string[]> {
  const all = await readdir(join(root, bucket), { recursive: true }).catch(
    () => [] as string[],
  );
  return all.filter((name) => name.endsWith(".webp"));
}

/** An owner-only comic with a cover and one chapter of three pages. */
async function makeAlbum(
  status: "READY" | "PROCESSING" = "READY",
): Promise<string> {
  const title = await db.title.create({
    data: {
      type: "COMIC",
      name: "Album",
      slug: "album",
      ownerOnly: true,
      ageRating: "AGE_18",
      rightsNote: "Original work",
      chapters: { create: { number: 1, status } },
    },
    include: { chapters: true },
  });
  const chapterId = title.chapters[0]!.id;
  const coverKey = autoCoverKey(title.id, "old");
  await db.title.update({ where: { id: title.id }, data: { coverKey } });
  await storage.put("private", coverKey, Buffer.from("cover"), "image/webp");
  for (const position of [1, 2, 3]) {
    const imageKey = pageKey(title.id, chapterId, "old", position);
    await storage.put(
      "private",
      imageKey,
      Buffer.from(`page ${position}`),
      "image/webp",
    );
    await db.page.create({
      data: { chapterId, position, imageKey, width: 1, height: 1 },
    });
  }
  return title.id;
}

const titleRow = (id: string) =>
  db.title.findUniqueOrThrow({
    where: { id },
    include: {
      chapters: { include: { pages: { orderBy: { position: "asc" } } } },
    },
  });

/** Every image the title names can be read from the public bucket. */
async function expectPublic(id: string) {
  const title = await titleRow(id);
  expect(title.ownerOnly).toBe(false);
  expect(isAutoCoverKey(title.coverKey!)).toBe(true);
  const read = (key: string) => storage.get("public", key, 100).then(String);
  expect(await read(title.coverKey!)).toBe("cover");
  const pages = title.chapters.flatMap((chapter) => chapter.pages);
  expect(await Promise.all(pages.map((p) => read(p.imageKey)))).toEqual([
    "page 1",
    "page 2",
    "page 3",
  ]);
  expect(await files("public")).toHaveLength(4);
  expect(await files("private")).toEqual([]);
}

/** Nothing has changed, and nothing is left where anyone could open it. */
async function expectPrivate(id: string) {
  expect((await titleRow(id)).ownerOnly).toBe(true);
  expect(await files("public")).toEqual([]);
  expect((await files("private")).length).toBeGreaterThanOrEqual(4);
}

describe("releaseTitle", () => {
  it("moves the images and lets the title be published", async () => {
    const id = await makeAlbum();
    expect(await releaseTitle(id, db, storage)).toEqual({
      ok: true,
      data: null,
    });
    await expectPublic(id);
    expect(await setTitlePublished(id, true, db)).toMatchObject({ ok: true });
  });

  it("keeps the mark when a copy fails half way", async () => {
    const id = await makeAlbum();
    let puts = 0;
    const failing: StorageService = {
      ...storage,
      put: async (...args) => {
        if (++puts === 3) throw new StorageError("request_failed");
        return storage.put(...args);
      },
    };
    expect(await releaseTitle(id, db, failing)).toEqual({
      ok: false,
      error: "storage",
    });
    await expectPrivate(id);
  });

  it("is refused while a chapter or the video is being processed", async () => {
    const album = await makeAlbum("PROCESSING");
    expect(await releaseTitle(album, db, storage)).toEqual({
      ok: false,
      error: "wrong_status",
    });
    await expectPrivate(album);

    const clip = await db.title.create({
      data: {
        type: "VIDEO",
        name: "Clip",
        slug: "clip",
        ownerOnly: true,
        video: { create: { status: "PROCESSING", bunnyVideoId: "v" } },
      },
    });
    expect(await releaseTitle(clip.id, db, storage)).toMatchObject({
      ok: false,
      error: "wrong_status",
    });
  });

  it("is refused for a title without the mark, and for a missing one", async () => {
    const { id } = await db.title.create({
      data: { type: "COMIC", name: "T", slug: "t" },
    });
    expect(await releaseTitle(id, db, storage)).toMatchObject({
      error: "wrong_status",
    });
    expect(await releaseTitle("missing", db, storage)).toMatchObject({
      error: "not_found",
    });
  });

  it("is refused for an album, whose photos it would leave behind", async () => {
    const { id } = await db.title.create({
      data: { type: "ALBUM", name: "A", slug: "a", ownerOnly: true },
    });
    expect(await releaseTitle(id, db, storage)).toEqual({
      ok: false,
      error: "wrong_status",
    });
    expect((await titleRow(id)).ownerOnly).toBe(true);
  });

  it("gives up when an image changes while the others are copied", async () => {
    const id = await makeAlbum();
    const changing: StorageService = {
      ...storage,
      put: vi.fn(async (...args: Parameters<StorageService["put"]>) => {
        await db.title.update({
          where: { id },
          data: { coverKey: `covers/${id}/new.webp` },
        });
        return storage.put(...args);
      }),
    };
    expect(await releaseTitle(id, db, changing)).toMatchObject({
      error: "wrong_status",
    });
    await expectPrivate(id);
  });

  it("loses no image when the button is pressed twice", async () => {
    const id = await makeAlbum();
    const results = await Promise.all([
      releaseTitle(id, db, storage),
      releaseTitle(id, db, storage),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    await expectPublic(id);
  });
});
