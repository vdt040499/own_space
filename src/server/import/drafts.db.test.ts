import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draftInput } from "@/lib/import-schemas";
import { createTitle } from "@/server/admin/titles";
import { db } from "@/server/db/client";
import { processChapter } from "@/server/jobs/chapter-processor";
import { log } from "@/server/log";
import { createLocalDriver } from "@/server/storage/local-driver";
import type { StorageService } from "@/server/storage/types";
import { VideoError } from "@/server/video/types";
import { cleanDatabase } from "../../../test/clean-database";
import { fakeVideo } from "../../../test/fixtures/fake-video";
import { makeImage } from "../../../test/fixtures/images";
import {
  createDraft,
  draftState,
  finishDraft,
  requestDraftUpload,
} from "./drafts";

let root: string;
let storage: StorageService;
let video: ReturnType<typeof fakeVideo>;
const enqueue = vi.fn();

beforeEach(async () => {
  await cleanDatabase(db);
  enqueue.mockReset();
  video = fakeVideo();
  root = await mkdtemp(join(tmpdir(), "os-import-"));
  storage = createLocalDriver({
    rootDir: root,
    baseUrl: "http://localhost:3000",
    secret: "s".repeat(32),
  });
  await db.category.create({ data: { name: "Vlog", slug: "vlog" } });
  await db.genre.create({ data: { name: "Biển", slug: "bien" } });
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(root, { recursive: true, force: true });
});

const deps = () => ({ db, storage, video: video.service, enqueue });

const input = (extra: object = {}) =>
  draftInput.parse({
    importId: randomUUID(),
    type: "VIDEO",
    name: "Sunny Day",
    categorySlug: "vlog",
    genreSlugs: ["bien"],
    ageRating: "AGE_18",
    rightsNote: "@someone: with permission",
    ...extra,
  });
const album = (extra: object = {}) =>
  input({ type: "COMIC", categorySlug: undefined, ...extra });

async function send(draft: ReturnType<typeof input>): Promise<string> {
  const result = await createDraft(draft, db);
  if (!result.ok) throw new Error(`setup failed: ${result.error}`);
  return result.data.id;
}
const titleRow = (id: string) =>
  db.title.findUniqueOrThrow({
    where: { id },
    include: { video: true, chapters: true, genres: true },
  });

const PHOTO = { name: "a.jpg", size: 1000, type: "image/jpeg" as const };

describe("createDraft", () => {
  it("makes a video draft that only the owner sees", async () => {
    const draft = input();
    const row = await titleRow(await send(draft));
    expect(row).toMatchObject({
      type: "VIDEO",
      slug: "sunny-day",
      status: "DRAFT",
      ownerOnly: true,
      importId: draft.importId,
      ageRating: "AGE_18",
      rightsNote: "@someone: with permission",
      video: { status: "DRAFT", bunnyVideoId: null },
      chapters: [],
    });
    expect(row.genres).toHaveLength(1);
  });

  it("makes an album with its one empty chapter", async () => {
    const row = await titleRow(await send(album()));
    expect(row).toMatchObject({ type: "COMIC", ownerOnly: true, video: null });
    expect(row.chapters).toHaveLength(1);
    expect(Number(row.chapters[0]!.number)).toBe(1);
  });

  it("finds the first draft when the same one is sent again", async () => {
    const draft = input();
    const id = await send(draft);
    expect(await createDraft(draft, db)).toEqual({
      ok: true,
      data: { id, created: false },
    });
    const together = input({ name: "Twice at once" });
    const ids = await Promise.all([send(together), send(together)]);
    expect(ids[0]).toBe(ids[1]);
    expect(await db.title.count()).toBe(2);
  });

  it("finds a free slug, also for a name without letters", async () => {
    await send(input());
    const second = input();
    expect((await titleRow(await send(second))).slug).toBe(
      `sunny-day-${second.importId.slice(0, 8)}`,
    );
    const signs = input({ name: "☀️" });
    expect((await titleRow(await send(signs))).slug).toBe(
      `draft-${signs.importId.slice(0, 8)}`,
    );
  });

  it("refuses unknown tags and categories", async () => {
    expect(
      await createDraft(input({ genreSlugs: ["nope"] }), db),
    ).toMatchObject({
      error: "invalid",
      fieldErrors: { genreSlugs: "unknown" },
    });
    expect(
      await createDraft(input({ categorySlug: "nope" }), db),
    ).toMatchObject({ error: "invalid" });
  });

  it("does not hand back a title that is no longer owner-only", async () => {
    const draft = input();
    const id = await send(draft);
    await db.title.update({ where: { id }, data: { ownerOnly: false } });
    expect(await createDraft(draft, db)).toEqual({
      ok: false,
      error: "conflict",
    });
  });
});

