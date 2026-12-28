import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { retryDeletions, waitForDeletions } from "@/server/jobs/deletions";
import { log } from "@/server/log";
import { createLocalDriver } from "@/server/storage/local-driver";
import { isAutoCoverKey, newCoverUploadKey } from "@/server/storage/keys";
import { StorageError, type StorageService } from "@/server/storage/types";
import { makeImage } from "../../../test/fixtures/images";
import { fakeVideo } from "../../../test/fixtures/fake-video";
import { cleanDatabase } from "../../../test/clean-database";
import {
  createTitle,
  deleteTitle,
  listTitleSlugs,
  setCover,
  setTitlePublished,
  updateTitle,
} from "./titles";

let root: string;
let storage: StorageService;

beforeEach(async () => {
  await cleanDatabase(db);
  root = await mkdtemp(join(tmpdir(), "os-titles-"));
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

const base = {
  type: "COMIC" as const,
  name: "Harbor Lights",
  description: "",
  genreSlugs: [],
};

async function makeTitle(
  extra: Partial<Parameters<typeof createTitle>[0]> = {},
) {
  const result = await createTitle({ ...base, ...extra }, db);
  if (!result.ok) throw new Error(`setup failed: ${result.error}`);
  return result.data;
}

describe("listTitleSlugs", () => {
  it("lists every title, drafts included", async () => {
    expect(await listTitleSlugs(db)).toEqual([]);
    await makeTitle();
    await makeTitle({ type: "VIDEO", name: "Late Checkout" });
    expect((await listTitleSlugs(db)).sort()).toEqual([
      "harbor-lights",
      "late-checkout",
    ]);
  });
});

describe("createTitle", () => {
  it("makes a DRAFT with a slug from the name", async () => {
    const { id } = await makeTitle();
    expect(await db.title.findUniqueOrThrow({ where: { id } })).toMatchObject({
      slug: "harbor-lights",
      status: "DRAFT",
    });
  });

  it("refuses a duplicate slug", async () => {
    await makeTitle();
    expect(await createTitle(base, db)).toMatchObject({
      ok: false,
      error: "conflict",
    });
  });

  it("refuses a name that makes an empty slug", async () => {
    expect(await createTitle({ ...base, name: "!!!" }, db)).toMatchObject({
      ok: false,
      error: "invalid",
    });
  });

  it("refuses an unknown genre", async () => {
    expect(
      await createTitle({ ...base, genreSlugs: ["nope"] }, db),
    ).toMatchObject({
      ok: false,
      error: "invalid",
    });
  });
});

describe("updateTitle", () => {
  it("replaces the genre links", async () => {
    await db.genre.createMany({
      data: [
        { name: "Fantasy", slug: "fantasy" },
        { name: "Drama", slug: "drama" },
      ],
    });
    const { id } = await makeTitle({ genreSlugs: ["fantasy"] });
    const result = await updateTitle(
      id,
      { ...base, genreSlugs: ["drama"] },
      db,
    );
    expect(result).toMatchObject({ ok: true });
    const links = await db.titleGenre.findMany({
      where: { titleId: id },
      include: { genre: true },
    });
    expect(links.map((l) => l.genre.slug)).toEqual(["drama"]);
  });

  it("reports not_found and conflict", async () => {
    expect(await updateTitle("missing", base, db)).toMatchObject({
      ok: false,
      error: "not_found",
    });
    await makeTitle();
    const other = await makeTitle({ name: "Other", slug: "other" });
    expect(
      await updateTitle(other.id, { ...base, slug: "harbor-lights" }, db),
    ).toMatchObject({
      ok: false,
      error: "conflict",
    });
  });
});

describe("setTitlePublished", () => {
  it("refuses to publish without a rights note or age rating", async () => {
    const { id } = await makeTitle();
    expect(await setTitlePublished(id, true, db)).toMatchObject({
      ok: false,
      error: "publish_requirements",
    });
    await updateTitle(
      id,
      { ...base, rightsNote: "Original work by the owner" },
      db,
    );
    expect(await setTitlePublished(id, true, db)).toMatchObject({
      ok: false,
      error: "publish_requirements",
    });
    expect((await db.title.findUniqueOrThrow({ where: { id } })).status).toBe(
      "DRAFT",
    );
  });

  it("publishes with both fields, and unpublishing keeps publishedAt", async () => {
    const { id } = await makeTitle({
      ageRating: "ALL",
      rightsNote: "Original work by the owner",
    });
    expect(await setTitlePublished(id, true, db)).toMatchObject({ ok: true });
    const published = await db.title.findUniqueOrThrow({ where: { id } });
    expect(published.status).toBe("PUBLISHED");
    expect(published.publishedAt).toBeInstanceOf(Date);

    expect(await setTitlePublished(id, false, db)).toMatchObject({ ok: true });
    const draft = await db.title.findUniqueOrThrow({ where: { id } });
    expect(draft.status).toBe("DRAFT");
    expect(draft.publishedAt?.getTime()).toBe(published.publishedAt?.getTime());
  });

  it("treats a blank rights note as missing", async () => {
    const { id } = await makeTitle({ ageRating: "ALL" });
    await db.title.update({ where: { id }, data: { rightsNote: "   " } });
    expect(await setTitlePublished(id, true, db)).toMatchObject({
      ok: false,
      error: "publish_requirements",
    });
  });
});

describe("an owner-only title", () => {
  const ready = { ageRating: "ALL" as const, rightsNote: "Original work" };

  it("cannot be published while it has the mark", async () => {
    const { id } = await makeTitle(ready);
    await db.title.update({ where: { id }, data: { ownerOnly: true } });
    expect(await setTitlePublished(id, true, db)).toEqual({
      ok: false,
      error: "owner_only",
    });
    expect(await db.title.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: "DRAFT",
      publishedAt: null,
    });
  });

  it("is refused by the database too, in both directions", async () => {
    const { id } = await makeTitle(ready);
    await db.title.update({ where: { id }, data: { ownerOnly: true } });
    await expect(
      db.title.update({ where: { id }, data: { status: "PUBLISHED" } }),
    ).rejects.toThrow(/Title_owner_only_not_published/);

    const other = await makeTitle({ ...ready, name: "Other" });
    await setTitlePublished(other.id, true, db);
    await expect(
      db.title.update({ where: { id: other.id }, data: { ownerOnly: true } }),
    ).rejects.toThrow(/Title_owner_only_not_published/);
  });

  it("is not what the admin form creates", async () => {
    const { id } = await makeTitle();
    expect(await db.title.findUniqueOrThrow({ where: { id } })).toMatchObject({
      ownerOnly: false,
    });
  });
});

describe("deleteTitle", () => {
  type File = { bucket: "private" | "public"; key: string };

  /** A comic with a cover and a ready, a failed and a processing chapter. */
  async function makeComic(slug: string, ownerOnly = false) {
    const { id } = await makeTitle({
      name: slug,
      slug,
      ageRating: "ALL",
      rightsNote: "Original work by the owner",
    });
    const bucket = ownerOnly ? "private" : "public";
    const cover = `covers/${id}/c.webp`;
    const pages = [1, 2].map((n) => `comics/${id}/ready/${n}.webp`);
    const failed = `uploads/${id}/failed.png`;
    const processing = `uploads/${id}/processing.png`;
    await db.title.update({
      where: { id },
      data: {
        ownerOnly,
        status: ownerOnly ? "DRAFT" : "PUBLISHED",
        coverKey: cover,
        chapters: {
          create: [
            {
              number: 1,
              status: "READY",
              pages: {
                create: pages.map((imageKey, index) => ({
                  position: index + 1,
                  imageKey,
                  width: 1,
                  height: 1,
                })),
              },
            },
            { number: 2, status: "FAILED", sourceKeys: [failed] },
            { number: 3, status: "PROCESSING", sourceKeys: [processing] },
          ],
        },
      },
    });
    const files: File[] = [
      ...[cover, ...pages].map((key) => ({ bucket, key }) as const),
      ...[failed, processing].map(
        (key) => ({ bucket: "private", key }) as const,
      ),
    ];
    for (const file of files) {
      await storage.put(
        file.bucket,
        file.key,
        Buffer.from("x"),
        "application/octet-stream",
      );
    }
    return { id, files };
  }
  async function stored(files: File[]): Promise<string[]> {
    const found: string[] = [];
    for (const { bucket, key } of files) {
      if (await storage.head(bucket, key)) found.push(key);
    }
    return found;
  }
  const remove = (id: string) =>
    deleteTitle(id, db, storage, fakeVideo().service);

  it.each([
    ["a published comic", false],
    ["an owner-only comic", true],
  ])("deletes %s with all its chapters and files", async (_name, mark) => {
    const comic = await makeComic("one", mark);
    const other = await makeComic("two", mark);
    expect(await stored(comic.files)).toHaveLength(5);

    expect(await remove(comic.id)).toEqual({ ok: true, data: null });
    expect(await db.title.findMany({ select: { id: true } })).toEqual([
      { id: other.id },
    ]);
    expect(await db.chapter.count()).toBe(3);
    expect(await db.page.count()).toBe(2);

    await waitForDeletions();
    expect(await stored(comic.files)).toEqual([]);
    expect(await stored(other.files)).toHaveLength(5);
  });

  it("reports a missing title", async () => {
    expect(await remove("missing")).toEqual({ ok: false, error: "not_found" });
  });

  it("remembers files that storage could not delete", async () => {
    vi.spyOn(log, "error").mockImplementation(() => {});
    const { id, files } = await makeComic("one");
    const broken = vi
      .spyOn(storage, "delete")
      .mockRejectedValue(new StorageError("request_failed"));
    expect(await remove(id)).toMatchObject({ ok: true });
    await waitForDeletions();
    expect(await db.title.count()).toBe(0);
    expect(await db.pendingDeletion.count()).toBe(5);

    broken.mockRestore();
    const later = new Date(Date.now() + 11 * 60_000);
    await retryDeletions({ db, storage, now: () => later });
    expect(await stored(files)).toEqual([]);
  });

  it("deletes nothing when the rows cannot be deleted", async () => {
    const { id, files } = await makeComic("one");
    const failing = db.$extends({
      query: {
        pendingDeletion: {
          createMany: () => Promise.reject(new Error("no space left")),
        },
      },
    }) as unknown as typeof db;
    await expect(
      deleteTitle(id, failing, storage, fakeVideo().service),
    ).rejects.toThrow("no space left");
    expect(await db.title.count()).toBe(1);
    expect(await db.chapter.count()).toBe(3);
    expect(await stored(files)).toHaveLength(5);
  });
});

describe("setCover", () => {
  async function upload(
    titleId: string,
    bytes: Buffer,
    ext: "png" | "jpg" = "png",
  ) {
    const key = newCoverUploadKey(titleId, ext);
    await storage.put("private", key, bytes, "image/png");
    return key;
  }

  it("converts a real PNG, sets coverKey and removes the original", async () => {
    const { id } = await makeTitle();
    const key = await upload(id, await makeImage({ width: 900, height: 1200 }));
    const result = await setCover(id, key, db, storage);
    expect(result).toMatchObject({ ok: true });
    await waitForDeletions();
    const { coverKey } = await db.title.findUniqueOrThrow({ where: { id } });
    expect(coverKey).toMatch(new RegExp(`^covers/${id}/[0-9a-f-]{36}\\.webp$`));
    expect(await storage.head("public", coverKey!)).not.toBeNull();
    expect(await storage.head("private", key)).toBeNull();
  });

  it("keeps only the chosen part, and marks a cover from the video", async () => {
    const { id } = await makeTitle();
    const key = await upload(id, await makeImage({ width: 900, height: 1200 }));
    const crop = { left: 0.5, top: 0, width: 0.5, height: 0.25 };
    await setCover(id, key, db, storage, { crop, fromVideo: true });
    const row = await db.title.findUniqueOrThrow({ where: { id } });
    expect(isAutoCoverKey(row.coverKey!)).toBe(true);
    const cover = await storage.get("public", row.coverKey!, 10_000_000);
    expect(await sharp(cover).metadata()).toMatchObject({
      width: 450,
      height: 300,
    });
  });

  it("keeps the covers of an owner-only title private", async () => {
    const { id } = await makeTitle();
    await db.title.update({ where: { id }, data: { ownerOnly: true } });
    const set = async () => {
      const bytes = await makeImage({ width: 300, height: 400 });
      await setCover(id, await upload(id, bytes), db, storage);
      return (await db.title.findUniqueOrThrow({ where: { id } })).coverKey!;
    };
    const first = await set();
    const second = await set();
    await waitForDeletions();
    expect(await storage.head("private", first)).toBeNull();
    expect(await storage.head("private", second)).not.toBeNull();
    expect(await storage.head("public", second)).toBeNull();

    await deleteTitle(id, db, storage, fakeVideo().service);
    await waitForDeletions();
    expect(await storage.head("private", second)).toBeNull();
  });

  it("saves no cover when the mark goes away meanwhile", async () => {
    const { id } = await makeTitle();
    await db.title.update({ where: { id }, data: { ownerOnly: true } });
    const key = await upload(id, await makeImage({ width: 300, height: 400 }));
    const put = vi.spyOn(storage, "put").mockImplementationOnce(async () => {
      await db.title.update({ where: { id }, data: { ownerOnly: false } });
    });
    expect(await setCover(id, key, db, storage)).toEqual({
      ok: false,
      error: "wrong_status",
    });
    expect(put.mock.calls[0]![0]).toBe("private");
    expect(await db.title.findUniqueOrThrow({ where: { id } })).toMatchObject({
      coverKey: null,
    });
  });

  it("replaces an older cover and deletes its file", async () => {
    const { id } = await makeTitle();
    await setCover(
      id,
      await upload(id, await makeImage({ width: 300, height: 400 })),
      db,
      storage,
    );
    const first = (await db.title.findUniqueOrThrow({ where: { id } }))
      .coverKey!;
    await setCover(
      id,
      await upload(id, await makeImage({ width: 300, height: 400 })),
      db,
      storage,
    );
    const second = (await db.title.findUniqueOrThrow({ where: { id } }))
      .coverKey!;
    expect(second).not.toBe(first);
    await waitForDeletions();
    expect(await storage.head("public", first)).toBeNull();
    expect(await storage.head("public", second)).not.toBeNull();
  });

  it("rejects a text file named .png and keeps the old cover", async () => {
    const { id } = await makeTitle();
    await db.title.update({
      where: { id },
      data: { coverKey: "covers/x/old.webp" },
    });
    const key = await upload(id, Buffer.from("this is not an image at all"));
    expect(await setCover(id, key, db, storage)).toMatchObject({
      ok: false,
      error: "invalid",
    });
    expect((await db.title.findUniqueOrThrow({ where: { id } })).coverKey).toBe(
      "covers/x/old.webp",
    );
  });

  it("rejects a key issued for another title", async () => {
    const a = await makeTitle();
    const b = await makeTitle({ name: "Other", slug: "other" });
    const key = await upload(
      b.id,
      await makeImage({ width: 100, height: 100 }),
    );
    expect(await setCover(a.id, key, db, storage)).toMatchObject({
      ok: false,
      error: "invalid",
    });
  });

  it("rejects a key that was never uploaded", async () => {
    const { id } = await makeTitle();
    expect(
      await setCover(id, newCoverUploadKey(id, "png"), db, storage),
    ).toMatchObject({
      ok: false,
      error: "invalid",
    });
  });
});

describe("updateTitle keeps published content valid", () => {
  const complete = { ageRating: "ALL" as const, rightsNote: "Mine" };

  it("refuses to clear the rights note or age rating of a published title", async () => {
    const { id } = await makeTitle(complete);
    await setTitlePublished(id, true, db);

    for (const partial of [
      { ageRating: "ALL" as const },
      { rightsNote: "M" },
    ]) {
      expect(await updateTitle(id, { ...base, ...partial }, db)).toMatchObject({
        ok: false,
        error: "publish_requirements",
      });
    }
    expect(await db.title.findUniqueOrThrow({ where: { id } })).toMatchObject(
      complete,
    );
  });

  it("refuses to change the type of a title that has chapters", async () => {
    const { id } = await makeTitle();
    await db.chapter.create({ data: { titleId: id, number: 1 } });

    expect(await updateTitle(id, { ...base, type: "VIDEO" }, db)).toMatchObject(
      { ok: false, error: "conflict" },
    );
  });
});

describe("an album", () => {
  const complete = {
    type: "ALBUM" as const,
    ageRating: "ALL" as const,
    rightsNote: "Original work by the owner",
  };
  const addPhoto = (titleId: string, data: object = {}) =>
    db.photo.create({
      data: {
        titleId,
        position: 1,
        status: "READY",
        imageKey: "albums/x/large.webp",
        thumbKey: "albums/x/thumb.webp",
        width: 3,
        height: 2,
        ...data,
      },
    });

  it("has no video row and no category", async () => {
    const { id } = await makeTitle(complete);
    expect(
      await db.title.findUniqueOrThrow({
        where: { id },
        include: { video: true },
      }),
    ).toMatchObject({ type: "ALBUM", video: null, categoryId: null });
    await db.category.create({ data: { name: "Vlog", slug: "vlog" } });
    expect(
      await updateTitle(id, { ...base, ...complete, categorySlug: "vlog" }, db),
    ).toMatchObject({ ok: false, error: "invalid" });
  });

  it("is published only with a processed photo, a rating and a rights note", async () => {
    const { id } = await makeTitle(complete);
    const publish = () => setTitlePublished(id, true, db);
    const refused = { ok: false, error: "album_publish_requirements" };
    expect(await publish()).toEqual(refused);

    const photo = await addPhoto(id, { status: "PROCESSING" });
    expect(await publish()).toEqual(refused);

    await db.photo.update({
      where: { id: photo.id },
      data: { status: "READY" },
    });
    await db.title.update({ where: { id }, data: { ageRating: null } });
    expect(await publish()).toEqual(refused);

    await db.title.update({ where: { id }, data: { ageRating: "ALL" } });
    expect((await publish()).ok).toBe(true);
  });

  it("is deleted with its photos and their files", async () => {
    const { id } = await makeTitle(complete);
    const files = ["albums/x/large.webp", "albums/x/thumb.webp"];
    for (const key of files) {
      await storage.put("public", key, Buffer.from("x"), "image/webp");
    }
    await storage.put("private", "uploads/o", Buffer.from("x"), "image/jpeg");
    await addPhoto(id);
    await db.photo.create({
      data: {
        titleId: id,
        position: 2,
        status: "FAILED",
        sourceKey: "uploads/o",
      },
    });
    expect(await deleteTitle(id, db, storage, fakeVideo().service)).toEqual({
      ok: true,
      data: null,
    });
    expect(await db.photo.count()).toBe(0);
    await waitForDeletions();
    for (const key of files) {
      expect(await storage.head("public", key)).toBeNull();
    }
    expect(await storage.head("private", "uploads/o")).toBeNull();
  });

  it("does not take an uploaded cover: its cover is one of its photos", async () => {
    const { id } = await makeTitle(complete);
    const key = newCoverUploadKey(id, "png");
    await storage.put(
      "private",
      key,
      await makeImage({ width: 20, height: 30 }),
      "image/png",
    );
    expect(await setCover(id, key, db, storage)).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});
