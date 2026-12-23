import { Suspense } from "react";
import { MobileNav } from "@/components/mobile-nav";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

/** Chrome for every page except the login page and the reader. */
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SiteHeader />
      <main id="main">{children}</main>
      <SiteFooter />
      {/* usePathname() is request data on dynamic routes like /titles/[slug]. */}
      <Suspense fallback={null}>
        <MobileNav />
      </Suspense>
    </>
  );
}
