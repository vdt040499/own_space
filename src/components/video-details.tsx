import Link from "next/link";
import { SaveWatchProgress } from "@/components/save-watch-progress";
import { Badge } from "@/components/ui/badge";
import { VideoPlayer } from "@/components/video-player";
import type { TitleDetail } from "@/lib/catalog-schemas";
import { formatDuration } from "@/lib/format-duration";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/vi";
import { getVideoService } from "@/server/video";

const LINK_CLASS = "rounded-md hover:opacity-80";

/** The page of one video: the player, then what it is. */
export function VideoDetails({ title }: { title: TitleDetail }) {
  return (
    <article className="mx-auto flex max-w-4xl flex-col gap-4 px-4 pt-6 md:px-8">
      {title.videoId ? (
        <>
          {/* Signed only after the page has checked login and visibility. */}
          <VideoPlayer
            src={getVideoService().embedUrl(title.videoId)}
            title={title.name}
          />
          <SaveWatchProgress slug={title.slug} titleName={title.name} />
        </>
      ) : null}

      <h1 className="font-heading text-2xl font-bold break-words md:text-3xl">
        {title.name}
      </h1>

      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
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
        <ul aria-label={messages.watch.tags} className="flex flex-wrap gap-2">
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

      <p className="max-w-prose text-base leading-relaxed text-foreground/85">
        {title.description}
      </p>
      {title.rightsNote ? (
        <p className="text-sm text-muted-foreground">
          {messages.titleDetail.rights}: {title.rightsNote}
        </p>
      ) : null}
    </article>
  );
}
