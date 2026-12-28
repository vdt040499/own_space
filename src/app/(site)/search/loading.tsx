import { GridSkeleton } from "@/components/grid-skeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { messages } from "@/messages/en";

export default function Loading() {
  return (
    <GridSkeleton heading={messages.search.title}>
      <Skeleton className="mt-5 h-11 max-w-xl" />
    </GridSkeleton>
  );
}
