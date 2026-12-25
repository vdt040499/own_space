import type { NextRequest } from "next/server";
import { toCardTitle } from "@/lib/card-title";
import { recentTitlesInput } from "@/lib/catalog-schemas";
import { requireUser } from "@/server/auth/require";
import { listTitlesBySlugs } from "@/server/catalog/queries";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

/**
 * Current cards for the titles a browser viewed last. History lives in the
 * browser, so it knows only slugs and names; covers can change on the server.
 */
export async function GET(request: NextRequest): Promise<Response> {
  await requireUser();

  const input = recentTitlesInput.safeParse({
    slugs: request.nextUrl.searchParams.getAll("slug"),
  });
  if (!input.success) {
    return new Response(null, { status: 400, headers: NO_STORE });
  }
  const titles = await listTitlesBySlugs(input.data.slugs);
  return Response.json(
    { items: titles.map(toCardTitle) },
    { headers: NO_STORE },
  );
}
