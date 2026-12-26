import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_UPLOAD_BYTES } from "@/lib/image-limits";
import { parseProcessingError } from "@/lib/processing-error";
import { deletePhoto } from "@/server/admin/photos";
import { db } from "@/server/db/client";
import { log } from "@/server/log";
import { newPhotoUploadKey } from "@/server/storage/keys";
import { createLocalDriver } from "@/server/storage/local-driver";
import { StorageError, type StorageService } from "@/server/storage/types";
import { cleanDatabase } from "../../../test/clean-database";
import { makeImage } from "../../../test/fixtures/images";
import { waitForDeletions } from "./deletions";
import { processPhoto } from "./photo-processor";
import { failInterruptedPhotos } from "./recover";

let root: string;
let storage: StorageService;

beforeEach(async () => {
  await cleanDatabase(db);
  root = await mkdtemp(join(tmpdir(), "os-photo-"));
  storage = createLocalDriver({
    rootDir: root,
    baseUrl: "http://localhost:3000",
    secret: "s".repeat(32),
  });
});
afterEach(() => rm(root, { recursive: true, force: true }));

/** A PROCESSING photo; its original is in storage unless `body` is null. */
async function upload(body: Buffer | null) {
  const album = await db.title.create({
    data: { type: "ALBUM", name: "A", slug: "a" },
  });
  const sourceKey = newPhotoUploadKey(album.id, "jpg");
  if (body) await storage.put("private", sourceKey, body, "image/jpeg");
  const photo = await db.photo.create({
    data: { titleId: album.id, position: 1, sourceKey },
  });
  return { album, id: photo.id, sourceKey };
}

const read = (id: string) => db.photo.findUniqueOrThrow({ where: { id } });

/** Files under the public bucket, folders left out. */
async function publicFiles(): Promise<string[]> {
  const entries = await readdir(join(root, "public"), {
    recursive: true,
    withFileTypes: true,
  }).catch(() => []);
  return entries.filter((e) => e.isFile()).map((e) => e.name);
}

