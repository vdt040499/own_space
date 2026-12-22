import { connection } from "next/server";
import { devImageKey } from "@/lib/catalog-schemas";
import { db } from "@/server/db/client";
import { placeholderPageSvg } from "@/server/dev-images/placeholder-svg";

const NOT_FOUND = new Response(null, { status: 404 });
const IMMUTABLE = "public, max-age=31536000, immutable";

/**
 * Development only: draws a placeholder page for a seed image key so the
 * reader can be built before storage exists. Public on purpose (an `<img>`
 * request must work) and harmless: it only draws a label and a size. Returns
 * 404 anywhere but `next dev`.
 */
export async function GET(
  _request: Request,
  ctx: RouteContext<"/dev-images/[...key]">,
): Promise<Response> {
  await connection();
  if (process.env.NODE_ENV !== "development") return NOT_FOUND.clone();

  const { key: segments } = await ctx.params;
  const parsed = devImageKey.safeParse(segments.join("/"));
  if (!parsed.success) return NOT_FOUND.clone();

  const page = await db.page.findFirst({ where: { imageKey: parsed.data } });
  if (!page) return NOT_FOUND.clone();

  const svg = placeholderPageSvg({
    width: page.width,
    height: page.height,
    label: `Page ${page.position}`,
  });
  return new Response(svg, {
    headers: { "Content-Type": "image/svg+xml", "Cache-Control": IMMUTABLE },
  });
}
