import {
  FrameCardSkeleton,
  PosterCardSkeleton,
} from "@/components/card-skeletons";
import { ROW_ITEM_WIDTH, ROW_TRACK_CLASS } from "@/components/home-row";
import { SkeletonOut } from "@/components/page-motion";
import { Skeleton } from "@/components/ui/skeleton";
import { messages } from "@/messages/en";

const SKELETON_CARDS = 6;

function RowSkeleton({ shape }: { shape: "poster" | "frame" }) {
  const Card = shape === "frame" ? FrameCardSkeleton : PosterCardSkeleton;
  return (
    <div className="mt-10 md:mt-14">
      <Skeleton className="mx-4 mb-3 h-8 w-40 motion-reduce:animate-none md:mx-8 md:mb-4 md:h-9" />
      <div className={ROW_TRACK_CLASS}>
        {Array.from({ length: SKELETON_CARDS }, (_, i) => (
          <Card key={i} className={`shrink-0 ${ROW_ITEM_WIDTH[shape]}`} />
        ))}
      </div>
    </div>
  );
}

/** Same layout as the home page, so nothing jumps when data arrives. */
export default function Loading() {
  return (
    <SkeletonOut>
      <div role="status" aria-label={messages.a11y.loading}>
        <div className="mx-auto flex h-[32.5rem] max-w-6xl flex-col justify-end px-4 pb-14 md:h-[32.5rem] md:justify-center md:px-8">
          <Skeleton className="h-10 w-3/4 max-w-xl motion-reduce:animate-none" />
          <Skeleton className="mt-4 h-4 w-32 motion-reduce:animate-none" />
          <Skeleton className="mt-4 h-12 w-full max-w-xl motion-reduce:animate-none" />
          <Skeleton className="mt-5 h-11 w-36 motion-reduce:animate-none" />
        </div>
        <div className="mx-auto max-w-6xl">
          <RowSkeleton shape="poster" />
          <RowSkeleton shape="frame" />
        </div>
      </div>
    </SkeletonOut>
  );
}
