import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draftInput } from "@/lib/import-schemas";
import { createTitle } from "@/server/admin/titles";
import { db } from "@/server/db/client";
import { waitForDeletions } from "@/server/jobs/deletions";
import { processPhoto } from "@/server/jobs/photo-processor";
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
  input({ type: "ALBUM", categorySlug: undefined, ...extra });

async function send(draft: ReturnType<typeof input>): Promise<string> {
  const result = await createDraft(draft, db);
  if (!result.ok) throw new Error(`setup failed: ${result.error}`);
  return result.data.id;
}
const titleRow = (id: string) =>
  db.title.findUniqueOrThrow({
    where: { id },
    include: {
      video: true,
      genres: true,
      photos: { orderBy: { position: "asc" } },
    },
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
      photos: [],
    });
    expect(row.genres).toHaveLength(1);
  });

  it("makes an empty album that only the owner sees", async () => {
    const row = await titleRow(await send(album()));
    expect(row).toMatchObject({
      type: "ALBUM",
      ownerOnly: true,
      video: null,
      photos: [],
    });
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
  /** Uploads photos the way the app does. Returns the keys. */
  async function upload(id: string, count = 1): Promise<string[]> {
    const files = Array.from({ length: count }, () => PHOTO);
    const result = await requestDraftUpload({ id, files }, deps());
    if (!result.ok || !("uploads" in result.data)) throw new Error("no upload");
    const bytes = await makeImage({ width: 50, height: 50, format: "jpeg" });
    const keys = result.data.uploads.map((one) => one.key);
    for (const key of keys) {
      await storage.put("private", key, bytes, "image/jpeg");
    }
    return keys;
  }
  const convertAll = async (id: string) => {
    for (const photo of (await titleRow(id)).photos) {
      await processPhoto(photo.id, { db, storage });
    }
  };

  it("goes from waiting to ready, with private photos in order", async () => {
    const id = await send(album());
    expect(await draftState(id, deps())).toEqual({
      ok: true,
      data: { state: "waiting" },
    });
    const keys = await upload(id, 3);
    expect(await finishDraft({ id, keys }, deps())).toMatchObject({
      data: { state: "processing" },
    });
    const { photos } = await titleRow(id);
    expect(photos.map((photo) => photo.sourceKey)).toEqual(keys);
    expect(enqueue.mock.calls).toEqual(photos.map((photo) => [photo.id]));

    await convertAll(id);
    expect(await draftState(id, deps())).toEqual({
      ok: true,
      data: { state: "ready" },
    });
    for (const { imageKey, thumbKey } of (await titleRow(id)).photos) {
      for (const key of [imageKey!, thumbKey!]) {
        expect(await storage.head("private", key)).not.toBeNull();
        expect(await storage.head("public", key)).toBeNull();
      }
    }
  });

  it("takes its photos once, however often the app asks", async () => {
    const id = await send(album());
    const keys = await upload(id, 2);
    await Promise.all([
      finishDraft({ id, keys }, deps()),
      finishDraft({ id, keys }, deps()),
    ]);
    expect((await titleRow(id)).photos).toHaveLength(2);
    expect(enqueue).toHaveBeenCalledTimes(2);
    await convertAll(id);
    expect(await finishDraft({ id, keys }, deps())).toMatchObject({
      data: { state: "ready" },
    });
    expect((await titleRow(id)).photos).toHaveLength(2);
    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(
      await requestDraftUpload({ id, files: [PHOTO] }, deps()),
    ).toMatchObject({ error: "wrong_status" });
  });

  it("names the photo that failed, and takes all of them again", async () => {
    const id = await send(album());
    const keys = await upload(id, 3);
    await storage.put("private", keys[1]!, Buffer.from("text"), "image/jpeg");
    await finishDraft({ id, keys }, deps());
    await convertAll(id);
    expect(await draftState(id, deps())).toMatchObject({
      ok: true,
      data: { state: "failed", page: 2 },
    });
    const old = (await titleRow(id)).photos;
    await db.title.update({
      where: { id },
      data: { coverKey: old[0]!.thumbKey },
    });

    // The same keys are an old question, not a new set of photos.
    await finishDraft({ id, keys }, deps());
    expect((await titleRow(id)).photos.map((p) => p.id)).toEqual(
      old.map((p) => p.id),
    );

    const fresh = await upload(id, 2);
    expect(await finishDraft({ id, keys: fresh }, deps())).toMatchObject({
      data: { state: "processing" },
    });
    const row = await titleRow(id);
    expect(row.photos.map((photo) => photo.sourceKey)).toEqual(fresh);
    expect(row.coverKey).toBeNull();
    await waitForDeletions();
    expect(await storage.head("private", old[0]!.imageKey!)).toBeNull();
    expect(await storage.head("private", keys[1]!)).toBeNull();
    await convertAll(id);
    expect(await draftState(id, deps())).toMatchObject({
      data: { state: "ready" },
    });
  });

  it("refuses keys of another album, the same key twice, and none", async () => {
    const id = await send(album());
    const other = await send(album({ name: "Other" }));
    const [key] = await upload(id);
    for (const wrong of [await upload(other), [key!, key!], []]) {
      expect(await finishDraft({ id, keys: wrong }, deps())).toMatchObject({
        error: "invalid",
      });
    }
    expect(enqueue).not.toHaveBeenCalled();
    expect(await requestDraftUpload({ id, files: [] }, deps())).toMatchObject({
      error: "invalid",
    });
  });
});

describe("what an app cannot reach", () => {
  const own = {
    type: "ALBUM" as const,
    name: "By hand",
    description: "",
    genreSlugs: [],
  };

  it.each([
    ["a title made on the website", {}],
    ["a draft whose mark is gone", { importId: "x", ownerOnly: false }],
    ["an owner-only title nobody sent", { ownerOnly: true }],
    ["a comic", { importId: "x", ownerOnly: true, type: "COMIC" as const }],
  ])("%s", async (_name, data) => {
    const created = await createTitle(own, db);
    if (!created.ok) throw new Error("setup failed");
    const { id } = created.data;
    await db.title.update({ where: { id }, data });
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
    ["a comic", { type: "COMIC" }],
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
