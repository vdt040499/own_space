import { describe, expect, it } from "vitest";
import {
  PROGRESS_MAX_ENTRIES,
  chapterPercent,
  parseProgress,
  recentProgress,
  upsertProgress,
  type ProgressEntry,
} from "./reading-progress";

const entry = (updatedAt: number, chapterNumber = 1): ProgressEntry => ({
  titleName: "Lantern Street",
  type: "COMIC",
  chapterNumber,
  page: 3,
  updatedAt,
});

describe("parseProgress", () => {
  it.each([
    null,
    "",
    "{",
    "null",
    "[]",
    "42",
    '"text"',
    '{"a":{"page":"x"}}',
    '{"a":null}',
  ])("returns an empty map for %j", (raw) => {
    expect(parseProgress(raw)).toEqual({});
  });

  it("keeps valid entries and drops only the invalid ones", () => {
    const raw = JSON.stringify({
      good: entry(5),
      bad: { ...entry(5), page: "x" },
      negative: { ...entry(5), page: -1 },
    });
    expect(Object.keys(parseProgress(raw))).toEqual(["good"]);
  });

  it("keeps entries saved before page counts, and drops a bad count", () => {
    const raw = JSON.stringify({
      old: entry(5),
      counted: { ...entry(5), pageCount: 20 },
      bad: { ...entry(5), pageCount: "20" },
    });
    expect(Object.keys(parseProgress(raw)).sort()).toEqual(["counted", "old"]);
  });

  it("survives 10000 entries by keeping only the newest", () => {
    const many: Record<string, ProgressEntry> = {};
    for (let i = 0; i < 10_000; i++) many[`t${i}`] = entry(i);
    const parsed = parseProgress(JSON.stringify(many));
    expect(Object.keys(parsed)).toHaveLength(PROGRESS_MAX_ENTRIES);
    expect(parsed["t9999"]).toBeDefined();
  });
});

describe("upsertProgress", () => {
  it("keeps the newest 50 titles", () => {
    let all: Record<string, ProgressEntry> = {};
    for (let i = 0; i < PROGRESS_MAX_ENTRIES + 1; i++) {
      all = upsertProgress(all, `t${i}`, entry(i));
    }
    expect(Object.keys(all)).toHaveLength(PROGRESS_MAX_ENTRIES);
    expect(all["t0"]).toBeUndefined();
    expect(all[`t${PROGRESS_MAX_ENTRIES}`]).toBeDefined();
  });

  it("replaces the entry of the same title", () => {
    const all = upsertProgress({ a: entry(1, 1) }, "a", entry(2, 4));
    expect(all["a"]?.chapterNumber).toBe(4);
  });
});

describe("recentProgress", () => {
  it("orders newest first", () => {
    const list = recentProgress({ a: entry(1), b: entry(3), c: entry(2) });
    expect(list.map((x) => x.slug)).toEqual(["b", "c", "a"]);
  });
});

describe("chapterPercent", () => {
  it.each([
    [{ page: 5, pageCount: 20 }, 25],
    [{ page: 20, pageCount: 20 }, 100],
    // The chapter was replaced by a shorter one.
    [{ page: 30, pageCount: 20 }, 100],
    [{ page: 1, pageCount: 300 }, 1],
    [{ page: 5 }, null],
  ])("%j is %s", (progress, percent) => {
    expect(chapterPercent(progress)).toBe(percent);
  });
});
