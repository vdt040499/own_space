import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  EMBED_TOKEN_SECONDS,
  UPLOAD_SIGNATURE_SECONDS,
} from "@/lib/video-limits";
import { BUNNY_API_ORIGIN, BUNNY_PLAYER_ORIGIN } from "@/lib/video-hosts";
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

const createdBody = z.object({ guid: z.string().min(1) });
const videoBody = z.object({ status: z.int(), length: z.number().default(0) });
const thumbnailBody = z.object({
  thumbnailUrl: z.url({ protocol: /^https$/ }).nullish(),
});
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
      const response = await send(videoUrl(videoId), "GET");
      if (response.status === 404) return null;
      const { thumbnailUrl } = await read(response, thumbnailBody);
      if (!thumbnailUrl) return null;
      // "Block Direct URL File Access" refuses a request without the Referer
      // of an allowed domain.
      const image = await request(
        thumbnailUrl,
        { headers: { Referer: `${new URL(config.siteOrigin).origin}/` } },
        ATTEMPTS,
      );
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
