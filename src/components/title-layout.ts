/**
 * Boxes that a title page and its skeleton share, so that nothing moves when
 * one replaces the other.
 */
export const COMIC_GRID_CLASS =
  "mx-auto grid max-w-6xl grid-cols-[auto_1fr] gap-x-5 gap-y-6 px-4 pt-6 pb-8 sm:grid-rows-[1fr_auto] sm:gap-x-8 md:gap-x-12 md:px-8 md:pt-12 md:pb-12";
/** At the top, so that a long text beside the cover does not push it down. */
export const COMIC_COVER_CLASS =
  "relative w-44 shrink-0 self-start overflow-hidden rounded-xl shadow-2xl ring-1 shadow-black/70 ring-white/15 sm:row-span-2 sm:w-52 md:w-72";
export const COMIC_TEXT_CLASS = "col-span-2 min-w-0 max-w-2xl sm:col-span-1";
export const COMIC_NAME_CLASS =
  "font-heading text-4xl leading-[1.05] font-bold text-balance break-words md:text-6xl";

/** The light behind a player. It ends below it. */
export const VIDEO_LIGHT_CLASS =
  "absolute inset-x-0 top-0 -z-10 h-[26rem] md:h-[36rem]";
export const VIDEO_GRID_CLASS =
  "mx-auto grid max-w-6xl gap-10 px-4 pt-6 md:px-8 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-8";
export const VIDEO_PLAYER_CLASS =
  "relative aspect-video w-full overflow-hidden rounded-md bg-black";
export const VIDEO_NAME_CLASS =
  "font-heading text-2xl font-bold break-words md:text-3xl";

export const ALBUM_HEADER_CLASS =
  "mx-auto max-w-6xl px-4 pt-10 pb-8 md:px-8 md:pt-16 md:pb-10";
export const ALBUM_NAME_CLASS =
  "max-w-3xl font-heading text-4xl leading-[1.05] font-bold text-balance break-words md:text-5xl";
