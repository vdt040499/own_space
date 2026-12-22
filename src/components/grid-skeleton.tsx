import { CoverCardSkeleton } from "@/components/card-skeletons";
import { Skeleton } from "@/components/ui/skeleton";
import { messages } from "@/messages/vi";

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
      <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {Array.from({ length: SKELETON_CARDS }, (_, i) => (
          <CoverCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}
