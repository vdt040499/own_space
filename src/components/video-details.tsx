import Link from "next/link";
import { FrameCard } from "@/components/frame-card";
import { FreshBadge } from "@/components/fresh-badge";
import { PageIn } from "@/components/page-motion";
import { SaveViewed } from "@/components/save-viewed";
import { TitleBackdrop } from "@/components/title-backdrop";
import { Badge } from "@/components/ui/badge";
import { VideoDownload } from "@/components/video-download";
import { VideoPlayer } from "@/components/video-player";
import { toCardTitle } from "@/lib/card-title";
import type { TitleDetail, TitleSummary } from "@/lib/catalog-schemas";
import { formatDuration } from "@/lib/format-duration";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";
import { getVideoService } from "@/server/video";

const LINK_CLASS = "rounded-md hover:opacity-80";

/** The page of one video: the player, then what it is. */
export function VideoDetails({
  account,
  canDownload,
  title,
  similar,
}: {
  /** From `progressAccount()`. */
  account: string | null;
  /** This account may download. */
  canDownload: boolean;
  title: TitleDetail;
  similar: TitleSummary[];
}) {
  return (
    <PageIn>
      <div className="relative isolate">
        {/* The cover's light behind the player. It ends below it. */}
        <div className="absolute inset-x-0 top-0 -z-10 h-[26rem] md:h-[36rem]">
          <TitleBackdrop title={title} />
        </div>
        <article className="mx-auto grid max-w-6xl gap-10 px-4 pt-6 md:px-8 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-8">
          <div className="flex min-w-0 flex-col gap-4">
            {title.videoId ? (
              <>
                {/* Signed only after the page has checked login and visibility. */}
                <VideoPlayer
                  src={getVideoService().embedUrl(title.videoId)}
                  title={title.name}
                />
                <SaveViewed
                  account={account}
                  type="VIDEO"
                  slug={title.slug}
                  titleName={title.name}
                />
              </>
            ) : null}

            <h1 className="font-heading text-2xl font-bold break-words md:text-3xl">
              {title.name}
            </h1>

            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <FreshBadge fresh={title.fresh} />
              {title.durationSec ? (
                <span className="tabular-nums">
                  {formatDuration(title.durationSec)}
                </span>
              ) : null}
              {title.ageRating ? (
                <Badge variant="outline">
                  {messages.titleDetail.ageRating[title.ageRating]}
                </Badge>
              ) : null}
              {title.category ? (
                <Link
                  href={routes.videosWith({ category: title.category.slug })}
                  aria-label={`${messages.watch.category}: ${title.category.name}`}
                  className={LINK_CLASS}
                >
                  <Badge>{title.category.name}</Badge>
                </Link>
              ) : null}
            </div>

            {title.tags.length > 0 ? (
              <ul
                aria-label={messages.watch.tags}
                className="flex flex-wrap gap-2"
              >
                {title.tags.map((tag) => (
                  <li key={tag.slug}>
                    <Link
                      href={routes.videosWith({ tag: tag.slug })}
                      className={LINK_CLASS}
                    >
                      <Badge variant="secondary">{tag.name}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}

            {canDownload && title.videoId ? (
              <VideoDownload slug={title.slug} videoId={title.videoId} />
            ) : null}

            <p className="max-w-prose text-base leading-relaxed text-foreground/85">
              {title.description}
            </p>
            {title.rightsNote ? (
              <p className="text-sm text-muted-foreground">
                {messages.titleDetail.rights}: {title.rightsNote}
              </p>
            ) : null}
          </div>

          {similar.length > 0 ? (
            <section aria-labelledby="similar-heading">
              <h2
                id="similar-heading"
                className="mb-4 font-heading text-xl font-semibold"
              >
                {messages.watch.similar}
              </h2>
              <ul className="reveal-items grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-1">
                {similar.map((video) => (
                  <li key={video.slug} className="min-w-0">
                    <FrameCard title={toCardTitle(video)} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </article>
      </div>
    </PageIn>
  );
}
