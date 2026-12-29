import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NO_EDIT } from "@/lib/photo-edit";
import { editPhoto } from "@/server/admin/photo-edits";
import {
  deletePhoto,
  reorderPhotos,
  setCoverPhoto,
} from "@/server/admin/photos";
import { releaseTitle } from "@/server/admin/release";
import { getTitleBySlug, listTitles } from "@/server/catalog/queries";
import { db } from "@/server/db/client";
import { log } from "@/server/log";
import { imageBucket } from "@/server/storage/image-bucket";
import { photoKeys } from "@/server/storage/keys";
import { createLocalDriver } from "@/server/storage/local-driver";
import { StorageError, type StorageService } from "@/server/storage/types";
import { cleanDatabase } from "../../../test/clean-database";
import { addCoverColors, addMissingCoverColors } from "./cover-colors";
import { waitForDeletions } from "./deletions";

const RED = "#ff0000";
const GREEN = "#00ff00";
const BLUE = "#0000ff";
const SLUG = "colours";

let root: string;
let storage: StorageService;
let failures: Map<string, number>;
let logged: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  await cleanDatabase(db);
  root = await mkdtemp(join(tmpdir(), "os-colors-"));
  storage = createLocalDriver({
    rootDir: root,
    baseUrl: "http://localhost:3000",
    secret: "s".repeat(32),
  });
  failures = new Map();
  logged = vi.spyOn(log, "error").mockImplementation(() => {});
  vi.spyOn(log, "info").mockImplementation(() => {});
});
afterEach(async () => {
  await waitForDeletions();
  vi.restoreAllMocks();
  await rm(root, { recursive: true, force: true });
});

const run = () => addMissingCoverColors({ db, storage }, failures);

/** A one-coloured picture, without loss so that the colour stays exact. */
const picture = (background: string) =>
  sharp({ create: { width: 60, height: 90, channels: 3, background } })
    .webp({ lossless: true })
    .toBuffer();

async function store(key: string, colour: string, ownerOnly = false) {
  const data = await picture(colour);
  await storage.put(imageBucket({ ownerOnly }), key, data, "image/webp");
  return key;
}

async function makeComic(coverKey: string | null, data: object = {}) {
  const base = { type: "COMIC", name: "Colours", slug: SLUG } as const;
  return (await db.title.create({ data: { ...base, coverKey, ...data } })).id;
}

/** A published album; every photo has one colour. */
async function makeAlbum(colours: string[]) {
  const album = await db.title.create({
    data: {
      type: "ALBUM",
      name: "Colours",
      slug: SLUG,
      status: "PUBLISHED",
      publishedAt: new Date(),
      ageRating: "ALL",
      rightsNote: "Original work",
    },
  });
  const ids: string[] = [];
  for (const [index, colour] of colours.entries()) {
    const id = `photo${index}`;
    const keys = photoKeys(album.id, id, "run");
    await store(keys.imageKey, colour);
    await store(keys.thumbKey, colour);
    await db.photo.create({
      data: {
        id,
        titleId: album.id,
        position: index + 1,
        status: "READY",
        width: 60,
        height: 90,
        ...keys,
      },
    });
    ids.push(id);
  }
  return { id: album.id, ids };
}

const saved = (id: string) =>
  db.title.findUniqueOrThrow({
    where: { id },
    select: { coverColors: true, coverColorsKey: true },
  });
const firstColour = async (id: string) => (await saved(id)).coverColors[0];
/** What a reader gets. */
const light = async () => (await getTitleBySlug(SLUG))!.light;

