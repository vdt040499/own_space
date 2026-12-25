"use client";

import { ExternalLink, Folder, Library, Plug, Tags, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isAdminLibraryPath, isActivePath, routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

const ADMIN_LINKS = [
  { href: routes.admin.home, label: messages.admin.titles, Icon: Library },
  { href: routes.admin.genres, label: messages.admin.genres, Icon: Tags },
  {
    href: routes.admin.categories,
    label: messages.admin.categories,
    Icon: Folder,
  },
  { href: routes.admin.people, label: messages.admin.people, Icon: Users },
  { href: routes.admin.devices, label: messages.admin.devices, Icon: Plug },
  { href: routes.home, label: messages.admin.backToSite, Icon: ExternalLink },
] as const;

/** One list of links: a scrolling bar on small screens, a sidebar from 1024 px. */
export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav aria-label={messages.admin.nav}>
      <ul className="flex gap-1 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:px-6 lg:flex-col lg:px-3 lg:pb-0">
        {ADMIN_LINKS.map(({ href, label, Icon }) => {
          const active =
            href === routes.admin.home
              ? isAdminLibraryPath(pathname)
              : isActivePath(href, pathname);
          return (
            <li key={href} className="shrink-0">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center gap-2.5 rounded-md px-3 text-sm font-medium whitespace-nowrap -outline-offset-2",
                  active
                    ? "bg-secondary text-foreground [&_svg]:text-primary"
                    : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
                )}
              >
                {/* Without icons, People still fits on a phone. */}
                <Icon className="hidden size-4 sm:block" aria-hidden="true" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
