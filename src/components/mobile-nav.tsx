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

/** Where the pill stands for each tab. Whole class names, so Tailwind finds them. */
const PILL_POSITIONS = [
  "translate-x-0",
  "translate-x-full",
  "translate-x-[200%]",
  "translate-x-[300%]",
  "translate-x-[400%]",
] as const;

/** Bottom tab bar below 768 px. */
export function MobileNav() {
  const pathname = usePathname();
  const activeIndex = NAV_ITEMS.findIndex(({ href }) =>
    isActivePath(href, pathname),
  );

  return (
    <nav
      aria-label={messages.a11y.mainNav}
      className="mobile-nav fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {/* One pill that slides to the page that opens. */}
      <span
        aria-hidden="true"
        data-testid="nav-pill"
        className={cn(
          "absolute top-1.5 left-0 grid w-1/5 place-items-center transition-[translate,opacity] duration-[380ms] ease-[var(--ease-soft)] motion-reduce:transition-none",
          activeIndex < 0 ? "opacity-0" : PILL_POSITIONS[activeIndex],
        )}
      >
        <span className="h-8 w-14 rounded-full bg-primary/20" />
      </span>
      <ul className="relative grid h-16 grid-cols-5">
        {NAV_ITEMS.map(({ href, label, Icon }) => {
          const active = isActivePath(href, pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "press flex h-full flex-col items-center gap-1.5 pt-3 text-[11px] font-medium -outline-offset-4",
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
