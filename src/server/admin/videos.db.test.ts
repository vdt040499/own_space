import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { waitForDeletions } from "@/server/jobs/deletions";
import { autoCoverKey, coverKey } from "@/server/storage/keys";
import { createLocalDriver } from "@/server/storage/local-driver";
import { VideoError } from "@/server/video/types";
import { cleanDatabase } from "../../../test/clean-database";
import { fakeVideo } from "../../../test/fixtures/fake-video";
import {
  createTitle,
  deleteTitle,
  setTitlePublished,
  updateTitle,
} from "./titles";
import { prepareVideoUpload } from "./videos";

let video: ReturnType<typeof fakeVideo>;
let root: string;

beforeEach(async () => {
  await cleanDatabase(db);
  video = fakeVideo();
  root = await mkdtemp(join(tmpdir(), "os-videos-"));
  await db.category.create({ data: { name: "Vlog", slug: "vlog" } });
});
afterEach(async () => {
  // Nothing stays on the list when storage works.
  await waitForDeletions();
  expect(await db.pendingDeletion.count()).toBe(0);
  await rm(root, { recursive: true, force: true });
});

const input = {
  type: "VIDEO" as const,
  name: "Ink Timelapse",
  description: "",
  genreSlugs: [],
  categorySlug: "vlog",
  ageRating: "ALL" as const,
  rightsNote: "Original work by the owner",
};

async function makeVideo(
  file: Record<string, unknown> = {},
  title: Partial<Parameters<typeof createTitle>[0]> = {},
) {
  const created = await createTitle({ ...input, ...title }, db);
  if (!created.ok) throw new Error(`setup failed: ${created.error}`);
  const titleId = created.data.id;
  await db.video.update({ where: { titleId }, data: file });
  return titleId;
}
const row = (titleId: string) =>
  db.video.findUniqueOrThrow({ where: { titleId } });
const status = (id: string) =>
  db.title.findUniqueOrThrow({ where: { id } }).then((t) => t.status);
const localStorage = () =>
  createLocalDriver({
    rootDir: root,
    baseUrl: "http://localhost:3000",
    secret: "s".repeat(32),
  });
const prepare = async (id: string) => {
  const result = await prepareVideoUpload(
    id,
    db,
    video.service,
    localStorage(),
  );
  await waitForDeletions();
  return result;
};

describe("creating a video title", () => {
  it("makes its one empty video, and a comic gets none", async () => {
    const id = await makeVideo();
    expect(await row(id)).toMatchObject({
      status: "DRAFT",
      bunnyVideoId: null,
    });
    await createTitle(
      { type: "COMIC", name: "Comic", description: "", genreSlugs: [] },
      db,
    );
    expect(await db.video.count()).toBe(1);
  });

  it("cannot become a comic later", async () => {
    const id = await makeVideo();
    expect(
      await updateTitle(
        id,
        { ...input, type: "COMIC", categorySlug: undefined },
        db,
      ),
    ).toMatchObject({ ok: false, error: "conflict" });
  });
});

describe("publishing a video", () => {
  const publish = (id: string) => setTitlePublished(id, true, db);
  const refused = { ok: false, error: "video_publish_requirements" };

  it("needs a processed file", async () => {
    const id = await makeVideo({ status: "PROCESSING", bunnyVideoId: "v" });
    expect(await publish(id)).toEqual(refused);
    await db.video.update({
      where: { titleId: id },
      data: { status: "READY" },
    });
    expect(await publish(id)).toMatchObject({ ok: true });
  });

  it("needs the file itself, not only a READY status", async () => {
    const id = await makeVideo({ status: "READY", bunnyVideoId: null });
    expect(await publish(id)).toEqual(refused);
  });

  it("needs a category, and keeps it while published", async () => {
    const id = await makeVideo(
      { status: "READY", bunnyVideoId: "v" },
      { categorySlug: undefined },
    );
    expect(await publish(id)).toEqual(refused);
    await updateTitle(id, input, db);
    await publish(id);
    expect(
      await updateTitle(id, { ...input, categorySlug: undefined }, db),
    ).toEqual(refused);
  });

  it("is enforced by the database too", async () => {
    const id = await makeVideo({}, { categorySlug: undefined });
    await expect(
      db.title.update({ where: { id }, data: { status: "PUBLISHED" } }),
    ).rejects.toThrow();
    await expect(
      db.video.update({
        where: { titleId: id },
        data: { status: "PUBLISHED" },
      }),
    ).rejects.toThrow();
  });
});

