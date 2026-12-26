import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "@/messages/en";
import { createSession } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { createLocalDriver } from "@/server/storage/local-driver";
import type { StorageService } from "@/server/storage/types";
import { VideoError, type FilePart } from "@/server/video/types";
import { cleanDatabase } from "../../../../test/clean-database";
import { fakeVideo } from "../../../../test/fixtures/fake-video";
import { readZip } from "../../../../test/fixtures/read-zip";

const session = vi.hoisted(() => ({ token: undefined as string | undefined }));
const services = vi.hoisted(() => ({
  storage: undefined as unknown,
  video: undefined as unknown,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (session.token ? { value: session.token } : undefined),
  }),
}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/navigation", () => ({
  unauthorized: vi.fn(),
  forbidden: vi.fn(),
  redirect: vi.fn(),
}));
vi.mock("@/server/storage", async (original) => ({
  ...(await original<object>()),
  getStorage: () => services.storage,
}));
vi.mock("@/server/video", async (original) => ({
  ...(await original<object>()),
  getVideoService: () => services.video,
}));

import { GET as getAlbum } from "./albums/[slug]/route";
import { GET as getPhoto } from "./photos/[id]/route";
import { GET as getVideo } from "./videos/[slug]/route";

let root: string;
let storage: StorageService;
let video: ReturnType<typeof fakeVideo>;

beforeEach(async () => {
  await cleanDatabase(db);
  root = await mkdtemp(join(tmpdir(), "os-downloads-"));
  storage = createLocalDriver({
    rootDir: root,
    baseUrl: "http://localhost:3000",
    secret: "s".repeat(32),
  });
  services.storage = storage;
  video = fakeVideo();
  services.video = video.service;
  session.token = undefined;
});
afterEach(() => rm(root, { recursive: true, force: true }));

const request = (headers?: HeadersInit) =>
  new Request("http://localhost:3000/api/downloads", { headers });
const album = (slug: string) =>
  getAlbum(request(), { params: Promise.resolve({ slug }) });
const photo = (id: string) =>
  getPhoto(request(), { params: Promise.resolve({ id }) });

type Who = "ADMIN" | "allowed" | "not allowed" | "blocked";

/** Logs in as a new account of this kind. */
async function as(who: Who) {
  const user = await db.user.create({
    data: {
      email: `${who.replace(" ", "-")}-${Math.random()}@example.com`,
      displayName: who,
      passwordHash: "x",
      role: who === "ADMIN" ? "ADMIN" : "READER",
      canDownload: who === "allowed" || who === "blocked",
    },
  });
  session.token = (await createSession(user.id)).token;
  if (who === "blocked") {
    await db.user.update({
      where: { id: user.id },
      data: { blockedAt: new Date() },
    });
  }
}

const PUBLISHED = {
  status: "PUBLISHED",
  ageRating: "ALL",
  rightsNote: "Original work by the owner",
} as const;

/** An album whose READY photos hold their own id as content. */
async function makeAlbum(slug: string, photoIds: string[], extra: object = {}) {
  const title = await db.title.create({
    data: { type: "ALBUM", name: slug, slug, ...PUBLISHED, ...extra },
  });
  for (const [index, id] of photoIds.entries()) {
    const imageKey = `albums/${id}/large.webp`;
    const bucket = title.ownerOnly ? "private" : "public";
    await storage.put(bucket, imageKey, Buffer.from(id), "image/webp");
    await db.photo.create({
      data: {
        id,
        titleId: title.id,
        // Gaps, as after a delete.
        position: (index + 1) * 10,
        status: "READY",
        width: 3,
        height: 2,
        imageKey,
        thumbKey: `albums/${id}/thumb.webp`,
      },
    });
  }
  return title;
}

const unzip = async (response: Response) =>
  readZip(Buffer.from(await response.arrayBuffer())).map(
    ({ name, data }) => `${name}: ${data}`,
  );

