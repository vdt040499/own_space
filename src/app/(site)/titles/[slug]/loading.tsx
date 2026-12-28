import { SkeletonOut } from "@/components/page-motion";
import { Skeleton } from "@/components/ui/skeleton";
import { messages } from "@/messages/en";

/** Same shape as the details page, so nothing jumps when data arrives. */
export default function Loading() {
  return (
    <SkeletonOut>
      <div
        role="status"
        aria-label={messages.a11y.loading}
        className="mx-auto grid max-w-6xl grid-cols-[auto_1fr] gap-x-5 gap-y-6 px-4 pt-6 sm:grid-rows-[1fr_auto] sm:gap-x-8 md:gap-x-12 md:px-8 md:pt-12"
      >
        <Skeleton className="aspect-[2/3] w-44 rounded-xl sm:row-span-2 sm:w-52 md:w-72" />
        <div className="self-end">
          <Skeleton className="h-14 w-16" />
          <Skeleton className="mt-3 h-5 w-28" />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <Skeleton className="h-20 w-4/5" />
          <Skeleton className="mt-4 h-14 w-full max-w-prose" />
          <Skeleton className="mt-6 h-12 w-full rounded-full sm:w-56" />
        </div>
      </div>
    </SkeletonOut>
  );
}
