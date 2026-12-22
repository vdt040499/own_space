import { connection } from "next/server";
import { devUploadQuery } from "@/lib/dev-storage-schemas";
import { MAX_UPLOAD_BYTES } from "@/lib/image-limits";
import { env } from "@/server/env";
import { verifyDevUpload } from "@/server/storage/dev-signature";
import { isSafeKey } from "@/server/storage/keys";
import { getStorage } from "@/server/storage";

const NOT_FOUND = () => new Response(null, { status: 404 });

function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": new URL(env.APP_ORIGIN).origin,
    "Access-Control-Allow-Methods": "PUT, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
  };
}

/** Development uploads exist only for the `local` driver in `next dev`. */
function disabled(): boolean {
  return (
    process.env.NODE_ENV !== "development" || env.STORAGE_DRIVER !== "local"
  );
}

/** Answers the browser's CORS preflight. */
export async function OPTIONS(): Promise<Response> {
  await connection();
  if (disabled()) return NOT_FOUND();
  return new Response(null, { status: 204, headers: corsHeaders() });
}

/**
 * Development only: receives a browser PUT the way B2 would. Public on
 * purpose (a signed URL is the credential), so it checks the HMAC signature,
 * the expiry, the key and the size itself, and is 404 anywhere but `next dev`
 * with the `local` driver.
 */
export async function PUT(request: Request): Promise<Response> {
  await connection();
  if (disabled()) return NOT_FOUND();

  const parsed = devUploadQuery.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success) return new Response(null, { status: 400 });
  const { key, exp, sig } = parsed.data;

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (
    !isSafeKey(key) ||
    !verifyDevUpload(key, exp, sig, nowSeconds, env.SESSION_SECRET)
  ) {
    return new Response(null, { status: 403, headers: corsHeaders() });
  }

  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_UPLOAD_BYTES) {
    return new Response(null, { status: 413, headers: corsHeaders() });
  }
  const body = Buffer.from(await request.arrayBuffer());
  if (body.length > MAX_UPLOAD_BYTES) {
    return new Response(null, { status: 413, headers: corsHeaders() });
  }

  const contentType =
    request.headers.get("content-type") ?? "application/octet-stream";
  await getStorage().put("private", key, body, contentType);
  return new Response(null, { status: 200, headers: corsHeaders() });
}
