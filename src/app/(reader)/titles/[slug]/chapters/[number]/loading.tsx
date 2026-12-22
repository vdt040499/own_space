import { Skeleton } from "@/components/ui/skeleton";
import { messages } from "@/messages/vi";

/** A first-page-shaped block, so the reader opens without a jump. */
export default function Loading() {
  return (
    <div
      role="status"
      aria-label={messages.a11y.loading}
      className="mx-auto max-w-3xl"
    >
      <Skeleton className="aspect-[800/1200] w-full rounded-none motion-reduce:animate-none" />
    </div>
  );
}
