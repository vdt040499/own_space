import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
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

/** Episodes of a video. Not links yet: playback arrives in Phase 5. */
export function EpisodeList({ episodes }: { episodes: { number: number }[] }) {
  if (episodes.length === 0) {
    return <EmptyState message={messages.titleDetail.noEpisodes} />;
  }
  return (
    <>
      <ol
        aria-label={messages.titleDetail.episodes}
        className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6"
      >
        {episodes.map((e) => (
          <li key={e.number} className={`${ITEM_CLASS} text-muted-foreground`}>
            {messages.title.episode} {e.number}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm text-muted-foreground">
        {messages.titleDetail.videoSoon}
      </p>
    </>
  );
}
