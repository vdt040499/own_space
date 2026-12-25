import "server-only";
import { devImageKey, devPhotoKey } from "@/lib/catalog-schemas";
import { PUBLIC_CACHE_CONTROL } from "@/server/storage/types";
import { db } from "@/server/db/client";
import { placeholderPageSvg, placeholderPhotoSvg } from "./placeholder-svg";

/** The drawing for a seed page or photo key, or `null` for any other key. */
async function drawPlaceholder(key: string): Promise<string | null> {
  if (devImageKey.safeParse(key).success) {
    const page = await db.page.findFirst({ where: { imageKey: key } });
    return (
      page &&
      placeholderPageSvg({
        width: page.width,
        height: page.height,
        label: `Page ${page.position}`,
      })
    );
  }
  if (devPhotoKey.safeParse(key).success) {
    const photo = await db.photo.findFirst({
      where: { OR: [{ imageKey: key }, { thumbKey: key }] },
    });
    return photo?.width && photo.height
      ? placeholderPhotoSvg({
          width: photo.width,
          height: photo.height,
          // The folder of the key, so both sizes show the same picture.
          seed: key.slice(0, key.lastIndexOf("/")),
        })
      : null;
  }
  return null;
}

/**
 * Draws the placeholder for a seed image key, or returns `null` when the key
 * is not one the seed made. Shared by the dev image routes.
 */
export async function servePlaceholder(key: string): Promise<Response | null> {
  const svg = await drawPlaceholder(key);
  if (!svg) return null;
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": PUBLIC_CACHE_CONTROL,
    },
  });
}