describe("processPhoto", () => {
  it("makes both files, saves the size and deletes the original", async () => {
    const { album, id, sourceKey } = await upload(
      await makeImage({ width: 3000, height: 2000, format: "jpeg" }),
    );
    await processPhoto(id, { db, storage });
    const photo = await read(id);
    expect(photo).toMatchObject({
      status: "READY",
      error: null,
      sourceKey: null,
      width: 2048,
      height: 1365,
    });
    expect(photo.imageKey).toMatch(
      new RegExp(`^albums/${album.id}/${id}/[^/]+/large\\.webp$`),
    );
    expect(await storage.head("public", photo.imageKey!)).not.toBeNull();
    expect(await storage.head("public", photo.thumbKey!)).not.toBeNull();
    expect(await storage.head("private", sourceKey)).toBeNull();
    expect(await db.pendingDeletion.count()).toBe(0);
  });

  it("keeps the photos of an owner-only album out of the public bucket", async () => {
    const { album, id } = await upload(
      await makeImage({ width: 300, height: 200, format: "jpeg" }),
    );
    await db.title.update({
      where: { id: album.id },
      data: { ownerOnly: true },
    });
    await processPhoto(id, { db, storage });
    const { imageKey, thumbKey } = await read(id);
    expect(await publicFiles()).toEqual([]);
    expect(await storage.head("private", imageKey!)).not.toBeNull();
    expect(await storage.head("private", thumbKey!)).not.toBeNull();

    // The mark comes off while another photo is being converted.
    const { id: late } = await db.photo.create({
      data: { titleId: album.id, position: 2, sourceKey: "uploads/late.jpg" },
    });
    await storage.put(
      "private",
      "uploads/late.jpg",
      await makeImage({ width: 30, height: 20, format: "jpeg" }),
      "image/jpeg",
    );
    const slow: StorageService = {
      ...storage,
      put: async (...args) => {
        await storage.put(...args);
        await db.title.update({
          where: { id: album.id },
          data: { ownerOnly: false },
        });
      },
    };
    await processPhoto(late, { db, storage: slow });
    expect(await read(late)).toMatchObject({ status: "FAILED" });
    await db.title.update({
      where: { id: album.id },
      data: { ownerOnly: true },
    });

    await deletePhoto({ id }, db, storage);
    await waitForDeletions();
    expect(await storage.head("private", imageKey!)).toBeNull();
    expect(await storage.head("private", thumbKey!)).toBeNull();
  });

  it.each([
    [
      "text",
      async () => Buffer.from("this is text, not a picture"),
      "invalid_type",
    ],
    ["a missing upload", async () => null, "missing_upload"],
    [
      "a file over the limit",
      async () => Buffer.alloc(MAX_UPLOAD_BYTES + 1),
      "too_large",
    ],
  ])("fails for %s and leaves no public file", async (_name, body, code) => {
    const { id, sourceKey } = await upload(await body());
    await processPhoto(id, { db, storage });
    const photo = await read(id);
    expect(photo).toMatchObject({ status: "FAILED", sourceKey });
    expect(parseProcessingError(photo.error)).toEqual({ code });
    expect(await publicFiles()).toEqual([]);
  });

  it("removes what it wrote when the second file cannot be saved", async () => {
    const { id, sourceKey } = await upload(
      await makeImage({ width: 300, height: 200, format: "jpeg" }),
    );
    const put = storage.put.bind(storage);
    let calls = 0;
    vi.spyOn(storage, "put").mockImplementation(async (...args) => {
      if (++calls === 2) throw new Error("disk full");
      return put(...args);
    });
    await processPhoto(id, { db, storage });
    expect((await read(id)).status).toBe("FAILED");
    expect(await publicFiles()).toEqual([]);
    // The original is still there for "Try again".
    expect(await storage.head("private", sourceKey)).not.toBeNull();
  });

  it("leaves nothing behind when the photo is deleted meanwhile", async () => {
    const { id } = await upload(
      await makeImage({ width: 300, height: 200, format: "jpeg" }),
    );
    const put = storage.put.bind(storage);
    vi.spyOn(storage, "put").mockImplementation(async (...args) => {
      await put(...args);
      await db.photo.deleteMany({ where: { id } });
    });
    await processPhoto(id, { db, storage });
    expect(await db.photo.count()).toBe(0);
    expect(await publicFiles()).toEqual([]);
    expect(await db.pendingDeletion.count()).toBe(0);
  });

  it("stays READY and remembers the original when storage cannot delete", async () => {
    vi.spyOn(log, "error").mockImplementation(() => {});
    const { id, sourceKey } = await upload(
      await makeImage({ width: 300, height: 200, format: "jpeg" }),
    );
    vi.spyOn(storage, "delete").mockRejectedValue(
      new StorageError("request_failed"),
    );
    await processPhoto(id, { db, storage });
    expect(await read(id)).toMatchObject({ status: "READY", sourceKey: null });
    expect(await publicFiles()).toHaveLength(2);
    expect(await db.pendingDeletion.findMany()).toMatchObject([
      { store: "PRIVATE", key: sourceKey, attempts: 1 },
    ]);
  });

  it("ignores a photo that is not PROCESSING", async () => {
    const { id } = await upload(null);
    await db.photo.update({ where: { id }, data: { status: "FAILED" } });
    await processPhoto(id, { db, storage });
    expect((await read(id)).error).toBeNull();
    await expect(
      processPhoto("missing", { db, storage }),
    ).resolves.toBeUndefined();
  });
});

describe("failInterruptedPhotos", () => {
  it("marks only PROCESSING photos, with the interrupted code", async () => {
    const { album, id } = await upload(null);
    await db.photo.create({
      data: { titleId: album.id, position: 2, status: "FAILED" },
    });
    expect(await failInterruptedPhotos(db)).toBe(1);
    const photo = await read(id);
    expect(photo.status).toBe("FAILED");
    expect(parseProcessingError(photo.error)).toEqual({ code: "interrupted" });
  });
});
