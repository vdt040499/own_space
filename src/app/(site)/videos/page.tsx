import { TitleGrid } from "@/components/title-grid";
import { listTitlesInput } from "@/lib/catalog-schemas";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/vi";
import { requireUser } from "@/server/auth/require";
import { listTitles } from "@/server/catalog/queries";

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

export default async function VideosPage({
  searchParams,
}: PageProps<"/videos">) {
  const raw = await searchParams;
  const cursor = first(raw.cursor);
  await requireUser(
    cursor
      ? `${routes.videos}?cursor=${encodeURIComponent(cursor)}`
      : routes.videos,
  );
  const parsed = listTitlesInput.safeParse({ type: "VIDEO", cursor });
  const page = await listTitles(
    parsed.success ? parsed.data : { type: "VIDEO" },
  );

  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 md:px-8">
      <h1 className="font-heading text-3xl font-bold">{messages.nav.videos}</h1>
      <div className="mt-8">
        <TitleGrid
          items={page.items}
          nextHref={
            page.nextCursor
              ? `${routes.videos}?cursor=${encodeURIComponent(page.nextCursor)}`
              : null
          }
          emptyMessage={messages.browse.empty}
        />
      </div>
    </div>
  );
}