describe("one cover", () => {
  it("gets its colours and remembers the picture", async () => {
    const id = await makeComic(await store("covers/a/1.webp", RED));
    await run();
    expect(await saved(id)).toEqual({
      coverColors: [RED, RED, RED],
      coverColorsKey: "covers/a/1.webp",
    });
  });

  it("is read once", async () => {
    await makeComic(await store("covers/a/1.webp", RED));
    const get = vi.spyOn(storage, "get");
    await run();
    await run();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("is read again after another cover was saved", async () => {
    const id = await makeComic(await store("covers/a/1.webp", RED));
    await run();
    const coverKey = await store("covers/a/2.webp", BLUE);
    await db.title.update({ where: { id }, data: { coverKey } });
    await addCoverColors(id, { db, storage }, failures);
    expect(await firstColour(id)).toBe(BLUE);
  });

  it("changes only the title that was asked for", async () => {
    const id = await makeComic(await store("covers/a/1.webp", RED));
    const other = await makeComic(await store("covers/b/1.webp", RED), {
      slug: "other",
    });
    await addCoverColors(id, { db, storage }, failures);
    expect(await firstColour(id)).toBe(RED);
    expect(await firstColour(other)).toBeUndefined();
  });

  it("does nothing without a cover or for a deleted title", async () => {
    const id = await makeComic(null);
    const get = vi.spyOn(storage, "get");
    await run();
    await addCoverColors("gone", { db, storage }, failures);
    expect(await saved(id)).toEqual({ coverColors: [], coverColorsKey: null });
    expect(get).not.toHaveBeenCalled();
  });
});

describe("an album", () => {
  it("follows its first photo, its chosen photo and a delete", async () => {
    const { id, ids } = await makeAlbum([RED, GREEN, BLUE]);
    await run();
    expect(await firstColour(id)).toBe(RED);

    await setCoverPhoto({ id: ids[2]! }, db);
    expect(await light()).toBeNull();
    await run();
    expect(await firstColour(id)).toBe(BLUE);

    await deletePhoto({ id: ids[2]! }, db, storage);
    await run();
    expect(await firstColour(id)).toBe(RED);
  });

  it("follows a new order", async () => {
    const { id, ids } = await makeAlbum([RED, GREEN]);
    await run();
    await reorderPhotos({ titleId: id, ids: [ids[1]!, ids[0]!] }, db);
    expect(await light()).toBeNull();
    await run();
    expect(await firstColour(id)).toBe(GREEN);
  });

  it("follows an edit of its cover", async () => {
    const { id, ids } = await makeAlbum([RED]);
    await run();
    const { coverColorsKey } = await saved(id);
    await editPhoto(
      { id: ids[0]!, edit: { ...NO_EDIT, turns: 1 } },
      db,
      storage,
    );
    expect(await light()).toBeNull();
    await run();
    expect((await saved(id)).coverColorsKey).not.toBe(coverColorsKey);
    expect(await light()).not.toBeNull();
  });
});

describe("an owner-only title", () => {
  it("gets colours from the private bucket, and no reader sees them", async () => {
    const key = await store("covers/a/1.webp", RED, true);
    const id = await makeComic(key, { ownerOnly: true });
    await run();
    expect(await firstColour(id)).toBe(RED);
    expect(await getTitleBySlug(SLUG)).toBeNull();
    expect((await listTitles({})).items).toEqual([]);
  });

  it("gets them again when it is made public", async () => {
    const key = await store("covers/a/1.webp", RED, true);
    const id = await makeComic(key, { ownerOnly: true });
    await run();
    expect(await releaseTitle(id, db, storage)).toMatchObject({ ok: true });
    await run();
    const { coverKey, coverColorsKey } = await db.title.findUniqueOrThrow({
      where: { id },
    });
    expect(coverKey).not.toBe(key);
    expect(coverColorsKey).toBe(coverKey);
  });
});

describe("when something is wrong", () => {
  it("tries a broken picture three times, then a new cover at once", async () => {
    const broken = "covers/a/broken.webp";
    await storage.put("public", broken, Buffer.from("text"), "image/webp");
    const id = await makeComic(broken);
    const get = vi.spyOn(storage, "get");
    for (let i = 0; i < 5; i++) await run();
    expect(get).toHaveBeenCalledTimes(3);
    expect(logged).toHaveBeenCalledWith("cover.colors_failed", {
      titleId: id,
      error: expect.any(Error),
    });

    const coverKey = await store("covers/a/2.webp", RED);
    await db.title.update({ where: { id }, data: { coverKey } });
    await run();
    expect(await firstColour(id)).toBe(RED);
  });

  it("goes on with the next title after a missing file", async () => {
    await makeComic("covers/a/missing.webp");
    const id = await makeComic(await store("covers/b/1.webp", RED), {
      slug: "other",
    });
    await run();
    expect(await firstColour(id)).toBe(RED);
  });

  it("does not give up on a cover while storage is down", async () => {
    const id = await makeComic(await store("covers/a/1.webp", RED));
    const get = vi
      .spyOn(storage, "get")
      .mockRejectedValue(new StorageError("request_failed"));
    for (let i = 0; i < 5; i++) await expect(run()).rejects.toThrow();
    get.mockRestore();
    await run();
    expect(await firstColour(id)).toBe(RED);
  });
});

it("never sends the key of the picture to a page", async () => {
  await makeAlbum([RED]);
  await run();
  const [item] = (await listTitles({})).items;
  expect(item!.light).toHaveLength(3);
  expect(item).not.toHaveProperty("coverColors");
  expect(item).not.toHaveProperty("coverColorsKey");
});
