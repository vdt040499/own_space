import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { waitForDeletions } from "@/server/jobs/deletions";
import { getChapter } from "@/server/catalog/queries";
import { createLocalDriver } from "@/server/storage/local-driver";
import { newUploadKey } from "@/server/storage/keys";
import type { StorageService } from "@/server/storage/types";
import { cleanDatabase } from "../../../test/clean-database";
import {
  createChapter,
  deleteChapter,
  requestPageUploads,
  retryProcessing,
  setChapterPublished,
  startProcessing,
} from "./chapters";
import { lockTitle } from "./lock-title";

let root: string;
let storage: StorageService;
const enqueue = vi.fn();

beforeEach(async () => {
  await cleanDatabase(db);
  enqueue.mockReset();
  root = await mkdtemp(join(tmpdir(), "os-chapters-"));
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

async function makeTitle(extra: object = {}) {
  return db.title.create({
    data: { type: "COMIC", name: "T", slug: "t", ...extra },
  });
}

async function makeChapter(
  status: "DRAFT" | "READY" | "PUBLISHED" | "FAILED" | "PROCESSING" = "DRAFT",
) {
  const title = await makeTitle();
  return db.chapter.create({ data: { titleId: title.id, number: 1, status } });
}

const deps = () => ({ db, enqueue });

describe("createChapter", () => {
  it("refuses a video title, which has one file instead", async () => {
    const video = await db.title.create({
      data: { type: "VIDEO", name: "V", slug: "v" },
    });
    expect(
      await createChapter({ titleId: video.id, number: 1 }, db),
    ).toMatchObject({ ok: false, error: "not_found" });
  });

  it("creates a DRAFT and stores a decimal number", async () => {
    const title = await makeTitle();
    const result = await createChapter({ titleId: title.id, number: 12.5 }, db);
    expect(result).toMatchObject({ ok: true });
    const row = await db.chapter.findFirstOrThrow({
      where: { titleId: title.id },
    });
    expect(Number(row.number)).toBe(12.5);
    expect(row.status).toBe("DRAFT");
  });

  it("refuses a duplicate number in the same title", async () => {
    const title = await makeTitle();
    await createChapter({ titleId: title.id, number: 1 }, db);
    expect(
      await createChapter({ titleId: title.id, number: 1 }, db),
    ).toMatchObject({
      ok: false,
      error: "conflict",
    });
  });

  it("reports a missing title", async () => {
    expect(
      await createChapter({ titleId: "missing", number: 1 }, db),
    ).toMatchObject({
      ok: false,
      error: "not_found",
    });
  });

  it("reports a comic that is deleted at the same moment", async () => {
    const title = await makeTitle();
    let waiting: ReturnType<typeof createChapter> | undefined;
    await db.$transaction(async (tx) => {
      await lockTitle(tx, title.id);
      waiting = createChapter({ titleId: title.id, number: 1 }, db);
      // Long enough for the request to find the title and wait for the lock.
      await new Promise((resolve) => setTimeout(resolve, 300));
      await tx.title.delete({ where: { id: title.id } });
    });
    expect(await waiting).toEqual({ ok: false, error: "not_found" });
  });
});

describe("deleteChapter", () => {
  it.each([
    ["public", false],
    ["private", true],
  ] as const)("removes the pages from the %s bucket", async (bucket, mark) => {
    const title = await makeTitle({ ownerOnly: mark });
    const imageKey = "comics/t/c/r/1.webp";
    const chapter = await db.chapter.create({
      data: {
        titleId: title.id,
        number: 1,
        status: "READY",
        pages: { create: { position: 1, imageKey, width: 1, height: 1 } },
      },
    });
    await storage.put(bucket, imageKey, Buffer.from("x"), "image/webp");
    expect(await deleteChapter(chapter.id, db, storage)).toMatchObject({
      ok: true,
    });
    await waitForDeletions();
    expect(await storage.head(bucket, imageKey)).toBeNull();
  });

  it("deletes a chapter once when asked twice", async () => {
    const { id } = await makeChapter("FAILED");
    const results = await Promise.all([
      deleteChapter(id, db, storage),
      deleteChapter(id, db, storage),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results).toContainEqual({ ok: false, error: "not_found" });
  });
});

describe("requestPageUploads", () => {
  const file = { name: "1.png", size: 1000, type: "image/png" as const };

  it("returns one signed URL per file under the chapter prefix", async () => {
    const chapter = await makeChapter();
    const result = await requestPageUploads(
      { chapterId: chapter.id, files: [file, file, file] },
      db,
      storage,
    );
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.uploads).toHaveLength(3);
    for (const upload of result.data.uploads) {
      expect(upload.key).toMatch(
        new RegExp(`^uploads/${chapter.id}/[0-9a-f-]{36}\\.png$`),
      );
      expect(upload.url).toContain("/dev-storage/upload");
    }
    expect(new Set(result.data.uploads.map((u) => u.key)).size).toBe(3);
  });

  it("refuses more than 50 files", async () => {
    const chapter = await makeChapter();
    const files = Array.from({ length: 51 }, () => file);
    expect(
      await requestPageUploads({ chapterId: chapter.id, files }, db, storage),
    ).toMatchObject({
      ok: false,
      error: "invalid",
    });
  });

  it("refuses a PUBLISHED or PROCESSING chapter", async () => {
    for (const status of ["PUBLISHED", "PROCESSING"] as const) {
      await cleanDatabase(db);
      const chapter = await makeChapter(status);
      expect(
        await requestPageUploads(
          { chapterId: chapter.id, files: [file] },
          db,
          storage,
        ),
      ).toMatchObject({ ok: false, error: "wrong_status" });
    }
  });
});

describe("startProcessing", () => {
  it("accepts keys it issued, sets PROCESSING and queues the chapter", async () => {
    const chapter = await makeChapter();
    const keys = [
      newUploadKey(chapter.id, "png"),
      newUploadKey(chapter.id, "jpg"),
    ];
    expect(
      await startProcessing({ chapterId: chapter.id, keys }, deps()),
    ).toMatchObject({
      ok: true,
    });
    const row = await db.chapter.findUniqueOrThrow({
      where: { id: chapter.id },
    });
    expect(row).toMatchObject({
      status: "PROCESSING",
      error: null,
      sourceKeys: keys,
    });
    expect(enqueue).toHaveBeenCalledWith(chapter.id);
  });

  it.each([
    [
      "another chapter's key",
      (id: string) => [
        `uploads/other/${"a".repeat(8)}-aaaa-aaaa-aaaa-${"a".repeat(12)}.png`,
        newUploadKey(id, "png"),
      ],
    ],
    ["a path with ..", (id: string) => [`uploads/${id}/../x.png`]],
    ["a public key", (id: string) => [`comics/t/${id}/r/1.webp`]],
    [
      "a duplicate key",
      (id: string) => {
        const key = newUploadKey(id, "png");
        return [key, key];
      },
    ],
    [
      "301 keys",
      (id: string) =>
        Array.from({ length: 301 }, () => newUploadKey(id, "png")),
    ],
    ["no keys", () => []],
  ])("rejects %s before any change", async (_label, makeKeys) => {
    const chapter = await makeChapter();
    const result = await startProcessing(
      { chapterId: chapter.id, keys: makeKeys(chapter.id) },
      deps(),
    );
    expect(result).toMatchObject({ ok: false, error: "invalid" });
    const row = await db.chapter.findUniqueOrThrow({
      where: { id: chapter.id },
    });
    expect(row.status).toBe("DRAFT");
    expect(row.sourceKeys).toEqual([]);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("refuses a PUBLISHED chapter", async () => {
    const chapter = await makeChapter("PUBLISHED");
    const keys = [newUploadKey(chapter.id, "png")];
    expect(
      await startProcessing({ chapterId: chapter.id, keys }, deps()),
    ).toMatchObject({
      ok: false,
      error: "wrong_status",
    });
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("lets only one of two calls in a row start the job", async () => {
    const chapter = await makeChapter();
    const keys = [newUploadKey(chapter.id, "png")];
    const first = await startProcessing(
      { chapterId: chapter.id, keys },
      deps(),
    );
    const second = await startProcessing(
      { chapterId: chapter.id, keys },
      deps(),
    );
    expect(first).toMatchObject({ ok: true });
    expect(second).toMatchObject({ ok: false, error: "wrong_status" });
    expect(enqueue).toHaveBeenCalledTimes(1);
  });

  it("lets only one of two simultaneous calls start the job", async () => {
    const chapter = await makeChapter();
    const keys = [newUploadKey(chapter.id, "png")];
    const results = await Promise.all([
      startProcessing({ chapterId: chapter.id, keys }, deps()),
      startProcessing({ chapterId: chapter.id, keys }, deps()),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(enqueue).toHaveBeenCalledTimes(1);
  });

  it("reports a missing chapter", async () => {
    expect(
      await startProcessing(
        { chapterId: "missing", keys: [newUploadKey("missing", "png")] },
        deps(),
      ),
    ).toMatchObject({ ok: false, error: "not_found" });
  });
});

describe("retryProcessing", () => {
  it("retries a FAILED chapter that kept its originals", async () => {
    const chapter = await makeChapter("FAILED");
    const keys = [newUploadKey(chapter.id, "png")];
    await db.chapter.update({
      where: { id: chapter.id },
      data: { sourceKeys: keys, error: "{}" },
    });
    expect(await retryProcessing({ id: chapter.id }, deps())).toMatchObject({
      ok: true,
    });
    const row = await db.chapter.findUniqueOrThrow({
      where: { id: chapter.id },
    });
    expect(row).toMatchObject({ status: "PROCESSING", error: null });
    expect(enqueue).toHaveBeenCalledWith(chapter.id);
  });

  it("refuses a FAILED chapter with no originals, and other statuses", async () => {
    const failed = await makeChapter("FAILED");
    expect(await retryProcessing({ id: failed.id }, deps())).toMatchObject({
      ok: false,
      error: "wrong_status",
    });
    await cleanDatabase(db);
    const draft = await makeChapter("DRAFT");
    await db.chapter.update({
      where: { id: draft.id },
      data: { sourceKeys: ["x"] },
    });
    expect(await retryProcessing({ id: draft.id }, deps())).toMatchObject({
      ok: false,
      error: "wrong_status",
    });
    expect(enqueue).not.toHaveBeenCalled();
  });
});

describe("setChapterPublished", () => {
  it("refuses to publish a DRAFT", async () => {
    const chapter = await makeChapter("DRAFT");
    expect(
      await setChapterPublished({ id: chapter.id, published: true }, db),
    ).toMatchObject({
      ok: false,
      error: "wrong_status",
    });
  });

  it("publishes a READY chapter, and readers see it once its title is published", async () => {
    const title = await makeTitle({
      status: "PUBLISHED",
      publishedAt: new Date(),
      ageRating: "ALL",
      rightsNote: "Original work by the owner",
    });
    const chapter = await db.chapter.create({
      data: { titleId: title.id, number: 1, status: "READY" },
    });
    await db.page.create({
      data: {
        chapterId: chapter.id,
        position: 1,
        imageKey: "comics/x.webp",
        width: 10,
        height: 10,
      },
    });
    expect(await getChapter({ titleSlug: "t", number: "1" })).toBeNull();

    expect(
      await setChapterPublished({ id: chapter.id, published: true }, db),
    ).toMatchObject({
      ok: true,
    });
    const row = await db.chapter.findUniqueOrThrow({
      where: { id: chapter.id },
    });
    expect(row.status).toBe("PUBLISHED");
    expect(row.publishedAt).toBeInstanceOf(Date);
    expect(await getChapter({ titleSlug: "t", number: "1" })).not.toBeNull();
  });

  it("unpublishes back to READY, and refuses to unpublish a READY chapter", async () => {
    const chapter = await makeChapter("PUBLISHED");
    expect(
      await setChapterPublished({ id: chapter.id, published: false }, db),
    ).toMatchObject({
      ok: true,
    });
    expect(
      (await db.chapter.findUniqueOrThrow({ where: { id: chapter.id } }))
        .status,
    ).toBe("READY");
    expect(
      await setChapterPublished({ id: chapter.id, published: false }, db),
    ).toMatchObject({
      ok: false,
      error: "wrong_status",
    });
  });
});
