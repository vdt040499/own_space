import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";

/** Chapter links for a comic. */
export function ChapterList({
  slug,
  chapters,
}: {
  slug: string;
  chapters: { number: number; name: string | null }[];
}) {
  if (chapters.length === 0) {
    return <EmptyState message={messages.titleDetail.noChapters} />;
  }
  return (
    <ol
      aria-label={messages.titleDetail.chapters}
      className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4"
    >
      {chapters.map(({ number, name }) => {
        const label = `${messages.title.chapter} ${number}`;
        return (
          <li key={number}>
            <Link
              href={routes.chapter(slug, number)}
              className="flex h-full min-h-14 flex-col justify-center rounded-md border border-border bg-card px-4 py-2 text-sm font-medium hover:border-primary/60 hover:text-primary"
            >
              {label}
              {/* Some chapters are just named "Chapter 3"; do not say it twice. */}
              {name && name !== label ? (
                <span className="truncate text-xs font-normal text-muted-foreground">
                  {name}
                </span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
