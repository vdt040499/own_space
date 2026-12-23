import { connection } from "next/server";
import { db } from "@/server/db/client";
import { syncVideoByProviderId } from "@/server/jobs/video-sync";
import { log } from "@/server/log";
import { getVideoService } from "@/server/video";

const MAX_BODY_BYTES = 64 * 1024;
const TOO_LARGE = () => new Response(null, { status: 413 });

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
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return TOO_LARGE();
  }
  const rawBody = await readLimited(request);
  if (rawBody === null) return TOO_LARGE();

  const video = getVideoService();
  const event = video.readWebhook(rawBody, request.headers);
  if (!event) return new Response(null, { status: 401 });
  try {
    await syncVideoByProviderId(event.videoId, { db, video });
    return new Response(null, { status: 200 });
  } catch (error) {
    log.error("webhook.sync_failed", { videoId: event.videoId, error });
    return new Response(null, { status: 503 });
  }
}
