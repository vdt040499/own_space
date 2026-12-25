import Link from "next/link";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { SiteLogo } from "@/components/site-logo";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";

/** Chrome for every admin page. Each page checks the ADMIN role itself. */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[14rem_minmax(0,1fr)]">
      <header className="border-b border-border bg-card lg:sticky lg:top-0 lg:h-dvh lg:border-r lg:border-b-0">
        <Link
          href={routes.admin.home}
          className="mx-4 my-3 inline-flex items-baseline gap-2 rounded-sm font-heading text-xl font-bold tracking-tight whitespace-nowrap md:mx-6 lg:my-5 lg:mr-0"
        >
          <SiteLogo className="self-center" />
          {messages.siteName}
          <span className="font-sans text-xs font-medium tracking-normal text-primary">
            {messages.admin.title}
          </span>
        </Link>
        {/* usePathname() is request data on dynamic routes like titles/[id]. */}
        <Suspense fallback={null}>
          <AdminNav />
        </Suspense>
      </header>
      <main
        id="main"
        className="mx-auto w-full max-w-5xl min-w-0 px-4 py-6 md:px-6 lg:px-8 lg:py-8"
      >
        {children}
      </main>
    </div>
  );
}
