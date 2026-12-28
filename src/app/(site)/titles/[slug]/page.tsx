import { notFound } from "next/navigation";
import { ZodError } from "zod";
import { AlbumDetails } from "@/components/album-details";
import { ChapterList } from "@/components/chapter-list";
import { FreshBadge } from "@/components/fresh-badge";
import { PageIn } from "@/components/page-motion";
import { ResumeButton } from "@/components/resume-button";
import { TitleBackdrop } from "@/components/title-backdrop";
import { TitleCover } from "@/components/title-cover";
import { VideoDetails } from "@/components/video-details";
import { Badge } from "@/components/ui/badge";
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
    <PageIn>
      <article>
        <header className="relative isolate">
          <TitleBackdrop title={title} />
          {/* On a phone the facts stand beside the cover and the name below it. */}
          <div className="mx-auto grid max-w-6xl grid-cols-[auto_1fr] gap-x-5 gap-y-6 px-4 pt-6 pb-8 sm:grid-rows-[1fr_auto] sm:gap-x-8 md:gap-x-12 md:px-8 md:pt-12 md:pb-12">
            <div className="cover-land relative w-44 shrink-0 self-end overflow-hidden rounded-xl shadow-2xl ring-1 shadow-black/70 ring-white/15 sm:row-span-2 sm:w-52 md:w-72">
              <div className="aspect-[2/3]">
                <TitleCover title={title} ratio="2:3" priority />
              </div>
            </div>

            <div className="flex min-w-0 flex-col items-start gap-3 self-end">
              <FreshBadge fresh={title.fresh} />
              <p className="font-heading leading-none">
                <span className="text-6xl font-bold lining-nums sm:text-4xl">
                  {title.chapters.length}
                </span>{" "}
                <span className="block pt-1.5 font-sans text-sm sm:inline sm:pt-0">
                  {messages.titleDetail.chapters.toLowerCase()}
                </span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {title.ageRating ? (
                  <Badge variant="outline">
                    {messages.titleDetail.ageRating[title.ageRating]}
                  </Badge>
                ) : null}
                {title.genres.map((genre) => (
                  <Badge
                    key={genre}
                    className="bg-foreground/15 text-foreground"
                  >
                    {genre}
                  </Badge>
                ))}
              </div>
            </div>

            <div className="col-span-2 min-w-0 max-w-2xl sm:col-span-1">
              <h1 className="font-heading text-4xl leading-[1.05] font-bold text-balance break-words md:text-6xl">
                {title.name}
              </h1>
              <p className="mt-4 max-w-prose text-base leading-relaxed text-foreground/85">
                {title.description}
              </p>
              {title.rightsNote ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  {messages.titleDetail.rights}: {title.rightsNote}
                </p>
              ) : null}
              <div className="mt-6 [&>a]:h-12 [&>a]:w-full [&>a]:rounded-full sm:[&>a]:w-auto sm:[&>a]:px-8">
                <ResumeButton
                  account={account}
                  slug={title.slug}
                  chapterNumbers={title.chapters.map((c) => c.number)}
                />
              </div>
            </div>
          </div>
        </header>

        <section className="mx-auto mt-4 max-w-6xl px-4 md:px-8">
          <h2 className="mb-4 font-heading text-2xl font-semibold md:text-3xl">
            {messages.titleDetail.chapters}
          </h2>
          <ChapterList
            account={account}
            slug={title.slug}
            chapters={title.chapters}
          />
        </section>
      </article>
    </PageIn>
  );
}
