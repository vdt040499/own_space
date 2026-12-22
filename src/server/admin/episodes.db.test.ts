import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { VideoError } from "@/server/video/types";
import { cleanDatabase } from "../../../test/clean-database";
import { fakeVideo } from "../../../test/fixtures/fake-video";
import {
  createEpisode,
  deleteEpisode,
  prepareEpisodeUpload,
  setEpisodePublished,
  updateEpisode,
} from "./episodes";

let video: ReturnType<typeof fakeVideo>;

beforeEach(async () => {
  await cleanDatabase(db);
  video = fakeVideo();
});

const makeTitle = (type: "VIDEO" | "COMIC" = "VIDEO") =>
  db.title.create({ data: { type, name: "Show", slug: "show" } });

async function makeEpisode(data: Record<string, unknown> = {}) {
  const title = await makeTitle();
  return db.episode.create({
    data: { titleId: title.id, number: 1, ...data },
  });
}
const row = (id: string) => db.episode.findUniqueOrThrow({ where: { id } });

describe("createEpisode and updateEpisode", () => {
  it("refuses a comic title", async () => {
    const title = await makeTitle("COMIC");
    expect(
      await createEpisode({ titleId: title.id, number: 1 }, db),
    ).toMatchObject({ ok: false, error: "not_found" });
  });

  it("refuses a number already used", async () => {
    const episode = await makeEpisode();
    expect(
      await createEpisode({ titleId: episode.titleId, number: 1 }, db),
    ).toMatchObject({
      ok: false,
      error: "conflict",
      fieldErrors: { number: "taken" },
    });
  });

  it("changes the number and name", async () => {
    const { id } = await makeEpisode({ name: "Old" });
    expect(await updateEpisode({ id, number: 2 }, db)).toMatchObject({
      ok: true,
    });
    expect(await row(id)).toMatchObject({ number: 2, name: null });
  });
});

describe("prepareEpisodeUpload", () => {
  const prepare = (id: string) => prepareEpisodeUpload(id, db, video.service);

  it("creates one video and reuses it while it waits for the file", async () => {
    const { id } = await makeEpisode();
    const first = await prepare(id);
    const second = await prepare(id);
    expect(first).toMatchObject({ ok: true, data: { videoId: "video-1" } });
    expect(second).toMatchObject({ ok: true, data: { videoId: "video-1" } });
    expect(video.calls.create).toBe(1);
    expect(await row(id)).toMatchObject({
      bunnyVideoId: "video-1",
      status: "DRAFT",
    });
  });

  it.each(["READY", "FAILED"] as const)(
    "replaces the video of a %s episode",
    async (status) => {
      const { id } = await makeEpisode({
        status,
        bunnyVideoId: "old",
        durationSec: 5,
        error: status === "FAILED" ? "encode_failed" : null,
      });
      expect(await prepare(id)).toMatchObject({ ok: true });
      expect(await row(id)).toMatchObject({
        bunnyVideoId: "video-1",
        status: "DRAFT",
        error: null,
        durationSec: null,
      });
      expect(video.calls.deleted).toEqual(["old"]);
    },
  );

  it.each(["PUBLISHED", "PROCESSING"] as const)(
    "refuses a %s episode without creating anything",
    async (status) => {
      const { id } = await makeEpisode({ status, bunnyVideoId: "old" });
      expect(await prepare(id)).toMatchObject({
        ok: false,
        error: "wrong_status",
      });
      expect(video.calls.create).toBe(0);
    },
  );

  it("refuses a draft whose file has already arrived", async () => {
    const { id } = await makeEpisode({ bunnyVideoId: "there" });
    video.videos.set("there", { state: "processing" });
    expect(await prepare(id)).toMatchObject({
      ok: false,
      error: "wrong_status",
    });
    expect(video.calls.create).toBe(0);
  });

  it("leaves one video when pressed twice at once", async () => {
    const { id } = await makeEpisode();
    await Promise.all([prepare(id), prepare(id)]);
    expect([...video.videos.keys()]).toEqual([(await row(id)).bunnyVideoId]);
  });

  it("reports an unreachable provider and changes nothing", async () => {
    const { id } = await makeEpisode();
    video.service.create = async () => {
      throw new VideoError("down");
    };
    expect(await prepare(id)).toMatchObject({ ok: false, error: "storage" });
    expect((await row(id)).bunnyVideoId).toBeNull();
  });
});

describe("publish and delete", () => {
  it("publishes only a READY episode and unpublishes back to READY", async () => {
    const { id } = await makeEpisode();
    expect(
      await setEpisodePublished({ id, published: true }, db),
    ).toMatchObject({ ok: false, error: "wrong_status" });
    await db.episode.update({ where: { id }, data: { status: "READY" } });
    await setEpisodePublished({ id, published: true }, db);
    expect((await row(id)).status).toBe("PUBLISHED");
    expect((await row(id)).publishedAt).not.toBeNull();
    await setEpisodePublished({ id, published: false }, db);
    expect((await row(id)).status).toBe("READY");
  });

  it("deletes the row and the provider's video", async () => {
    const { id } = await makeEpisode({ bunnyVideoId: "old" });
    expect(await deleteEpisode(id, db, video.service)).toMatchObject({
      ok: true,
    });
    expect(await db.episode.count()).toBe(0);
    expect(video.calls.deleted).toEqual(["old"]);
  });
});
