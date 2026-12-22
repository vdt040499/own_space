import { Suspense } from "react";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { messages } from "@/messages/vi";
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
      className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 px-4"
    >
      <div>
        <p className="font-heading text-3xl font-bold">{messages.siteName}</p>
        <h1 className="mt-2 text-muted-foreground">{messages.auth.title}</h1>
      </div>
      <Suspense>
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
