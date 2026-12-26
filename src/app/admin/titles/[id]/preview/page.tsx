import { notFound } from "next/navigation";
import { OwnerOnlyBadge } from "@/components/admin/owner-only";
import { PageHeading } from "@/components/admin/page-heading";
import { DownloadLink } from "@/components/download-link";
import { PhotoGallery } from "@/components/photo-gallery";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";
import { getAlbumPreview } from "@/server/admin/photos";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";

/** The photos of an album in any status, as readers would see them. */
export default async function AdminAlbumPreviewPage({
  params,
}: PageProps<"/admin/titles/[id]/preview">) {
  const { id } = await params;
  await requireAdmin();
  const album = await getAlbumPreview(id, db);
  if (!album || album.photos.length === 0) notFound();

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={album.name}
        back={{
          href: routes.admin.title(id),
          label: messages.admin.photos.backToAlbum,
        }}
        badge={album.ownerOnly ? <OwnerOnlyBadge /> : null}
        action={
          <DownloadLink href={routes.downloads.album(album.slug)}>
            {messages.album.download}
          </DownloadLink>
        }
      />
      <PhotoGallery
        albumName={album.name}
        photos={album.photos}
        ownerOnly={album.ownerOnly}
        downloadSlug={album.slug}
      />
    </div>
  );
}
