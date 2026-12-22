import "server-only";
import { devImageKey } from "@/lib/catalog-schemas";
import { PUBLIC_CACHE_CONTROL } from "@/server/storage/types";
import { db } from "@/server/db/client";
import { placeholderPageSvg } from "./placeholder-svg";

/**
 * Draws the placeholder page for a seed image key, or returns `null` when the
 * key is not one the seed made. Shared by the dev image routes.
 */
export async function servePlaceholder(key: string): Promise<Response | null> {
  const parsed = devImageKey.safeParse(key);
  if (!parsed.success) return null;

  const page = await db.page.findFirst({ where: { imageKey: parsed.data } });
  if (!page) return null;

  const svg = placeholderPageSvg({
    width: page.width,
    height: page.height,
    label: `Page ${page.position}`,
  });
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": PUBLIC_CACHE_CONTROL,
    },
  });
}
