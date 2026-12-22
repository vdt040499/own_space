import { z } from "zod";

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
  type: z.enum(["COMIC", "VIDEO"]).optional(),
  genre: slug.optional(),
  cursor: cursor.optional(),
  limit,
});

export const searchInput = z.object({
  q: z.string().max(SEARCH_MAX_LENGTH),
  cursor: cursor.optional(),
  limit,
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

/** Episode numbers are whole numbers, up to 5 digits. */
export const episodeRefInput = z.object({
  titleSlug: slug,
  number: z.string().regex(/^\d{1,5}$/, "must be a whole number"),
});

export type AgeRatingValue = "ALL" | "AGE_13" | "AGE_16" | "AGE_18";

/** What a card or a list row needs. */
export type TitleSummary = {
  slug: string;
  name: string;
  type: "COMIC" | "VIDEO";
  coverKey: string | null;
  ageRating: AgeRatingValue | null;
  genres: string[];
  /** Latest published chapter (comic) or episode (video) number. */
  latestNumber: number | null;
};

export type TitleDetail = TitleSummary & {
  description: string;
  rightsNote: string | null;
  chapters: { number: number; name: string | null }[];
  episodes: {
    number: number;
    name: string | null;
    durationSec: number | null;
  }[];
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

export type EpisodeToWatch = {
  titleSlug: string;
  titleName: string;
  number: number;
  name: string | null;
  /** The provider's video id; the signed player URL is built per request. */
  videoId: string;
  prevNumber: number | null;
  nextNumber: number | null;
};

/** A page of results; `nextCursor` is null on the last page. */
export type Paged<T> = { items: T[]; nextCursor: string | null };

/** Keys the dev image route will draw: only the seed's own `seed/<slug>/<n>/<pos>.webp`. */
export const devImageKey = z
  .string()
  .regex(/^seed\/[a-z0-9-]+\/\d+(\.\d+)?\/\d+\.webp$/);
