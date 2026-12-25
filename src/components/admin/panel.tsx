import { cn } from "@/lib/utils";

/** A titled card, the building block of every admin page. */
export function Panel({
  id,
  heading,
  action,
  className,
  children,
}: {
  /** Becomes the heading's id, so the section has an accessible name. */
  id: string;
  heading: string;
  /** Shown at the right of the heading, such as an "Add" link. */
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const headingId = `${id}-heading`;
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "flex flex-col gap-4 rounded-lg border border-border bg-card p-4 md:p-5",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={headingId} className="font-heading text-lg font-bold">
          {heading}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
