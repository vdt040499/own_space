import { FilterRowSkeleton, GridSkeleton } from "@/components/grid-skeleton";
import { messages } from "@/messages/en";

export default function Loading() {
  return (
    <GridSkeleton heading={messages.nav.videos}>
      <div className="mt-4 grid grid-cols-1 gap-2">
        <FilterRowSkeleton />
        <FilterRowSkeleton />
      </div>
    </GridSkeleton>
  );
}
