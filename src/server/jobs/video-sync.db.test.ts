import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { log } from "@/server/log";
import type { StorageService } from "@/server/storage/types";
import { VideoError } from "@/server/video/types";
import { cleanDatabase } from "../../../test/clean-database";
import { fakeVideo } from "../../../test/fixtures/fake-video";
import {
  recheckVideos,
  startVideoRecheck,
  syncVideo,
  syncVideoByProviderId,
} from "./video-sync";

let video: ReturnType<typeof fakeVideo>;
/** Covers have their own tests; here every thumbnail is missing. */
const deps = () => ({
  db,
  video: video.service,
  storage: {} as StorageService,
});

beforeEach(async () => {
  await cleanDatabase(db);
  video = fakeVideo();
  vi.spyOn(log, "error").mockImplementation(() => {});
  video.videos.set("v", { state: "processing" });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function makeVideo(data: Record<string, unknown> = {}, slug = "clip") {
  const title = await db.title.create({
    data: {
      type: "VIDEO",
      name: slug,
      slug,
      video: { create: { bunnyVideoId: "v", ...data } },
    },
  });
  return { id: title.id };
}
const row = (titleId: string) =>
  db.video.findUniqueOrThrow({ where: { titleId } });
const update = (titleId: string, data: Record<string, unknown>) =>
  db.video.update({ where: { titleId }, data });
const later = (hours: number) => () =>
  new Date(Date.now() + hours * 3600 * 1000);
const sync = (id: string, now?: () => Date) =>
  syncVideo(id, { ...deps(), now });

describe("syncVideo", () => {
  it("follows the provider from processing to ready", async () => {
    const { id } = await makeVideo();
    expect(await sync(id)).toBe("PROCESSING");
    video.videos.set("v", { state: "ready", durationSec: 90 });
    expect(await sync(id)).toBe("READY");
    expect(await row(id)).toMatchObject({ durationSec: 90, error: null });
  });

  it("records why a video failed or disappeared", async () => {
    const { id } = await makeVideo();
    video.videos.set("v", { state: "failed", code: "upload_failed" });
    expect(await sync(id)).toBe("FAILED");
    expect((await row(id)).error).toBe("upload_failed");

    await update(id, { status: "PROCESSING" });
    video.videos.delete("v");
    expect(await sync(id)).toBe("FAILED");
    expect((await row(id)).error).toBe("missing");
  });

  it("recovers a FAILED video when the provider finishes after all", async () => {
    const { id } = await makeVideo({ status: "FAILED", error: "timeout" });
    video.videos.set("v", { state: "ready", durationSec: 1 });
    expect(await sync(id)).toBe("READY");
  });

  it("leaves a waiting draft, then clears it after two days", async () => {
    video.videos.set("v", { state: "waiting" });
    const { id } = await makeVideo();
    expect(await sync(id)).toBe("DRAFT");
    expect((await row(id)).bunnyVideoId).toBe("v");

    expect(await sync(id, later(49))).toBe("DRAFT");
    expect((await row(id)).bunnyVideoId).toBeNull();
    expect(video.calls.deleted).toEqual(["v"]);
  });

  it("gives up on a video processing for more than a day", async () => {
    const { id } = await makeVideo({ status: "PROCESSING" });
    expect(await sync(id, later(25))).toBe("FAILED");
    expect((await row(id)).error).toBe("timeout");
  });

  it("does not ask about a READY video", async () => {
    const { id } = await makeVideo({ status: "READY" });
    expect(await sync(id)).toBe("READY");
    expect(video.calls.get).toBe(0);
  });

  it("drops an answer about a video replaced meanwhile", async () => {
    const { id } = await makeVideo();
    video.service.get = async () => {
      await update(id, { bunnyVideoId: "new" });
      return { state: "ready", durationSec: 9 };
    };
    await sync(id);
    expect(await row(id)).toMatchObject({
      bunnyVideoId: "new",
      status: "DRAFT",
      durationSec: null,
    });
  });

  it("lets a provider error through and changes nothing", async () => {
    const { id } = await makeVideo({ status: "PROCESSING" });
    video.service.get = async () => {
      throw new VideoError("down");
    };
    await expect(sync(id)).rejects.toThrow(VideoError);
    expect((await row(id)).status).toBe("PROCESSING");
  });

  it("finds a video by the provider id, and ignores an unknown one", async () => {
    await makeVideo();
    expect(await syncVideoByProviderId("v", deps())).toBe("PROCESSING");
    expect(await syncVideoByProviderId("nope", deps())).toBeNull();
  });
});

describe("recheckVideos", () => {
  it("checks drafts and processing ones, and goes on after an error", async () => {
    const { id } = await makeVideo();
    const second = await makeVideo(
      { bunnyVideoId: "w", status: "PROCESSING" },
      "second",
    );
    await makeVideo({ bunnyVideoId: "x", status: "FAILED" }, "third");
    const asked: string[] = [];
    video.service.get = async (videoId) => {
      asked.push(videoId);
      if (videoId === "v") throw new VideoError("down");
      return { state: "ready", durationSec: 1 };
    };

    await recheckVideos(deps());

    expect(asked.sort()).toEqual(["v", "w"]);
    expect((await row(id)).status).toBe("DRAFT");
    expect((await row(second.id)).status).toBe("READY");
  });
});

describe("startVideoRecheck", () => {
  it("never runs two checks at once, and stops", async () => {
    vi.useFakeTimers();
    let release = () => {};
    let runs = 0;
    const run = () => {
      runs += 1;
      return new Promise<void>((done) => (release = done));
    };
    const stop = startVideoRecheck(run, 10);

    await vi.advanceTimersByTimeAsync(35_000);
    expect(runs).toBe(1);
    release();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(runs).toBe(2);

    release();
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(runs).toBe(2);
  });
});
