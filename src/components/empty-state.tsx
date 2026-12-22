import { cn } from "@/lib/utils";

/** Quiet message shown where a list has nothing to show yet. */
export function EmptyState({
  message,
  className,
}: {
  message: string;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "rounded-md border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground",
        className,
      )}
    >
      {message}
    </p>
  );
}
