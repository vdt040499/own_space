import Link from "next/link";
import { cn } from "@/lib/utils";

type ChipLinkProps = {
  href: string;
  active: boolean;
  children: React.ReactNode;
};

/** A filter chip that is a plain link, so filters work without JavaScript. */
export function ChipLink({ href, active, children }: ChipLinkProps) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={cn(
        "press inline-flex h-9 items-center rounded-full border px-4 text-sm whitespace-nowrap",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </Link>
  );
}
