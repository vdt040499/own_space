import "server-only";
import type { Prisma } from "@/generated/prisma/client";

/**
 * The single rule for what the public site may show. Every catalog query uses
 * these, and none writes its own `status` filter:
 * - a title is visible only when PUBLISHED;
 * - a chapter or episode is visible only when PUBLISHED and its title is too.
 */
export const visibleTitle = {
  status: "PUBLISHED",
} satisfies Prisma.TitleWhereInput;

export const visibleChapter = {
  status: "PUBLISHED",
  title: visibleTitle,
} satisfies Prisma.ChapterWhereInput;

export const visibleEpisode = {
  status: "PUBLISHED",
  title: visibleTitle,
} satisfies Prisma.EpisodeWhereInput;

/** For chapters or episodes already reached through a visible title (nested selects). */
export const publishedChild = { status: "PUBLISHED" } as const;
