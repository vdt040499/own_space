import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_PHOTOS_PER_ALBUM } from "@/lib/image-limits";
import { db } from "@/server/db/client";
import { waitForDeletions } from "@/server/jobs/deletions";
import { newPhotoUploadKey, newUploadKey } from "@/server/storage/keys";
import { createLocalDriver } from "@/server/storage/local-driver";
import type { StorageService } from "@/server/storage/types";
import { cleanDatabase } from "../../../test/clean-database";
import { lockTitle } from "./lock-title";
import {
  addPhotos,
  deletePhoto,
  listAttentionAlbums,
  listOtherAlbums,
  movePhoto,
  reorderPhotos,
  requestPhotoUploads,
  retryPhoto,
  setCoverPhoto,
} from "./photos";

let root: string;
let storage: StorageService;
const enqueue = vi.fn();
const deps = { db, enqueue };

beforeEach(async () => {
  await cleanDatabase(db);
  enqueue.mockReset();
  root = await mkdtemp(join(tmpdir(), "os-photos-"));
  storage = createLocalDriver({
    rootDir: root,
    baseUrl: "http://localhost:3000",
    secret: "s".repeat(32),
  });
});
afterEach(async () => {
  // Nothing stays on the list when storage works.
  await waitForDeletions();
  expect(await db.pendingDeletion.count()).toBe(0);
  await rm(root, { recursive: true, force: true });
});

const makeAlbum = (extra: object = {}) =>
  db.title.create({
    data: { type: "ALBUM", name: "A", slug: "a", ...extra },
  });
const PUBLISHED = {
  status: "PUBLISHED",
  ageRating: "ALL",
  rightsNote: "Original work by the owner",
} as const;

/** READY photos named p1, p2, … with their files in storage. */
async function addReady(titleId: string, count: number) {
  for (let n = 1; n <= count; n++) {
    const files = { imageKey: `albums/p${n}-l`, thumbKey: `albums/p${n}-t` };
    await storage.put("public", files.imageKey, Buffer.from("l"), "image/webp");
    await storage.put("public", files.thumbKey, Buffer.from("t"), "image/webp");
    await db.photo.create({
      data: {
        id: `p${n}`,
        titleId,
        position: n,
        status: "READY",
        width: 3,
        height: 2,
        ...files,
      },
    });
  }
}

const order = async (titleId: string) =>
  (
    await db.photo.findMany({
      where: { titleId },
      orderBy: { position: "asc" },
      select: { id: true },
    })
  ).map((photo) => photo.id);

const FILE = { name: "a.jpg", size: 10, type: "image/jpeg" } as const;

describe("requestPhotoUploads", () => {
  it("signs one upload per file, under this album", async () => {
    const album = await makeAlbum();
    const result = await requestPhotoUploads(
      { titleId: album.id, files: [FILE, { ...FILE, type: "image/png" }] },
      db,
      storage,
    );
    if (!result.ok) throw new Error(result.error);
    const keys = result.data.uploads.map((upload) => upload.key);
    expect(keys[0]).toMatch(
      new RegExp(`^uploads/albums/${album.id}/.+\\.jpg$`),
    );
    expect(keys[1]).toMatch(/\.png$/);
  });

  it("refuses a comic and a missing title", async () => {
    const comic = await db.title.create({
      data: { type: "COMIC", name: "C", slug: "c" },
    });
    for (const titleId of [comic.id, "missing"]) {
      expect(
        await requestPhotoUploads({ titleId, files: [FILE] }, db, storage),
      ).toEqual({ ok: false, error: "not_found" });
    }
  });

  it("refuses files that do not fit in the album", async () => {
    const album = await makeAlbum();
    await db.photo.createMany({
      data: Array.from({ length: MAX_PHOTOS_PER_ALBUM - 1 }, (_, i) => ({
        titleId: album.id,
        position: i + 1,
      })),
    });
    const ask = (count: number) =>
      requestPhotoUploads(
        { titleId: album.id, files: Array(count).fill(FILE) },
        db,
        storage,
      );
    expect(await ask(2)).toEqual({ ok: false, error: "too_many_photos" });
    expect((await ask(1)).ok).toBe(true);
  });
});

