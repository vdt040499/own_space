import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Same box as a card: cover, two-line name, meta line. */
function CardSkeleton({
  ratio,
  className,
}: {
  ratio: "2:3" | "16:9";
  className?: string;
}) {
  return (
    <div className={className} aria-hidden="true">
      <Skeleton
        className={cn(
          "rounded-md motion-reduce:animate-none",
          ratio === "2:3" ? "aspect-[2/3]" : "aspect-video",
        )}
      />
      <Skeleton className="mt-2 h-4 w-11/12 motion-reduce:animate-none" />
      <Skeleton className="mt-1.5 h-3 w-1/2 motion-reduce:animate-none" />
    </div>
  );
}

export function CoverCardSkeleton({ className }: { className?: string }) {
  return <CardSkeleton ratio="2:3" className={className} />;
}

export function VideoCardSkeleton({ className }: { className?: string }) {
  return <CardSkeleton ratio="16:9" className={className} />;
}
