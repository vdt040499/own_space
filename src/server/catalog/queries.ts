import "server-only";
import type { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { ALBUM_ART_PHOTOS, cardArt } from "@/lib/album-art";
import {
  type AlbumPhoto,
  chapterRefInput,
  type ChapterWithPages,
  listTitlesInput,
  type Paged,
  recentTitlesInput,
  searchInput,
  slug,
  type TitleDetail,
  type TitleSummary,
} from "@/lib/catalog-schemas";
import { freshness } from "@/lib/freshness";
import {
  escapeLike,
  hasSearchableText,
  normalizeSearchQuery,
} from "@/lib/search-query";
import { rankSimilar } from "@/lib/similar";
import type { TitleTypeValue } from "@/lib/title-type";
import { db } from "@/server/db/client";
import {
  publishedChild,
  readyPhotos,
  visibleChapter,
  visibleTitle,
} from "./visibility";

const NO_RESULTS = { items: [], nextCursor: null } as const;

const summaryInclude = {
  genres: {
    select: { genre: { select: { name: true, slug: true } } },
    orderBy: { genre: { name: "asc" } },
  },
  chapters: {
    where: publishedChild,
    select: { number: true, publishedAt: true },
    orderBy: { number: "desc" },
    take: 1,
  },
  video: { select: { durationSec: true } },
  photos: {
    ...readyPhotos,
    select: { thumbKey: true },
    take: ALBUM_ART_PHOTOS,
  },
  _count: { select: { photos: { where: readyPhotos.where } } },
} satisfies Prisma.TitleInclude;

type SummaryRow = Prisma.TitleGetPayload<{ include: typeof summaryInclude }>;

function toSummary(row: SummaryRow): TitleSummary {
  return {
    slug: row.slug,
    name: row.name,
    type: row.type,
    ...cardArt(row),
    ageRating: row.ageRating,
    genres: row.genres.map((g) => g.genre.name),
    latestNumber: row.chapters[0]?.number.toNumber() ?? null,
    durationSec: row.video?.durationSec ?? null,
    photoCount: row.type === "ALBUM" ? row._count.photos : null,
    fresh: freshness({
      publishedAt: row.publishedAt,
      latestChapterAt: row.chapters[0]?.publishedAt ?? null,
    }),
  };
}

/** Newest first; `id` breaks ties so the order is total and cursors are stable. */
function pageArgs(cursor: string | undefined, limit: number) {
  return {
    take: limit + 1,
    orderBy: [
      { publishedAt: "desc" },
      { id: "desc" },
    ] satisfies Prisma.TitleOrderByWithRelationInput[],
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  };
}

/** Fetches limit + 1 rows, so an extra row means there is a next page. */
function toPage(rows: SummaryRow[], limit: number): Paged<TitleSummary> {
  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  return {
    items: items.map(toSummary),
    nextCursor: rows.length > limit && last ? last.id : null,
  };
}

/**
 * Visible titles, newest first, with cursor pagination.
 *
 * @param input - Optional `type`, `genre` slug, `cursor` (the previous page's
 *   `nextCursor`) and `limit` (default 24, max 50).
 * @throws {ZodError} When the input is invalid.
 */
export async function listTitles(
  input: z.input<typeof listTitlesInput>,
): Promise<Paged<TitleSummary>> {
  const { type, genre, category, cursor, limit } = listTitlesInput.parse(input);
  const rows = await db.title.findMany({
    where: {
      ...visibleTitle,
      ...(type ? { type } : {}),
      ...(genre ? { genres: { some: { genre: { slug: genre } } } } : {}),
      ...(category ? { category: { slug: category } } : {}),
    },
    include: summaryInclude,
    ...pageArgs(cursor, limit),
  });
  return toPage(rows, limit);
}

/**
 * Visible titles whose name contains the query, ignoring letter case.
 * Characters that act as wildcards in LIKE (`%`, `_`, `\`) are matched
 * literally. A query with no letter or digit returns nothing.
 *
 * @throws {ZodError} When the input is invalid (for example over 100 characters).
 */
export async function searchTitles(
  input: z.input<typeof searchInput>,
): Promise<Paged<TitleSummary>> {
  const { q, cursor, limit } = searchInput.parse(input);
  const query = normalizeSearchQuery(q);
  if (!hasSearchableText(query)) return { ...NO_RESULTS, items: [] };

  const rows = await db.title.findMany({
    where: {
      ...visibleTitle,
      name: { contains: escapeLike(query), mode: "insensitive" },
    },
    include: summaryInclude,
    ...pageArgs(cursor, limit),
  });
  return toPage(rows, limit);
}

/**
 * The visible titles among `slugs`, in no particular order. Titles that were
 * deleted or unpublished are simply missing from the result.
 *
 * @throws {ZodError} When the input is invalid (a bad slug, or too many).
 */
export async function listTitlesBySlugs(
  slugs: string[],
): Promise<TitleSummary[]> {
  const input = recentTitlesInput.parse({ slugs });
  const rows = await db.title.findMany({
    where: { ...visibleTitle, slug: { in: input.slugs } },
    include: summaryInclude,
  });
  return rows.map(toSummary);
}

/** A title for the home banner: a card plus its description. */
export type FeaturedTitle = TitleSummary & { description: string };

/** The newest visible titles of one type, with their descriptions. */
export async function listNewest(
  type: TitleTypeValue,
  limit: number,
): Promise<FeaturedTitle[]> {
  const rows = await db.title.findMany({
    where: { ...visibleTitle, type },
    include: summaryInclude,
    ...pageArgs(undefined, limit),
  });
  return rows
    .slice(0, limit)
    .map((row) => ({ ...toSummary(row), description: row.description }));
}

/**
 * A READY photo as readers get it. The database guarantees its files and size;
 * this only tells TypeScript, and leaves out a photo that broke the rule.
 */
export function toAlbumPhoto(photo: {
  id: string;
  imageKey: string | null;
  thumbKey: string | null;
  width: number | null;
  height: number | null;
}): AlbumPhoto[] {
  const { id, imageKey, thumbKey, width, height } = photo;
  return imageKey && thumbKey && width && height
    ? [{ id, imageKey, thumbKey, width, height }]
    : [];
}

/**
 * One visible title with its visible chapters, its video or its photos.
 *
 * @returns `null` when the title does not exist or is not published.
 * @throws {ZodError} When `slugValue` is not a valid slug.
 */
export async function getTitleBySlug(
  slugValue: string,
): Promise<TitleDetail | null> {
  const titleSlug = slug.parse(slugValue);
  const row = await db.title.findFirst({
    where: { ...visibleTitle, slug: titleSlug },
    include: {
      ...summaryInclude,
      chapters: {
        where: publishedChild,
        select: { number: true, name: true, publishedAt: true },
        orderBy: { number: "asc" },
      },
      category: { select: { slug: true, name: true } },
      video: {
        select: { durationSec: true, status: true, bunnyVideoId: true },
      },
      photos: readyPhotos,
    },
  });
  if (!row) return null;

  const chapters = row.chapters.map((c) => ({
    number: c.number.toNumber(),
    name: c.name,
  }));
  return {
    slug: row.slug,
    name: row.name,
    type: row.type,
    ...cardArt(row),
    ageRating: row.ageRating,
    genres: row.genres.map((g) => g.genre.name),
    tags: row.genres.map((g) => g.genre),
    category: row.category,
    latestNumber: chapters[chapters.length - 1]?.number ?? null,
    durationSec: row.video?.durationSec ?? null,
    photoCount: row.type === "ALBUM" ? row._count.photos : null,
    fresh: freshness({
      publishedAt: row.publishedAt,
      latestChapterAt: row.chapters.at(-1)?.publishedAt ?? null,
    }),
    videoId: row.video?.status === "READY" ? row.video.bunnyVideoId : null,
    description: row.description,
    rightsNote: row.rightsNote,
    chapters,
    photos: row.photos.flatMap(toAlbumPhoto),
  };
}

/**
 * A visible chapter with its pages in order, plus the neighbouring visible
 * chapter numbers. Hidden chapters are skipped for previous and next.
 *
 * @returns `null` when the chapter or its title is not visible.
 * @throws {ZodError} When the input is invalid (odd chapter numbers such as "1e2").
 */
export async function getChapter(
  input: z.input<typeof chapterRefInput>,
): Promise<ChapterWithPages | null> {
  const { titleSlug, number } = chapterRefInput.parse(input);
  const chapter = await db.chapter.findFirst({
    where: { AND: [visibleChapter, { number, title: { slug: titleSlug } }] },
    include: {
      pages: { orderBy: { position: "asc" } },
      title: { select: { slug: true, name: true } },
    },
  });
  if (!chapter) return null;

  const sameTitle = { AND: [visibleChapter, { titleId: chapter.titleId }] };
  const [prev, next] = await Promise.all([
    db.chapter.findFirst({
      where: { AND: [...sameTitle.AND, { number: { lt: chapter.number } }] },
      orderBy: { number: "desc" },
      select: { number: true },
    }),
    db.chapter.findFirst({
      where: { AND: [...sameTitle.AND, { number: { gt: chapter.number } }] },
      orderBy: { number: "asc" },
      select: { number: true },
    }),
  ]);

  return {
    titleSlug: chapter.title.slug,
    titleName: chapter.title.name,
    number: chapter.number.toNumber(),
    name: chapter.name,
    pages: chapter.pages.map(({ position, imageKey, width, height }) => ({
      position,
      imageKey,
      width,
      height,
    })),
    prevNumber: prev?.number.toNumber() ?? null,
    nextNumber: next?.number.toNumber() ?? null,
  };
}

const SIMILAR_LIMIT = 12;

/**
 * Visible videos to suggest next to this one (see `rankSimilar`). Every
 * candidate is loaded and ranked here, which suits a site of this size.
 */
export async function similarVideos(current: {
  slug: string;
  tags: { slug: string }[];
  category: { slug: string } | null;
}): Promise<TitleSummary[]> {
  const tags = current.tags.map((t) => t.slug);
  const category = current.category?.slug ?? null;
  const rows = await db.title.findMany({
    where: {
      AND: [
        visibleTitle,
        {
          type: "VIDEO",
          slug: { not: current.slug },
          OR: [
            { genres: { some: { genre: { slug: { in: tags } } } } },
            ...(category ? [{ category: { slug: category } }] : []),
          ],
        },
      ],
    },
    include: { ...summaryInclude, category: { select: { slug: true } } },
  });
  return rankSimilar(
    { tags, category },
    rows.map((row) => ({
      id: row.id,
      tags: row.genres.map((g) => g.genre.slug),
      category: row.category?.slug ?? null,
      publishedAt: row.publishedAt,
      row,
    })),
    SIMILAR_LIMIT,
  ).map((c) => toSummary(c.row));
}

/** Categories that have at least one visible video, by name. */
export async function listCategories(): Promise<
  { slug: string; name: string }[]
> {
  return db.category.findMany({
    where: { titles: { some: visibleTitle } },
    select: { slug: true, name: true },
    orderBy: { name: "asc" },
  });
}

/**
 * Genres (the tags) that have at least one visible title, by name, optionally
 * only counting titles of one type or category.
 */
export async function listGenres(
  filter: { type?: TitleTypeValue; category?: string } = {},
): Promise<{ slug: string; name: string }[]> {
  const { type, category } = filter;
  return db.genre.findMany({
    where: {
      titles: {
        some: {
          title: {
            ...visibleTitle,
            ...(type ? { type } : {}),
            ...(category ? { category: { slug: category } } : {}),
          },
        },
      },
    },
    select: { slug: true, name: true },
    orderBy: { name: "asc" },
  });
}
