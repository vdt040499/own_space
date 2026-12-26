import { ExternalLink, Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CoverUpload } from "@/components/admin/cover-upload";
import { OwnerOnlyBadge, ReleaseTitle } from "@/components/admin/owner-only";
import { PageHeading } from "@/components/admin/page-heading";
import { Panel } from "@/components/admin/panel";
import { PhotosSection } from "@/components/admin/photos-section";
import { PublishChecklist } from "@/components/admin/publish-checklist";
import { StatusBadge } from "@/components/admin/status-badge";
import { TitleActions } from "@/components/admin/title-actions";
import { TitleForm } from "@/components/admin/title-form";
import { VideoSection } from "@/components/admin/video-section";
import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { cardArt } from "@/lib/album-art";
import { countLabel } from "@/lib/count-label";
import { titleImageUrl } from "@/lib/image-url";
import { publishChecklist } from "@/lib/publish-checklist";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";
import { listCategories } from "@/server/admin/categories";
import { listGenres } from "@/server/admin/genres";
import { listOtherAlbums } from "@/server/admin/photos";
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
  const otherAlbums =
    title.type === "ALBUM" ? await listOtherAlbums(title, db) : [];
  const published = title.status === "PUBLISHED";
  const { photos, chapters } = title;
  const confirmDelete =
    chapters.length > 0
      ? countLabel(chapters.length, messages.admin.chapters.deletedWithComic)
      : photos.length > 0
        ? `${countLabel(photos.length, messages.title.photoCount)} ${messages.admin.photos.deletedWithAlbum}`
        : undefined;

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={title.name}
        back={{ href: routes.admin.home, label: messages.admin.titles }}
        badge={
          <>
            {/* An unpublished video shows how far its file is. */}
            <StatusBadge
              status={
                title.video && !published ? title.video.status : title.status
              }
            />
            {title.ownerOnly ? <OwnerOnlyBadge /> : null}
          </>
        }
        action={
          published ? (
            <Link
              href={routes.title(title.slug)}
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              <ExternalLink aria-hidden="true" />
              {messages.admin.viewTitle}
            </Link>
          ) : null
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <aside className="flex flex-col gap-6 lg:order-last">
          <Panel id="publish" heading={messages.admin.publishHeading}>
            {title.ownerOnly ? (
              <ReleaseTitle id={title.id} releaseAction={releaseTitleAction} />
            ) : null}
            {published ? null : (
              <PublishChecklist items={publishChecklist(title)} />
            )}
            <TitleActions
              id={title.id}
              published={published}
              ownerOnly={title.ownerOnly}
              publishAction={setTitlePublishedAction}
              deleteAction={deleteTitleAction}
              confirmDelete={confirmDelete}
            />
          </Panel>
          {/* An album's cover is one of its photos. */}
          {title.type === "ALBUM" ? null : (
            <CoverUpload
              titleId={title.id}
              coverUrl={
                title.coverKey ? titleImageUrl(title, title.coverKey) : null
              }
              wide={title.type === "VIDEO"}
              hasVideo={title.video?.status === "READY"}
              requestUpload={requestCoverUploadAction}
              processCover={processCoverAction}
            />
          )}
        </aside>

        <div className="flex min-w-0 flex-col gap-6">
          {title.type === "COMIC" ? (
            <Panel
              id="chapters"
              heading={messages.admin.chapters.heading}
              action={
                <Link
                  href={routes.admin.newChapter(title.id)}
                  className={buttonVariants({ size: "lg" })}
                >
                  <Plus aria-hidden="true" />
                  {messages.admin.chapters.add}
                </Link>
              }
            >
              {title.chapters.length === 0 ? (
                <EmptyState message={messages.admin.chapters.empty} />
              ) : (
                <ul className="-mx-4 -mb-4 divide-y divide-border border-t border-border md:-mx-5 md:-mb-5">
                  {title.chapters.map((chapter) => (
                    <li key={chapter.id}>
                      <Link
                        href={routes.admin.chapter(chapter.id)}
                        className="flex items-center gap-4 px-4 py-3 -outline-offset-2 hover:bg-muted md:px-5"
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
            </Panel>
          ) : null}

          {title.video ? (
            <VideoSection
              titleId={title.id}
              slug={title.slug}
              titleName={title.name}
              published={published}
              video={title.video}
            />
          ) : null}

          {title.type === "ALBUM" ? (
            <PhotosSection
              titleId={title.id}
              slug={title.slug}
              albumName={title.name}
              ownerOnly={title.ownerOnly}
              coverKey={cardArt(title).coverKey}
              photos={title.photos}
              albums={otherAlbums}
            />
          ) : null}

          <Panel id="edit" heading={messages.admin.editTitle}>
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
          </Panel>
        </div>
      </div>
    </div>
  );
}
