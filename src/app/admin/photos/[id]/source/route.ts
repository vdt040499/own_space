import { photoSource } from "@/server/admin/photo-edits";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";
import { PRIVATE, refuse, unavailable } from "@/server/downloads/answers";
import { CONVERTED_CONTENT_TYPE } from "@/server/jobs/uploaded-original";
import { getStorage } from "@/server/storage";

/**
 * An album photo as it was before any edit. It comes from this site because a
 * canvas may not be read after drawing a picture from another address.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  await requireAdmin();
  try {
    const picture = await photoSource((await params).id, db, getStorage());
    if (!picture) return refuse(404);
    return new Response(new Uint8Array(picture), {
      headers: { ...PRIVATE, "Content-Type": CONVERTED_CONTENT_TYPE },
    });
  } catch (error) {
    return unavailable("photo-source", error);
  }
}
