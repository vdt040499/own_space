import Link from "next/link";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/vi";

/**
 * Small footer with the terms and contact link. Its bottom padding keeps the
 * page clear of the mobile tab bar.
 */
export function SiteFooter() {
  return (
    <footer className="mx-auto max-w-6xl px-4 pt-12 pb-24 text-sm text-muted-foreground md:px-8 md:pb-16">
      <Link
        href={routes.terms}
        className="underline-offset-4 hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:underline"
      >
        {messages.terms.link}
      </Link>
    </footer>
  );
}
