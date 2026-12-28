import Link from "next/link";
import { ChipLink } from "@/components/chip-link";
import { FilterRow } from "@/components/filter-row";
import { PageIn } from "@/components/page-motion";
import { TitleGrid } from "@/components/title-grid";
import { listTitlesInput } from "@/lib/catalog-schemas";
import { routes } from "@/lib/routes";
import { firstParam } from "@/lib/search-params";
import { cn } from "@/lib/utils";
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
    <PageIn>
      <div className="mx-auto max-w-6xl px-4 pt-6 md:px-8 md:pt-8">
        <h1 className="font-heading text-4xl font-bold">
          {messages.browse.title}
        </h1>

        <nav
          aria-label={messages.browse.title}
          className="mt-5 grid grid-cols-1 gap-3"
        >
          <ul className="grid grid-cols-4 rounded-full bg-card p-1 ring-1 ring-border sm:w-96">
            {types.map((t) => (
              <li key={t.label}>
                <Link
                  href={routes.browseWith({ type: t.value, genre })}
                  aria-current={type === t.value ? "true" : undefined}
                  className={cn(
                    "press grid h-9 place-items-center rounded-full text-sm font-medium",
                    type === t.value
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t.label}
                </Link>
              </li>
            ))}
          </ul>
          {genres.length > 0 ? (
            <FilterRow label={messages.browse.genre}>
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
            </FilterRow>
          ) : null}
        </nav>

        <div className="mt-5">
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
    </PageIn>
  );
}
