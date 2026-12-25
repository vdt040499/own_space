/**
 * Original sample content, all in English. Nothing here is taken from real
 * titles, characters or cover art (project content rules).
 */

import { slugify } from "../src/lib/slug";
import type { TitleTypeValue } from "../src/lib/title-type";

// App code imports slugify from src/lib/slug; keep the seed's old import path working.
export { slugify };

export const SEED_RIGHTS_NOTE = "Original work by Own Space (sample data)";

/** Newest seed title gets this date; each next one is a day older. */
export const SEED_NEWEST_PUBLISHED_AT = new Date("2026-12-01T00:00:00.000Z");
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Fixed page width, and the range the page heights are drawn from. */
export const SEED_PAGE_WIDTH = 800;
const PAGE_HEIGHT_MIN = 1100;
const PAGE_HEIGHT_SPREAD = 301;
const PAGES_MIN = 8;
const PAGES_SPREAD = 13;

export const SEED_GENRES = [
  "Adventure",
  "Fantasy",
  "Mystery",
  "Slice of Life",
  "Action",
  "Romance",
  "Sci-Fi",
  "Behind the Scenes",
  "Tutorial",
].map((name) => ({ name, slug: slugify(name) }));

export const SEED_CATEGORIES = ["Behind the Scenes", "Tutorial", "Vlog"].map(
  (name) => ({ name, slug: slugify(name) }),
);

export type SeedChapter = {
  number: number;
  status: "PUBLISHED" | "DRAFT" | "PROCESSING";
  /** Fixed page count; otherwise `seedPageCount` decides. */
  pageCount?: number;
};

/** The chapter the reader's scroll and layout tests use. */
export const SEED_LONG_CHAPTER_PAGES = 60;

export type SeedTitle = {
  type: TitleTypeValue;
  name: string;
  slug: string;
  description: string;
  status: "PUBLISHED" | "DRAFT";
  /** Genre names from SEED_GENRES. */
  genres: string[];
  chapters: SeedChapter[];
  /** Category name from SEED_CATEGORIES; videos only. */
  category?: string;
  /** Sizes of an album's photos, in order; albums only. */
  photos?: SeedPhoto[];
  publishedAt: Date;
};

export type SeedPhoto = { width: number; height: number };

/** The sizes cameras and phones make, at the size the site stores them. */
const PHOTO_SIZES = {
  /** Landscape 3:2 and portrait 2:3, from a camera. */
  L: { width: 2048, height: 1365 },
  P: { width: 1365, height: 2048 },
  /** Landscape 4:3 and portrait 3:4, from a phone. */
  H: { width: 2048, height: 1536 },
  V: { width: 1536, height: 2048 },
  /** Wide 16:9, square, and a 3:1 panorama. */
  W: { width: 2048, height: 1152 },
  S: { width: 2048, height: 2048 },
  Z: { width: 2048, height: 683 },
} as const satisfies Record<string, SeedPhoto>;

/** An album from one letter per photo (see PHOTO_SIZES). */
const photos = (letters: string): SeedPhoto[] =>
  [...letters].map((letter) => {
    const size = PHOTO_SIZES[letter as keyof typeof PHOTO_SIZES];
    if (!size) throw new Error(`Unknown seed photo size "${letter}"`);
    return size;
  });

/** Chapters 1..count, all published. `pageCounts` fixes pages for chosen chapters. */
function published(
  count: number,
  pageCounts: Record<number, number> = {},
): SeedChapter[] {
  return Array.from({ length: count }, (_, i) => ({
    number: i + 1,
    status: "PUBLISHED" as const,
    pageCount: pageCounts[i + 1],
  }));
}

type Draft = Omit<SeedTitle, "slug" | "publishedAt" | "status"> & {
  status?: SeedTitle["status"];
};

