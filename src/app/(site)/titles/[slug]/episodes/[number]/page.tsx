import Link from "next/link";
import { notFound } from "next/navigation";
import { ZodError } from "zod";
import { SaveWatchProgress } from "@/components/save-watch-progress";
import { buttonVariants } from "@/components/ui/button";
import { VideoPlayer } from "@/components/video-player";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/vi";
import { requireUser } from "@/server/auth/require";
import { getEpisode } from "@/server/catalog/queries";
import { getVideoService } from "@/server/video";

const NAV_CLASS = cn(
  buttonVariants({ variant: "outline", size: "lg" }),
  "h-11 px-5",
);

export default async function EpisodePage({
  params,
}: PageProps<"/titles/[slug]/episodes/[number]">) {
  const { slug, number } = await params;
  await requireUser(
    `${routes.title(slug)}/episodes/${encodeURIComponent(number)}`,
  );

  const episode = await getEpisode({ titleSlug: slug, number }).catch(
    (error: unknown) => {
      // A malformed slug or number in the URL is "not found", not a crash.
      if (error instanceof ZodError) return null;
      throw error;
    },
  );
  if (!episode) notFound();

  const label = `${messages.title.episode} ${episode.number}`;
  const heading = episode.name ? `${label}: ${episode.name}` : label;

  return (
    <article className="mx-auto flex max-w-4xl flex-col gap-4 px-4 pt-6 md:px-8">
      {/* Signed here, after the visibility check, so hidden episodes get none. */}
      <VideoPlayer
        src={getVideoService().embedUrl(episode.videoId)}
        title={`${episode.titleName} - ${label}`}
      />
      <SaveWatchProgress
        slug={episode.titleSlug}
        titleName={episode.titleName}
        number={episode.number}
      />
      <div>
        <Link
          href={routes.title(episode.titleSlug)}
          aria-label={`${messages.watch.back}: ${episode.titleName}`}
          className="rounded-sm text-sm text-muted-foreground hover:text-foreground"
        >
          {episode.titleName}
        </Link>
        <h1 className="font-heading text-2xl font-bold break-words md:text-3xl">
          {heading}
        </h1>
      </div>
      <nav aria-label={messages.watch.controls} className="flex gap-3">
        {episode.prevNumber === null ? null : (
          <Link
            href={routes.episode(episode.titleSlug, episode.prevNumber)}
            className={NAV_CLASS}
          >
            {messages.watch.prev}
          </Link>
        )}
        {episode.nextNumber === null ? null : (
          <Link
            href={routes.episode(episode.titleSlug, episode.nextNumber)}
            className={cn(NAV_CLASS, "ml-auto")}
          >
            {messages.watch.next}
          </Link>
        )}
      </nav>
    </article>
  );
}
