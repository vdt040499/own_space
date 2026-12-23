import type { VideoInfo, VideoService } from "../../src/server/video/types";

/** An in-memory video provider whose answers each test sets. */
export function fakeVideo() {
  const videos = new Map<string, VideoInfo>();
  let next = 0;
  const calls = { create: 0, get: 0, deleted: [] as string[] };
  const service: VideoService = {
    async create() {
      calls.create += 1;
      const id = `video-${++next}`;
      videos.set(id, { state: "waiting" });
      return id;
    },
    signUpload: (videoId) => ({
      endpoint: "https://upload.example",
      headers: { VideoId: videoId },
    }),
    async get(videoId) {
      calls.get += 1;
      return videos.get(videoId) ?? null;
    },
    async delete(videoId) {
      calls.deleted.push(videoId);
      videos.delete(videoId);
    },
    embedUrl: (videoId) => `https://player.example/${videoId}`,
    readWebhook: () => null,
  };
  return { service, videos, calls };
}
