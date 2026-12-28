import { FilterRowSkeleton, GridSkeleton } from "@/components/grid-skeleton";
import { messages } from "@/messages/en";

export default function Loading() {
  return (
    <GridSkeleton heading={messages.nav.albums}>
      <div className="mt-4">
        <FilterRowSkeleton />
      </div>
    </GridSkeleton>
  );
}
