import { Skeleton } from "@/components/ui/skeleton";
import { messages } from "@/messages/vi";

export default function Loading() {
  return (
    <div role="status" aria-label={messages.a11y.loading} className="space-y-4">
      <Skeleton className="h-8 w-48 motion-reduce:animate-none" />
      <Skeleton className="h-24 w-full motion-reduce:animate-none" />
    </div>
  );
}
