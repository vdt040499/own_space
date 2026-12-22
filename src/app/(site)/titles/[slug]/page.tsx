import { notFound } from "next/navigation";
import { ZodError } from "zod";
import { ChapterList, EpisodeList } from "@/components/chapter-list";
import { ResumeButton } from "@/components/resume-button";
import { TitleCover } from "@/components/title-cover";
import { Badge } from "@/components/ui/badge";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/vi";
import { requireUser } from "@/server/auth/require";
import { getTitleBySlug } from "@/server/catalog/queries";

export default async function TitlePage({
  params,
}: PageProps<"/titles/[slug]">) {
  const { slug } = await params;
  await requireUser(routes.title(slug));

  const title = await getTitleBySlug(slug).catch((error: unknown) => {
    // An invalid slug in the URL is just "not found", not a server error.
    if (error instanceof ZodError) return null;
    throw error;
  });
  if (!title) notFound();

  const isVideo = title.type === "VIDEO";

  return (
    <article className="mx-auto max-w-6xl px-4 pt-8 md:px-8">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end md:gap-10">
        <div className="w-36 shrink-0 overflow-hidden rounded-md ring-1 ring-border sm:w-48 md:w-60">
          <div className={isVideo ? "aspect-video" : "aspect-[2/3]"}>
            <TitleCover title={title} ratio={isVideo ? "16:9" : "2:3"} />
          </div>
        </div>

        <div className="min-w-0 max-w-2xl">
          <h1 className="font-heading text-4xl leading-[1.05] font-bold text-balance break-words md:text-5xl">
            {title.name}
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {title.ageRating ? (
              <Badge variant="outline">
                {messages.titleDetail.ageRating[title.ageRating]}
              </Badge>
            ) : null}
            {title.genres.map((genre) => (
              <Badge key={genre} variant="secondary">
                {genre}
              </Badge>
            ))}
          </div>
          <p className="mt-4 max-w-prose text-base leading-relaxed text-foreground/85">
            {title.description}
          </p>
          {title.rightsNote ? (
            <p className="mt-3 text-sm text-muted-foreground">
              {messages.titleDetail.rights}: {title.rightsNote}
            </p>
          ) : null}
          <div className="mt-6">
            <ResumeButton
              slug={title.slug}
              type={title.type}
              numbers={(isVideo ? title.episodes : title.chapters).map(
                (c) => c.number,
              )}
            />
          </div>
        </div>
      </div>

      <section className="mt-12">
        <h2 className="mb-4 font-heading text-2xl font-semibold">
          {isVideo
            ? messages.titleDetail.episodes
            : messages.titleDetail.chapters}
        </h2>
        {isVideo ? (
          <EpisodeList slug={title.slug} episodes={title.episodes} />
        ) : (
          <ChapterList slug={title.slug} chapters={title.chapters} />
        )}
      </section>
    </article>
  );
}
