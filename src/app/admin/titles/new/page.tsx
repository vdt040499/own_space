import { TitleForm } from "@/components/admin/title-form";
import { messages } from "@/messages/vi";
import { listGenres } from "@/server/admin/genres";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";
import { createTitleAction } from "../actions";

export default async function NewTitlePage() {
  await requireAdmin();
  const genres = await listGenres(db);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-heading text-3xl font-bold">
        {messages.admin.newTitle}
      </h1>
      <TitleForm action={createTitleAction} genres={genres} />
    </div>
  );
}
