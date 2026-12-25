import { TITLE_TYPES, type TitleTypeValue } from "./title-type";

/** Where the reader stopped in a title. Kept in the browser only. */
export type ProgressEntry = {
  titleName: string;
  type: TitleTypeValue;
  /** Only a comic has chapters: for other types both numbers are 1. */
  chapterNumber: number;
  /** 1-based page position. */
  page: number;
  /** Pages in that chapter. Only for comics, and missing in older entries. */
  pageCount?: number;
  /** Milliseconds since epoch. */
  updatedAt: number;
};

export type ProgressMap = Record<string, ProgressEntry>;

export const PROGRESS_STORAGE_KEY = "os.progress.v1";
export const PROGRESS_MAX_ENTRIES = 50;

const isEntry = (value: unknown): value is ProgressEntry => {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  const positive = (n: unknown): n is number =>
    typeof n === "number" && Number.isFinite(n) && n > 0;
  return (
    typeof v.titleName === "string" &&
    TITLE_TYPES.some((type) => type === v.type) &&
    positive(v.chapterNumber) &&
    positive(v.page) &&
    (v.pageCount === undefined || positive(v.pageCount)) &&
    typeof v.updatedAt === "number" &&
    Number.isFinite(v.updatedAt)
  );
};

/** Keeps the newest `PROGRESS_MAX_ENTRIES` titles. */
function newest(all: ProgressMap): ProgressMap {
  const entries = Object.entries(all).sort(
    ([, a], [, b]) => b.updatedAt - a.updatedAt,
  );
  return Object.fromEntries(entries.slice(0, PROGRESS_MAX_ENTRIES));
}

/**
 * Reads stored progress. Anything corrupt (bad JSON, wrong shape, wrong field
 * types) reads as empty or loses only the bad entries; it never throws.
 */
export function parseProgress(raw: string | null): ProgressMap {
  if (!raw) return {};
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return {};
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return {};
  }
  const valid: ProgressMap = {};
  for (const [slug, value] of Object.entries(data)) {
    if (isEntry(value)) valid[slug] = value;
  }
  return newest(valid);
}

/** Returns a new map with this title's entry set, capped to the newest 50. */
export function upsertProgress(
  all: ProgressMap,
  slug: string,
  entry: ProgressEntry,
): ProgressMap {
  return newest({ ...all, [slug]: entry });
}

/** Entries as a list, most recently read first. */
export function recentProgress(
  all: ProgressMap,
): { slug: string; entry: ProgressEntry }[] {
  return Object.entries(all)
    .map(([slug, entry]) => ({ slug, entry }))
    .sort((a, b) => b.entry.updatedAt - a.entry.updatedAt);
}

/**
 * How far into the chapter the reader is, as a whole percent from 1 to 100.
 *
 * @returns `null` when it is not known: a title without chapters, or an entry
 *   saved before page counts were kept.
 */
export function chapterPercent(
  entry: Pick<ProgressEntry, "page" | "pageCount">,
): number | null {
  if (!entry.pageCount) return null;
  const percent = Math.round((entry.page / entry.pageCount) * 100);
  return Math.min(100, Math.max(1, percent));
}

/** Raw stored text, or null. Storage errors (private mode) read as null. */
export function readProgressRaw(): string | null {
  try {
    return localStorage.getItem(PROGRESS_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** For `useSyncExternalStore`: re-read when another tab changes progress. */
export function subscribeProgress(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

/** Reads from localStorage; corrupt or missing data reads as empty. */
export function readProgress(): ProgressMap {
  return parseProgress(readProgressRaw());
}

/** Saves one title's progress. Storage errors are ignored: progress is a nicety. */
export function writeProgress(slug: string, entry: ProgressEntry): void {
  try {
    const next = upsertProgress(readProgress(), slug, entry);
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: nothing useful to do.
  }
}
