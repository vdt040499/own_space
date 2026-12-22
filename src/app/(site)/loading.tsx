import {
  CoverCardSkeleton,
  VideoCardSkeleton,
} from "@/components/card-skeletons";
import { ROW_ITEM_WIDTH, ROW_TRACK_CLASS } from "@/components/content-row";
import { Skeleton } from "@/components/ui/skeleton";
import { messages } from "@/messages/vi";

const SKELETON_CARDS = 6;

function RowSkeleton({ variant }: { variant: "cover" | "video" }) {
  const Card = variant === "video" ? VideoCardSkeleton : CoverCardSkeleton;
  return (
    <div className="mt-10">
      <Skeleton className="mx-4 mb-3 h-6 w-40 motion-reduce:animate-none md:mx-8" />
      <div className={ROW_TRACK_CLASS}>
        {Array.from({ length: SKELETON_CARDS }, (_, i) => (
          <Card key={i} className={`shrink-0 ${ROW_ITEM_WIDTH[variant]}`} />
        ))}
      </div>
    </div>
  );
}

/** Same layout as the home page, so nothing jumps when data arrives. */
export default function Loading() {
  return (
    <div role="status" aria-label={messages.a11y.loading}>
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-10 pb-12 sm:flex-row sm:items-end md:gap-10 md:px-8 md:pt-16 md:pb-16">
        <Skeleton className="aspect-[2/3] w-36 rounded-md motion-reduce:animate-none sm:w-48 md:w-60" />
        <div className="flex-1">
          <Skeleton className="h-10 w-3/4 motion-reduce:animate-none" />
          <Skeleton className="mt-4 h-4 w-32 motion-reduce:animate-none" />
          <Skeleton className="mt-4 h-16 w-full max-w-prose motion-reduce:animate-none" />
        </div>
      </div>
      <div className="mx-auto max-w-6xl">
        <RowSkeleton variant="cover" />
        <RowSkeleton variant="video" />
      </div>
    </div>
  );
}
