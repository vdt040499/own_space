/** Column width choices. The class names are listed in full so Tailwind finds them. */
export const READER_WIDTHS = {
  narrow: "max-w-xl",
  medium: "max-w-3xl",
  full: "max-w-none",
} as const;

export type ReaderWidth = keyof typeof READER_WIDTHS;

export const DEFAULT_READER_WIDTH: ReaderWidth = "medium";
export const READER_WIDTH_KEY = "os.reader.width.v1";
const WIDTH_CHANGED_EVENT = "os:reader-width";

/** Anything that is not one of our own keys reads as the default. */
export function parseReaderWidth(raw: string | null): ReaderWidth {
  return raw !== null && Object.hasOwn(READER_WIDTHS, raw)
    ? (raw as ReaderWidth)
    : DEFAULT_READER_WIDTH;
}

/** Raw stored text, or null when missing or storage is blocked. */
export function readWidthRaw(): string | null {
  try {
    return localStorage.getItem(READER_WIDTH_KEY);
  } catch {
    return null;
  }
}

/** For `useSyncExternalStore`: re-read on a change here or in another tab. */
export function subscribeWidth(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(WIDTH_CHANGED_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(WIDTH_CHANGED_EVENT, onChange);
  };
}

/** Saves the choice and tells this tab's subscribers (`storage` only fires in other tabs). */
export function writeWidth(width: ReaderWidth): void {
  try {
    localStorage.setItem(READER_WIDTH_KEY, width);
  } catch {
    // Blocked storage: the choice just will not persist.
  }
  window.dispatchEvent(new Event(WIDTH_CHANGED_EVENT));
}