describe("addPhotos", () => {
  it("adds photos at the end, in order, and queues each one", async () => {
    const album = await makeAlbum();
    await addReady(album.id, 2);
    const keys = [1, 2, 3].map(() => newPhotoUploadKey(album.id, "jpg"));
    expect(await addPhotos({ titleId: album.id, keys }, deps)).toEqual({
      ok: true,
      data: null,
    });
    const added = await db.photo.findMany({
      where: { titleId: album.id, status: "PROCESSING" },
      orderBy: { position: "asc" },
    });
    expect(added.map((p) => p.sourceKey)).toEqual(keys);
    expect(added.map((p) => p.position)).toEqual([3, 4, 5]);
    expect(enqueue.mock.calls.flat()).toEqual(added.map((p) => p.id));
  });

  it("gives two batches sent at once different positions", async () => {
    const album = await makeAlbum();
    const batch = () =>
      addPhotos(
        {
          titleId: album.id,
          keys: [1, 2, 3].map(() => newPhotoUploadKey(album.id, "jpg")),
        },
        deps,
      );
    await Promise.all([batch(), batch()]);
    const photos = await db.photo.findMany({
      orderBy: { position: "asc" },
    });
    expect(photos.map((p) => p.position)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("works on a published album", async () => {
    const album = await makeAlbum(PUBLISHED);
    const keys = [newPhotoUploadKey(album.id, "jpg")];
    expect((await addPhotos({ titleId: album.id, keys }, deps)).ok).toBe(true);
  });

  it("refuses keys the server did not issue for this album", async () => {
    const album = await makeAlbum();
    for (const key of [
      newPhotoUploadKey("other", "jpg"),
      newUploadKey(album.id, "jpg"),
      `uploads/albums/${album.id}/../../secret.jpg`,
    ]) {
      expect(
        await addPhotos({ titleId: album.id, keys: [key] }, deps),
      ).toMatchObject({ ok: false, error: "invalid" });
    }
    expect(await db.photo.count()).toBe(0);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("refuses the same upload twice, a full album and a comic", async () => {
    const album = await makeAlbum();
    const keys = [newPhotoUploadKey(album.id, "jpg")];
    await addPhotos({ titleId: album.id, keys }, deps);
    expect(await addPhotos({ titleId: album.id, keys }, deps)).toEqual({
      ok: false,
      error: "conflict",
    });

    await db.photo.createMany({
      data: Array.from({ length: MAX_PHOTOS_PER_ALBUM - 1 }, (_, i) => ({
        titleId: album.id,
        position: i + 2,
      })),
    });
    expect(
      await addPhotos(
        { titleId: album.id, keys: [newPhotoUploadKey(album.id, "jpg")] },
        deps,
      ),
    ).toEqual({ ok: false, error: "too_many_photos" });

    const comic = await db.title.create({
      data: { type: "COMIC", name: "C", slug: "c" },
    });
    expect(
      await addPhotos(
        { titleId: comic.id, keys: [newPhotoUploadKey(comic.id, "jpg")] },
        deps,
      ),
    ).toEqual({ ok: false, error: "not_found" });
  });
});

describe("retryPhoto", () => {
  it("queues a failed photo that still has its original", async () => {
    const album = await makeAlbum();
    const failed = {
      titleId: album.id,
      status: "FAILED",
      error: "{}",
    } as const;
    await db.photo.createMany({
      data: [
        { ...failed, id: "kept", position: 1, sourceKey: "k" },
        { ...failed, id: "lost", position: 2 },
      ],
    });
    expect(await retryPhoto({ id: "kept" }, deps)).toEqual({
      ok: true,
      data: { titleId: album.id },
    });
    expect(enqueue).toHaveBeenCalledExactlyOnceWith("kept");
    expect(await db.photo.findUnique({ where: { id: "kept" } })).toMatchObject({
      status: "PROCESSING",
      error: null,
    });
    // Pressed twice, and a photo with nothing to convert.
    for (const id of ["kept", "lost"]) {
      expect(await retryPhoto({ id }, deps)).toEqual({
        ok: false,
        error: "wrong_status",
      });
    }
    expect(await retryPhoto({ id: "missing" }, deps)).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});

describe("deletePhoto", () => {
  it("deletes the photo with its files", async () => {
    const album = await makeAlbum();
    await addReady(album.id, 2);
    expect(await deletePhoto({ id: "p1" }, db, storage)).toEqual({
      ok: true,
      data: { titleId: album.id },
    });
    expect(await order(album.id)).toEqual(["p2"]);
    await waitForDeletions();
    expect(await storage.head("public", "albums/p1-l")).toBeNull();
    expect(await storage.head("public", "albums/p1-t")).toBeNull();
    expect(await storage.head("public", "albums/p2-l")).not.toBeNull();
  });

  it("forgets the cover when the cover photo is deleted, and only then", async () => {
    const album = await makeAlbum({ coverKey: "albums/p2-t" });
    await addReady(album.id, 3);
    const cover = async () =>
      (await db.title.findUniqueOrThrow({ where: { id: album.id } })).coverKey;
    await deletePhoto({ id: "p1" }, db, storage);
    expect(await cover()).toBe("albums/p2-t");
    await deletePhoto({ id: "p2" }, db, storage);
    expect(await cover()).toBeNull();
  });

  it("keeps the last processed photo of a published album", async () => {
    const album = await makeAlbum(PUBLISHED);
    await addReady(album.id, 2);
    await db.photo.create({
      data: { id: "bad", titleId: album.id, position: 9, status: "FAILED" },
    });
    // Two requests at once must not both see the other photo.
    const results = await Promise.all(
      ["p1", "p2"].map((id) => deletePhoto({ id }, db, storage)),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results).toContainEqual({ ok: false, error: "last_photo" });
    expect((await deletePhoto({ id: "bad" }, db, storage)).ok).toBe(true);
    expect(await db.photo.count()).toBe(1);
  });

  it("empties an album that is not published", async () => {
    const album = await makeAlbum();
    await addReady(album.id, 1);
    expect((await deletePhoto({ id: "p1" }, db, storage)).ok).toBe(true);
    expect(await deletePhoto({ id: "p1" }, db, storage)).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});

describe("setCoverPhoto", () => {
  it("uses the photo's small file as the cover", async () => {
    const album = await makeAlbum();
    await addReady(album.id, 2);
    expect(await setCoverPhoto({ id: "p2" }, db)).toEqual({
      ok: true,
      data: { titleId: album.id },
    });
    expect(
      (await db.title.findUniqueOrThrow({ where: { id: album.id } })).coverKey,
    ).toBe("albums/p2-t");
  });

  it("refuses a photo that is not processed", async () => {
    const album = await makeAlbum();
    await db.photo.create({
      data: { id: "new", titleId: album.id, position: 1 },
    });
    expect(await setCoverPhoto({ id: "new" }, db)).toEqual({
      ok: false,
      error: "wrong_status",
    });
  });
});

describe("reorderPhotos", () => {
  it("saves the new order", async () => {
    const album = await makeAlbum();
    await addReady(album.id, 3);
    const ids = ["p3", "p1", "p2"];
    expect((await reorderPhotos({ titleId: album.id, ids }, db)).ok).toBe(true);
    expect(await order(album.id)).toEqual(ids);
  });

  it("puts photos the list does not know behind the others", async () => {
    const album = await makeAlbum();
    await addReady(album.id, 4);
    await reorderPhotos({ titleId: album.id, ids: ["p4", "p2"] }, db);
    expect(await order(album.id)).toEqual(["p4", "p2", "p1", "p3"]);
  });

  it("ignores photos of another album", async () => {
    const [album, other] = [
      await makeAlbum(),
      await makeAlbum({ name: "B", slug: "b" }),
    ];
    await addReady(album.id, 2);
    await db.photo.create({
      data: { id: "theirs", titleId: other.id, position: 7 },
    });
    await reorderPhotos({ titleId: album.id, ids: ["theirs", "p2", "p1"] }, db);
    expect(await order(album.id)).toEqual(["p2", "p1"]);
    expect(
      (await db.photo.findUniqueOrThrow({ where: { id: "theirs" } })).position,
    ).toBe(7);
    expect(
      await reorderPhotos({ titleId: album.id, ids: ["theirs"] }, db),
    ).toEqual({ ok: false, error: "not_found" });
  });
});

describe("listAttentionAlbums", () => {
  it("counts failed photos first, then those still processing", async () => {
    const [failed, busy, fine] = [
      await makeAlbum({ name: "Failed", slug: "f" }),
      await makeAlbum({ name: "Busy", slug: "b" }),
      await makeAlbum({ name: "Fine", slug: "g" }),
    ];
    await addReady(fine.id, 1);
    await db.photo.createMany({
      data: [
        { titleId: failed.id, position: 1, status: "FAILED" },
        { titleId: failed.id, position: 2, status: "PROCESSING" },
        { titleId: busy.id, position: 1 },
        { titleId: busy.id, position: 2 },
      ],
    });
    const list = await listAttentionAlbums(db);
    expect(list).toHaveLength(2);
    expect(list).toContainEqual({
      id: failed.id,
      name: "Failed",
      status: "FAILED",
      count: 1,
    });
    expect(list).toContainEqual({
      id: busy.id,
      name: "Busy",
      status: "PROCESSING",
      count: 2,
    });
  });
});

describe("movePhoto", () => {
  const move = (id: string, titleId: string) => movePhoto({ id, titleId }, db);
  const coverOf = async (id: string) =>
    (await db.title.findUniqueOrThrow({ where: { id } })).coverKey;

  /** Album `from` with p1, p2, … and an album `to` with one photo. */
  async function twoAlbums(count: number, from: object = {}) {
    const source = await makeAlbum(from);
    const target = await makeAlbum({ name: "B", slug: "b" });
    await addReady(source.id, count);
    await db.photo.create({
      data: { id: "theirs", titleId: target.id, position: 7 },
    });
    return { source, target };
  }

  it("puts the photo at the end of the other album and keeps its files", async () => {
    const { source, target } = await twoAlbums(3);
    expect(await move("p2", target.id)).toEqual({
      ok: true,
      data: { fromId: source.id },
    });
    expect(await order(source.id)).toEqual(["p1", "p3"]);
    expect(await order(target.id)).toEqual(["theirs", "p2"]);
    expect(
      await db.photo.findUniqueOrThrow({ where: { id: "p2" } }),
    ).toMatchObject({
      position: 8,
      status: "READY",
      imageKey: "albums/p2-l",
      thumbKey: "albums/p2-t",
    });
    expect(await storage.head("public", "albums/p2-l")).not.toBeNull();
  });

  it("forgets the old album's cover when the cover moves, and only then", async () => {
    const { source, target } = await twoAlbums(3, { coverKey: "albums/p2-t" });
    await db.title.update({
      where: { id: target.id },
      data: { coverKey: "albums/own" },
    });
    await move("p1", target.id);
    expect(await coverOf(source.id)).toBe("albums/p2-t");
    await move("p2", target.id);
    expect(await coverOf(source.id)).toBeNull();
    expect(await coverOf(target.id)).toBe("albums/own");
  });

  it("keeps the last processed photo of a published album", async () => {
    const { source, target } = await twoAlbums(2, PUBLISHED);
    await db.photo.create({
      data: { id: "new", titleId: source.id, position: 9 },
    });
    expect((await move("p1", target.id)).ok).toBe(true);
    expect(await move("p2", target.id)).toEqual({
      ok: false,
      error: "last_photo",
    });
    expect(await order(source.id)).toEqual(["p2", "new"]);
  });

  it("stops a delete that was waiting while the photo moved away", async () => {
    const { source, target } = await twoAlbums(2);
    let waiting: ReturnType<typeof deletePhoto> | undefined;
    await db.$transaction(async (tx) => {
      await lockTitle(tx, source.id);
      waiting = deletePhoto({ id: "p1" }, db, storage);
      // Long enough for the delete to read the photo and ask for the lock.
      await new Promise((resolve) => setTimeout(resolve, 300));
      await tx.photo.update({
        where: { id: "p1" },
        data: { titleId: target.id, position: 8 },
      });
    });
    expect(await waiting).toEqual({ ok: false, error: "not_found" });
    expect(await order(target.id)).toEqual(["theirs", "p1"]);
  });

  it("empties an album that is not published", async () => {
    const { source, target } = await twoAlbums(1);
    expect((await move("p1", target.id)).ok).toBe(true);
    expect(await order(source.id)).toEqual([]);
  });

  it("refuses a missing photo, a missing album and a comic", async () => {
    const { source, target } = await twoAlbums(1);
    const comic = await db.title.create({
      data: { type: "COMIC", name: "C", slug: "c" },
    });
    const refused = { ok: false, error: "not_found" };
    expect(await move("missing", target.id)).toEqual(refused);
    expect(await move("p1", "missing")).toEqual(refused);
    expect(await move("p1", comic.id)).toEqual(refused);
    expect(await order(source.id)).toEqual(["p1"]);
  });

  it("never moves a photo between an owner-only album and another", async () => {
    const refused = { ok: false, error: "album_kind" };
    const { source, target } = await twoAlbums(2);
    const mark = (id: string, ownerOnly: boolean) =>
      db.title.update({ where: { id }, data: { ownerOnly } });
    await mark(source.id, true);
    expect(await move("p1", target.id)).toEqual(refused);
    await mark(source.id, false);
    await mark(target.id, true);
    expect(await move("p1", target.id)).toEqual(refused);
    expect(await order(source.id)).toEqual(["p1", "p2"]);
  });

  it("moves a private photo between owner-only albums, and deletes it there", async () => {
    const source = await makeAlbum({ ownerOnly: true });
    const target = await makeAlbum({ name: "B", slug: "b", ownerOnly: true });
    const files = { imageKey: "albums/x-l", thumbKey: "albums/x-t" };
    for (const key of Object.values(files)) {
      await storage.put("private", key, Buffer.from("x"), "image/webp");
    }
    await db.photo.create({
      data: {
        id: "x",
        titleId: source.id,
        position: 1,
        status: "READY",
        width: 3,
        height: 2,
        ...files,
      },
    });
    expect((await move("x", target.id)).ok).toBe(true);
    expect(await storage.head("private", files.imageKey)).not.toBeNull();
    expect((await deletePhoto({ id: "x" }, db, storage)).ok).toBe(true);
    await waitForDeletions();
    for (const key of Object.values(files)) {
      expect(await storage.head("private", key)).toBeNull();
    }
  });

  it("refuses the photo's own album", async () => {
    const { source } = await twoAlbums(1);
    expect(await move("p1", source.id)).toMatchObject({
      ok: false,
      error: "invalid",
    });
  });

  it("refuses a photo that is not processed", async () => {
    const { source } = await twoAlbums(1);
    expect(await move("theirs", source.id)).toEqual({
      ok: false,
      error: "wrong_status",
    });
  });

  it("fills an album up to the limit and no further", async () => {
    const { target } = await twoAlbums(2);
    await db.photo.createMany({
      data: Array.from({ length: MAX_PHOTOS_PER_ALBUM - 2 }, (_, i) => ({
        titleId: target.id,
        position: i + 10,
      })),
    });
    expect((await move("p1", target.id)).ok).toBe(true);
    expect(await move("p2", target.id)).toEqual({
      ok: false,
      error: "too_many_photos",
    });
  });

  it("allows moves in both directions at the same time", async () => {
    const source = await makeAlbum();
    const target = await makeAlbum({ name: "B", slug: "b" });
    await addReady(source.id, 6);
    await db.photo.updateMany({
      where: { id: { in: ["p4", "p5", "p6"] } },
      data: { titleId: target.id },
    });
    const results = await Promise.all([
      move("p1", target.id),
      move("p4", source.id),
      move("p2", target.id),
      move("p5", source.id),
    ]);
    expect(results.every((result) => result.ok)).toBe(true);
    expect((await order(source.id)).sort()).toEqual(["p3", "p4", "p5"]);
    expect((await order(target.id)).sort()).toEqual(["p1", "p2", "p6"]);
    const positions = await db.photo.findMany({
      where: { titleId: target.id },
      select: { position: true },
    });
    expect(new Set(positions.map((p) => p.position)).size).toBe(3);
  });
});

describe("listOtherAlbums", () => {
  it("lists the other albums of the same kind, newest first", async () => {
    const day = (n: number) => new Date(Date.UTC(2026, 0, n));
    const own = await makeAlbum({ createdAt: day(1) });
    const old = await makeAlbum({
      name: "Old",
      slug: "old",
      createdAt: day(2),
      ...PUBLISHED,
    });
    const recent = await makeAlbum({
      name: "Recent",
      slug: "recent",
      createdAt: day(3),
    });
    await db.title.create({ data: { type: "COMIC", name: "C", slug: "c" } });
    await addReady(old.id, 1);
    await db.photo.create({ data: { titleId: old.id, position: 2 } });
    const secret = await makeAlbum({
      name: "Secret",
      slug: "secret",
      ownerOnly: true,
    });
    const hidden = await makeAlbum({
      name: "Hidden",
      slug: "hidden",
      ownerOnly: true,
    });
    expect(await listOtherAlbums(secret, db)).toEqual([
      { id: hidden.id, name: "Hidden", published: false, photoCount: 0 },
    ]);
    expect(await listOtherAlbums(own, db)).toEqual([
      { id: recent.id, name: "Recent", published: false, photoCount: 0 },
      { id: old.id, name: "Old", published: true, photoCount: 2 },
    ]);
  });
});
