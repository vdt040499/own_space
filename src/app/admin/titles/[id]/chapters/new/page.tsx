import { notFound } from "next/navigation";
import { ChapterForm } from "@/components/admin/chapter-form";
import { messages } from "@/messages/vi";
import { getAdminTitle } from "@/server/admin/titles";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";
import { createChapterAction } from "../../../../chapters/actions";

export default async function NewChapterPage({
  params,
}: PageProps<"/admin/titles/[id]/chapters/new">) {
  const { id } = await params;
  await requireAdmin();
  const title = await getAdminTitle(id, db);
  if (!title || title.type !== "COMIC") notFound();

  // Chapters come ordered by number, so the last one is the highest.
  const last = title.chapters.at(-1);
  const next = last ? Math.floor(Number(last.number)) + 1 : 1;

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-muted-foreground">{title.name}</p>
      <h1 className="font-heading text-3xl font-bold">
        {messages.admin.chapters.newTitle}
      </h1>
      <ChapterForm
        action={createChapterAction}
        titleId={title.id}
        number={next}
      />
    </div>
  );
}
