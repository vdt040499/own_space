import { ChipLink } from "@/components/chip-link";
import { TitleGrid } from "@/components/title-grid";
import { listTitlesInput } from "@/lib/catalog-schemas";
import { routes } from "@/lib/routes";
import { firstParam } from "@/lib/search-params";
import { messages } from "@/messages/en";
import { requireUser } from "@/server/auth/require";
import { listGenres, listTitles } from "@/server/catalog/queries";

export default async function BrowsePage({
  searchParams,
}: PageProps<"/browse">) {
  const raw = await searchParams;
  const parsed = listTitlesInput.safeParse({
    type: firstParam(raw.type),
    genre: firstParam(raw.genre),
    cursor: firstParam(raw.cursor),
  });
  // Bad filter values are dropped rather than shown as an error.
  const filters = parsed.success ? parsed.data : listTitlesInput.parse({});
  const { type, genre } = filters;

  await requireUser(
    routes.browseWith({ type, genre, cursor: firstParam(raw.cursor) }),
  );
  const [page, genres] = await Promise.all([listTitles(filters), listGenres()]);

  const types = [
    { value: undefined, label: messages.browse.typeAll },
    { value: "COMIC", label: messages.browse.typeComic },
    { value: "VIDEO", label: messages.browse.typeVideo },
    { value: "ALBUM", label: messages.browse.typeAlbum },
  ] as const;

  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 md:px-8">
      <h1 className="font-heading text-3xl font-bold">
        {messages.browse.title}
      </h1>

      <nav
        aria-label={messages.browse.title}
        className="mt-6 flex flex-col gap-3"
      >
        <ul className="flex flex-wrap gap-2">
          {types.map((t) => (
            <li key={t.label}>
              <ChipLink
                href={routes.browseWith({ type: t.value, genre })}
                active={type === t.value}
              >
                {t.label}
              </ChipLink>
            </li>
          ))}
        </ul>
        {genres.length > 0 ? (
          <ul
            aria-label={messages.browse.genre}
            className="flex flex-wrap gap-2"
          >
            <li>
              <ChipLink
                href={routes.browseWith({ type })}
                active={genre === undefined}
              >
                {messages.browse.typeAll}
              </ChipLink>
            </li>
            {genres.map((g) => (
              <li key={g.slug}>
                <ChipLink
                  href={routes.browseWith({ type, genre: g.slug })}
                  active={genre === g.slug}
                >
                  {g.name}
                </ChipLink>
              </li>
            ))}
          </ul>
        ) : null}
      </nav>

      <div className="mt-8">
        <TitleGrid
          items={page.items}
          nextHref={
            page.nextCursor
              ? routes.browseWith({ type, genre, cursor: page.nextCursor })
              : null
          }
          emptyMessage={messages.browse.empty}
        />
      </div>
    </div>
  );
}
