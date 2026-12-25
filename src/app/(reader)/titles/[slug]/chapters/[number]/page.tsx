import { notFound } from "next/navigation";
import { ZodError } from "zod";
import { Reader } from "@/components/reader/reader";
import { progressAccount } from "@/lib/reading-progress";
import { routes } from "@/lib/routes";
import { requireUser } from "@/server/auth/require";
import { getChapter, getTitleBySlug } from "@/server/catalog/queries";

/** The chapter and its title's chapter numbers, or null when not readable. */
async function loadChapter(slug: string, number: string) {
  try {
    const [chapter, title] = await Promise.all([
      getChapter({ titleSlug: slug, number }),
      getTitleBySlug(slug),
    ]);
    if (!chapter || !title) return null;
    return { chapter, chapterNumbers: title.chapters.map((c) => c.number) };
  } catch (error) {
    // A malformed slug or chapter number in the URL is "not found", not a crash.
    if (error instanceof ZodError) return null;
    throw error;
  }
}

export default async function ChapterPage({
  params,
}: PageProps<"/titles/[slug]/chapters/[number]">) {
  const { slug, number } = await params;
  const user = await requireUser(
    `${routes.title(slug)}/chapters/${encodeURIComponent(number)}`,
  );

  const loaded = await loadChapter(slug, number);
  if (!loaded) notFound();
  return <Reader account={progressAccount(user)} {...loaded} />;
}
