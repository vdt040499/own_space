import { Badge } from "@/components/ui/badge";
import { messages } from "@/messages/vi";

type Status = keyof typeof messages.admin.status;

const VARIANT = {
  DRAFT: "secondary",
  PROCESSING: "outline",
  READY: "outline",
  PUBLISHED: "default",
  FAILED: "destructive",
} as const satisfies Record<
  Status,
  "secondary" | "outline" | "default" | "destructive"
>;

/** Content status as a small Vietnamese badge. */
export function StatusBadge({ status }: { status: Status }) {
  return (
    <Badge variant={VARIANT[status]}>{messages.admin.status[status]}</Badge>
  );
}
