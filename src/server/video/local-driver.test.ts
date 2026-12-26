import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createLocalVideoDriver, createLocalVideoStore } from "./local-driver";

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "os-video-"));
});
afterEach(() => rm(root, { recursive: true, force: true }));

const driver = () =>
  createLocalVideoDriver({
    rootDir: root,
    baseUrl: "http://localhost:3000",
    secret: "s".repeat(32),
    encodeMs: 1000,
  });

describe("local video driver", () => {
  it("goes from waiting to processing to ready", async () => {
    const video = driver();
    const store = createLocalVideoStore(root);
    const id = await video.create("Title - 1");
    expect(await video.get(id)).toEqual({ state: "waiting" });

    await store.start(id, 4, "clip.mp4");
    expect(await store.append(id, 0, 2)).toBe(2);
    expect(await video.get(id)).toEqual({ state: "waiting" });
    expect(await store.append(id, 2, 2)).toBe(4);
    expect(await video.get(id)).toEqual({ state: "processing" });

    await store.finishedAt(id, Date.now() - 2000);
    expect(await video.get(id)).toEqual({ state: "ready", durationSec: 60 });
  });

  it("fails a file named like a broken one", async () => {
    const video = driver();
    const store = createLocalVideoStore(root);
    const id = await video.create("t");
    await store.start(id, 1, "fail.mp4");
    await store.append(id, 0, 1);
    await store.finishedAt(id, 0);
    expect(await video.get(id)).toEqual({
      state: "failed",
      code: "encode_failed",
    });
  });

  it("has a thumbnail for its own videos only", async () => {
    const video = driver();
    const id = await video.create("t");
    expect((await video.thumbnail(id))?.subarray(0, 2).toString("hex")).toBe(
      "ffd8",
    );
    expect(await video.thumbnail("unknown")).toBeNull();
  });

  it("has a small MP4 file for every video, whole or in part", async () => {
    const video = driver();
    expect(await video.mp4Height("seed-video")).toBe(720);
    expect(await video.mp4Height("../x")).toBeNull();
    expect(await video.openMp4("../x")).toBeNull();

    const whole = await video.openMp4("seed-video");
    expect(whole?.status).toBe(200);
    const bytes = Buffer.from(await whole!.arrayBuffer());
    expect(bytes.length).toBe(1024);

    const rest = await video.openMp4("seed-video", { range: "bytes=1000-" });
    expect(rest?.status).toBe(206);
    expect(rest?.headers.get("content-range")).toBe("bytes 1000-1023/1024");
    expect(Buffer.from(await rest!.arrayBuffer())).toEqual(
      bytes.subarray(1000),
    );
  });

  it("refuses a wrong offset", async () => {
    const video = driver();
    const store = createLocalVideoStore(root);
    const id = await video.create("t");
    await store.start(id, 4, "a.mp4");
    expect(await store.append(id, 2, 1)).toBeNull();
  });

  it("forgets a deleted video", async () => {
    const video = driver();
    const id = await video.create("t");
    await video.delete(id);
    expect(await video.get(id)).toBeNull();
    await expect(video.delete(id)).resolves.toBeUndefined();
  });

  it.each(["../x", "a/b", "", "a.json"])("refuses the id %j", async (id) => {
    expect(await driver().get(id)).toBeNull();
  });

  it("builds a local player URL and signs uploads", () => {
    const video = driver();
    expect(video.embedUrl("abc")).toBe(
      "http://localhost:3000/dev-video/player/abc",
    );
    const signed = video.signUpload("abc");
    expect(signed.endpoint).toBe("http://localhost:3000/dev-video/upload");
    expect(signed.headers.VideoId).toBe("abc");
  });
});
