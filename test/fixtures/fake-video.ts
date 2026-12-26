import type {
  FilePart,
  VideoInfo,
  VideoService,
} from "../../src/server/video/types";

/** An in-memory video provider whose answers each test sets. */
export function fakeVideo() {
  const videos = new Map<string, VideoInfo>();
  const thumbnails = new Map<string, Buffer>();
  const mp4s = new Map<
    string,
    { height: number; open: (part?: FilePart) => Response }
  >();
  let next = 0;
  const calls = { create: 0, get: 0, thumbnail: 0, deleted: [] as string[] };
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
    async thumbnail(videoId) {
      calls.thumbnail += 1;
      return thumbnails.get(videoId) ?? null;
    },
    async thumbnails(videoId) {
      const still = thumbnails.get(videoId);
      return still ? [still] : [];
    },
    mp4Height: async (videoId) => mp4s.get(videoId)?.height ?? null,
    openMp4: async (videoId, part) => mp4s.get(videoId)?.open(part) ?? null,
    async delete(videoId) {
      calls.deleted.push(videoId);
      videos.delete(videoId);
    },
    embedUrl: (videoId) => `https://player.example/${videoId}`,
    readWebhook: () => null,
  };
  return { service, videos, thumbnails, mp4s, calls };
}
