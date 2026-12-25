import { Suspense } from "react";
import { SiteLogo } from "@/components/site-logo";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { messages } from "@/messages/en";
import { LoginBackdrop } from "./login-backdrop";
import { LoginForm } from "./login-form";

async function LoginContent({
  searchParams,
}: {
  searchParams: PageProps<"/login">["searchParams"];
}) {
  const { next } = await searchParams;
  const target = safeRedirectPath(Array.isArray(next) ? next[0] : next);
  return <LoginForm next={target} />;
}

/** The only page that does not require a session. */
export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main
      id="main"
      className="relative isolate grid min-h-dvh place-items-center overflow-hidden px-4 py-10"
    >
      <LoginBackdrop />
      <div className="flex w-full max-w-sm flex-col gap-8 rounded-xl border border-border bg-card/95 p-6 shadow-2xl shadow-black/60 sm:p-8">
        <div>
          <p className="flex items-center gap-3 font-heading text-3xl font-bold">
            <SiteLogo className="size-10" />
            {messages.siteName}
          </p>
          <h1 className="mt-2 text-muted-foreground">{messages.auth.title}</h1>
        </div>
        <Suspense>
          <LoginContent searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
