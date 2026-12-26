import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { log } from "@/server/log";
import { createLocalDriver } from "@/server/storage/local-driver";
import { StorageError, type StorageService } from "@/server/storage/types";
import { VideoError } from "@/server/video/types";
import { cleanDatabase } from "../../../test/clean-database";
import { fakeVideo } from "../../../test/fixtures/fake-video";
import { makeImage } from "../../../test/fixtures/images";
import { addMissingVideoCovers, addVideoCover } from "./video-cover";
import { recheckVideos, syncVideo } from "./video-sync";

let video: ReturnType<typeof fakeVideo>;
let storage: StorageService;
let root: string;
let logged: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  await cleanDatabase(db);
  video = fakeVideo();
  video.videos.set("v", { state: "ready", durationSec: 5 });
  video.thumbnails.set(
    "v",
    await makeImage({ width: 1080, height: 1920, format: "jpeg" }),
  );
  root = await mkdtemp(join(tmpdir(), "os-cover-"));
  storage = createLocalDriver({
    rootDir: root,
    baseUrl: "http://localhost:3000",
    secret: "s".repeat(32),
  });
  logged = vi.spyOn(log, "error").mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(root, { recursive: true, force: true });
});

const deps = () => ({ db, video: video.service, storage });

async function makeVideo(
  status: "PROCESSING" | "READY" = "READY",
  coverKey: string | null = null,
) {
  const title = await db.title.create({
    data: {
      type: "VIDEO",
      name: "clip",
      slug: "clip",
      coverKey,
      video: { create: { bunnyVideoId: "v", status } },
    },
  });
  return title.id;
}
const cover = (id: string) =>
  db.title.findUniqueOrThrow({ where: { id } }).then((t) => t.coverKey);

describe("addVideoCover", () => {
  it("stores the thumbnail as the title's cover", async () => {
    const id = await makeVideo();
    expect(await addVideoCover(id, deps())).toBe(true);
    const key = await cover(id);
    expect(key).toMatch(new RegExp(`^covers/${id}/auto-[0-9a-f-]{36}\\.webp$`));
    expect(await storage.head("public", key!)).not.toBeNull();
  });

  it("keeps the cover of an owner-only title private", async () => {
    const id = await makeVideo();
    await db.title.update({ where: { id }, data: { ownerOnly: true } });
    expect(await addVideoCover(id, deps())).toBe(true);
    const key = await cover(id);
    expect(await storage.head("private", key!)).not.toBeNull();
    expect(await storage.head("public", key!)).toBeNull();
  });

  it("saves no cover when the mark goes away meanwhile", async () => {
    const id = await makeVideo();
    await db.title.update({ where: { id }, data: { ownerOnly: true } });
    const put = vi.spyOn(storage, "put");
    const load = video.service.thumbnail;
    video.service.thumbnail = async (videoId) => {
      await db.title.update({ where: { id }, data: { ownerOnly: false } });
      return load(videoId);
    };
    await addVideoCover(id, deps());
    expect(await cover(id)).toBeNull();
    expect(await storage.head("private", put.mock.calls[0]![1])).toBeNull();
  });

  it("leaves a picked cover alone and does not ask the provider", async () => {
    const id = await makeVideo("READY", "covers/x/picked.webp");
    expect(await addVideoCover(id, deps())).toBe(true);
    expect(await cover(id)).toBe("covers/x/picked.webp");
    expect(video.calls.thumbnail).toBe(0);
  });

  it("keeps a cover picked while the thumbnail was loading", async () => {
    const id = await makeVideo();
    const put = vi.spyOn(storage, "put");
    const load = video.service.thumbnail;
    video.service.thumbnail = async (videoId) => {
      await db.title.update({
        where: { id },
        data: { coverKey: "covers/x/picked.webp" },
      });
      return load(videoId);
    };
    await addVideoCover(id, deps());
    expect(await cover(id)).toBe("covers/x/picked.webp");
    // The file that lost the race is not left behind.
    expect(await storage.head("public", put.mock.calls[0]![1])).toBeNull();
    expect(await db.pendingDeletion.count()).toBe(0);
  });

  it("remembers a cover nobody needs when storage cannot delete", async () => {
    const id = await makeVideo();
    const load = video.service.thumbnail;
    video.service.thumbnail = async (videoId) => {
      await db.title.update({
        where: { id },
        data: { coverKey: "covers/x/picked.webp" },
      });
      return load(videoId);
    };
    vi.spyOn(storage, "delete").mockRejectedValue(
      new StorageError("request_failed"),
    );
    expect(await addVideoCover(id, deps())).toBe(true);
    expect(await db.pendingDeletion.findMany()).toMatchObject([
      { store: "PUBLIC", key: expect.stringContaining(`covers/${id}/auto-`) },
    ]);
  });

  it("drops the thumbnail of a video replaced meanwhile", async () => {
    const id = await makeVideo();
    const load = video.service.thumbnail;
    video.service.thumbnail = async (videoId) => {
      await db.video.update({
        where: { titleId: id },
        data: { bunnyVideoId: "new" },
      });
      return load(videoId);
    };
    await addVideoCover(id, deps());
    expect(await cover(id)).toBeNull();
  });

  it.each([
    ["is missing", async () => null],
    ["is not an image", async () => Buffer.from("<html>403</html>")],
    [
      "cannot be fetched",
      async () => {
        throw new VideoError("down");
      },
    ],
  ])("logs and goes on when the thumbnail %s", async (_, thumbnail) => {
    const id = await makeVideo();
    video.service.thumbnail = thumbnail;
    expect(await addVideoCover(id, deps())).toBe(false);
    expect(await cover(id)).toBeNull();
    expect(logged).toHaveBeenCalledWith("video.cover_failed", {
      titleId: id,
      error: expect.any(Error),
    });
  });
});

describe("when covers are made", () => {
  it("makes one as soon as the video is ready", async () => {
    const id = await makeVideo("PROCESSING");
    expect(await syncVideo(id, deps())).toBe("READY");
    expect(await cover(id)).toContain("/auto-");
  });

  it("still marks the video ready when the cover fails", async () => {
    const id = await makeVideo("PROCESSING");
    video.thumbnails.clear();
    expect(await syncVideo(id, deps())).toBe("READY");
    expect(await cover(id)).toBeNull();
  });

  it("gives a cover to a video that was ready before", async () => {
    const id = await makeVideo();
    await recheckVideos(deps());
    expect(await cover(id)).toContain("/auto-");
  });

  it("stops after three failures", async () => {
    await makeVideo();
    video.thumbnails.clear();
    const failures = new Map<string, number>();
    for (let i = 0; i < 5; i++) await addMissingVideoCovers(deps(), failures);
    expect(video.calls.thumbnail).toBe(3);
  });
});
