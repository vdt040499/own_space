import Link from "next/link";
import { notFound } from "next/navigation";
import { ContentActions } from "@/components/admin/content-actions";
import { NumberedForm } from "@/components/admin/numbered-form";
import { ChapterStatus } from "@/components/admin/chapter-status";
import { ChapterUploader } from "@/components/admin/chapter-uploader";
import { StatusBadge } from "@/components/admin/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { parseProcessingError } from "@/lib/processing-error";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/vi";
import { getAdminChapter } from "@/server/admin/chapters";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";
import {
  deleteChapterAction,
  requestPageUploadsAction,
  retryProcessingAction,
  setChapterPublishedAction,
  startProcessingAction,
  updateChapterAction,
} from "../actions";

const chapterLabels = {
  number: messages.admin.chapters.number,
  name: messages.admin.chapters.name,
  taken: messages.admin.chapters.numberTaken,
  create: messages.admin.chapters.create,
};

export default async function AdminChapterPage({
  params,
}: PageProps<"/admin/chapters/[id]">) {
  const { id } = await params;
  await requireAdmin();
  const chapter = await getAdminChapter(id, db);
  if (!chapter) notFound();

  const { status, pages } = chapter;
  const number = Number(chapter.number);

  return (
    <div className="flex max-w-xl flex-col gap-10">
      <div className="flex flex-col gap-2">
        <Link
          href={routes.admin.title(chapter.title.id)}
          className="self-start rounded-sm text-sm text-muted-foreground hover:text-foreground"
        >
          {chapter.title.name}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-heading text-3xl font-bold">
            {messages.title.chapter} {number}
          </h1>
          <StatusBadge status={status} />
        </div>
        {pages.length > 0 ? (
          <p className="text-sm text-muted-foreground">
            {pages.length} {messages.admin.chapters.pageCount}
          </p>
        ) : null}
      </div>

      <ChapterStatus
        id={chapter.id}
        processing={status === "PROCESSING"}
        error={status === "FAILED" ? parseProcessingError(chapter.error) : null}
        canRetry={chapter.sourceKeys.length > 0}
        retryAction={retryProcessingAction}
      />

      {pages.length > 0 && status !== "PROCESSING" ? (
        <Link
          href={routes.admin.preview(chapter.id)}
          className={`${buttonVariants({ variant: "outline", size: "lg" })} self-start`}
        >
          {messages.admin.chapters.preview}
        </Link>
      ) : null}

      <ContentActions
        id={chapter.id}
        status={status}
        publishAction={setChapterPublishedAction}
        deleteAction={deleteChapterAction}
      />

      {status === "PUBLISHED" ? (
        <p className="text-sm text-muted-foreground">
          {messages.admin.chapters.unpublishFirst}
        </p>
      ) : status !== "PROCESSING" ? (
        <ChapterUploader
          chapterId={chapter.id}
          replacing={pages.length > 0}
          requestUploads={requestPageUploadsAction}
          startProcessing={startProcessingAction}
        />
      ) : null}

      <section aria-labelledby="edit-heading" className="flex flex-col gap-4">
        <h2 id="edit-heading" className="font-heading text-xl font-bold">
          {messages.admin.chapters.editHeading}
        </h2>
        <NumberedForm
          labels={chapterLabels}
          step="0.01"
          action={updateChapterAction}
          id={chapter.id}
          number={number}
          name={chapter.name ?? ""}
        />
      </section>
    </div>
  );
}
