import { slug as slugInput } from "@/lib/catalog-schemas";
import { requireDownloader } from "@/server/auth/require";
import { db } from "@/server/db/client";
import { fileHeaders, refuse, unavailable } from "@/server/downloads/answers";
import { findVideo } from "@/server/downloads/find";
import { countDownload } from "@/server/downloads/limits";
import { getVideoService } from "@/server/video";

/** What a browser needs to show progress and to continue after a break. */
const PASSED_ON = [
  "accept-ranges",
  "content-length",
  "content-range",
  "etag",
  "last-modified",
];

/** A video as an MP4 file, passed on from the provider without storing it. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const user = await requireDownloader();
  if (user instanceof Response) return user;
  const input = slugInput.safeParse((await params).slug);
  const video = input.success ? await findVideo(input.data, user, db) : null;
  if (!video) return refuse(404);
  // Before the provider is asked, so the limit also protects it.
  const limited = countDownload("video", user);
  if (limited) return limited;
  try {
    const file = await getVideoService().openMp4(video.videoId, {
      range: request.headers.get("range"),
      ifRange: request.headers.get("if-range"),
    });
    if (!file) return refuse(404);
    const headers = new Headers(fileHeaders(`${video.slug}.mp4`, "video/mp4"));
    for (const name of PASSED_ON) {
      const value = file.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(file.body, { status: file.status, headers });
  } catch (error) {
    return unavailable("video", error);
  }
}
