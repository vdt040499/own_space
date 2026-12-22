import Link from "next/link";
import { CoverCard, VideoCard } from "@/components/cover-card";
import { EmptyState } from "@/components/empty-state";
import type { CardTitle, HomeRow } from "@/lib/card-title";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/vi";

/** Item widths per card shape; rows scroll sideways, the page never does. */
export const ROW_ITEM_WIDTH = {
  cover: "w-32 sm:w-36 lg:w-40",
  video: "w-60 sm:w-64 lg:w-72",
} as const;

/** Shared horizontal track used by rows and their loading skeletons. */
export const ROW_TRACK_CLASS =
  "flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pt-1 pb-4 [scrollbar-width:thin] md:scroll-px-8 md:px-8";

type ContentRowProps = {
  row: HomeRow;
  /** Where "Xem tất cả" goes. */
  seeAllHref: string;
  /** Overrides each card's link target. */
  getHref?: (item: CardTitle) => string;
};

/** A titled, horizontally scrolling list of cards. */
export function ContentRow({ row, seeAllHref, getHref }: ContentRowProps) {
  const variant = row.variant ?? "cover";
  const headingId = `row-${row.id}`;
  const Card = variant === "video" ? VideoCard : CoverCard;

  return (
    <section aria-labelledby={headingId} className="mt-10 first:mt-0">
      <div className="mb-3 flex items-baseline justify-between gap-4 px-4 md:px-8">
        <h2
          id={headingId}
          className="font-heading text-xl font-semibold md:text-2xl"
        >
          {row.heading}
        </h2>
        <Link
          href={seeAllHref}
          className="shrink-0 rounded-sm text-sm text-muted-foreground hover:text-primary"
        >
          {messages.home.seeAll}
        </Link>
      </div>

      {row.items.length === 0 ? (
        <EmptyState message={messages.home.emptyRow} className="mx-4 md:mx-8" />
      ) : (
        <ul className={ROW_TRACK_CLASS}>
          {row.items.map((item) => (
            <li
              key={item.slug}
              className={cn("shrink-0 snap-start", ROW_ITEM_WIDTH[variant])}
            >
              <Card title={item} href={getHref?.(item)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