describe("who may download", () => {
  it.each([
    ["nobody", undefined, 401, messages.download.login],
    ["a blocked friend", "blocked", 401, messages.download.login],
    [
      "a friend without the permission",
      "not allowed",
      403,
      messages.download.notAllowed,
    ],
  ] as const)("refuses %s", async (_, who, status, text) => {
    await makeAlbum("trip", ["p1"]);
    if (who) await as(who);
    for (const response of [await album("trip"), await photo("p1")]) {
      expect(response.status).toBe(status);
      expect(await response.text()).toBe(text);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
  });

  it.each(["allowed", "ADMIN"] as const)("serves %s", async (who) => {
    await makeAlbum("trip", ["p1"]);
    await as(who);
    expect((await album("trip")).status).toBe(200);
    expect((await photo("p1")).status).toBe(200);
  });

  it("stops at once when the permission is taken away", async () => {
    await makeAlbum("trip", ["p1"]);
    await as("allowed");
    expect((await photo("p1")).status).toBe(200);
    await db.user.updateMany({ data: { canDownload: false } });
    expect((await photo("p1")).status).toBe(403);
  });

  it.each([
    ["a draft", { status: "DRAFT" }],
    ["an owner-only album", { status: "READY", ownerOnly: true }],
  ])("gives %s to the ADMIN only", async (_, extra) => {
    await makeAlbum("secret", ["p1"], extra);
    await as("allowed");
    expect((await album("secret")).status).toBe(404);
    expect((await photo("p1")).status).toBe(404);
    await as("ADMIN");
    expect(await unzip(await album("secret"))).toEqual(["secret-001.webp: p1"]);
    expect(await (await photo("p1")).text()).toBe("p1");
  });
});

describe("files", () => {
  it("sends the album in order, without unfinished photos", async () => {
    const { id: titleId } = await makeAlbum("trip", ["p1", "p2", "p3"]);
    await db.photo.create({ data: { titleId, position: 15 } });
    await as("allowed");
    const response = await album("trip");
    expect(Object.fromEntries(response.headers)).toMatchObject({
      "content-type": "application/zip",
      "content-disposition": 'attachment; filename="trip.zip"',
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    });
    expect(await unzip(response)).toEqual([
      "trip-001.webp: p1",
      "trip-002.webp: p2",
      "trip-003.webp: p3",
    ]);
  });

  it("names a photo by its place, as the full-screen view counts", async () => {
    const { id: titleId } = await makeAlbum("trip", ["p1", "p2", "p3"]);
    await db.photo.create({ data: { titleId, position: 15 } });
    await as("allowed");
    const response = await photo("p2");
    expect(Object.fromEntries(response.headers)).toMatchObject({
      "content-type": "image/webp",
      "content-disposition": 'attachment; filename="trip-002.webp"',
    });
    expect(await response.text()).toBe("p2");
  });

  it("answers 404 to what does not exist or cannot be downloaded", async () => {
    await makeAlbum("empty", []);
    await db.title.create({
      data: { type: "COMIC", name: "C", slug: "comic" },
    });
    await as("ADMIN");
    for (const slug of ["empty", "comic", "missing", "Not a slug", "../x"]) {
      expect((await album(slug)).status, slug).toBe(404);
    }
    for (const id of ["missing", "../x", ""]) {
      expect((await photo(id)).status, id).toBe(404);
    }
  });

  it("answers 503 when the first photo cannot be read", async () => {
    await makeAlbum("trip", ["p1", "p2"]);
    await storage.delete("public", "albums/p1/large.webp");
    await as("allowed");
    for (const response of [await album("trip"), await photo("p1")]) {
      expect(response.status).toBe(503);
      expect(await response.text()).toBe(messages.download.unavailable);
    }
  });

  it("breaks off when a later photo cannot be read", async () => {
    await makeAlbum("trip", ["p1", "p2"]);
    await storage.delete("public", "albums/p2/large.webp");
    await as("allowed");
    const response = await album("trip");
    expect(response.status).toBe(200);
    await expect(response.arrayBuffer()).rejects.toThrow();
  });
});

describe("limits", () => {
  const albums = async (count: number) => {
    const statuses: number[] = [];
    for (let n = 0; n < count; n++) {
      const response = await album("trip");
      statuses.push(response.status);
      await response.body?.cancel();
    }
    return statuses;
  };

  it("gives each friend 10 albums an hour", async () => {
    await makeAlbum("trip", ["p1"]);
    await as("allowed");
    expect(await albums(10)).toEqual(Array(10).fill(200));
    const refused = await album("trip");
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("3600");
    expect(refused.headers.get("cache-control")).toBe("private, no-store");
    expect(await refused.text()).toBe(messages.download.tooMany);
    // Photos and other friends have their own budget.
    expect((await photo("p1")).status).toBe(200);
    await as("allowed");
    expect((await album("trip")).status).toBe(200);
  });

  it("does not limit the ADMIN", async () => {
    await makeAlbum("trip", ["p1"]);
    await as("ADMIN");
    expect(await albums(12)).toEqual(Array(12).fill(200));
  });
});

describe("videos", () => {
  const download = (slug: string, headers?: HeadersInit) =>
    getVideo(request(headers), { params: Promise.resolve({ slug }) });

  async function makeVideo(slug: string, extra: object = {}) {
    const category = await db.category.create({ data: { name: slug, slug } });
    await db.title.create({
      data: {
        type: "VIDEO",
        name: slug,
        slug,
        ...PUBLISHED,
        categoryId: category.id,
        ...extra,
        video: { create: { status: "READY", bunnyVideoId: `id-${slug}` } },
      },
    });
  }
  const setFile = (slug: string, open: (part?: FilePart) => Response) =>
    video.mp4s.set(`id-${slug}`, { height: 720, open });

  it("refuses nobody and a friend without the permission", async () => {
    await makeVideo("clip");
    setFile("clip", () => new Response("mp4"));
    expect((await download("clip")).status).toBe(401);
    await as("not allowed");
    expect((await download("clip")).status).toBe(403);
  });

  it("sends the file under the title's name and hides the provider", async () => {
    await makeVideo("clip");
    setFile(
      "clip",
      () =>
        new Response("mp4", {
          headers: {
            "content-length": "3",
            "accept-ranges": "bytes",
            etag: '"1"',
            server: "BunnyCDN",
            "cdn-pullzone": "42",
          },
        }),
    );
    await as("allowed");
    const response = await download("clip");
    expect(response.status).toBe(200);
    expect(Object.fromEntries(response.headers)).toEqual({
      "accept-ranges": "bytes",
      "cache-control": "private, no-store",
      "content-disposition": 'attachment; filename="clip.mp4"',
      "content-length": "3",
      "content-type": "video/mp4",
      etag: '"1"',
      "x-content-type-options": "nosniff",
    });
    expect(await response.text()).toBe("mp4");
  });

  it("continues where a download stopped", async () => {
    await makeVideo("clip");
    const open = vi.fn(
      () =>
        new Response("4", {
          status: 206,
          headers: { "content-range": "bytes 3-3/4" },
        }),
    );
    setFile("clip", open);
    await as("allowed");
    const response = await download("clip", {
      range: "bytes=3-",
      "if-range": '"1"',
    });
    expect(open).toHaveBeenCalledWith({ range: "bytes=3-", ifRange: '"1"' });
    expect(response.status).toBe(206);
    expect(response.headers.get("content-range")).toBe("bytes 3-3/4");
  });

  it("answers 404 without an MP4, and for a draft unless it is the ADMIN", async () => {
    await makeVideo("clip");
    await makeVideo("draft", { status: "DRAFT" });
    setFile("draft", () => new Response("mp4"));
    await as("allowed");
    for (const slug of ["clip", "draft", "missing", "Not a slug"]) {
      expect((await download(slug)).status, slug).toBe(404);
    }
    await as("ADMIN");
    expect((await download("draft")).status).toBe(200);
  });

  it("answers 503 when the provider cannot be reached", async () => {
    await makeVideo("clip");
    setFile("clip", () => {
      throw new VideoError("network error");
    });
    await as("allowed");
    expect((await download("clip")).status).toBe(503);
  });

  it("gives a friend 30 requests an hour", async () => {
    await makeVideo("clip");
    setFile("clip", () => new Response("mp4"));
    await as("allowed");
    for (let n = 0; n < 30; n++) {
      expect((await download("clip")).status).toBe(200);
    }
    expect((await download("clip")).status).toBe(429);
  });
});
