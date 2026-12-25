import { Skeleton } from "@/components/ui/skeleton";
import { messages } from "@/messages/en";

const SKELETON_ROWS = 5;

export default function Loading() {
  return (
    <div
      role="status"
      aria-label={messages.a11y.loading}
      className="flex flex-col gap-6"
    >
      <Skeleton className="h-9 w-48 motion-reduce:animate-none" />
      <Skeleton className="h-20 w-full rounded-lg motion-reduce:animate-none" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: SKELETON_ROWS }, (_, i) => (
          <Skeleton
            key={i}
            className="h-20 w-full rounded-lg motion-reduce:animate-none"
          />
        ))}
      </div>
    </div>
  );
}
