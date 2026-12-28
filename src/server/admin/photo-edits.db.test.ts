import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FILTERS, NO_EDIT, parsePhotoEdit } from "@/lib/photo-edit";
import { db } from "@/server/db/client";
import { waitForDeletions } from "@/server/jobs/deletions";
import { imageBucket } from "@/server/storage/image-bucket";
import { photoKeys } from "@/server/storage/keys";
import { createLocalDriver } from "@/server/storage/local-driver";
import { StorageError, type StorageService } from "@/server/storage/types";
import { fakeVideo } from "../../../test/fixtures/fake-video";
import { cleanDatabase } from "../../../test/clean-database";
import { makeImage } from "../../../test/fixtures/images";
import { editPhoto, photoSource } from "./photo-edits";
import { deletePhoto, movePhoto } from "./photos";
import { releaseTitle } from "./release";
import { deleteTitle } from "./titles";

const ID = "p1";
const TURNED = { ...NO_EDIT, turns: 1 };
const HALF = {
  ...NO_EDIT,
  crop: { left: 0, top: 0, width: 0.5, height: 1 },
  tone: FILTERS.clear,
};

let root: string;
let storage: StorageService;
/** The large file every photo here starts with: 60 x 40. */
let original: Buffer;

beforeEach(async () => {
  await cleanDatabase(db);
  root = await mkdtemp(join(tmpdir(), "os-edits-"));
  storage = createLocalDriver({
    rootDir: root,
    baseUrl: "http://localhost:3000",
    secret: "s".repeat(32),
  });
  original = await makeImage({ width: 60, height: 40, format: "webp" });
});
afterEach(async () => {
  // Nothing stays on the list when storage works.
  await waitForDeletions();
  expect(await db.pendingDeletion.count()).toBe(0);
  await rm(root, { recursive: true, force: true });
});

/** Names of the files in a bucket. */
async function files(bucket: "private" | "public"): Promise<string[]> {
  await waitForDeletions();
  const all = await readdir(join(root, bucket), { recursive: true }).catch(
    () => [] as string[],
  );
  return all
    .filter((name) => name.endsWith(".webp"))
    .map((name) => name.split(/[\\/]/).at(-1)!)
    .sort();
}

/** An album with one processed photo, which is also the chosen cover. */
async function makePhoto({ ownerOnly = false, slug = "a" } = {}) {
  const { id: titleId } = await db.title.create({
    data: { type: "ALBUM", name: "A", slug, ownerOnly },
  });
  const keys = photoKeys(titleId, ID, "first");
  const bucket = imageBucket({ ownerOnly });
  await storage.put(bucket, keys.imageKey, original, "image/webp");
  await storage.put(bucket, keys.thumbKey, original, "image/webp");
  await db.photo.create({
    data: {
      id: ID,
      titleId,
      position: 1,
      status: "READY",
      width: 60,
      height: 40,
      ...keys,
    },
  });
  await db.title.update({
    where: { id: titleId },
    data: { coverKey: keys.thumbKey },
  });
  return titleId;
}

const row = () =>
  db.photo.findUniqueOrThrow({ where: { id: ID }, include: { title: true } });
const edit = (settings: typeof NO_EDIT, store = storage) =>
  editPhoto({ id: ID, edit: settings }, db, store);

