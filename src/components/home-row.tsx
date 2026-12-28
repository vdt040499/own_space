import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { FrameCard } from "@/components/frame-card";
import { PosterCard } from "@/components/poster-card";
import { ScrollTrack } from "@/components/scroll-track";
import type { CardTitle } from "@/lib/card-title";
import { largePosters } from "@/lib/mosaic";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

/** Item widths per card shape; rows scroll sideways, the page never does. */
export const ROW_ITEM_WIDTH = {
  poster: "w-36 lg:w-44",
  frame: "w-60 sm:w-64 lg:w-72",
} as const;

const TRACK_BASE =
  "snap-x snap-mandatory scroll-px-4 overflow-x-auto px-4 pt-1 pb-4 [scrollbar-width:thin] md:scroll-px-8 md:px-8";

/** Shared horizontal track used by rows and their loading skeletons. */
export const ROW_TRACK_CLASS = `flex gap-4 ${TRACK_BASE}`;

/**
 * Two lines that scroll together. `--cell` is the width of a small poster; the
 * large poster is exactly as tall as two small ones and the gap between them.
 */
const MOSAIC_TRACK_CLASS = `grid w-full auto-cols-max grid-flow-col grid-rows-2 gap-(--gap) [--cell:6.25rem] [--gap:0.75rem] sm:[--cell:8rem] lg:[--cell:9rem] lg:[--gap:1rem] ${TRACK_BASE}`;
const MOSAIC_LARGE_CLASS = "row-span-2 w-[calc(var(--cell)*2+var(--gap)*2/3)]";
const MOSAIC_CELL_CLASS = "w-(--cell)";

/** A home page section: heading, "See all" link and its content. */
export function HomeRow({
  id,
  heading,
  seeAllHref,
  isEmpty = false,
  children,
}: {
  id: string;
  heading: string;
  /** Leave out when there is no page that lists the same thing. */
  seeAllHref?: string;
  isEmpty?: boolean;
  children: React.ReactNode;
}) {
  const headingId = `row-${id}`;
  return (
    <section aria-labelledby={headingId} className="mt-10 md:mt-14">
      <div className="mb-3 flex items-baseline justify-between gap-4 px-4 md:mb-4 md:px-8">
        <h2
          id={headingId}
          className="font-heading text-2xl font-semibold md:text-3xl"
        >
          {heading}
        </h2>
        {seeAllHref ? (
          <Link
            href={seeAllHref}
            className="group/all flex shrink-0 items-center gap-0.5 rounded-sm text-sm text-muted-foreground hover:text-primary"
          >
            {messages.home.seeAll}
            <ChevronRight
              className="size-4 transition-transform group-hover/all:translate-x-1 motion-reduce:transition-none"
              aria-hidden="true"
            />
          </Link>
        ) : null}
      </div>
      {isEmpty ? (
        <EmptyState message={messages.home.emptyRow} className="mx-4 md:mx-8" />
      ) : (
        <div className="reveal">{children}</div>
      )}
    </section>
  );
}

/** Comics: large posters around two lines of small ones. */
export function PosterMosaic({ items }: { items: CardTitle[] }) {
  const large = largePosters(items.length);
  if (large.size === 0) {
    return (
      <ScrollTrack className={ROW_TRACK_CLASS}>
        {items.map((item) => (
          <li
            key={item.slug}
            className={cn("shrink-0 snap-start", ROW_ITEM_WIDTH.poster)}
          >
            <PosterCard title={item} />
          </li>
        ))}
      </ScrollTrack>
    );
  }
  return (
    <ScrollTrack className={MOSAIC_TRACK_CLASS}>
      {items.map((item, index) => (
        <li
          key={item.slug}
          className={cn(
            "snap-start",
            large.has(index) ? MOSAIC_LARGE_CLASS : MOSAIC_CELL_CLASS,
          )}
        >
          <PosterCard
            title={item}
            size={large.has(index) ? "large" : "small"}
          />
        </li>
      ))}
    </ScrollTrack>
  );
}

/** Videos or albums: one line of 16:9 frames. */
export function FrameTrack({ items }: { items: CardTitle[] }) {
  return (
    <ScrollTrack className={ROW_TRACK_CLASS}>
      {items.map((item) => (
        <li
          key={item.slug}
          className={cn("shrink-0 snap-start", ROW_ITEM_WIDTH.frame)}
        >
          <FrameCard title={item} />
        </li>
      ))}
    </ScrollTrack>
  );
}
