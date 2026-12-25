import { describe, expect, it } from "vitest";
import { lastActiveLabel } from "./last-active";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 26, 12);

describe("lastActiveLabel", () => {
  it.each([
    [0, "today"],
    [23 * HOUR, "today"],
    [DAY, "yesterday"],
    [3 * DAY, "3 days ago"],
    [13 * DAY, "13 days ago"],
    [14 * DAY, "2 weeks ago"],
    [21 * DAY, "3 weeks ago"],
    [59 * DAY, "8 weeks ago"],
    [60 * DAY, "2 months ago"],
    [90 * DAY, "3 months ago"],
    // A clock that is a little behind must not say "in 1 day".
    [-HOUR, "today"],
  ])("%d ms ago is %s", (ago, label) => {
    expect(lastActiveLabel(new Date(NOW - ago), NOW)).toBe(label);
  });
});
