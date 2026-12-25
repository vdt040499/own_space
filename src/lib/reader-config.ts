/** Reader tuning values, kept in one place. */

/** Pages loaded right away, before any scrolling. */
export const READER_EAGER_PAGES = 2;
/** When a page nears the screen, this many pages after it start loading. */
export const READER_PRELOAD_AHEAD = 3;
/** "Near the screen" means within one viewport above or below. */
export const READER_PRELOAD_MARGIN = "100% 0px";
/** Saved reading position is written at most this often. */
export const READER_PROGRESS_SAVE_MS = 1000;
/** While reading, the position is copied to the server at most this often. */
export const READER_PROGRESS_SYNC_MS = 15_000;
/** Scroll distance (in viewport heights) before the bars may hide. */
export const READER_BARS_HIDE_AFTER_VIEWPORTS = 1;
