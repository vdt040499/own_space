/** Trims, composes accents (NFC) and collapses whitespace runs to one space. */
export function normalizeSearchQuery(q: string): string {
  return q.normalize("NFC").trim().replace(/\s+/g, " ");
}

/**
 * True when the text has at least one letter or digit. A query like "!!!" or
 * "%" has none, so it must return nothing instead of matching everything.
 */
export function hasSearchableText(q: string): boolean {
  return /[\p{L}\p{N}]/u.test(q);
}

/**
 * Puts a backslash before `\`, `%` and `_`, so text typed by a user is
 * matched literally by a LIKE or ILIKE pattern (backslash is PostgreSQL's
 * default escape character).
 */
export function escapeLike(q: string): string {
  return q.replace(/[\\%_]/g, "\\$&");
}
