import { Eye } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChapterActions } from "@/components/admin/chapter-actions";
import { ChapterForm } from "@/components/admin/chapter-form";
import { ChapterStatus } from "@/components/admin/chapter-status";
import { ChapterUploader } from "@/components/admin/chapter-uploader";
import { PageHeading } from "@/components/admin/page-heading";
import { Panel } from "@/components/admin/panel";
import { StatusBadge } from "@/components/admin/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { countLabel } from "@/lib/count-label";
import { parseProcessingError } from "@/lib/processing-error";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";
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
    <div className="flex flex-col gap-6">
      <PageHeading
        title={`${messages.title.chapter} ${number}`}
        back={{
          href: routes.admin.title(chapter.title.id),
          label: chapter.title.name,
        }}
        badge={<StatusBadge status={status} />}
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <aside className="lg:order-last">
          <Panel id="publish" heading={messages.admin.publishHeading}>
            {pages.length > 0 ? (
              <p className="text-sm text-muted-foreground">
                {countLabel(pages.length, messages.admin.chapters.pageCount)}
              </p>
            ) : null}
            {pages.length > 0 && status !== "PROCESSING" ? (
              <Link
                href={routes.admin.preview(chapter.id)}
                className={`${buttonVariants({ variant: "outline", size: "lg" })} self-start`}
              >
                <Eye aria-hidden="true" />
                {messages.admin.chapters.preview}
              </Link>
            ) : null}
            <ChapterActions
              id={chapter.id}
              status={status}
              publishAction={setChapterPublishedAction}
              deleteAction={deleteChapterAction}
            />
          </Panel>
        </aside>

        <div className="flex min-w-0 flex-col gap-6">
          <ChapterStatus
            id={chapter.id}
            processing={status === "PROCESSING"}
            error={
              status === "FAILED" ? parseProcessingError(chapter.error) : null
            }
            canRetry={chapter.sourceKeys.length > 0}
            retryAction={retryProcessingAction}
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

          <Panel id="edit" heading={messages.admin.chapters.editHeading}>
            <ChapterForm
              action={updateChapterAction}
              id={chapter.id}
              number={number}
              name={chapter.name ?? ""}
            />
          </Panel>
        </div>
      </div>
    </div>
  );
}
