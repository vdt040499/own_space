import type { Freshness } from "@/lib/freshness";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

/** "New" or "New chapter" on a card; nothing for an older title. */
export function FreshBadge({
  fresh,
  className,
}: {
  fresh: Freshness;
  className?: string;
}) {
  if (!fresh) return null;
  return (
    <span
      className={cn(
        "rounded-sm bg-primary px-1.5 py-0.5 text-[11px] leading-4 font-semibold whitespace-nowrap text-primary-foreground",
        className,
      )}
    >
      {messages.card.fresh[fresh]}
    </span>
  );
}
