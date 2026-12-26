import { photoFileName } from "@/lib/download-names";
import { photoIdInput } from "@/lib/download-schemas";
import { MAX_DOWNLOAD_PHOTO_BYTES } from "@/lib/image-limits";
import { requireDownloader } from "@/server/auth/require";
import { db } from "@/server/db/client";
import { fileHeaders, refuse, unavailable } from "@/server/downloads/answers";
import { findPhoto } from "@/server/downloads/find";
import { countDownload } from "@/server/downloads/limits";
import { getStorage } from "@/server/storage";

/** One photo of an album, in the largest size that is kept. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const user = await requireDownloader();
  if (user instanceof Response) return user;
  const input = photoIdInput.safeParse((await params).id);
  const photo = input.success ? await findPhoto(input.data, user, db) : null;
  if (!photo) return refuse(404);
  const limited = countDownload("photo", user);
  if (limited) return limited;
  try {
    const { bucket, key, slug, number } = photo;
    const file = await getStorage().get(bucket, key, MAX_DOWNLOAD_PHOTO_BYTES);
    return new Response(new Uint8Array(file), {
      headers: fileHeaders(photoFileName(slug, number), "image/webp"),
    });
  } catch (error) {
    return unavailable("photo", error);
  }
}
