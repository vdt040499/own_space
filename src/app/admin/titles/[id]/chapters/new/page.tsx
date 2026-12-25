import { notFound } from "next/navigation";
import { ChapterForm } from "@/components/admin/chapter-form";
import { PageHeading } from "@/components/admin/page-heading";
import { Panel } from "@/components/admin/panel";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";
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
    <div className="flex max-w-2xl flex-col gap-6">
      <PageHeading
        title={messages.admin.chapters.newTitle}
        back={{ href: routes.admin.title(title.id), label: title.name }}
      />
      <Panel id="new" heading={messages.admin.chapters.editHeading}>
        <ChapterForm
          action={createChapterAction}
          titleId={title.id}
          number={next}
        />
      </Panel>
    </div>
  );
}
