import { MAX_UPLOAD_BYTES } from "@/lib/image-limits";
import { requireAdmin } from "@/server/auth/require";
import { getStorage, StorageError } from "@/server/storage";
import { isImageKey } from "@/server/storage/keys";

const NOT_FOUND = () => new Response(null, { status: 404 });

/**
 * The images of owner-only titles, for the ADMIN. `proxy.ts` skips addresses
 * with a file extension, so the check here is the only one. No cache may keep
 * the answer.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string[] }> },
): Promise<Response> {
  await requireAdmin();
  const key = (await params).key.map(decodeURIComponent).join("/");
  if (!isImageKey(key)) return NOT_FOUND();
  try {
    const body = await getStorage().get("private", key, MAX_UPLOAD_BYTES);
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof StorageError && error.code === "not_found") {
      return NOT_FOUND();
    }
    throw error;
  }
}
