import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { VideoError } from "@/server/video/types";
import { cleanDatabase } from "../../../test/clean-database";
import { fakeVideo } from "../../../test/fixtures/fake-video";
import {
  recheckEpisodes,
  startEpisodeRecheck,
  syncEpisode,
  syncEpisodeByVideoId,
} from "./episode-sync";

let video: ReturnType<typeof fakeVideo>;

beforeEach(async () => {
  await cleanDatabase(db);
  video = fakeVideo();
  video.videos.set("v", { state: "processing" });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function makeEpisode(data: Record<string, unknown> = {}) {
  const title = await db.title.create({
    data: { type: "VIDEO", name: "Show", slug: "show" },
  });
  return db.episode.create({
    data: { titleId: title.id, number: 1, bunnyVideoId: "v", ...data },
  });
}
const row = (id: string) => db.episode.findUniqueOrThrow({ where: { id } });
const later = (hours: number) => () =>
  new Date(Date.now() + hours * 3600 * 1000);
const sync = (id: string, now?: () => Date) =>
  syncEpisode(id, { db, video: video.service, now });

describe("syncEpisode", () => {
  it("follows the provider from processing to ready", async () => {
    const { id } = await makeEpisode();
    expect(await sync(id)).toBe("PROCESSING");
    video.videos.set("v", { state: "ready", durationSec: 90 });
    expect(await sync(id)).toBe("READY");
    expect(await row(id)).toMatchObject({ durationSec: 90, error: null });
  });

  it("records why a video failed or disappeared", async () => {
    const { id } = await makeEpisode();
    video.videos.set("v", { state: "failed", code: "upload_failed" });
    expect(await sync(id)).toBe("FAILED");
    expect((await row(id)).error).toBe("upload_failed");

    await db.episode.update({ where: { id }, data: { status: "PROCESSING" } });
    video.videos.delete("v");
    expect(await sync(id)).toBe("FAILED");
    expect((await row(id)).error).toBe("missing");
  });

  it("recovers a FAILED episode when the provider finishes after all", async () => {
    const { id } = await makeEpisode({ status: "FAILED", error: "timeout" });
    video.videos.set("v", { state: "ready", durationSec: 1 });
    expect(await sync(id)).toBe("READY");
  });

  it("leaves a waiting draft, then clears it after two days", async () => {
    video.videos.set("v", { state: "waiting" });
    const { id } = await makeEpisode();
    expect(await sync(id)).toBe("DRAFT");
    expect((await row(id)).bunnyVideoId).toBe("v");

    expect(await sync(id, later(49))).toBe("DRAFT");
    expect((await row(id)).bunnyVideoId).toBeNull();
    expect(video.calls.deleted).toEqual(["v"]);
  });

  it("gives up on a video processing for more than a day", async () => {
    const { id } = await makeEpisode({ status: "PROCESSING" });
    expect(await sync(id, later(25))).toBe("FAILED");
    expect((await row(id)).error).toBe("timeout");
  });

  it.each(["READY", "PUBLISHED"] as const)(
    "does not ask about a %s episode",
    async (status) => {
      const { id } = await makeEpisode({ status });
      expect(await sync(id)).toBe(status);
      expect(video.calls.get).toBe(0);
    },
  );

  it("drops an answer about a video replaced meanwhile", async () => {
    const { id } = await makeEpisode();
    video.service.get = async () => {
      await db.episode.update({
        where: { id },
        data: { bunnyVideoId: "new" },
      });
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
    const { id } = await makeEpisode({ status: "PROCESSING" });
    video.service.get = async () => {
      throw new VideoError("down");
    };
    await expect(sync(id)).rejects.toThrow(VideoError);
    expect((await row(id)).status).toBe("PROCESSING");
  });

  it("finds an episode by video id, and ignores an unknown one", async () => {
    await makeEpisode();
    const deps = { db, video: video.service };
    expect(await syncEpisodeByVideoId("v", deps)).toBe("PROCESSING");
    expect(await syncEpisodeByVideoId("nope", deps)).toBeNull();
  });
});

describe("recheckEpisodes", () => {
  it("checks drafts and processing ones, and goes on after an error", async () => {
    const { id, titleId } = await makeEpisode();
    const second = await db.episode.create({
      data: {
        titleId,
        number: 2,
        bunnyVideoId: "w",
        status: "PROCESSING",
      },
    });
    await db.episode.create({
      data: { titleId, number: 3, bunnyVideoId: "x", status: "FAILED" },
    });
    const asked: string[] = [];
    video.service.get = async (videoId) => {
      asked.push(videoId);
      if (videoId === "v") throw new VideoError("down");
      return { state: "ready", durationSec: 1 };
    };
    vi.spyOn(console, "error").mockImplementation(() => {});

    await recheckEpisodes({ db, video: video.service });

    expect(asked.sort()).toEqual(["v", "w"]);
    expect((await row(id)).status).toBe("DRAFT");
    expect((await row(second.id)).status).toBe("READY");
  });
});

describe("startEpisodeRecheck", () => {
  it("never runs two checks at once, and stops", async () => {
    vi.useFakeTimers();
    let release = () => {};
    let runs = 0;
    const run = () => {
      runs += 1;
      return new Promise<void>((done) => (release = done));
    };
    const stop = startEpisodeRecheck(run, 10);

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
