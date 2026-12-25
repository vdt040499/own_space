import { ChevronLeft } from "lucide-react";
import Link from "next/link";

/** The top of an admin page: a way back, the page's name, and its main action. */
export function PageHeading({
  title,
  back,
  badge,
  action,
}: {
  title: string;
  back?: { href: string; label: string };
  badge?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      {back ? (
        <Link
          href={back.href}
          className="flex items-center gap-1 self-start rounded-sm text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          {back.label}
        </Link>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 font-heading text-3xl font-bold break-words">
          {title}
        </h1>
        {badge}
        {action ? <div className="ml-auto">{action}</div> : null}
      </div>
    </div>
  );
}
