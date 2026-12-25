import Link from "next/link";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/vi";

const ADMIN_LINKS = [
  { href: routes.admin.home, label: messages.admin.titles },
  { href: routes.admin.genres, label: messages.admin.genres },
  { href: routes.admin.categories, label: messages.admin.categories },
  { href: routes.admin.devices, label: messages.admin.devices },
  { href: routes.home, label: messages.admin.backToSite },
] as const;

/** Chrome for every admin page. Each page checks the ADMIN role itself. */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <header className="border-b border-border/60 bg-background">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 md:px-8">
          <Link
            href={routes.admin.home}
            className="rounded-sm font-heading text-xl font-bold tracking-tight"
          >
            {messages.admin.title}
          </Link>
          <nav aria-label={messages.admin.nav}>
            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
              {ADMIN_LINKS.map((link) => (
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
        </div>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-4 py-8 md:px-8">
        {children}
      </main>
    </>
  );
}
