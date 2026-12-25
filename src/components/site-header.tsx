import { CircleUserRound, Search } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AdminLink } from "@/components/admin-link";
import { SiteLogo } from "@/components/site-logo";
import { SiteNav } from "@/components/site-nav";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";

/** Top bar: logo and site name, section links from 768 px, search, admin, account. */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 md:gap-6 md:px-8">
        <Link
          href={routes.home}
          className="flex items-center gap-2 rounded-sm font-heading text-xl font-bold tracking-tight"
        >
          <SiteLogo />
          {messages.siteName}
        </Link>

        {/* usePathname() is request data on dynamic routes like /titles/[slug]. */}
        <Suspense fallback={null}>
          <SiteNav />
        </Suspense>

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

        <Link
          href={routes.account}
          aria-label={messages.account.title}
          title={messages.account.title}
          className="grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <CircleUserRound className="size-5" aria-hidden="true" />
        </Link>
      </div>
    </header>
  );
}