const drafts: Draft[] = [
  {
    type: "COMIC",
    name: "The Last Lighthouse Keeper",
    description:
      "A keeper tends the final light on a coast where the ships have stopped coming.",
    genres: ["Mystery", "Slice of Life"],
    chapters: published(12, { 12: SEED_LONG_CHAPTER_PAGES }),
  },
  {
    type: "COMIC",
    name: "Lantern Street",
    description:
      "Every night the shopkeepers of one old street hang lanterns that remember the day.",
    genres: ["Fantasy"],
    // Chapter 2.5 exists to test decimal numbering.
    chapters: [...published(7), { number: 2.5, status: "PUBLISHED" }],
  },
  {
    type: "COMIC",
    name: "Midnight Bakery Cat",
    description: "A bakery cat keeps the night shift and a list of regulars.",
    genres: ["Slice of Life"],
    chapters: published(9),
  },
  {
    type: "COMIC",
    name: "Wind Knight",
    description:
      "A courier with a borrowed sword rides the north wind between two quarrelling kingdoms.",
    genres: ["Action", "Adventure"],
    // One draft and one processing chapter test that unfinished chapters stay hidden.
    chapters: [
      ...published(6),
      { number: 7, status: "DRAFT" },
      { number: 8, status: "PROCESSING" },
    ],
  },
  {
    type: "COMIC",
    name: "Summer in Highland Town",
    description:
      "Two cousins spend one summer fixing a clock tower nobody asked about.",
    genres: ["Romance", "Slice of Life"],
    chapters: published(5),
  },
  {
    type: "COMIC",
    name: "Little Robot and the Mango Tree",
    description:
      "A small robot learns patience from a tree that fruits once a year.",
    genres: ["Sci-Fi"],
    chapters: published(4),
  },
  {
    type: "COMIC",
    name: "Tales from the Fishing Village",
    description:
      "Short stories collected on the pier, one for every kind of weather.",
    genres: ["Slice of Life"],
    chapters: published(3),
  },
  {
    type: "COMIC",
    name: "City Inside the Mirror",
    description:
      "The reflection of a city begins to run a day ahead of the real one.",
    genres: ["Fantasy", "Mystery"],
    chapters: published(10),
  },
  {
    type: "COMIC",
    // Over 50 characters on purpose, to test long-title wrapping.
    name: "The Lantern Keepers' Long Winter Journey Across the Silent Sea",
    description:
      "Four keepers carry the last flame across a sea that swallows sound.",
    genres: ["Adventure", "Fantasy"],
    chapters: published(3),
  },
  {
    type: "VIDEO",
    name: "Behind the Pages",
    description: "How a single comic page goes from thumbnail to finished ink.",
    genres: ["Behind the Scenes"],
    chapters: [],
    category: "Behind the Scenes",
  },
  {
    type: "VIDEO",
    name: "Sketching Characters from Scratch",
    description: "Building a character from shapes, one silhouette at a time.",
    genres: ["Tutorial"],
    chapters: [],
    category: "Tutorial",
  },
  {
    type: "VIDEO",
    name: "Coloring Lantern Street",
    description: "Choosing a night palette for a street lit only by lanterns.",
    genres: ["Tutorial", "Behind the Scenes"],
    chapters: [],
    category: "Tutorial",
  },
  {
    type: "VIDEO",
    name: "A Day in the Life of the Author",
    description: "One working day, from the first coffee to the last sketch.",
    genres: ["Slice of Life"],
    chapters: [],
    category: "Vlog",
  },
  {
    type: "VIDEO",
    name: "Sounds of the Fishing Village",
    description: "Ten quiet minutes of harbor sounds to read along with.",
    genres: ["Slice of Life"],
    chapters: [],
    category: "Vlog",
  },
  {
    type: "VIDEO",
    name: "Animating Midnight Bakery Cat",
    description: "Turning four comic panels into a looping animation.",
    genres: ["Behind the Scenes"],
    chapters: [],
    category: "Behind the Scenes",
  },
  {
    // Visibility fixture: a DRAFT title that has a PUBLISHED chapter.
    type: "COMIC",
    name: "Unpublished Draft",
    description: "A work in progress that must never show up in public lists.",
    status: "DRAFT",
    genres: ["Mystery"],
    chapters: published(1),
  },
  // Albums come last, so the titles above keep their dates and page counts.
  {
    type: "ALBUM",
    name: "Harbor at First Light",
    description:
      "One slow morning by the boats, from the first lamp to the last net.",
    genres: ["Slice of Life"],
    chapters: [],
    photos: photos("LPLSPPLWHVVLZPLHPPSLVLWP"),
  },
  {
    type: "ALBUM",
    name: "Notes from the Drawing Table",
    description: "Ink, paper and half-finished pages from the studio.",
    genres: ["Behind the Scenes"],
    chapters: [],
    photos: photos("PLVHLPL"),
  },
  {
    type: "ALBUM",
    name: "Two Evenings in the Rain",
    description: "Wet streets, neon and umbrellas.",
    genres: ["Slice of Life", "Mystery"],
    chapters: [],
    photos: photos("WP"),
  },
];

export const SEED_TITLES: SeedTitle[] = drafts.map((d, index) => ({
  ...d,
  status: d.status ?? "PUBLISHED",
  slug: slugify(d.name),
  publishedAt: new Date(
    SEED_NEWEST_PUBLISHED_AT.getTime() - index * MS_PER_DAY,
  ),
}));

/** Number of pages for a chapter; stable, between 8 and 20. */
export function seedPageCount(
  titleIndex: number,
  chapterNumber: number,
): number {
  return (
    PAGES_MIN + (Math.floor(titleIndex * 5 + chapterNumber * 3) % PAGES_SPREAD)
  );
}

/** Height of a page; stable, between 1100 and 1400. */
export function seedPageHeight(
  chapterNumber: number,
  position: number,
): number {
  return (
    PAGE_HEIGHT_MIN +
    (Math.floor(chapterNumber * 37 + position * 53) % PAGE_HEIGHT_SPREAD)
  );
}
