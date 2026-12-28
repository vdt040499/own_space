import { FrameCardSkeleton } from "@/components/card-skeletons";
import { SkeletonOut } from "@/components/page-motion";
import { GRID_CLASS } from "@/components/title-grid";
import { Skeleton } from "@/components/ui/skeleton";
import { messages } from "@/messages/en";

const SKELETON_CARDS = 12;

/** As tall as one FilterRow. */
export function FilterRowSkeleton() {
  // Padding as in FilterRow: a margin would merge with the one around it.
  return (
    <div className="py-1">
      <Skeleton className="h-9 rounded-full" />
    </div>
  );
}

/**
 * Loading state for list pages: the real heading, boxes for the filters and a
 * grid like TitleGrid's, so nothing jumps when the page arrives.
 */
export function GridSkeleton({
  heading,
  children,
}: {
  heading: string;
  /** Boxes as tall as the filters or the search field. */
  children: React.ReactNode;
}) {
  return (
    <SkeletonOut>
      <div
        role="status"
        aria-label={messages.a11y.loading}
        className="mx-auto max-w-6xl px-4 pt-6 md:px-8 md:pt-8"
      >
        <p className="font-heading text-4xl font-bold">{heading}</p>
        {children}
        <div className={`mt-5 ${GRID_CLASS.frame}`}>
          {Array.from({ length: SKELETON_CARDS }, (_, i) => (
            <FrameCardSkeleton key={i} />
          ))}
        </div>
      </div>
    </SkeletonOut>
  );
}
