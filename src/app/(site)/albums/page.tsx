import { ChipLink } from "@/components/chip-link";
import { FilterRow } from "@/components/filter-row";
import { PageIn } from "@/components/page-motion";
import { TitleGrid } from "@/components/title-grid";
import { listTitlesInput } from "@/lib/catalog-schemas";
import { routes } from "@/lib/routes";
import { firstParam } from "@/lib/search-params";
import { messages } from "@/messages/en";
import { requireUser } from "@/server/auth/require";
import { listGenres, listTitles } from "@/server/catalog/queries";

export default async function AlbumsPage({
  searchParams,
}: PageProps<"/albums">) {
  const raw = await searchParams;
  const asked = {
    genre: firstParam(raw.genre),
    cursor: firstParam(raw.cursor),
  };
  await requireUser(routes.albumsWith(asked));

  // A genre that no album has is dropped rather than shown as an empty list.
  const genres = await listGenres({ type: "ALBUM" });
  const genre = genres.find((g) => g.slug === asked.genre)?.slug;
  const filters = { type: "ALBUM", genre } as const;
  const parsed = listTitlesInput.safeParse({
    ...filters,
    cursor: asked.cursor,
  });
  const page = await listTitles(parsed.success ? parsed.data : filters);

  return (
    <PageIn>
      <div className="mx-auto max-w-6xl px-4 pt-6 md:px-8 md:pt-8">
        <h1 className="font-heading text-4xl font-bold">
          {messages.nav.albums}
        </h1>

        {genres.length > 0 ? (
          <nav aria-label={messages.album.genres} className="mt-4">
            <FilterRow>
              <li>
                <ChipLink href={routes.albums} active={genre === undefined}>
                  {messages.browse.typeAll}
                </ChipLink>
              </li>
              {genres.map((g) => (
                <li key={g.slug}>
                  <ChipLink
                    href={routes.albumsWith({ genre: g.slug })}
                    active={genre === g.slug}
                  >
                    {g.name}
                  </ChipLink>
                </li>
              ))}
            </FilterRow>
          </nav>
        ) : null}

        <div className="mt-5">
          <TitleGrid
            items={page.items}
            nextHref={
              page.nextCursor
                ? routes.albumsWith({ genre, cursor: page.nextCursor })
                : null
            }
            emptyMessage={messages.album.empty}
          />
        </div>
      </div>
    </PageIn>
  );
}
