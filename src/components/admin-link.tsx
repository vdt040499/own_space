import { Settings } from "lucide-react";
import Link from "next/link";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/vi";
import { getSessionUser } from "@/server/auth/require";

/** Link to the admin area, shown to ADMIN only. Reads the session, so render it inside Suspense. */
export async function AdminLink() {
  const user = await getSessionUser();
  if (user?.role !== "ADMIN") return null;
  return (
    <Link
      href={routes.admin.home}
      aria-label={messages.admin.link}
      title={messages.admin.link}
      className="grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
    >
      <Settings className="size-5" aria-hidden="true" />
    </Link>
  );
}
