import { TITLE_TYPES, type TitleTypeValue } from "./title-type";

/** Where the reader stopped in a title, as the browser keeps it. */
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

/** The shared account's history, and all history from before accounts. */
export const PROGRESS_STORAGE_KEY = "os.progress.v1";
const ACCOUNT_KEY_PREFIX = "os.progress.v2.";
/** Set once a personal account has taken over this browser's old history. */
export const PROGRESS_CLAIMED_KEY = "os.progress.claimed.v1";
const CLAIMED = "1";
const PROGRESS_CHANGED_EVENT = "os:progress";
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

/** Combines two histories; of each title the newest view stays. */
export function mergeProgress(a: ProgressMap, b: ProgressMap): ProgressMap {
  const merged = { ...a };
  for (const [slug, entry] of Object.entries(b)) {
    const kept = merged[slug];
    if (!kept || entry.updatedAt > kept.updatedAt) merged[slug] = entry;
  }
  return newest(merged);
}

/**
 * Takes over the server's answer. Its version of a title wins even when it is
 * older: a clock that is ahead is corrected there. Only what was read since
 * the request was sent stays as it is.
 *
 * @param current - The browser's history now.
 * @param sent - The browser's history when the request was sent.
 * @param server - The answer; a title missing in it is kept.
 */
export function applyServerProgress(
  current: ProgressMap,
  sent: ProgressMap,
  server: ProgressMap,
): ProgressMap {
  const next = { ...current };
  for (const [slug, entry] of Object.entries(server)) {
    if (current[slug]?.updatedAt === sent[slug]?.updatedAt) next[slug] = entry;
  }
  return newest(next);
}

/**
 * Whose history this browser should use: a user id, or null for the shared
 * account. That one stays in the browser, because several people use it.
 */
export function progressAccount(user: {
  id: string;
  shared: boolean;
}): string | null {
  return user.shared ? null : user.id;
}

/** Where an account's history is stored, so friends on one tablet stay apart. */
export function progressKey(account: string | null): string {
  return account === null
    ? PROGRESS_STORAGE_KEY
    : `${ACCOUNT_KEY_PREFIX}${account}`;
}

/** Always the same text for the same content, so a change can be noticed. */
function serialize(all: ProgressMap): string {
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(newest(all)).map(([slug, entry]) => [
        slug,
        {
          titleName: entry.titleName,
          type: entry.type,
          chapterNumber: entry.chapterNumber,
          page: entry.page,
          pageCount: entry.pageCount,
          updatedAt: entry.updatedAt,
        },
      ]),
    ),
  );
}

/** Raw stored text, or null. Storage errors (private mode) read as null. */
export function readProgressRaw(account: string | null): string | null {
  try {
    return localStorage.getItem(progressKey(account));
  } catch {
    return null;
  }
}

/** For `useSyncExternalStore`: re-read on a change here or in another tab. */
export function subscribeProgress(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(PROGRESS_CHANGED_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(PROGRESS_CHANGED_EVENT, onChange);
  };
}

/** Reads from localStorage; corrupt or missing data reads as empty. */
export function readProgress(account: string | null): ProgressMap {
  return parseProgress(readProgressRaw(account));
}

/**
 * Stores a whole history and tells this tab (`storage` only fires in other
 * tabs). Does nothing when it is what is stored already. Storage errors are
 * ignored: progress is a nicety.
 */
export function replaceProgress(
  account: string | null,
  next: ProgressMap,
): void {
  const text = serialize(next);
  if (text === serialize(readProgress(account))) return;
  try {
    localStorage.setItem(progressKey(account), text);
  } catch {
    // Storage full or blocked: nothing useful to do.
    return;
  }
  window.dispatchEvent(new Event(PROGRESS_CHANGED_EVENT));
}

/**
 * Gives the history from before personal accounts to the first one that logs
 * in on this browser. Happens once per browser: a second friend must not get
 * the first one's history. The old copy goes last, so nothing is lost when
 * the browser cannot save.
 */
export function claimOldProgress(account: string | null): void {
  if (account === null) return;
  const old = readProgress(null);
  const hasOld = Object.keys(old).length > 0;
  try {
    if (localStorage.getItem(PROGRESS_CLAIMED_KEY) !== null) return;
    if (hasOld) {
      const merged = mergeProgress(readProgress(account), old);
      localStorage.setItem(progressKey(account), serialize(merged));
    }
    localStorage.setItem(PROGRESS_CLAIMED_KEY, CLAIMED);
    localStorage.removeItem(PROGRESS_STORAGE_KEY);
  } catch {
    // Storage full or blocked: the old history stays where it is.
    return;
  }
  if (hasOld) window.dispatchEvent(new Event(PROGRESS_CHANGED_EVENT));
}

/** Saves one title's progress. */
export function writeProgress(
  account: string | null,
  slug: string,
  entry: ProgressEntry,
): void {
  claimOldProgress(account);
  replaceProgress(account, upsertProgress(readProgress(account), slug, entry));
}
