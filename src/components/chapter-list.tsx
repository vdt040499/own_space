import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { formatDuration } from "@/lib/format-duration";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/vi";

const ITEM_CLASS =
  "flex h-11 items-center rounded-md border border-border bg-card px-3 text-sm";

/** Chapter links for a comic. */
export function ChapterList({
  slug,
  chapters,
}: {
  slug: string;
  chapters: { number: number }[];
}) {
  if (chapters.length === 0) {
    return <EmptyState message={messages.titleDetail.noChapters} />;
  }
  return (
    <ol
      aria-label={messages.titleDetail.chapters}
      className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6"
    >
      {chapters.map((c) => (
        <li key={c.number}>
          <Link
            href={routes.chapter(slug, c.number)}
            className={`${ITEM_CLASS} hover:border-primary/60 hover:text-primary`}
          >
            {messages.title.chapter} {c.number}
          </Link>
        </li>
      ))}
    </ol>
  );
}

/** Episode links for a video. */
export function EpisodeList({
  slug,
  episodes,
}: {
  slug: string;
  episodes: { number: number; durationSec: number | null }[];
}) {
  if (episodes.length === 0) {
    return <EmptyState message={messages.titleDetail.noEpisodes} />;
  }
  return (
    <ol
      aria-label={messages.titleDetail.episodes}
      className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6"
    >
      {episodes.map((e) => (
        <li key={e.number}>
          <Link
            href={routes.episode(slug, e.number)}
            className={`${ITEM_CLASS} justify-between gap-2 hover:border-primary/60 hover:text-primary`}
          >
            <span>
              {messages.title.episode} {e.number}
            </span>
            {e.durationSec ? (
              <span className="text-xs text-muted-foreground tabular-nums">
                {formatDuration(e.durationSec)}
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ol>
  );
}