describe("editPhoto", () => {
  it("replaces the files, and puts the unedited one aside in private", async () => {
    const titleId = await makePhoto();
    const before = await row();
    expect(await edit(TURNED)).toEqual({ ok: true, data: { titleId } });

    const after = await row();
    expect(after).toMatchObject({ status: "READY", width: 40, height: 60 });
    expect(after.imageKey).not.toBe(before.imageKey);
    expect(after.title.coverKey).toBe(after.thumbKey);
    expect(parsePhotoEdit(after.edit)).toEqual(TURNED);
    const large = await storage.get("public", after.imageKey!, 1e6);
    expect(await sharp(large).metadata()).toMatchObject({
      width: 40,
      height: 60,
    });
    expect(await storage.get("private", after.uneditedKey!, 1e6)).toEqual(
      original,
    );
    expect(await files("public")).toEqual(["large.webp", "thumb.webp"]);
    expect(await files("private")).toEqual(["unedited.webp"]);
  });

  it("starts again from the unedited file, not from the last edit", async () => {
    await makePhoto();
    await edit(TURNED);
    const { uneditedKey } = await row();
    expect((await edit(HALF)).ok).toBe(true);
    const after = await row();
    expect(after).toMatchObject({ width: 30, height: 40, uneditedKey });
    expect(await photoSource(ID, db, storage)).toEqual(original);
    expect(await files("public")).toHaveLength(2);
    expect(await files("private")).toHaveLength(1);
  });

  it("brings the unedited file back", async () => {
    await makePhoto();
    await edit(HALF);
    expect((await edit(NO_EDIT)).ok).toBe(true);
    const after = await row();
    expect(after).toMatchObject({
      width: 60,
      height: 40,
      uneditedKey: null,
      edit: null,
    });
    expect(after.title.coverKey).toBe(after.thumbKey);
    expect(await storage.get("public", after.imageKey!, 1e6)).toEqual(original);
    expect(await files("public")).toHaveLength(2);
    expect(await files("private")).toEqual([]);
  });

  it("does nothing for a photo that stays as it is", async () => {
    await makePhoto();
    const before = await row();
    expect((await edit(NO_EDIT)).ok).toBe(true);
    expect(await row()).toEqual(before);
  });

  it("leaves another cover alone", async () => {
    const titleId = await makePhoto();
    await db.title.update({
      where: { id: titleId },
      data: { coverKey: "albums/other.webp" },
    });
    await edit(TURNED);
    expect((await row()).title.coverKey).toBe("albums/other.webp");
  });

  it("keeps everything of an owner-only album private", async () => {
    await makePhoto({ ownerOnly: true });
    expect((await edit(TURNED)).ok).toBe(true);
    expect(await files("public")).toEqual([]);
    expect(await files("private")).toHaveLength(3);
  });

  it("lets only one of two edits at once through, without leftovers", async () => {
    await makePhoto();
    const results = await Promise.all([edit(TURNED), edit(HALF)]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results).toContainEqual({ ok: false, error: "photo_changed" });
    expect(await files("public")).toHaveLength(2);
    expect(await files("private")).toEqual(["unedited.webp"]);
    const { uneditedKey } = await row();
    expect(await storage.get("private", uneditedKey!, 1e6)).toEqual(original);
  });

  it("is refused when the album became public meanwhile", async () => {
    const titleId = await makePhoto({ ownerOnly: true });
    let release: Promise<unknown> | undefined;
    const slow: StorageService = {
      ...storage,
      put: async (...args) => {
        release ??= releaseTitle(titleId, db, storage);
        await release;
        return storage.put(...args);
      },
    };
    expect(await edit(TURNED, slow)).toEqual({
      ok: false,
      error: "photo_changed",
    });
    expect(await files("public")).toHaveLength(2);
    expect(await files("private")).toEqual([]);
  });

  it("changes nothing when storage fails halfway", async () => {
    await makePhoto();
    const before = await row();
    let puts = 0;
    const broken: StorageService = {
      ...storage,
      put: async (...args) => {
        if (++puts === 2) throw new StorageError("request_failed");
        return storage.put(...args);
      },
    };
    expect(await edit(TURNED, broken)).toEqual({
      ok: false,
      error: "storage",
    });
    expect(await row()).toEqual(before);
    expect(await files("public")).toHaveLength(2);
    expect(await files("private")).toEqual([]);
  });

  it("refuses a photo that is missing or not processed", async () => {
    expect(await edit(TURNED)).toEqual({ ok: false, error: "not_found" });
    await makePhoto();
    await db.photo.update({ where: { id: ID }, data: { status: "FAILED" } });
    expect(await edit(TURNED)).toEqual({ ok: false, error: "wrong_status" });
    expect(await photoSource(ID, db, storage)).toBeNull();
  });
});

describe("an edited photo", () => {
  it("takes its unedited file along when it is deleted", async () => {
    await makePhoto();
    await edit(TURNED);
    expect((await deletePhoto({ id: ID }, db, storage)).ok).toBe(true);
    expect(await files("public")).toEqual([]);
    expect(await files("private")).toEqual([]);
  });

  it("goes with its album", async () => {
    const titleId = await makePhoto();
    await edit(TURNED);
    await deleteTitle(titleId, db, storage, fakeVideo().service);
    expect(await files("public")).toEqual([]);
    expect(await files("private")).toEqual([]);
  });

  it("can still be edited in another album", async () => {
    await makePhoto();
    await edit(TURNED);
    const other = await db.title.create({
      data: { type: "ALBUM", name: "B", slug: "b" },
    });
    await movePhoto({ id: ID, titleId: other.id }, db);
    expect(await edit(NO_EDIT)).toEqual({
      ok: true,
      data: { titleId: other.id },
    });
    expect(await row()).toMatchObject({ width: 60, uneditedKey: null });
  });

  it("keeps its unedited file private when the album becomes public", async () => {
    const titleId = await makePhoto({ ownerOnly: true });
    await edit(TURNED);
    expect((await releaseTitle(titleId, db, storage)).ok).toBe(true);
    expect(await files("public")).toEqual(["large.webp", "thumb.webp"]);
    expect(await files("private")).toEqual(["unedited.webp"]);
    expect((await edit(NO_EDIT)).ok).toBe(true);
    const { imageKey } = await row();
    expect(await storage.get("public", imageKey!, 1e6)).toEqual(original);
    expect(await files("private")).toEqual([]);
  });
});
