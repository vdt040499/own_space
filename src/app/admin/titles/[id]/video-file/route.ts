import { readyVideoId } from "@/server/admin/videos";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";
import {
  passOnVideo,
  PRIVATE,
  refuse,
  unavailable,
} from "@/server/downloads/answers";
import { getVideoService } from "@/server/video";

/**
 * A video's MP4 file, so the admin can take a cover from any second. It comes
 * from this site because a canvas may not be read after drawing a video from
 * another address.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  await requireAdmin();
  const videoId = await readyVideoId((await params).id, db);
  if (!videoId) return refuse(404);
  try {
    const file = await getVideoService().openMp4(videoId, {
      range: request.headers.get("range"),
      ifRange: request.headers.get("if-range"),
    });
    if (!file) return refuse(404);
    return passOnVideo(file, { ...PRIVATE, "Content-Type": "video/mp4" });
  } catch (error) {
    return unavailable("video", error);
  }
}
