"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActivePath, routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

const HEADER_LINKS = [
  { href: routes.home, label: messages.nav.home },
  { href: routes.browse, label: messages.nav.browse },
  { href: routes.videos, label: messages.nav.videos },
  { href: routes.albums, label: messages.nav.albums },
] as const;

/** Section links in the header, from 768 px, with the current one marked. */
export function SiteNav() {
  const pathname = usePathname();
  return (
    <nav aria-label={messages.a11y.sectionsNav} className="hidden md:block">
      <ul className="flex gap-1 text-sm">
        {HEADER_LINKS.map(({ href, label }) => {
          const active = isActivePath(href, pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "block rounded-md px-3 py-2 font-medium",
                  active
                    ? "bg-secondary text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
