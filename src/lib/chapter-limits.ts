/** Largest chapter number the database can store (Decimal(7,2)). */
export const CHAPTER_NUMBER_MAX = 99999.99;
/**
 * Bounds a page number sent by a browser. Far above the number of files a
 * chapter may have, because a tall file is cut into several pages.
 */
export const READER_PAGE_MAX = 99_999;
