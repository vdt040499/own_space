import { connection } from "next/server";
import { servePlaceholder } from "@/server/dev-images/serve-placeholder";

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
  if (process.env.NODE_ENV !== "development")
    return new Response(null, { status: 404 });

  const { key: segments } = await ctx.params;
  return (
    (await servePlaceholder(segments.join("/"))) ??
    new Response(null, { status: 404 })
  );
}
