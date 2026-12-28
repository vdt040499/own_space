import { FilterRowSkeleton, GridSkeleton } from "@/components/grid-skeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { messages } from "@/messages/en";

export default function Loading() {
  return (
    <GridSkeleton heading={messages.browse.title}>
      <div className="mt-5 grid grid-cols-1 gap-3">
        <Skeleton className="h-11 rounded-full sm:w-96" />
        <FilterRowSkeleton />
      </div>
    </GridSkeleton>
  );
}
