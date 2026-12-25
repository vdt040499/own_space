import { ChipLink } from "@/components/chip-link";
import { TitleGrid } from "@/components/title-grid";
import { listTitlesInput } from "@/lib/catalog-schemas";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";
import { requireUser } from "@/server/auth/require";
import {
  listCategories,
  listGenres,
  listTitles,
} from "@/server/catalog/queries";

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

export default async function VideosPage({
  searchParams,
}: PageProps<"/videos">) {
  const raw = await searchParams;
  const asked = {
    category: first(raw.category),
    tag: first(raw.tag),
    cursor: first(raw.cursor),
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
    <div className="mx-auto max-w-6xl px-4 pt-8 md:px-8">
      <h1 className="font-heading text-3xl font-bold">{messages.nav.videos}</h1>

      <div className="mt-6 flex flex-col gap-3">
        {categories.length > 0 ? (
          <nav aria-label={messages.watch.category}>
            <ul className="flex flex-wrap gap-2">
              <li>
                <ChipLink href={routes.videos} active={category === undefined}>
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
            </ul>
          </nav>
        ) : null}
        {tags.length > 0 ? (
          <nav aria-label={messages.watch.tags}>
            <ul className="flex flex-wrap gap-2">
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
            </ul>
          </nav>
        ) : null}
      </div>

      <div className="mt-8">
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
          emptyMessage={messages.browse.empty}
        />
      </div>
    </div>
  );
}
