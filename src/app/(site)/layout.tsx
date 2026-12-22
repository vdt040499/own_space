import { MobileNav } from "@/components/mobile-nav";
import { SiteHeader } from "@/components/site-header";

/** Chrome for every page except the login page and the reader. */
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SiteHeader />
      {/* Bottom padding keeps content clear of the mobile tab bar. */}
      <main id="main" className="pb-24 md:pb-16">
        {children}
      </main>
      <MobileNav />
    </>
  );
}
