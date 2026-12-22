import Link from "next/link";
import { CoverCard, VideoCard } from "@/components/cover-card";
import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { toCardTitle } from "@/lib/card-title";
import type { TitleSummary } from "@/lib/catalog-schemas";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/vi";

type TitleGridProps = {
  items: TitleSummary[];
  /** Where "next page" goes; null when this is the last page. */
  nextHref: string | null;
  emptyMessage: string;
};

/** Responsive grid of cards with a "next page" link under it. */
export function TitleGrid({ items, nextHref, emptyMessage }: TitleGridProps) {
  if (items.length === 0) return <EmptyState message={emptyMessage} />;

  return (
    <>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {items.map((item) => {
          const card = toCardTitle(item);
          return (
            <li key={item.slug} className="min-w-0">
              {item.type === "VIDEO" ? (
                <VideoCard title={card} />
              ) : (
                <CoverCard title={card} />
              )}
            </li>
          );
        })}
      </ul>
      {nextHref ? (
        <div className="mt-8 flex justify-center">
          <Link
            href={nextHref}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
          >
            {messages.browse.nextPage}
          </Link>
        </div>
      ) : null}
    </>
  );
}
