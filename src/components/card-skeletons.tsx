import { Skeleton } from "@/components/ui/skeleton";

/** Same box as a poster card, whose text is printed on the cover. */
export function PosterCardSkeleton({ className }: { className?: string }) {
  return (
    <div className={className} aria-hidden="true">
      <Skeleton className="aspect-[2/3] rounded-md motion-reduce:animate-none" />
    </div>
  );
}

/** Same box as a frame card: picture, name, meta line. */
export function FrameCardSkeleton({ className }: { className?: string }) {
  return (
    <div className={className} aria-hidden="true">
      <Skeleton className="aspect-video rounded-md motion-reduce:animate-none" />
      <Skeleton className="mt-2 h-4 w-11/12 motion-reduce:animate-none" />
      <Skeleton className="mt-1.5 h-3 w-1/2 motion-reduce:animate-none" />
    </div>
  );
}