describe("a video draft", () => {
  it("goes from waiting to ready", async () => {
    const id = await send(input());
    expect(await draftState(id, deps())).toEqual({
      ok: true,
      data: { state: "waiting" },
    });
    const upload = await requestDraftUpload({ id, files: [] }, deps());
    expect(upload).toEqual({
      ok: true,
      data: {
        videoId: "video-1",
        endpoint: "https://upload.example",
        headers: { VideoId: "video-1" },
      },
    });
    video.videos.set("video-1", { state: "processing" });
    expect(await finishDraft({ id, keys: [] }, deps())).toMatchObject({
      data: { state: "processing" },
    });
    video.videos.set("video-1", { state: "ready", durationSec: 9 });
    vi.spyOn(log, "error").mockImplementation(() => {}); // it has no thumbnail
    expect(await draftState(id, deps())).toMatchObject({
      data: { state: "ready" },
    });
  });

  it("cannot be replaced once it is ready", async () => {
    const id = await send(input());
    await db.video.update({
      where: { titleId: id },
      data: { status: "READY", bunnyVideoId: "old" },
    });
    expect(await requestDraftUpload({ id, files: [] }, deps())).toEqual({
      ok: false,
      error: "wrong_status",
    });
    expect(video.calls).toMatchObject({ create: 0, deleted: [] });
  });

  it("says why it failed, and accepts the file again", async () => {
    const id = await send(input());
    await db.video.update({
      where: { titleId: id },
      data: { status: "FAILED", error: "encode_failed", bunnyVideoId: "bad" },
    });
    video.videos.set("bad", { state: "failed", code: "encode_failed" });
    expect(await draftState(id, deps())).toEqual({
      ok: true,
      data: { state: "failed", reason: "encode_failed" },
    });
    expect(await requestDraftUpload({ id, files: [] }, deps())).toMatchObject({
      ok: true,
    });
  });

  it("answers with the last known state when the provider is down", async () => {
    const id = await send(input());
    await db.video.update({
      where: { titleId: id },
      data: { status: "PROCESSING", bunnyVideoId: "v" },
    });
    video.service.get = async () => {
      throw new VideoError("down");
    };
    vi.spyOn(log, "warn").mockImplementation(() => {});
    expect(await draftState(id, deps())).toMatchObject({
      data: { state: "processing" },
    });
  });
});

