import { SkeletonOut } from "@/components/page-motion";
import { TitleSkeleton } from "@/components/title-skeleton";

/** Same shape as the page, so nothing jumps when data arrives. */
export default function Loading() {
  return (
    <SkeletonOut>
      {/* An element of its own: the animation needs one to fade. */}
      <div>
        <TitleSkeleton />
      </div>
    </SkeletonOut>
  );
}
