import { ChipLink } from "@/components/chip-link";
import { FilterRow } from "@/components/filter-row";
import { PageIn } from "@/components/page-motion";
import { TitleGrid } from "@/components/title-grid";
import { listTitlesInput } from "@/lib/catalog-schemas";
import { routes } from "@/lib/routes";
import { firstParam } from "@/lib/search-params";
import { messages } from "@/messages/en";
import { requireUser } from "@/server/auth/require";
import {
  listCategories,
  listGenres,
  listTitles,
} from "@/server/catalog/queries";

export default async function VideosPage({
  searchParams,
}: PageProps<"/videos">) {
  const raw = await searchParams;
  const asked = {
    category: firstParam(raw.category),
    tag: firstParam(raw.tag),
    cursor: firstParam(raw.cursor),
  };
  await requireUser(routes.videosWith(asked));

  // A value that matches nothing is dropped rather than shown as an empty list.
  const categories = await listCategories();
  const category = categories.find((c) => c.slug === asked.category)?.slug;
  const tags = await listGenres({ type: "VIDEO", category });
  const tag = tags.find((t) => t.slug === asked.tag)?.slug;

  const parsed = listTitlesInput.safeParse({
    type: "VIDEO",
    category,
    genre: tag,
    cursor: asked.cursor,
  });
  const page = await listTitles(
    parsed.success ? parsed.data : { type: "VIDEO", category, genre: tag },
  );

  return (
    <PageIn>
      <div className="mx-auto max-w-6xl px-4 pt-6 md:px-8 md:pt-8">
        <h1 className="font-heading text-4xl font-bold">
          {messages.nav.videos}
        </h1>

        <div className="mt-4 grid grid-cols-1 gap-2">
          {categories.length > 0 ? (
            <nav aria-label={messages.watch.category}>
              <FilterRow>
                <li>
                  <ChipLink
                    href={routes.videos}
                    active={category === undefined}
                  >
                    {messages.browse.typeAll}
                  </ChipLink>
                </li>
                {categories.map((c) => (
                  <li key={c.slug}>
                    <ChipLink
                      href={routes.videosWith({ category: c.slug })}
                      active={category === c.slug}
                    >
                      {c.name}
                    </ChipLink>
                  </li>
                ))}
              </FilterRow>
            </nav>
          ) : null}
          {tags.length > 0 ? (
            <nav aria-label={messages.watch.tags}>
              <FilterRow>
                {tags.map((t) => (
                  <li key={t.slug}>
                    {/* Choosing the active tag again clears it. */}
                    <ChipLink
                      href={routes.videosWith({
                        category,
                        tag: tag === t.slug ? undefined : t.slug,
                      })}
                      active={tag === t.slug}
                    >
                      #{t.name}
                    </ChipLink>
                  </li>
                ))}
              </FilterRow>
            </nav>
          ) : null}
        </div>

        <div className="mt-5">
          <TitleGrid
            items={page.items}
            nextHref={
              page.nextCursor
                ? routes.videosWith({
                    category,
                    tag,
                    cursor: page.nextCursor,
                  })
                : null
            }
            emptyMessage={messages.watch.empty}
          />
        </div>
      </div>
    </PageIn>
  );
}
