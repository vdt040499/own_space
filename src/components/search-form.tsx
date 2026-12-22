import { Search } from "lucide-react";
import { routes } from "@/lib/routes";
import { SEARCH_MAX_LENGTH } from "@/lib/catalog-schemas";
import { messages } from "@/messages/vi";

/** A plain GET form: works without JavaScript and keeps the query in the URL. */
export function SearchForm({ defaultValue }: { defaultValue: string }) {
  return (
    <form
      role="search"
      action={routes.search}
      method="get"
      className="flex gap-2"
    >
      <label className="sr-only" htmlFor="search-q">
        {messages.search.label}
      </label>
      <input
        id="search-q"
        name="q"
        type="search"
        defaultValue={defaultValue}
        maxLength={SEARCH_MAX_LENGTH}
        placeholder={messages.search.label}
        className="h-11 min-w-0 flex-1 rounded-md border border-border bg-card px-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      />
      <button
        type="submit"
        className="inline-flex h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
      >
        <Search className="size-4" aria-hidden="true" />
        {messages.search.submit}
      </button>
    </form>
  );
}