describe("an album draft", () => {
  /** Uploads one photo the way the app does. Returns the keys. */
  async function upload(id: string): Promise<string[]> {
    const result = await requestDraftUpload({ id, files: [PHOTO] }, deps());
    if (!result.ok || !("uploads" in result.data)) throw new Error("no upload");
    const bytes = await makeImage({ width: 50, height: 50, format: "jpeg" });
    const keys = result.data.uploads.map((one) => one.key);
    for (const key of keys) {
      await storage.put("private", key, bytes, "image/jpeg");
    }
    return keys;
  }

  it("goes from waiting to ready, with private pages", async () => {
    const id = await send(album());
    const keys = await upload(id);
    expect(await finishDraft({ id, keys }, deps())).toMatchObject({
      data: { state: "processing" },
    });
    const { chapters } = await titleRow(id);
    expect(enqueue).toHaveBeenCalledExactlyOnceWith(chapters[0]!.id);

    // The answer got lost and the app asks again: no second job.
    expect(await finishDraft({ id, keys }, deps())).toMatchObject({
      data: { state: "processing" },
    });
    expect(enqueue).toHaveBeenCalledTimes(1);

    await processChapter(chapters[0]!.id, { db, storage });
    expect(await draftState(id, deps())).toEqual({
      ok: true,
      data: { state: "ready" },
    });
    const page = await db.page.findFirstOrThrow();
    expect(await storage.head("private", page.imageKey)).not.toBeNull();
    expect(await storage.head("public", page.imageKey)).toBeNull();
  });

  it("cannot be replaced once it is ready", async () => {
    const id = await send(album());
    const keys = await upload(id);
    await db.chapter.updateMany({ data: { status: "READY" } });
    expect(
      await requestDraftUpload({ id, files: [PHOTO] }, deps()),
    ).toMatchObject({ error: "wrong_status" });
    expect(await finishDraft({ id, keys }, deps())).toMatchObject({
      data: { state: "ready" },
    });
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("refuses keys of another album, and no keys at all", async () => {
    const id = await send(album());
    const other = await send(album({ name: "Other" }));
    const keys = await upload(other);
    for (const wrong of [keys, []]) {
      expect(await finishDraft({ id, keys: wrong }, deps())).toMatchObject({
        error: "invalid",
      });
    }
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("names the photo that failed", async () => {
    const id = await send(album());
    await db.chapter.updateMany({
      data: { status: "FAILED", error: '{"code":"decode_failed","page":2}' },
    });
    expect(await draftState(id, deps())).toEqual({
      ok: true,
      data: { state: "failed", reason: "decode_failed", page: 2 },
    });
  });
});

describe("what an app cannot reach", () => {
  const own = {
    type: "COMIC" as const,
    name: "By hand",
    description: "",
    genreSlugs: [],
  };

  it.each([
    ["a title made on the website", {}],
    ["a draft whose mark is gone", { importId: "x", ownerOnly: false }],
    ["an owner-only title nobody sent", { ownerOnly: true }],
  ])("%s", async (_name, data) => {
    const created = await createTitle(own, db);
    if (!created.ok) throw new Error("setup failed");
    const { id } = created.data;
    await db.title.update({ where: { id }, data });
    await db.chapter.create({ data: { titleId: id, number: 1 } });
    const missing = { ok: false, error: "not_found" };
    expect(await draftState(id, deps())).toEqual(missing);
    expect(await requestDraftUpload({ id, files: [PHOTO] }, deps())).toEqual(
      missing,
    );
    expect(await finishDraft({ id, keys: ["k"] }, deps())).toEqual(missing);
  });
});

describe("draftInput", () => {
  it.each([
    ["no rights note", { rightsNote: "  " }],
    ["no age rating", { ageRating: undefined }],
    ["an unknown type", { type: "ALBUM" }],
    ["a made-up import id", { importId: "1" }],
  ])("refuses %s", (_name, extra) => {
    expect(() => input(extra)).toThrow();
  });

  it("drops fields an app may not set", () => {
    const draft = input({ ownerOnly: false, status: "PUBLISHED", slug: "x" });
    expect(draft).not.toHaveProperty("ownerOnly");
    expect(draft).not.toHaveProperty("status");
    expect(draft).not.toHaveProperty("slug");
  });

  it("takes a rights note that names many people", () => {
    expect(input({ rightsNote: "x".repeat(2000) }).rightsNote).toHaveLength(
      2000,
    );
    expect(() => input({ rightsNote: "x".repeat(2001) })).toThrow();
  });
});
