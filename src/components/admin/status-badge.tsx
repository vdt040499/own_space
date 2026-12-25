import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

type Status = keyof typeof messages.admin.status;

const DOT_CLASS = {
  DRAFT: "bg-muted-foreground",
  PROCESSING: "bg-primary animate-pulse motion-reduce:animate-none",
  READY: "bg-foreground",
  PUBLISHED: "bg-success",
  FAILED: "bg-destructive",
} as const satisfies Record<Status, string>;

/** Content status as a small badge: a coloured dot and the word. */
export function StatusBadge({ status }: { status: Status }) {
  return (
    <Badge
      variant={status === "FAILED" ? "destructive" : "secondary"}
      className="h-6 gap-1.5 px-2.5"
    >
      <span
        aria-hidden="true"
        className={cn("size-1.5 rounded-full", DOT_CLASS[status])}
      />
      {messages.admin.status[status]}
    </Badge>
  );
}
