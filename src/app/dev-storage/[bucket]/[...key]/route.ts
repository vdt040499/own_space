import { connection } from "next/server";
import { env } from "@/server/env";
import {
  getStorage,
  PUBLIC_CACHE_CONTROL,
  StorageError,
} from "@/server/storage";
import { servePlaceholder } from "@/server/dev-images/serve-placeholder";
import { isSafeKey } from "@/server/storage/keys";

const NOT_FOUND = () => new Response(null, { status: 404 });
/** Largest public file the dev route will serve. */
const MAX_SERVED_BYTES = 64 * 1024 * 1024;

const CONTENT_TYPES: Record<string, string> = {
  webp: "image/webp",
  jpg: "image/jpeg",
  png: "image/png",
};

/**
 * Development only: serves converted files from the `local` driver's public
 * bucket, like the CDN would. Public on purpose (an `<img>` request must
 * work). The private bucket is never served, and the route is 404 anywhere
 * but `next dev` with the `local` driver. Seed keys (`seed/…`) have no file,
 * so they get the placeholder page the seed data was built for.
 */
export async function GET(
  _request: Request,
  ctx: RouteContext<"/dev-storage/[bucket]/[...key]">,
): Promise<Response> {
  await connection();
  if (
    process.env.NODE_ENV !== "development" ||
    env.STORAGE_DRIVER !== "local"
  ) {
    return NOT_FOUND();
  }

  const { bucket, key: segments } = await ctx.params;
  if (bucket !== "public") return NOT_FOUND();
  const key = segments.map(decodeURIComponent).join("/");
  if (!isSafeKey(key)) return NOT_FOUND();

  try {
    const body = await getStorage().get("public", key, MAX_SERVED_BYTES);
    const ext = key.split(".").pop() ?? "";
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": CONTENT_TYPES[ext] ?? "application/octet-stream",
        "Cache-Control": PUBLIC_CACHE_CONTROL,
      },
    });
  } catch (error) {
    if (error instanceof StorageError) {
      return (await servePlaceholder(key)) ?? NOT_FOUND();
    }
    throw error;
  }
}
