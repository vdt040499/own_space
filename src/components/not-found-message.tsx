import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/vi";

/** Vietnamese "not found" body shared by the root and site not-found pages. */
export function NotFoundMessage() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-6 px-4 py-24 text-center">
      <h1 className="font-heading text-3xl font-bold">
        {messages.notFound.title}
      </h1>
      <Link href={routes.home} className={buttonVariants({ size: "lg" })}>
        {messages.notFound.back}
      </Link>
    </div>
  );
}
