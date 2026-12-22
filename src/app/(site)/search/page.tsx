import { EmptyState } from "@/components/empty-state";
import { SearchForm } from "@/components/search-form";
import { TitleGrid } from "@/components/title-grid";
import { SEARCH_MAX_LENGTH, searchInput } from "@/lib/catalog-schemas";
import { hasSearchableText, normalizeSearchQuery } from "@/lib/search-query";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/vi";
import { requireUser } from "@/server/auth/require";
import { searchTitles } from "@/server/catalog/queries";

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

export default async function SearchPage({
  searchParams,
}: PageProps<"/search">) {
  const raw = await searchParams;
  // An over-long query is cut to the limit instead of failing the page.
  const q = normalizeSearchQuery(first(raw.q) ?? "").slice(
    0,
    SEARCH_MAX_LENGTH,
  );
  const cursor = first(raw.cursor);
  await requireUser(routes.searchWith(q, cursor));

  const parsed = searchInput.safeParse({ q, cursor });
  const canSearch = hasSearchableText(q) && parsed.success;
  const page = canSearch ? await searchTitles(parsed.data) : null;

  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 md:px-8">
      <h1 className="font-heading text-3xl font-bold">
        {messages.search.title}
      </h1>
      <div className="mt-6 max-w-xl">
        <SearchForm defaultValue={q} />
      </div>
      <div className="mt-8">
        {page ? (
          <TitleGrid
            items={page.items}
            nextHref={
              page.nextCursor ? routes.searchWith(q, page.nextCursor) : null
            }
            emptyMessage={messages.search.noResults}
          />
        ) : (
          <EmptyState message={messages.search.prompt} />
        )}
      </div>
    </div>
  );
}
