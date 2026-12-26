import { slug as slugInput } from "@/lib/catalog-schemas";
import { requireDownloader } from "@/server/auth/require";
import { db } from "@/server/db/client";
import { albumArchive } from "@/server/downloads/album-archive";
import { fileHeaders, refuse, unavailable } from "@/server/downloads/answers";
import { findAlbum } from "@/server/downloads/find";
import { countDownload } from "@/server/downloads/limits";
import { getStorage } from "@/server/storage";

/** All photos of an album as one ZIP file. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const user = await requireDownloader();
  if (user instanceof Response) return user;
  const input = slugInput.safeParse((await params).slug);
  const album = input.success ? await findAlbum(input.data, user, db) : null;
  if (!album) return refuse(404);
  const limited = countDownload("album", user);
  if (limited) return limited;
  try {
    return new Response(await albumArchive(album, getStorage(), new Date()), {
      headers: fileHeaders(`${album.slug}.zip`, "application/zip"),
    });
  } catch (error) {
    return unavailable("album", error);
  }
}
