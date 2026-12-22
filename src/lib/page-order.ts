/** Page order in the chapter uploader. */

/** "2.png" comes before "10.png", whatever the letter case. */
const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

/** A copy of `files` in natural file-name order. */
export function naturalSortFiles<T extends { name: string }>(
  files: readonly T[],
): T[] {
  return [...files].sort((a, b) => collator.compare(a.name, b.name));
}

/**
 * A copy of `list` with the item at `from` moved to `to`. A move that changes
 * nothing or points outside the list returns `list` itself.
 */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const inside = (index: number) => index >= 0 && index < list.length;
  if (from === to || !inside(from) || !inside(to)) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
