"use client";

import { Clapperboard, House, Images, LayoutGrid, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActivePath, routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

const NAV_ITEMS = [
  { href: routes.home, label: messages.nav.home, Icon: House },
  { href: routes.browse, label: messages.nav.browse, Icon: LayoutGrid },
  { href: routes.search, label: messages.nav.search, Icon: Search },
  { href: routes.videos, label: messages.nav.videos, Icon: Clapperboard },
  { href: routes.albums, label: messages.nav.albums, Icon: Images },
] as const;

/** Bottom tab bar below 768 px. */
export function MobileNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label={messages.a11y.mainNav}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 backdrop-blur pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid h-16 grid-cols-5">
        {NAV_ITEMS.map(({ href, label, Icon }) => {
          const active = isActivePath(href, pathname);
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
