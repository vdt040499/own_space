"use client";

import { Clapperboard, House, LayoutGrid, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/vi";

const NAV_ITEMS = [
  { href: routes.home, label: messages.nav.home, Icon: House },
  { href: routes.browse, label: messages.nav.browse, Icon: LayoutGrid },
  { href: routes.search, label: messages.nav.search, Icon: Search },
  { href: routes.videos, label: messages.nav.videos, Icon: Clapperboard },
] as const;

/** True when the nav item owns the current path. */
function isActive(href: string, pathname: string): boolean {
  return href === routes.home ? pathname === href : pathname.startsWith(href);
}

/** Bottom tab bar below 768 px. */
export function MobileNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label={messages.a11y.mainNav}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid h-16 grid-cols-4">
        {NAV_ITEMS.map(({ href, label, Icon }) => {
          const active = isActive(href, pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium -outline-offset-4",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                <Icon className="size-5" aria-hidden="true" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
