import { Skeleton } from "@/components/ui/skeleton";
import { messages } from "@/messages/vi";

/** The player's box, so nothing jumps when it arrives. */
export default function Loading() {
  return (
    <div
      role="status"
      aria-label={messages.a11y.loading}
      className="mx-auto max-w-4xl px-4 pt-6 md:px-8"
    >
      <Skeleton className="aspect-video w-full rounded-md motion-reduce:animate-none" />
    </div>
  );
}
