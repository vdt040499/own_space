const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DAYS_PER_WEEK = 7;
const DAYS_PER_MONTH = 30;
/** Up to here the label counts days, then weeks, then months. */
const DAYS_SHOWN_AS_DAYS = 14;
const DAYS_SHOWN_AS_WEEKS = 60;

const relativeTime = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/**
 * Says how long ago someone was active: "today", "yesterday", "3 weeks ago".
 * It counts whole days that have passed, so the reader's time zone does not
 * matter. A date in the future (a clock that is a little off) is "today".
 *
 * @param now - Milliseconds since epoch; the current time by default.
 */
export function lastActiveLabel(date: Date, now: number = Date.now()): string {
  const days = Math.max(0, Math.floor((now - date.getTime()) / MS_PER_DAY));
  if (days < DAYS_SHOWN_AS_DAYS) return relativeTime.format(-days, "day");
  if (days < DAYS_SHOWN_AS_WEEKS)
    return relativeTime.format(-Math.floor(days / DAYS_PER_WEEK), "week");
  return relativeTime.format(-Math.floor(days / DAYS_PER_MONTH), "month");
}
