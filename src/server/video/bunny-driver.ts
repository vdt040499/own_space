import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  EMBED_TOKEN_SECONDS,
  MP4_MAX_HEIGHT,
  UPLOAD_SIGNATURE_SECONDS,
} from "@/lib/video-limits";
import { BUNNY_API_ORIGIN, BUNNY_PLAYER_ORIGIN } from "@/lib/video-hosts";
import { withIdleLimit } from "@/server/http/idle-limit";
import { VideoError, type VideoInfo, type VideoService } from "./types";

export interface BunnyConfig {
  libraryId: string;
  /** The Stream library's API key. */
  apiKey: string;
  /** The library's Read-Only API key: Bunny signs webhooks with it. */
  webhookSecret: string;
  /** "Token authentication key" from the library's Security page. */
  tokenKey: string;
  /** This site's address, which must be in the library's Allowed domains. */
  siteOrigin: string;
}

const API = BUNNY_API_ORIGIN;
const PLAYER = BUNNY_PLAYER_ORIGIN;
const ATTEMPTS = 3;
const RETRY_DELAY_MS = 500;
const REQUEST_TIMEOUT_MS = 30_000;
/** Bunny's are far smaller; this only stops something unexpected. */
const MAX_THUMBNAIL_BYTES = 10 * 1024 * 1024;
/**
 * More stills in the thumbnail's folder. Bunny does not say that all exist.
 * https://bunny.net/docs/stream/storage-structure.md
 */
const STILL_NUMBERS = [1, 2, 3, 4, 5];

const createdBody = z.object({ guid: z.string().min(1) });
const videoBody = z.object({ status: z.int(), length: z.number().default(0) });
const thumbnailBody = z.object({
  thumbnailUrl: z.url({ protocol: /^https$/ }).nullish(),
});
const mp4Body = z.object({
  hasMP4Fallback: z.boolean().nullish(),
  /** Such as "240p,360p,720p". */
  availableResolutions: z.string().nullish(),
  thumbnailUrl: z.url({ protocol: /^https$/ }).nullish(),
});
/** One part of a file, the only kind a continued download asks for. */
const ONE_RANGE = /^bytes=(\d+-\d*|-\d+)$/;
const webhookBody = z.object({
  VideoLibraryId: z.number(),
  VideoGuid: z.string().min(1),
});

const sha256 = (text: string) =>
  createHash("sha256").update(text).digest("hex");
const unixSeconds = (date: Date) => Math.floor(date.getTime() / 1000);

/**
 * The API's status numbers. Bunny's webhook uses the same numbers for other
 * things, so a webhook status is never read.
 */
