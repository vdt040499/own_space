import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { log } from "@/server/log";
import { StorageError, type StorageService } from "@/server/storage/types";
import { VideoError } from "@/server/video/types";
import { cleanDatabase } from "../../../test/clean-database";
import { fakeVideo } from "../../../test/fixtures/fake-video";
import {
  countLeftoverFiles,
  discardFiles,
  listDeletions,
  retryDeletions,
  runDeletions,
  startDeletions,
  waitForDeletions,
  type StoredFile,
} from "./deletions";

const MINUTE_MS = 60_000;
const NOW = new Date("2026-12-26T10:00:00Z");
const after = (minutes: number, from = NOW) =>
  new Date(from.getTime() + minutes * MINUTE_MS);

/** Asked to delete, in order, as "bucket/key". */
let asked: string[];
/** Names whose deletion fails. */
let broken: Set<string>;
let storage: StorageService;

beforeEach(async () => {
  await cleanDatabase(db);
  vi.spyOn(log, "error").mockImplementation(() => {});
  asked = [];
  broken = new Set();
  storage = {
    delete: async (bucket: string, key: string) => {
      asked.push(`${bucket}/${key}`);
      if (broken.has(`${bucket}/${key}`)) {
        throw new StorageError("request_failed");
      }
    },
  } as Partial<StorageService> as StorageService;
});
afterEach(() => vi.restoreAllMocks());

const deps = (now = NOW) => ({ db, storage, now: () => now });
const pages = (count: number): StoredFile[] =>
  Array.from({ length: count }, (_, n) => ({
    store: "public",
    key: `p${String(n).padStart(4, "0")}`,
  }));
const waiting = () =>
  db.pendingDeletion.findMany({ orderBy: [{ key: "asc" }, { store: "asc" }] });

describe("listDeletions", () => {
  it("lists each file once and leaves out empty keys", async () => {
    const files: StoredFile[] = [
      { store: "public", key: "cover" },
      { store: "public", key: "cover" },
      { store: "private", key: "cover" },
      { store: "video", key: null },
      { store: "private", key: undefined },
    ];
    expect(await listDeletions(db, files, NOW)).toHaveLength(2);
    // Listed again by someone else: still one row each.
    await listDeletions(db, files, NOW);
    expect(await waiting()).toMatchObject([
      { store: "PRIVATE", key: "cover", attempts: 0, nextTryAt: after(10) },
      { store: "PUBLIC", key: "cover", attempts: 0, nextTryAt: after(10) },
    ]);
  });

  it("takes the files of a very long comic", async () => {
    await listDeletions(db, pages(2500), NOW);
    expect(await db.pendingDeletion.count()).toBe(2500);
  });

  it("lists nothing when the transaction fails", async () => {
    await expect(
      db.$transaction(async (tx) => {
        await listDeletions(tx, pages(3), NOW);
        throw new Error("rolled back");
      }),
    ).rejects.toThrow("rolled back");
    expect(await waiting()).toEqual([]);
  });
});

describe("the first pass", () => {
  it("deletes the files where they are and empties the list", async () => {
    const video = fakeVideo();
    const listed = await listDeletions(
      db,
      [
        { store: "public", key: "a" },
        { store: "private", key: "b" },
        { store: "video", key: "v" },
      ],
      NOW,
    );
    startDeletions(listed, { ...deps(), video: video.service });
    await waitForDeletions();
    expect(asked.sort()).toEqual(["private/b", "public/a"]);
    expect(video.calls.deleted).toEqual(["v"]);
    expect(await waiting()).toEqual([]);
  });

  it("stops at a failure and leaves the rest to the job", async () => {
    const files = pages(30);
    for (const { key } of files) broken.add(`public/${key}`);
    await runDeletions(await listDeletions(db, files, NOW), deps());
    // Only those that were already running.
    expect(asked.length).toBeLessThanOrEqual(8);
    const rows = await waiting();
    expect(rows).toHaveLength(30);
    expect(rows[0]).toMatchObject({ attempts: 1, nextTryAt: after(5) });
    expect(rows[29]).toMatchObject({ attempts: 0, nextTryAt: after(10) });
  });
});

