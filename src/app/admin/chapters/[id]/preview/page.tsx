import { notFound } from "next/navigation";
import { Reader } from "@/components/reader/reader";
import { progressAccount } from "@/lib/reading-progress";
import { routes } from "@/lib/routes";
import { getAdminChapter } from "@/server/admin/chapters";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";

/** The reader, showing a chapter in any status, before it is published. */
export default async function AdminChapterPreviewPage({
  params,
}: PageProps<"/admin/chapters/[id]/preview">) {
  const { id } = await params;
  const user = await requireAdmin();
  const chapter = await getAdminChapter(id, db);
  if (!chapter || chapter.pages.length === 0) notFound();

  return (
    <Reader
      account={progressAccount(user)}
      mode="preview"
      ownerOnly={chapter.title.ownerOnly}
      backHref={routes.admin.chapter(chapter.id)}
      chapterNumbers={[]}
      chapter={{
        titleSlug: chapter.title.slug,
        titleName: chapter.title.name,
        number: Number(chapter.number),
        name: chapter.name,
        pages: chapter.pages.map(({ position, imageKey, width, height }) => ({
          position,
          imageKey,
          width,
          height,
        })),
        prevNumber: null,
        nextNumber: null,
      }}
    />
  );
}