describe("prepareVideoUpload", () => {
  it("creates one video and reuses it while it waits for the file", async () => {
    const id = await makeVideo();
    const first = await prepare(id);
    const second = await prepare(id);
    expect(first).toMatchObject({ ok: true, data: { videoId: "video-1" } });
    expect(second).toMatchObject({ ok: true, data: { videoId: "video-1" } });
    expect(video.calls.create).toBe(1);
  });

  it.each(["READY", "FAILED"] as const)(
    "replaces a %s video",
    async (state) => {
      const id = await makeVideo({
        status: state,
        bunnyVideoId: "old",
        durationSec: 5,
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

  it("removes the old video's automatic cover but keeps a picked one", async () => {
    const id = await makeVideo({ status: "READY", bunnyVideoId: "old" });
    const setKey = (coverKey: string) =>
      db.title.update({ where: { id }, data: { coverKey } });
    const cover = () =>
      db.title.findUniqueOrThrow({ where: { id } }).then((t) => t.coverKey);

    const auto = autoCoverKey(id, "run");
    await localStorage().put("public", auto, Buffer.from("x"), "image/webp");
    await setKey(auto);
    expect(await prepare(id)).toMatchObject({ ok: true });
    expect(await cover()).toBeNull();
    expect(await localStorage().head("public", auto)).toBeNull();

    await db.video.update({
      where: { titleId: id },
      data: { status: "READY" },
    });
    await setKey(coverKey(id, "picked"));
    expect(await prepare(id)).toMatchObject({ ok: true });
    expect(await cover()).toBe(coverKey(id, "picked"));
  });

  it("removes the private cover of an owner-only title", async () => {
    const id = await makeVideo({ status: "READY", bunnyVideoId: "old" });
    const auto = autoCoverKey(id, "run");
    await localStorage().put("private", auto, Buffer.from("x"), "image/webp");
    await db.title.update({
      where: { id },
      data: { ownerOnly: true, coverKey: auto },
    });
    expect(await prepare(id)).toMatchObject({ ok: true });
    expect(await localStorage().head("private", auto)).toBeNull();
  });

  it("refuses a published or processing video without creating one", async () => {
    const published = await makeVideo({ status: "READY", bunnyVideoId: "a" });
    await setTitlePublished(published, true, db);
    const processing = await makeVideo(
      { status: "PROCESSING", bunnyVideoId: "b" },
      { name: "Other" },
    );
    for (const id of [published, processing]) {
      expect(await prepare(id)).toMatchObject({ error: "wrong_status" });
    }
    expect(video.calls.create).toBe(0);
  });

  it("refuses a draft whose file has already arrived", async () => {
    const id = await makeVideo({ bunnyVideoId: "there" });
    video.videos.set("there", { state: "processing" });
    expect(await prepare(id)).toMatchObject({ error: "wrong_status" });
    expect(video.calls.create).toBe(0);
  });

  it("leaves one video when pressed twice at once", async () => {
    const id = await makeVideo();
    await Promise.all([prepare(id), prepare(id)]);
    expect([...video.videos.keys()]).toEqual([(await row(id)).bunnyVideoId]);
  });

  it("never leaves a published title without its ready file", async () => {
    const id = await makeVideo({ status: "READY", bunnyVideoId: "old" });
    video.videos.set("old", { state: "ready", durationSec: 1 });
    await Promise.all([prepare(id), setTitlePublished(id, true, db)]);
    const file = await row(id);
    if ((await status(id)) === "PUBLISHED") {
      expect(file).toMatchObject({ status: "READY", bunnyVideoId: "old" });
      expect([...video.videos.keys()]).toEqual(["old"]);
    } else {
      expect(file.bunnyVideoId).toBe("video-1");
    }
  });

  it("does not reset a video that became ready while it was asked about", async () => {
    const id = await makeVideo({ bunnyVideoId: "there" });
    video.service.get = async () => {
      await db.video.update({
        where: { titleId: id },
        data: { status: "READY" },
      });
      return { state: "waiting" };
    };
    expect(await prepare(id)).toMatchObject({ error: "wrong_status" });
    expect((await row(id)).status).toBe("READY");
  });

  it("reports an unreachable provider and changes nothing", async () => {
    const id = await makeVideo();
    video.service.create = async () => {
      throw new VideoError("down");
    };
    expect(await prepare(id)).toMatchObject({ ok: false, error: "storage" });
    expect((await row(id)).bunnyVideoId).toBeNull();
  });
});

describe("deleting a video title", () => {
  it("leaves no video behind when an upload is being prepared", async () => {
    const id = await makeVideo();
    await Promise.all([
      prepare(id),
      deleteTitle(id, db, localStorage(), video.service),
    ]);
    await waitForDeletions();
    expect([...video.videos.keys()]).toEqual([]);
  });

  it("removes the row and the provider's video", async () => {
    const id = await makeVideo({ bunnyVideoId: "old" });
    const storage = localStorage();
    expect(await deleteTitle(id, db, storage, video.service)).toMatchObject({
      ok: true,
    });
    expect(await db.video.count()).toBe(0);
    await waitForDeletions();
    expect(video.calls.deleted).toEqual(["old"]);
  });
});
