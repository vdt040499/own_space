import { slug } from "./catalog-schemas";
import { CHAPTER_NUMBER_MAX, READER_PAGE_MAX } from "./chapter-limits";
import { PROGRESS_MAX_ENTRIES } from "./reading-progress";
import type { TitleTypeValue } from "./title-type";
import { z } from "./zod";

const CHAPTER_NUMBER_MIN = 0.01;
const ACCOUNT_ID_MAX_LENGTH = 64;

const pageNumber = z.int().min(1).max(READER_PAGE_MAX);

/** Where someone stopped in one title, as their browser sends it. */
export const progressEntryInput = z.object({
  slug,
  chapterNumber: z.number().min(CHAPTER_NUMBER_MIN).max(CHAPTER_NUMBER_MAX),
  page: pageNumber,
  pageCount: pageNumber.optional(),
  /** Milliseconds since epoch, by the browser's clock. */
  updatedAt: z.int().min(1),
});
export type ProgressEntryInput = z.infer<typeof progressEntryInput>;

/** Body of `POST /api/progress`. */
export const progressSyncInput = z.object({
  /** Whose history the browser is sending; must be the logged-in user. */
  accountId: z.string().min(1).max(ACCOUNT_ID_MAX_LENGTH),
  entries: z.array(progressEntryInput).max(PROGRESS_MAX_ENTRIES),
});

/** A saved entry with the title's current name and type. */
export type ServerProgressEntry = ProgressEntryInput & {
  titleName: string;
  type: TitleTypeValue;
};
export type ProgressSyncResponse = { entries: ServerProgressEntry[] };
