import { Skeleton } from "@/components/ui/skeleton";
import { messages } from "@/messages/en";

/** Same shape as the details page, so nothing jumps when data arrives. */
export default function Loading() {
  return (
    <div
      role="status"
      aria-label={messages.a11y.loading}
      className="mx-auto max-w-6xl px-4 pt-8 md:px-8 md:pt-14"
    >
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end md:gap-10">
        <Skeleton className="aspect-[2/3] w-40 rounded-lg motion-reduce:animate-none sm:w-48 md:w-64" />
        <div className="flex-1">
          <Skeleton className="h-10 w-3/4 motion-reduce:animate-none" />
          <Skeleton className="mt-4 h-6 w-40 motion-reduce:animate-none" />
          <Skeleton className="mt-4 h-16 w-full max-w-prose motion-reduce:animate-none" />
        </div>
      </div>
    </div>
  );
}
