import { FrameCardSkeleton } from "@/components/card-skeletons";
import { GRID_CLASS } from "@/components/title-grid";
import { Skeleton } from "@/components/ui/skeleton";
import { messages } from "@/messages/en";

const SKELETON_CARDS = 12;

/** Loading state for list pages: a heading bar and a grid like TitleGrid's. */
export function GridSkeleton() {
  return (
    <div
      role="status"
      aria-label={messages.a11y.loading}
      className="mx-auto max-w-6xl px-4 pt-8 md:px-8"
    >
      <Skeleton className="h-9 w-48 motion-reduce:animate-none" />
      <div className={`mt-8 ${GRID_CLASS.frame}`}>
        {Array.from({ length: SKELETON_CARDS }, (_, i) => (
          <FrameCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}
