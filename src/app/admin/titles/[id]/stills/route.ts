import { STILLS_FORM } from "@/lib/video-stills";
import { readyVideoId } from "@/server/admin/videos";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";
import { PRIVATE, refuse, unavailable } from "@/server/downloads/answers";
import { mp4Height } from "@/server/downloads/mp4-height";
import { getVideoService } from "@/server/video";

/**
 * The pictures the provider made from a video, and whether it has an MP4 file.
 * One form with all files, so the provider is asked once for its video.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  await requireAdmin();
  const videoId = await readyVideoId((await params).id, db);
  if (!videoId) return refuse(404);
  try {
    const [stills, height] = await Promise.all([
      getVideoService().thumbnails(videoId),
      mp4Height(videoId),
    ]);
    const form = new FormData();
    for (const still of stills) {
      const file = new Blob([new Uint8Array(still)], { type: "image/jpeg" });
      form.append(STILLS_FORM.still, file, "still.jpg");
    }
    if (height) form.set(STILLS_FORM.hasFile, "true");
    return new Response(form, { headers: PRIVATE });
  } catch (error) {
    return unavailable("stills", error);
  }
}
