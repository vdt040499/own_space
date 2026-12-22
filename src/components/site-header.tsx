import { LogOut, Search } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AdminLink } from "@/components/admin-link";
import { logoutAction } from "@/app/(site)/actions";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/vi";

const HEADER_LINKS = [
  { href: routes.home, label: messages.nav.home },
  { href: routes.browse, label: messages.nav.browse },
  { href: routes.videos, label: messages.nav.videos },
] as const;

/** Top bar: site name, section links from 768 px, search. */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/95">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 md:px-8">
        <Link
          href={routes.home}
          className="rounded-sm font-heading text-xl font-bold tracking-tight"
        >
          {messages.siteName}
        </Link>

        <nav aria-label={messages.a11y.sectionsNav} className="hidden md:block">
          <ul className="flex gap-6 text-sm text-muted-foreground">
            {HEADER_LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="rounded-sm hover:text-foreground"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <Link
          href={routes.search}
          aria-label={messages.nav.search}
          className="ml-auto grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <Search className="size-5" aria-hidden="true" />
        </Link>

        <Suspense fallback={null}>
          <AdminLink />
        </Suspense>

        <form action={logoutAction}>
          <button
            type="submit"
            aria-label={messages.auth.logout}
            title={messages.auth.logout}
            className="grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <LogOut className="size-5" aria-hidden="true" />
          </button>
        </form>
      </div>
    </header>
  );
}
