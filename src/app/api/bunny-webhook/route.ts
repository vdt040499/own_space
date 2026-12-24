import { connection } from "next/server";
import { db } from "@/server/db/client";
import { clientIp } from "@/server/http/client-ip";
import { syncVideoByProviderId } from "@/server/jobs/video-sync";
import { log } from "@/server/log";
import {
  REQUEST_LIMIT_MAX_KEYS,
  REQUEST_LIMITS,
  UNKNOWN_CLIENT,
} from "@/server/rate-limit/config";
import { tooManyRequests } from "@/server/rate-limit/request-limit";
import { createSlidingWindow } from "@/server/rate-limit/sliding-window";
import { getStorage } from "@/server/storage";
import { getVideoService } from "@/server/video";

const MAX_BODY_BYTES = 64 * 1024;
const TOO_LARGE = () => new Response(null, { status: 413 });

/** The webhook is outside the proxy, so it keeps its own budget per sender. */
const webhookLimiter = createSlidingWindow({
  ...REQUEST_LIMITS.webhook,
  maxKeys: REQUEST_LIMIT_MAX_KEYS,
});

/** The body as text, or null once it passes the limit; the rest is not read. */
async function readLimited(request: Request): Promise<string | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Bunny calls this when a video changes. Public on purpose: the signature is
 * the check. The payload is only a signal; the status comes from Bunny's API.
 */
export async function POST(request: Request): Promise<Response> {
  await connection();
  const sender = clientIp(request.headers) ?? UNKNOWN_CLIENT;
  if (webhookLimiter.count(sender) >= webhookLimiter.max) {
    log.warn("rate_limited", { ip: sender, path: "/api/bunny-webhook" });
    return tooManyRequests(webhookLimiter);
  }
  webhookLimiter.add(sender);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return TOO_LARGE();
  }
  const rawBody = await readLimited(request);
  if (rawBody === null) return TOO_LARGE();

  const video = getVideoService();
  const event = video.readWebhook(rawBody, request.headers);
  if (!event) return new Response(null, { status: 401 });
  try {
    await syncVideoByProviderId(event.videoId, {
      db,
      video,
      storage: getStorage(),
    });
    return new Response(null, { status: 200 });
  } catch (error) {
    log.error("webhook.sync_failed", { videoId: event.videoId, error });
    return new Response(null, { status: 503 });
  }
}
