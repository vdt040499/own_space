import { notFound } from "next/navigation";
import { NumberedForm } from "@/components/admin/numbered-form";
import { messages } from "@/messages/vi";
import { getAdminTitle } from "@/server/admin/titles";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";
import { createEpisodeAction } from "../../../../episodes/actions";

const episodeLabels = {
  number: messages.admin.episodes.number,
  name: messages.admin.episodes.name,
  taken: messages.admin.episodes.numberTaken,
  create: messages.admin.episodes.create,
};

export default async function NewEpisodePage({
  params,
}: PageProps<"/admin/titles/[id]/episodes/new">) {
  const { id } = await params;
  await requireAdmin();
  const title = await getAdminTitle(id, db);
  if (!title || title.type !== "VIDEO") notFound();

  // Episodes come ordered by number, so the last one is the highest.
  const next = (title.episodes.at(-1)?.number ?? 0) + 1;

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-muted-foreground">{title.name}</p>
      <h1 className="font-heading text-3xl font-bold">
        {messages.admin.episodes.newTitle}
      </h1>
      <NumberedForm
        labels={episodeLabels}
        step="1"
        action={createEpisodeAction}
        titleId={title.id}
        number={next}
      />
    </div>
  );
}
