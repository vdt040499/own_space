import type { Freshness } from "./freshness";
import { TITLE_TYPES, type TitleTypeValue } from "./title-type";
import type { CoverLight } from "./cover-light";
import { z } from "./zod";

export const PAGE_SIZE = { default: 24, max: 50 } as const;
export const SEARCH_MAX_LENGTH = 100;
const SLUG_MAX_LENGTH = 120;
const CURSOR_MAX_LENGTH = 64;

/** Lowercase kebab-case, as built from a title name. */
export const slug = z
  .string()
  .max(SLUG_MAX_LENGTH)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "must be kebab-case");

const cursor = z.string().min(1).max(CURSOR_MAX_LENGTH);
const limit = z.int().min(1).max(PAGE_SIZE.max).default(PAGE_SIZE.default);

export const listTitlesInput = z.object({
  type: z.enum(TITLE_TYPES).optional(),
  genre: slug.optional(),
  /** Videos only have one. */
  category: slug.optional(),
  cursor: cursor.optional(),
  limit,
});

export const searchInput = z.object({
  q: z.string().max(SEARCH_MAX_LENGTH),
  cursor: cursor.optional(),
  limit,
});

/** How many titles the "Recently viewed" row shows and asks for. */
export const RECENT_MAX = 12;

/** The slugs this browser viewed last (`GET /api/recent-titles?slug=…`). */
export const recentTitlesInput = z.object({
  slugs: z.array(slug).min(1).max(RECENT_MAX),
});

/**
 * A chapter number as written in a URL: up to 5 digits, optionally with up to
 * 2 decimals ("10", "10.5", "10.50"). Equivalent spellings reach the same
 * chapter because the database stores Decimal(7,2).
 */
export const chapterRefInput = z.object({
  titleSlug: slug,
  number: z
    .string()
    .regex(/^\d{1,5}(\.\d{1,2})?$/, "must look like 10 or 10.5"),
});

export type AgeRatingValue = "ALL" | "AGE_13" | "AGE_16" | "AGE_18";

/** What a card or a list row needs. */
export type TitleSummary = {
  slug: string;
  name: string;
  type: TitleTypeValue;
  coverKey: string | null;
  /** Up to two photos shown beside an album's cover; empty for other types. */
  previewKeys: string[];
  /** Colours for the light behind it; null while they are not known. */
  light: CoverLight | null;
  ageRating: AgeRatingValue | null;
  genres: string[];
  /** Latest published chapter of a comic; null for other types. */
  latestNumber: number | null;
  /** Length of a video; null for other types. */
  durationSec: number | null;
  /** Processed photos of an album; null for other types. */
  photoCount: number | null;
  /** What is new about it, for the card label. */
  fresh: Freshness;
};

/** One processed photo of an album. */
export type AlbumPhoto = {
  id: string;
  /** The large file, for the full-screen viewer. */
  imageKey: string;
  /** The small file, for the grid. */
  thumbKey: string;
  /** Size of the large file. */
  width: number;
  height: number;
};

export type TitleDetail = TitleSummary & {
  description: string;
  rightsNote: string | null;
  chapters: { number: number; name: string | null }[];
  /** The tags with their slugs, for filter links. Same order as `genres`. */
  tags: { slug: string; name: string }[];
  category: { slug: string; name: string } | null;
  /**
   * The provider's video id of a video whose file is ready. The signed player
   * URL is built from it per request; never send it to a client component.
   */
  videoId: string | null;
  /** The photos of an album, in order. */
  photos: AlbumPhoto[];
};

export type ChapterWithPages = {
  titleSlug: string;
  titleName: string;
  number: number;
  name: string | null;
  pages: {
    position: number;
    imageKey: string;
    width: number;
    height: number;
  }[];
  prevNumber: number | null;
  nextNumber: number | null;
};

/** A page of results; `nextCursor` is null on the last page. */
export type Paged<T> = { items: T[]; nextCursor: string | null };

/** Keys the dev image route will draw: only the seed's own `seed/<slug>/<n>/<pos>.webp`. */
export const devImageKey = z
  .string()
  .regex(/^seed\/[a-z0-9-]+\/\d+(\.\d+)?\/\d+\.webp$/);

/** Photo keys the dev image route will draw: `seed/<slug>/photos/<n>/<size>.webp`. */
export const devPhotoKey = z
  .string()
  .regex(/^seed\/[a-z0-9-]+\/photos\/\d+\/(large|thumb)\.webp$/);
