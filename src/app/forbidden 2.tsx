import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/vi";

/** Shown when `forbidden()` is called, for example by `requireAdmin()`. */
export default function Forbidden() {
  return (
    <main id="main">
      <div className="mx-auto flex max-w-md flex-col items-center gap-6 px-4 py-24 text-center">
        <h1 className="font-heading text-3xl font-bold">
          {messages.forbidden.title}
        </h1>
        <Link href={routes.home} className={buttonVariants({ size: "lg" })}>
          {messages.forbidden.back}
        </Link>
      </div>
    </main>
  );
}
