import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { FrameCard } from "@/components/frame-card";
import { PosterCard } from "@/components/poster-card";
import { buttonVariants } from "@/components/ui/button";
import { listShape, toCardTitle } from "@/lib/card-title";
import type { TitleSummary } from "@/lib/catalog-schemas";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

/** Grid columns per card shape, shared with the loading skeleton. */
export const GRID_CLASS = {
  poster:
    "grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 md:gap-4 lg:grid-cols-5",
  frame:
    "grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-3 md:gap-x-4 md:gap-y-8 lg:grid-cols-4",
} as const;

type TitleGridProps = {
  items: TitleSummary[];
  /** Where "next page" goes; null when this is the last page. */
  nextHref: string | null;
  emptyMessage: string;
};

/** Responsive grid of cards with a "next page" link under it. */
export function TitleGrid({ items, nextHref, emptyMessage }: TitleGridProps) {
  if (items.length === 0) return <EmptyState message={emptyMessage} />;
  const shape = listShape(items);
  const mixed =
    shape === "frame" && items.some((item) => item.type === "COMIC");

  return (
    <>
      <ul className={GRID_CLASS[shape]}>
        {items.map((item) => {
          const card = toCardTitle(item);
          return (
            <li key={item.slug} className="min-w-0">
              {shape === "poster" ? (
                <PosterCard title={card} />
              ) : (
                <FrameCard title={card} showType={mixed} />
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