describe("discardFiles", () => {
  it("deletes files that never got a row", async () => {
    await discardFiles([{ store: "private", key: "new" }], deps());
    expect(asked).toEqual(["private/new"]);
    expect(await waiting()).toEqual([]);
  });

  it("remembers them when that fails", async () => {
    broken.add("private/new");
    await discardFiles([{ store: "private", key: "new" }], deps());
    expect(await waiting()).toMatchObject([{ key: "new", attempts: 1 }]);
  });

  it("still tries when the list cannot be written, and does not throw", async () => {
    const failing = db.$extends({
      query: {
        pendingDeletion: {
          createMany: () => Promise.reject(new Error("no space left")),
        },
      },
    }) as unknown as typeof db;
    await discardFiles([{ store: "public", key: "new" }], {
      ...deps(),
      db: failing,
    });
    expect(asked).toEqual(["public/new"]);
  });
});

describe("retryDeletions", () => {
  it("picks up what a restart left, but not before 10 minutes", async () => {
    await listDeletions(db, pages(2), NOW);
    await retryDeletions(deps(after(9)));
    expect(asked).toEqual([]);
    await retryDeletions(deps(after(10)));
    expect(asked.sort()).toEqual(["public/p0000", "public/p0001"]);
    expect(await waiting()).toEqual([]);
  });

  it("waits longer after every failure, up to 6 hours", async () => {
    broken.add("public/p0000");
    await listDeletions(db, pages(1), NOW);
    const waits: number[] = [];
    for (let turn = 0; turn < 9; turn++) {
      const [row] = await waiting();
      await retryDeletions(deps(row!.nextTryAt));
      const [next] = await waiting();
      waits.push(
        (next!.nextTryAt.getTime() - row!.nextTryAt.getTime()) / MINUTE_MS,
      );
    }
    expect(waits).toEqual([5, 10, 20, 40, 80, 160, 320, 360, 360]);
    expect(await waiting()).toMatchObject([{ attempts: 9 }]);
  });

  it("goes on after a file that fails", async () => {
    broken.add("public/p0000");
    await listDeletions(db, pages(20), NOW);
    await retryDeletions(deps(after(10)));
    expect(asked).toHaveLength(20);
    expect(await waiting()).toMatchObject([{ key: "p0000", attempts: 1 }]);
  });

  it("takes at most 100 files a turn, the longest waiting first", async () => {
    await listDeletions(db, pages(100), after(1));
    await listDeletions(db, [{ store: "public", key: "oldest" }], NOW);
    await retryDeletions(deps(after(30)));
    expect(asked).toHaveLength(100);
    expect(asked).toContain("public/oldest");
    expect(await waiting()).toHaveLength(1);
  });

  it("retries a video too", async () => {
    const video = fakeVideo();
    const remove = video.service.delete;
    video.service.delete = async () => {
      throw new VideoError("down");
    };
    const withVideo = (now: Date) => ({ ...deps(now), video: video.service });
    await discardFiles([{ store: "video", key: "v" }], withVideo(NOW));
    expect(await waiting()).toMatchObject([{ store: "VIDEO", attempts: 1 }]);
    video.service.delete = remove;
    await retryDeletions(withVideo(after(5)));
    expect(video.calls.deleted).toEqual(["v"]);
    expect(await waiting()).toEqual([]);
  });
});

describe("countLeftoverFiles", () => {
  it("counts files listed more than an hour ago", async () => {
    await listDeletions(db, pages(3), NOW);
    await db.pendingDeletion.updateMany({ data: { createdAt: NOW } });
    expect(await countLeftoverFiles(db, after(59))).toBe(0);
    expect(await countLeftoverFiles(db, after(61))).toBe(3);
  });
});
