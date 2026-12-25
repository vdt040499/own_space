import type { TitleTypeValue } from "./title-type";
import { z } from "./zod";

/** Which titles the admin library lists (`?show=`). */
export const LIBRARY_FILTERS = [
  "all",
  "comics",
  "videos",
  "albums",
  "unpublished",
] as const;
export type LibraryFilter = (typeof LIBRARY_FILTERS)[number];

/** An unknown value in the URL shows everything rather than an error. */
export const libraryFilterInput = z.enum(LIBRARY_FILTERS).catch("all");

type LibraryTitle = { type: TitleTypeValue; status: string };

const MATCHES: Record<LibraryFilter, (title: LibraryTitle) => boolean> = {
  all: () => true,
  comics: (title) => title.type === "COMIC",
  videos: (title) => title.type === "VIDEO",
  albums: (title) => title.type === "ALBUM",
  unpublished: (title) => title.status !== "PUBLISHED",
};

/** The titles one filter shows, in the same order. */
export function filterLibrary<T extends LibraryTitle>(
  titles: readonly T[],
  filter: LibraryFilter,
): T[] {
  return titles.filter(MATCHES[filter]);
}
