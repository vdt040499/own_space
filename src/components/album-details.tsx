import Link from "next/link";
import { DownloadLink } from "@/components/download-link";
import { FreshBadge } from "@/components/fresh-badge";
import { PageIn } from "@/components/page-motion";
import { PhotoGallery } from "@/components/photo-gallery";
import { SaveViewed } from "@/components/save-viewed";
import { TitleBackdrop } from "@/components/title-backdrop";
import { Badge } from "@/components/ui/badge";
import type { TitleDetail } from "@/lib/catalog-schemas";
import { countLabel } from "@/lib/count-label";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";

/** The page of one album: what it is, then all its photos. */
export function AlbumDetails({
  account,
  canDownload,
  title,
}: {
  /** From `progressAccount()`. */
  account: string | null;
  /** This account may download. */
  canDownload: boolean;
  title: TitleDetail;
}) {
  return (
    <PageIn>
      <article>
        <header className="relative isolate">
          <TitleBackdrop title={title} />
          <div className="mx-auto max-w-6xl px-4 pt-10 pb-8 md:px-8 md:pt-16 md:pb-10">
            <h1 className="max-w-3xl font-heading text-4xl leading-[1.05] font-bold text-balance break-words md:text-5xl">
              {title.name}
            </h1>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
              <FreshBadge fresh={title.fresh} />
              <span className="text-foreground/80">
                {countLabel(title.photos.length, messages.title.photoCount)}
              </span>
              {title.ageRating ? (
                <Badge variant="outline">
                  {messages.titleDetail.ageRating[title.ageRating]}
                </Badge>
              ) : null}
              {title.tags.length > 0 ? (
                <ul
                  aria-label={messages.album.genres}
                  className="flex flex-wrap gap-2"
                >
                  {title.tags.map((tag) => (
                    <li key={tag.slug}>
                      <Link
                        href={routes.albumsWith({ genre: tag.slug })}
                        className="rounded-md hover:opacity-80"
                      >
                        <Badge variant="secondary">{tag.name}</Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            {title.description ? (
              <p className="mt-4 max-w-prose text-base leading-relaxed text-foreground/85">
                {title.description}
              </p>
            ) : null}
            {title.rightsNote ? (
              <p className="mt-3 text-sm text-muted-foreground">
                {messages.titleDetail.rights}: {title.rightsNote}
              </p>
            ) : null}
            {canDownload && title.photos.length > 0 ? (
              <div className="mt-6 flex">
                <DownloadLink href={routes.downloads.album(title.slug)}>
                  {messages.album.download}
                </DownloadLink>
              </div>
            ) : null}
          </div>
        </header>

        {/* On a phone the photos go almost to the edge of the screen. */}
        <div className="mx-auto max-w-6xl px-1 md:px-8">
          <PhotoGallery
            albumName={title.name}
            photos={title.photos}
            downloadSlug={canDownload ? title.slug : undefined}
          />
        </div>
        <SaveViewed
          account={account}
          type="ALBUM"
          slug={title.slug}
          titleName={title.name}
        />
      </article>
    </PageIn>
  );
}
