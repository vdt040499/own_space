import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseProcessingError } from "@/lib/processing-error";
import { db } from "@/server/db/client";
import { retryProcessing, startProcessing } from "@/server/admin/chapters";
import { log } from "@/server/log";
import { newUploadKey } from "@/server/storage/keys";
import { createLocalDriver } from "@/server/storage/local-driver";
import type { StorageService } from "@/server/storage/types";
import { cleanDatabase } from "../../../test/clean-database";
import { makeImage, pngDeclaring } from "../../../test/fixtures/images";
import { createChapterQueue, processChapter } from "./chapter-processor";
import { failInterruptedChapters } from "./recover";

let root: string;
let storage: StorageService;

beforeEach(async () => {
  await cleanDatabase(db);
  root = await mkdtemp(join(tmpdir(), "os-proc-"));
  storage = createLocalDriver({
    rootDir: root,
    baseUrl: "http://localhost:3000",
    secret: "s".repeat(32),
  });
});
afterEach(() => rm(root, { recursive: true, force: true }));

const processorDeps = () => ({ db, storage });

async function setup() {
  const title = await db.title.create({
    data: { type: "COMIC", name: "T", slug: "t" },
  });
  const chapter = await db.chapter.create({
    data: { titleId: title.id, number: 1 },
  });
  return { title, chapter };
}

async function upload(
  chapterId: string,
  bytes: Buffer,
  ext: "png" | "jpg" = "png",
) {
  const key = newUploadKey(chapterId, ext);
  await storage.put("private", key, bytes, "application/octet-stream");
  return key;
}

/** Starts processing the way the admin action does, without a background queue. */
async function start(chapterId: string, keys: string[]) {
  const result = await startProcessing(
    { chapterId, keys },
    { db, enqueue: () => {} },
  );
  if (!result.ok) throw new Error(`start failed: ${result.error}`);
}

async function publicFiles(): Promise<string[]> {
  try {
    return await readdir(join(root, "public"), { recursive: true });
  } catch {
    return [];
  }
}