function toInfo(status: number, length: number): VideoInfo {
  if (status === 0) return { state: "waiting" };
  if (status === 4) return { state: "ready", durationSec: length };
  if (status === 5) return { state: "failed", code: "encode_failed" };
  if (status === 6) return { state: "failed", code: "upload_failed" };
  // 1, 2, 3, the just-in-time steps and any value added later.
  return { state: "processing" };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Bunny Stream. https://bunny.net/docs/stream/http-api.md
 *
 * @param fetchImpl - Injected so tests can run without a network.
 * @param options.retryDelayMs - Wait before the second attempt; doubles after.
 */
export function createBunnyDriver(
  config: BunnyConfig,
  fetchImpl: typeof fetch = fetch,
  { retryDelayMs = RETRY_DELAY_MS } = {},
): VideoService {
  const videos = `${API}/library/${config.libraryId}/videos`;
  const videoUrl = (id: string) => `${videos}/${encodeURIComponent(id)}`;

  /** One request, repeated only when `attempts` says it is safe to. */
  async function request(
    url: string,
    init: RequestInit,
    attempts: number,
  ): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
      const last = attempt >= attempts;
      try {
        const response = await fetchImpl(url, {
          ...init,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        const busy = response.status === 429 || response.status >= 500;
        if (!busy || last) return response;
        await response.body?.cancel();
      } catch {
        if (last) throw new VideoError("network error");
      }
      await new Promise((done) =>
        setTimeout(done, retryDelayMs * 2 ** (attempt - 1)),
      );
    }
  }

  /** One call to Bunny's API. The key goes there and nowhere else. */
  const send = (
    url: string,
    method: "GET" | "POST" | "DELETE",
    { body, attempts = ATTEMPTS }: { body?: string; attempts?: number } = {},
  ) =>
    request(
      url,
      {
        method,
        headers: {
          AccessKey: config.apiKey,
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body,
      },
      attempts,
    );

  async function read<T>(response: Response, schema: z.ZodType<T>): Promise<T> {
    if (!response.ok) {
      throw new VideoError(`provider answered ${response.status}`);
    }
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new VideoError("unexpected answer");
    return parsed.data;
  }

  /**
   * "Block Direct URL File Access" refuses a request to the CDN without the
   * Referer of an allowed domain.
   */
  const asSite = { Referer: `${new URL(config.siteOrigin).origin}/` };

  /** The best MP4 file. It stands in the same folder as the thumbnail. */
  async function findMp4(
    videoId: string,
  ): Promise<{ height: number; url: string } | null> {
    const response = await send(videoUrl(videoId), "GET");
    if (response.status === 404) return null;
    const video = await read(response, mp4Body);
    const heights = (video.availableResolutions ?? "")
      .split(",")
      .map((name) => Number.parseInt(name, 10))
      .filter((height) => height > 0 && height <= MP4_MAX_HEIGHT);
    if (!video.hasMP4Fallback || !video.thumbnailUrl || heights.length === 0) {
      return null;
    }
    const height = Math.max(...heights);
    const url = new URL(`play_${height}p.mp4`, video.thumbnailUrl);
    return { height, url: url.toString() };
  }

  /**
   * A file from the CDN. Unlike `request`, only the wait for the answer and
   * for each piece is limited, never the whole transfer.
   */
  async function openFile(
    url: string,
    headers: Record<string, string>,
  ): Promise<Response> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await fetchImpl(url, {
        headers: { ...headers, ...asSite },
        signal: abort.signal,
        // Next.js would otherwise keep a copy of what it fetches.
        cache: "no-store",
      });
    } catch {
      throw new VideoError("network error");
    } finally {
      clearTimeout(timer);
    }
  }

  async function thumbnailAddress(videoId: string): Promise<string | null> {
    const response = await send(videoUrl(videoId), "GET");
    if (response.status === 404) return null;
    return (await read(response, thumbnailBody)).thumbnailUrl ?? null;
  }

  /** One still from the CDN, or `null` when it does not exist. */
  async function loadStill(url: string): Promise<Buffer | null> {
    const image = await request(url, { headers: asSite }, ATTEMPTS);
    if (image.status === 404) return null;
    if (!image.ok) {
      throw new VideoError(`thumbnail answered ${image.status}`);
    }
    if (Number(image.headers.get("content-length")) > MAX_THUMBNAIL_BYTES) {
      await image.body?.cancel();
      throw new VideoError("thumbnail is too large");
    }
    const bytes = await image.arrayBuffer().catch(() => {
      throw new VideoError("network error");
    });
    return Buffer.from(bytes);
  }

  return {
    async create(title) {
      // Never retried: a repeat could create a second video.
      const response = await send(videos, "POST", {
        body: JSON.stringify({ title }),
        attempts: 1,
      });
      return (await read(response, createdBody)).guid;
    },

    signUpload(videoId, now = new Date()) {
      const expire = String(unixSeconds(now) + UPLOAD_SIGNATURE_SECONDS);
      return {
        endpoint: `${API}/tusupload`,
        headers: {
          AuthorizationSignature: sha256(
            `${config.libraryId}${config.apiKey}${expire}${videoId}`,
          ),
          AuthorizationExpire: expire,
          LibraryId: config.libraryId,
          VideoId: videoId,
        },
      };
    },

    async get(videoId) {
      const response = await send(videoUrl(videoId), "GET");
      if (response.status === 404) return null;
      const video = await read(response, videoBody);
      return toInfo(video.status, video.length);
    },

    async thumbnail(videoId) {
      const address = await thumbnailAddress(videoId);
      return address ? loadStill(address) : null;
    },

    async thumbnails(videoId) {
      const address = await thumbnailAddress(videoId);
      if (!address) return [];
      const others = STILL_NUMBERS.map((n) =>
        new URL(`thumbnail_${n}.jpg`, address).toString(),
      );
      const stills = await Promise.all([address, ...others].map(loadStill));
      const found = stills.filter((still) => still !== null);
      // The default still is usually a copy of a numbered one.
      return found.filter(
        (still, i) => found.findIndex((other) => other.equals(still)) === i,
      );
    },

    async mp4Height(videoId) {
      return (await findMp4(videoId))?.height ?? null;
    },

    async openMp4(videoId, { range, ifRange } = {}) {
      const mp4 = await findMp4(videoId);
      if (!mp4) return null;
      const part: Record<string, string> = {};
      if (range && ONE_RANGE.test(range)) {
        part.Range = range;
        if (ifRange) part["If-Range"] = ifRange;
      }
      const file = await openFile(mp4.url, part);
      if (file.ok && file.body) {
        return new Response(withIdleLimit(file.body, REQUEST_TIMEOUT_MS), {
          status: file.status,
          headers: file.headers,
        });
      }
      await file.body?.cancel();
      if (file.status === 404) return null;
      if (file.status === 416) {
        // Not all headers: a length without its body would leave the browser
        // waiting.
        const size = file.headers.get("content-range");
        return new Response(null, {
          status: 416,
          headers: size ? { "Content-Range": size } : {},
        });
      }
      throw new VideoError(`file answered ${file.status}`);
    },

    async delete(videoId) {
      const response = await send(videoUrl(videoId), "DELETE");
      if (response.status === 404) return;
      if (!response.ok) {
        throw new VideoError(`provider answered ${response.status}`);
      }
    },

    embedUrl(videoId, now = new Date()) {
      // Rounded up to the hour: the same page re-rendered keeps the same URL,
      // so the player is not restarted.
      const expires =
        Math.ceil((unixSeconds(now) + EMBED_TOKEN_SECONDS) / 3600) * 3600;
      const url = new URL(
        `${PLAYER}/embed/${config.libraryId}/${encodeURIComponent(videoId)}`,
      );
      url.searchParams.set(
        "token",
        sha256(`${config.tokenKey}${videoId}${expires}`),
      );
      url.searchParams.set("expires", String(expires));
      url.searchParams.set("rememberPosition", "true");
      // Both default to true: that would spend mobile data before "play".
      url.searchParams.set("autoplay", "false");
      url.searchParams.set("preload", "false");
      return url.toString();
    },

    readWebhook(rawBody, headers) {
      const given = Buffer.from(
        headers.get("x-bunnystream-signature") ?? "",
        "utf8",
      );
      const expected = Buffer.from(
        createHmac("sha256", config.webhookSecret)
          .update(rawBody)
          .digest("hex"),
        "utf8",
      );
      if (
        given.length !== expected.length ||
        !timingSafeEqual(given, expected)
      ) {
        return null;
      }
      const event = webhookBody.safeParse(parseJson(rawBody));
      if (
        !event.success ||
        String(event.data.VideoLibraryId) !== config.libraryId
      ) {
        return null;
      }
      return { videoId: event.data.VideoGuid };
    },
  };
}
