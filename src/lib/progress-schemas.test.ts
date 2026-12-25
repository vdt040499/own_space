import { describe, expect, it } from "vitest";
import { MAX_PAGES_PER_CHAPTER } from "./image-limits";
import { progressEntryInput, progressSyncInput } from "./progress-schemas";
import { PROGRESS_MAX_ENTRIES } from "./reading-progress";

const entry = {
  slug: "wind-knight",
  chapterNumber: 10.5,
  page: 3,
  pageCount: 8,
  updatedAt: 1_790_000_000_000,
};

describe("progressEntryInput", () => {
  it("accepts an entry, with or without a page count", () => {
    expect(progressEntryInput.parse(entry)).toEqual(entry);
    expect(
      progressEntryInput.safeParse({ ...entry, pageCount: undefined }).success,
    ).toBe(true);
  });

  it("accepts a page past the number of files: tall files are cut up", () => {
    const page = MAX_PAGES_PER_CHAPTER * 10;
    expect(
      progressEntryInput.safeParse({ ...entry, page, pageCount: page }).success,
    ).toBe(true);
  });

  it.each([
    { slug: "Not A Slug" },
    { slug: "" },
    { chapterNumber: 0 },
    { chapterNumber: 100_000 },
    { chapterNumber: "10" },
    { page: 0 },
    { page: 1.5 },
    { page: 1e9 },
    { pageCount: 0 },
    { updatedAt: 0 },
    { updatedAt: 1.5 },
    { updatedAt: null },
  ])("refuses %j", (wrong) => {
    expect(progressEntryInput.safeParse({ ...entry, ...wrong }).success).toBe(
      false,
    );
  });
});

describe("progressSyncInput", () => {
  const withEntries = (count: number) => ({
    accountId: "user-1",
    entries: Array.from({ length: count }, () => entry),
  });

  it("takes no entries, and as many as a browser keeps", () => {
    expect(progressSyncInput.safeParse(withEntries(0)).success).toBe(true);
    expect(
      progressSyncInput.safeParse(withEntries(PROGRESS_MAX_ENTRIES)).success,
    ).toBe(true);
    expect(
      progressSyncInput.safeParse(withEntries(PROGRESS_MAX_ENTRIES + 1))
        .success,
    ).toBe(false);
  });

  it("needs an account", () => {
    expect(progressSyncInput.safeParse({ entries: [] }).success).toBe(false);
    expect(
      progressSyncInput.safeParse({ accountId: "", entries: [] }).success,
    ).toBe(false);
  });
});
