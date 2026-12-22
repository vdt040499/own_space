import { connection } from "next/server";
import { db } from "@/server/db/client";
import { syncEpisodeByVideoId } from "@/server/jobs/episode-sync";
import { getVideoService } from "@/server/video";

const MAX_BODY_BYTES = 64 * 1024;
const TOO_LARGE = () => new Response(null, { status: 413 });

/**
 * Bunny calls this when a video changes. Public on purpose: the signature is
 * the check. The payload is only a signal; the status comes from Bunny's API.
 */
export async function POST(request: Request): Promise<Response> {
  await connection();
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return TOO_LARGE();
  }
  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody) > MAX_BODY_BYTES) return TOO_LARGE();

  const video = getVideoService();
  const event = video.readWebhook(rawBody, request.headers);
  if (!event) return new Response(null, { status: 401 });
  try {
    await syncEpisodeByVideoId(event.videoId, { db, video });
    return new Response(null, { status: 200 });
  } catch (error) {
    console.error("Webhook sync failed", error);
    return new Response(null, { status: 503 });
  }
}
