import { connection } from "next/server";
import { db } from "@/server/db/client";
import { clientIp } from "@/server/http/client-ip";
import { readLimited } from "@/server/http/read-limited";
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
  const rawBody = await readLimited(request, MAX_BODY_BYTES);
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
