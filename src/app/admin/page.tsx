import { messages } from "@/messages/vi";
import { requireAdmin } from "@/server/auth/require";

export default async function AdminHomePage() {
  await requireAdmin();
  return (
    <h1 className="font-heading text-3xl font-bold">{messages.admin.titles}</h1>
  );
}
