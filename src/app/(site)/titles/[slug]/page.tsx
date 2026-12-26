import { notFound } from "next/navigation";
import { ZodError } from "zod";
import { AlbumDetails } from "@/components/album-details";
import { ChapterList } from "@/components/chapter-list";
import { FreshBadge } from "@/components/fresh-badge";
import { ResumeButton } from "@/components/resume-button";
import { TitleBackdrop } from "@/components/title-backdrop";
import { TitleCover } from "@/components/title-cover";
import { VideoDetails } from "@/components/video-details";
import { Badge } from "@/components/ui/badge";
import { countLabel } from "@/lib/count-label";
import { progressAccount } from "@/lib/reading-progress";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";
import { requireUser } from "@/server/auth/require";
import { getTitleBySlug, similarVideos } from "@/server/catalog/queries";

export default async function TitlePage({
  params,
}: PageProps<"/titles/[slug]">) {
  const { slug } = await params;
  const user = await requireUser(routes.title(slug));
  const account = progressAccount(user);

  const title = await getTitleBySlug(slug).catch((error: unknown) => {
    // An invalid slug in the URL is just "not found", not a server error.
    if (error instanceof ZodError) return null;
    throw error;
  });
  if (!title) notFound();
  if (title.type === "VIDEO") {
    return (
      <VideoDetails
        account={account}
        canDownload={user.canDownload}
        title={title}
        similar={await similarVideos(title)}
      />
    );
  }
  if (title.type === "ALBUM")
    return (
      <AlbumDetails
        account={account}
        canDownload={user.canDownload}
        title={title}
      />
    );

  return (
    <article>
      <header className="relative isolate">
        <TitleBackdrop title={title} />
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-8 pb-10 sm:flex-row sm:items-end md:gap-10 md:px-8 md:pt-14">
          <div className="w-40 shrink-0 overflow-hidden rounded-lg shadow-2xl ring-1 shadow-black/60 ring-white/10 sm:w-48 md:w-64">
            <div className="aspect-[2/3]">
              <TitleCover title={title} ratio="2:3" priority />
            </div>
          </div>

          <div className="min-w-0 max-w-2xl">
            <h1 className="font-heading text-4xl leading-[1.05] font-bold text-balance break-words md:text-5xl">
              {title.name}
            </h1>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <FreshBadge fresh={title.fresh} />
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
                account={account}
                slug={title.slug}
                chapterNumbers={title.chapters.map((c) => c.number)}
              />
            </div>
          </div>
        </div>
      </header>

      <section className="mx-auto mt-6 max-w-6xl px-4 md:px-8">
        <div className="mb-4 flex items-baseline gap-3">
          <h2 className="font-heading text-2xl font-semibold">
            {messages.titleDetail.chapters}
          </h2>
          <span className="text-sm text-muted-foreground">
            {countLabel(title.chapters.length, messages.title.chapterCount)}
          </span>
        </div>
        <ChapterList slug={title.slug} chapters={title.chapters} />
      </section>
    </article>
  );
}
