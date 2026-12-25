/** An album that a photo can be moved to. */
export type AlbumChoice = {
  id: string;
  name: string;
  published: boolean;
  /** Photos in any status: all of them count towards the limit. */
  photoCount: number;
};

/**
 * The tile to open after the open one has left the album: the next photo, or
 * the one before when it was the last.
 *
 * @param viewable - For each tile that is left, whether it can be opened.
 * @param removed - Where the photo was, from 0.
 * @returns `null` when no photo is left to look at.
 */
export function tileAfterRemoval(
  viewable: readonly boolean[],
  removed: number,
): number | null {
  const next = viewable.indexOf(true, removed);
  const tile = next >= 0 ? next : viewable.lastIndexOf(true, removed);
  return tile >= 0 ? tile : null;
}
