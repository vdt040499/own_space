import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { UPLOAD_SIGNATURE_SECONDS } from "@/lib/video-limits";
import { signDevUpload } from "@/server/storage/dev-signature";
import type { VideoService } from "./types";

/**
 * A stand-in video provider for development and tests: it accepts an upload,
 * counts the bytes, throws them away and "encodes" for a few seconds. State is
 * one JSON file per video, because route handlers and server actions may load
 * separate copies of a module.
 */

type State = {
  title: string;
  /** Null until an upload starts. */
  size: number | null;
  offset: number;
  fileName: string;
  finishedAt: number | null;
};

const SAFE_ID = /^[a-z0-9-]+$/i;
const FAKE_DURATION_SEC = 60;
const FAKE_THUMBNAIL = {
  width: 640,
  height: 360,
  channels: 3,
  background: "#3b4a6b",
} as const;

/** Stands in for an MP4 file; the numbers show which part was sent. */
const FAKE_MP4 = Buffer.from(Array.from({ length: 1024 }, (_, i) => i % 256));
const FAKE_MP4_HEIGHT = 720;

export function createLocalVideoStore(rootDir: string) {
  const path = (id: string) => join(rootDir, `${id}.json`);

  async function read(id: string): Promise<State | null> {
    if (!SAFE_ID.test(id)) return null;
    try {
      return JSON.parse(await readFile(path(id), "utf8")) as State;
    } catch {
      return null;
    }
  }

  async function write(id: string, state: State): Promise<void> {
    await mkdir(rootDir, { recursive: true });
    await writeFile(path(id), JSON.stringify(state));
  }

  return {
    read,
    write,
    async remove(id: string): Promise<void> {
      if (SAFE_ID.test(id)) await rm(path(id), { force: true });
    },
    /** Returns false for an unknown video. */
    async start(id: string, size: number, fileName: string): Promise<boolean> {
      const state = await read(id);
      if (!state) return false;
      await write(id, {
        ...state,
        size,
        offset: 0,
        fileName,
        finishedAt: null,
      });
      return true;
    },
    async offset(id: string): Promise<{ offset: number; size: number } | null> {
      const state = await read(id);
      if (!state || state.size === null) return null;
      return { offset: state.offset, size: state.size };
    },
    /** The new offset, or null when the chunk does not continue the upload. */
    async append(
      id: string,
      offset: number,
      length: number,
    ): Promise<number | null> {
      const state = await read(id);
      if (!state || state.size === null || state.offset !== offset) return null;
      const next = offset + length;
      if (next > state.size) return null;
      await write(id, {
        ...state,
        offset: next,
        finishedAt: next === state.size ? Date.now() : null,
      });
      return next;
    },
    /** For tests: moves the end of the upload back in time. */
    async finishedAt(id: string, time: number): Promise<void> {
      const state = await read(id);
      if (state) await write(id, { ...state, finishedAt: time });
    },
  };
}

export function createLocalVideoDriver({
  rootDir,
  baseUrl,
  secret,
  encodeMs = 3000,
}: {
  rootDir: string;
  baseUrl: string;
  secret: string;
  encodeMs?: number;
}): VideoService {
  const store = createLocalVideoStore(rootDir);
  const origin = baseUrl.replace(/\/+$/, "");

  return {
    async create(title) {
      const id = randomUUID();
      await store.write(id, {
        title,
        size: null,
        offset: 0,
        fileName: "",
        finishedAt: null,
      });
      return id;
    },

    signUpload(videoId, now = new Date()) {
      const exp = Math.floor(now.getTime() / 1000) + UPLOAD_SIGNATURE_SECONDS;
      return {
        endpoint: `${origin}/dev-video/upload`,
        headers: {
          AuthorizationSignature: signDevUpload(videoId, exp, secret),
          AuthorizationExpire: String(exp),
          VideoId: videoId,
        },
      };
    },

    async get(videoId) {
      const state = await store.read(videoId);
      if (!state) return null;
      if (state.finishedAt === null) return { state: "waiting" };
      if (Date.now() - state.finishedAt < encodeMs) {
        return { state: "processing" };
      }
      // A file named "fail…" lets tests see a failed encode.
      return state.fileName.startsWith("fail")
        ? { state: "failed", code: "encode_failed" }
        : { state: "ready", durationSec: FAKE_DURATION_SEC };
    },

    async thumbnail(videoId) {
      if (!(await store.read(videoId))) return null;
      return sharp({ create: FAKE_THUMBNAIL }).jpeg().toBuffer();
    },

    async thumbnails(videoId) {
      const still = await this.thumbnail(videoId);
      return still ? [still] : [];
    },

    // Also for the seed's videos, which have no state file.
    mp4Height: async (videoId) =>
      SAFE_ID.test(videoId) ? FAKE_MP4_HEIGHT : null,

    async openMp4(videoId, { range } = {}) {
      if (!SAFE_ID.test(videoId)) return null;
      const size = FAKE_MP4.length;
      const start = Number(/^bytes=(\d+)-$/.exec(range ?? "")?.[1] ?? 0);
      const file = new Uint8Array(FAKE_MP4.subarray(start));
      return new Response(file, {
        status: start > 0 ? 206 : 200,
        headers: {
          "Accept-Ranges": "bytes",
          "Content-Length": String(file.length),
          ETag: '"local"',
          ...(start > 0
            ? { "Content-Range": `bytes ${start}-${size - 1}/${size}` }
            : {}),
        },
      });
    },

    delete: (videoId) => store.remove(videoId),

    embedUrl: (videoId) =>
      `${origin}/dev-video/player/${encodeURIComponent(videoId)}`,

    // There are no webhooks in development; the periodic recheck does the work.
    readWebhook: () => null,
  };
}
