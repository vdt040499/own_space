import Link from "next/link";
import { notFound } from "next/navigation";
import { CoverUpload } from "@/components/admin/cover-upload";
import { OwnerOnlyBadge, ReleaseTitle } from "@/components/admin/owner-only";
import { StatusBadge } from "@/components/admin/status-badge";
import { TitleActions } from "@/components/admin/title-actions";
import { TitleForm } from "@/components/admin/title-form";
import { VideoSection } from "@/components/admin/video-section";
import { buttonVariants } from "@/components/ui/button";
import { titleImageUrl } from "@/lib/image-url";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/vi";
import { listCategories } from "@/server/admin/categories";
import { listGenres } from "@/server/admin/genres";
import { getAdminTitle } from "@/server/admin/titles";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";
import {
  deleteTitleAction,
  processCoverAction,
  releaseTitleAction,
  requestCoverUploadAction,
  setTitlePublishedAction,
  updateTitleAction,
} from "../actions";

export default async function AdminTitlePage({
  params,
}: PageProps<"/admin/titles/[id]">) {
  const { id } = await params;
  await requireAdmin();
  const [title, genres, categories] = await Promise.all([
    getAdminTitle(id, db),
    listGenres(db),
    listCategories(db),
  ]);
  if (!title) notFound();

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-heading text-3xl font-bold">{title.name}</h1>
        {/* An unpublished video shows how far its file is. */}
        <StatusBadge
          status={
            title.video && title.status !== "PUBLISHED"
              ? title.video.status
              : title.status
          }
        />
        {title.ownerOnly ? <OwnerOnlyBadge /> : null}
      </div>

      {title.ownerOnly ? (
        <ReleaseTitle id={title.id} releaseAction={releaseTitleAction} />
      ) : null}

      <TitleActions
        id={title.id}
        published={title.status === "PUBLISHED"}
        ownerOnly={title.ownerOnly}
        publishAction={setTitlePublishedAction}
        deleteAction={deleteTitleAction}
      />

      <CoverUpload
        titleId={title.id}
        coverUrl={title.coverKey ? titleImageUrl(title, title.coverKey) : null}
        wide={title.type === "VIDEO"}
        requestUpload={requestCoverUploadAction}
        processCover={processCoverAction}
      />

      {title.type === "COMIC" ? (
        <section
          aria-labelledby="chapters-heading"
          className="flex flex-col gap-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2
              id="chapters-heading"
              className="font-heading text-xl font-bold"
            >
              {messages.admin.chapters.heading}
            </h2>
            <Link
              href={routes.admin.newChapter(title.id)}
              className={buttonVariants({ size: "lg" })}
            >
              {messages.admin.chapters.add}
            </Link>
          </div>
          {title.chapters.length === 0 ? (
            <p className="text-muted-foreground">
              {messages.admin.chapters.empty}
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
              {title.chapters.map((chapter) => (
                <li key={chapter.id}>
                  <Link
                    href={routes.admin.chapter(chapter.id)}
                    className="flex items-center gap-4 px-4 py-3 hover:bg-muted"
                  >
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {messages.title.chapter} {Number(chapter.number)}
                      {chapter.name ? `: ${chapter.name}` : null}
                    </span>
                    <StatusBadge status={chapter.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {title.video ? (
        <VideoSection
          titleId={title.id}
          titleName={title.name}
          published={title.status === "PUBLISHED"}
          video={title.video}
        />
      ) : null}

      <section aria-labelledby="edit-heading" className="flex flex-col gap-4">
        <h2 id="edit-heading" className="font-heading text-xl font-bold">
          {messages.admin.editTitle}
        </h2>
        <TitleForm
          action={updateTitleAction}
          genres={genres}
          categories={categories}
          values={{
            id: title.id,
            type: title.type,
            name: title.name,
            slug: title.slug,
            description: title.description,
            genreSlugs: title.genres.map((g) => g.genre.slug),
            categorySlug: title.category?.slug ?? "",
            ageRating: title.ageRating ?? "",
            rightsNote: title.rightsNote ?? "",
          }}
        />
      </section>
    </div>
  );
}
