import "server-only";
import type { Prisma } from "@/generated/prisma/client";

/**
 * The single rule for what the public site may show. Every catalog query uses
 * these, and none writes its own `status` filter:
 * - a title is visible only when PUBLISHED (a video then has a ready file);
 * - a chapter is visible only when PUBLISHED and its title is too;
 * - a photo is visible only when READY and its album is PUBLISHED.
 */
export const visibleTitle = {
  status: "PUBLISHED",
} satisfies Prisma.TitleWhereInput;

export const visibleChapter = {
  status: "PUBLISHED",
  title: visibleTitle,
} satisfies Prisma.ChapterWhereInput;

/** For chapters already reached through a visible title (nested selects). */
export const publishedChild = { status: "PUBLISHED" } as const;

/** An album's processed photos in order; `id` breaks a tie. */
export const readyPhotos = {
  where: { status: "READY" },
  orderBy: [{ position: "asc" }, { id: "asc" }],
} satisfies Prisma.PhotoFindManyArgs;
