import { Download } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A link to a file. A plain `<a>`: a `<Link>` would download it while
 * prefetching. Without `download`, so a refusal shows its text.
 */
export function DownloadLink({
  href,
  children,
}: {
  /** From `routes.downloads`. */
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      className={cn(
        buttonVariants({ variant: "outline", size: "lg" }),
        "h-11 self-start px-4",
      )}
    >
      <Download aria-hidden="true" />
      {children}
    </a>
  );
}
