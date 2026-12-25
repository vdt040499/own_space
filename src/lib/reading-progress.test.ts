import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  stubBrowserStorage,
  type MemoryStorage,
} from "../../test/browser-storage";
import {
  PROGRESS_CLAIMED_KEY,
  PROGRESS_MAX_ENTRIES,
  PROGRESS_STORAGE_KEY,
  applyServerProgress,
  chapterPercent,
  claimOldProgress,
  mergeProgress,
  parseProgress,
  progressAccount,
  progressKey,
  readProgress,
  recentProgress,
  replaceProgress,
  subscribeProgress,
  upsertProgress,
  writeProgress,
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

describe("mergeProgress", () => {
  it("keeps the newest view of each title", () => {
    expect(
      mergeProgress(
        { a: entry(5, 1), b: entry(1, 1) },
        { a: entry(2, 9), b: entry(3, 2), c: entry(4, 3) },
      ),
    ).toEqual({ a: entry(5, 1), b: entry(3, 2), c: entry(4, 3) });
  });
});

describe("applyServerProgress", () => {
  it("takes the server's version of an entry that did not change, even an older one", () => {
    // The browser's clock was ahead, so the server stored an earlier time.
    const sent = { a: entry(900, 1) };
    expect(applyServerProgress(sent, sent, { a: entry(100, 1) })).toEqual({
      a: entry(100, 1),
    });
  });

  it("keeps an entry that changed after it was sent", () => {
    expect(
      applyServerProgress(
        { a: entry(6, 2), b: entry(7, 1) },
        { a: entry(5, 1) },
        { a: entry(5, 1), b: entry(3, 1) },
      ),
    ).toEqual({ a: entry(6, 2), b: entry(7, 1) });
  });

  it("adds what only the server has, and keeps what it left out", () => {
    const sent = { mine: entry(5) };
    expect(applyServerProgress(sent, sent, { theirs: entry(9) })).toEqual({
      mine: entry(5),
      theirs: entry(9),
    });
  });
});

describe("history per account", () => {
  let storage: MemoryStorage;
  beforeEach(() => {
    storage = stubBrowserStorage();
  });
  afterEach(() => vi.unstubAllGlobals());

  const keepOld = () =>
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({ old: entry(1) }));

  it("gives a personal account its own key and a shared one the old key", () => {
    expect(progressAccount({ id: "u1", shared: false })).toBe("u1");
    expect(progressAccount({ id: "u1", shared: true })).toBeNull();
    expect(progressKey(null)).toBe("os.progress.v1");
    expect(progressKey("u1")).toBe("os.progress.v2.u1");
  });

  it("keeps two accounts apart", () => {
    writeProgress("u1", "same", entry(1, 1));
    writeProgress("u2", "same", entry(2, 7));
    expect(readProgress("u1")).toEqual({ same: entry(1, 1) });
    expect(readProgress("u2")).toEqual({ same: entry(2, 7) });
    expect(readProgress(null)).toEqual({});
  });

  it("hands the old history to the first personal account, once", () => {
    keepOld();
    claimOldProgress("u1");
    expect(readProgress("u1")).toEqual({ old: entry(1) });
    expect(storage.getItem(PROGRESS_STORAGE_KEY)).toBeNull();

    // The shared account is used here again, and then another friend logs in.
    writeProgress(null, "shared", entry(2));
    claimOldProgress("u2");
    expect(readProgress("u2")).toEqual({});
    expect(readProgress(null)).toEqual({ shared: entry(2) });
  });

  it("gives a second account nothing even when there was nothing to take", () => {
    claimOldProgress("u1");
    keepOld();
    claimOldProgress("u2");
    expect(readProgress("u2")).toEqual({});
  });

  it("keeps the old history when saving comes first", () => {
    keepOld();
    writeProgress("u1", "new", entry(2));
    expect(readProgress("u1")).toEqual({ old: entry(1), new: entry(2) });
  });

  it("changes nothing for the shared account", () => {
    keepOld();
    const before = new Map(storage.items);
    claimOldProgress(null);
    expect(storage.items).toEqual(before);
    expect(storage.getItem(PROGRESS_CLAIMED_KEY)).toBeNull();
  });

  it("keeps the old history when the browser cannot save", () => {
    keepOld();
    vi.spyOn(storage, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    claimOldProgress("u1");
    expect(readProgress(null)).toEqual({ old: entry(1) });
  });

  it("tells the same tab about a change, and only about a change", () => {
    const onChange = vi.fn();
    const stop = subscribeProgress(onChange);
    writeProgress("u1", "a", entry(1));
    expect(onChange).toHaveBeenCalledTimes(1);

    const { titleName, ...rest } = entry(1);
    replaceProgress("u1", { a: { ...rest, titleName } });
    expect(onChange).toHaveBeenCalledTimes(1);

    replaceProgress("u1", { a: entry(2) });
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(readProgress("u1")).toEqual({ a: entry(2) });

    stop();
    writeProgress("u1", "a", entry(3));
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});