describe("processChapter", () => {
  it("converts three uploads into five ordered pages and removes the originals", async () => {
    const { chapter } = await setup();
    const keys = [
      await upload(chapter.id, await makeImage({ width: 800, height: 1200 })),
      await upload(chapter.id, await makeImage({ width: 1600, height: 10000 })),
      await upload(
        chapter.id,
        await makeImage({ width: 700, height: 900, format: "jpeg" }),
        "jpg",
      ),
    ];
    await start(chapter.id, keys);
    await processChapter(chapter.id, processorDeps());

    const row = await db.chapter.findUniqueOrThrow({
      where: { id: chapter.id },
      include: { pages: { orderBy: { position: "asc" } } },
    });
    expect(row).toMatchObject({ status: "READY", error: null, sourceKeys: [] });
    expect(row.pages.map((p) => p.position)).toEqual([1, 2, 3, 4, 5]);
    expect(row.pages.every((p) => p.width <= 1600)).toBe(true);
    expect(row.pages[0]).toMatchObject({ width: 800, height: 1200 });
    expect(row.pages.slice(1, 4).reduce((sum, p) => sum + p.height, 0)).toBe(
      10000,
    );
    expect(row.pages[4]).toMatchObject({ width: 700, height: 900 });
    for (const page of row.pages) {
      expect(page.imageKey).toMatch(/^comics\/.+\/.+\/.+\/\d+\.webp$/);
      expect(await storage.head("public", page.imageKey)).not.toBeNull();
    }
    for (const key of keys)
      expect(await storage.head("private", key)).toBeNull();
  });

  it("replaces the pages of a second run and deletes the first run's files", async () => {
    const { chapter } = await setup();
    await start(chapter.id, [
      await upload(chapter.id, await makeImage({ width: 400, height: 600 })),
    ]);
    await processChapter(chapter.id, processorDeps());
    const first = await db.page.findMany({ where: { chapterId: chapter.id } });

    await start(chapter.id, [
      await upload(chapter.id, await makeImage({ width: 300, height: 300 })),
      await upload(chapter.id, await makeImage({ width: 300, height: 400 })),
    ]);
    await processChapter(chapter.id, processorDeps());
    const second = await db.page.findMany({
      where: { chapterId: chapter.id },
      orderBy: { position: "asc" },
    });

    expect(second).toHaveLength(2);
    expect(second.map((p) => p.height)).toEqual([300, 400]);
    for (const page of first)
      expect(await storage.head("public", page.imageKey)).toBeNull();
    for (const page of second)
      expect(await storage.head("public", page.imageKey)).not.toBeNull();
  });

  it("fails with the page number when an upload is not an image, and cleans up", async () => {
    const { chapter } = await setup();
    const keys = [
      await upload(chapter.id, await makeImage({ width: 200, height: 300 })),
      await upload(
        chapter.id,
        Buffer.from("this is only text, named like a jpg"),
        "jpg",
      ),
      await upload(chapter.id, await makeImage({ width: 200, height: 300 })),
    ];
    await start(chapter.id, keys);
    await processChapter(chapter.id, processorDeps());

    const row = await db.chapter.findUniqueOrThrow({
      where: { id: chapter.id },
    });
    expect(row.status).toBe("FAILED");
    expect(parseProcessingError(row.error)).toEqual({
      code: "invalid_type",
      page: 2,
    });
    expect(row.sourceKeys).toEqual(keys);
    expect(await db.page.count({ where: { chapterId: chapter.id } })).toBe(0);
    for (const key of keys)
      expect(await storage.head("private", key)).not.toBeNull();
    expect((await publicFiles()).filter((f) => f.endsWith(".webp"))).toEqual(
      [],
    );
  });

  it("fails with missing_upload when an original was never uploaded", async () => {
    const { chapter } = await setup();
    await start(chapter.id, [newUploadKey(chapter.id, "png")]);
    await processChapter(chapter.id, processorDeps());
    const row = await db.chapter.findUniqueOrThrow({
      where: { id: chapter.id },
    });
    expect(row.status).toBe("FAILED");
    expect(parseProcessingError(row.error)).toEqual({
      code: "missing_upload",
      page: 1,
    });
  });

  it("fails with too_many_pixels for a small file declaring a huge image", async () => {
    const { chapter } = await setup();
    const bomb = pngDeclaring(20000, 20000);
    expect(bomb.length).toBeLessThan(100_000);
    await start(chapter.id, [await upload(chapter.id, bomb)]);
    await processChapter(chapter.id, processorDeps());
    const row = await db.chapter.findUniqueOrThrow({
      where: { id: chapter.id },
    });
    expect(row.status).toBe("FAILED");
    expect(parseProcessingError(row.error)).toEqual({
      code: "too_many_pixels",
      page: 1,
    });
  });

  it("fails with too_large when an original is over the size limit", async () => {
    const { chapter } = await setup();
    const key = await upload(chapter.id, Buffer.alloc(31 * 1024 * 1024));
    await start(chapter.id, [key]);
    await processChapter(chapter.id, processorDeps());
    const row = await db.chapter.findUniqueOrThrow({
      where: { id: chapter.id },
    });
    expect(parseProcessingError(row.error)).toEqual({
      code: "too_large",
      page: 1,
    });
  });

  it("goes READY after a retry once the bad original is replaced", async () => {
    const { chapter } = await setup();
    const good = await upload(
      chapter.id,
      await makeImage({ width: 200, height: 300 }),
    );
    const bad = await upload(
      chapter.id,
      Buffer.from("not an image at all, sorry"),
      "jpg",
    );
    await start(chapter.id, [good, bad]);
    await processChapter(chapter.id, processorDeps());
    expect(
      (await db.chapter.findUniqueOrThrow({ where: { id: chapter.id } }))
        .status,
    ).toBe("FAILED");

    await storage.put(
      "private",
      bad,
      await makeImage({ width: 200, height: 300, format: "jpeg" }),
      "image/jpeg",
    );
    expect(
      await retryProcessing({ id: chapter.id }, { db, enqueue: () => {} }),
    ).toMatchObject({ ok: true });
    await processChapter(chapter.id, processorDeps());

    const row = await db.chapter.findUniqueOrThrow({
      where: { id: chapter.id },
    });
    expect(row).toMatchObject({ status: "READY", error: null, sourceKeys: [] });
    expect(await db.page.count({ where: { chapterId: chapter.id } })).toBe(2);
  });

  it("leaves no public file when one write fails beside a slow one", async () => {
    const { chapter } = await setup();
    const bytes = await makeImage({ width: 100, height: 100 });
    await start(chapter.id, [
      await upload(chapter.id, bytes),
      await upload(chapter.id, bytes),
    ]);
    let puts = 0;
    let slow: Promise<void> = Promise.resolve();
    const flaky: StorageService = {
      ...storage,
      put: (...args) => {
        if (++puts === 1) return Promise.reject(new Error("disk full"));
        slow = new Promise((done) => setTimeout(done, 30)).then(() =>
          storage.put(...args),
        );
        return slow;
      },
    };
    vi.spyOn(log, "error").mockImplementation(() => {});

    await processChapter(chapter.id, { db, storage: flaky });
    await slow;

    expect((await publicFiles()).filter((f) => f.endsWith(".webp"))).toEqual(
      [],
    );
  });

  describe("of an owner-only title", () => {
    async function ownerOnlyChapter() {
      const { title, chapter } = await setup();
      await db.title.update({
        where: { id: title.id },
        data: { ownerOnly: true },
      });
      return { title, chapter };
    }
    const pagesOf = (chapterId: string) =>
      db.page.findMany({ where: { chapterId }, orderBy: { position: "asc" } });
    const small = () => makeImage({ width: 100, height: 100 });

    it("writes pages to the private bucket only, also when run again", async () => {
      const { chapter } = await ownerOnlyChapter();
      await start(chapter.id, [await upload(chapter.id, await small())]);
      await processChapter(chapter.id, processorDeps());
      const [first] = await pagesOf(chapter.id);
      expect(first!.imageKey).toMatch(/^comics\//);
      expect(await storage.head("private", first!.imageKey)).not.toBeNull();

      await start(chapter.id, [await upload(chapter.id, await small())]);
      await processChapter(chapter.id, processorDeps());
      const [second] = await pagesOf(chapter.id);
      expect(await storage.head("private", second!.imageKey)).not.toBeNull();
      expect(await storage.head("private", first!.imageKey)).toBeNull();
      expect(await publicFiles()).toEqual([]);
    });

    it("fails, and can be retried, when the mark goes away meanwhile", async () => {
      const { title, chapter } = await ownerOnlyChapter();
      await start(chapter.id, [await upload(chapter.id, await small())]);
      const releasing: StorageService = {
        ...storage,
        put: async (...args) => {
          await db.title.update({
            where: { id: title.id },
            data: { ownerOnly: false },
          });
          return storage.put(...args);
        },
      };
      const put = vi.spyOn(storage, "put");
      await processChapter(chapter.id, { db, storage: releasing });

      const [bucket, key] = put.mock.calls[0]!;
      expect(bucket).toBe("private");
      expect(await storage.head("private", key)).toBeNull();
      const row = await db.chapter.findUniqueOrThrow({
        where: { id: chapter.id },
      });
      expect(row.status).toBe("FAILED");

      await retryProcessing({ id: chapter.id }, { db, enqueue: () => {} });
      await processChapter(chapter.id, processorDeps());
      const [page] = await pagesOf(chapter.id);
      expect(await storage.head("public", page!.imageKey)).not.toBeNull();
    });
  });

  it("does nothing for a chapter that is not PROCESSING", async () => {
    const { chapter } = await setup();
    await processChapter(chapter.id, processorDeps());
    expect(
      (await db.chapter.findUniqueOrThrow({ where: { id: chapter.id } }))
        .status,
    ).toBe("DRAFT");
    await expect(
      processChapter("missing", processorDeps()),
    ).resolves.toBeUndefined();
  });
});

describe("createChapterQueue", () => {
  it("runs a chapter queued twice only once, and one chapter at a time", async () => {
    let running = 0;
    let maxRunning = 0;
    const ran: string[] = [];
    const run = vi.fn(async (id: string) => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((resolve) => setTimeout(resolve, 20));
      ran.push(id);
      running -= 1;
    });
    const queue = createChapterQueue(run);
    queue.enqueue("a");
    queue.enqueue("a");
    queue.enqueue("b");
    await queue.waitForIdle();
    expect(ran).toEqual(["a", "b"]);
    expect(maxRunning).toBe(1);
  });

  it("runs again a chapter queued while its job is still finishing", async () => {
    const ran: string[] = [];
    let release = () => {};
    const queue = createChapterQueue(async (id) => {
      ran.push(id);
      if (ran.length === 1) await new Promise<void>((done) => (release = done));
    });
    queue.enqueue("a");
    await vi.waitFor(() => expect(ran).toHaveLength(1));
    // The job has set its status and is deleting files; the admin retries.
    queue.enqueue("a");
    release();
    await queue.waitForIdle();
    expect(ran).toEqual(["a", "a"]);
  });

  it("keeps going after a job throws", async () => {
    const ran: string[] = [];
    const queue = createChapterQueue(async (id) => {
      if (id === "bad") throw new Error("boom");
      ran.push(id);
    });
    vi.spyOn(log, "error").mockImplementation(() => {});
    queue.enqueue("bad");
    queue.enqueue("good");
    await queue.waitForIdle();
    expect(ran).toEqual(["good"]);
  });
});

describe("failInterruptedChapters", () => {
  it("marks PROCESSING chapters FAILED with the interrupted code", async () => {
    const title = await db.title.create({
      data: { type: "COMIC", name: "T", slug: "t" },
    });
    const [a, b, c] = await Promise.all(
      [1, 2, 3].map((number) =>
        db.chapter.create({
          data: {
            titleId: title.id,
            number,
            status: number === 3 ? "READY" : "PROCESSING",
          },
        }),
      ),
    );
    expect(await failInterruptedChapters(db)).toBe(2);
    for (const chapter of [a!, b!]) {
      const row = await db.chapter.findUniqueOrThrow({
        where: { id: chapter.id },
      });
      expect(row.status).toBe("FAILED");
      expect(parseProcessingError(row.error)).toEqual({ code: "interrupted" });
    }
    expect(
      (await db.chapter.findUniqueOrThrow({ where: { id: c!.id } })).status,
    ).toBe("READY");
  });
});
