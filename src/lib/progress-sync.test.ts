import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubBrowserStorage } from "../../test/browser-storage";
import { createSyncTimer, syncProgress, toSyncEntries } from "./progress-sync";
import {
  PROGRESS_STORAGE_KEY,
  readProgress,
  writeProgress,
  type ProgressEntry,
} from "./reading-progress";

const entry = (updatedAt: number, page = 3): ProgressEntry => ({
  titleName: "Lantern Street",
  type: "COMIC",
  chapterNumber: 2,
  page,
  pageCount: 8,
  updatedAt,
});

/** The entry as it goes over the wire: the server knows the name and type. */
const wire = (slug: string, updatedAt: number, page = 3) => ({
  slug,
  chapterNumber: 2,
  page,
  pageCount: 8,
  updatedAt,
});

describe("toSyncEntries", () => {
  it("leaves out damaged entries and keeps the good ones beside them", () => {
    expect(
      toSyncEntries({
        good: entry(5),
        half: entry(4, 3.5),
        "Bad Slug": entry(3),
        "also-good": entry(2),
      }),
    ).toEqual([wire("good", 5), wire("also-good", 2)]);
  });
});

describe("syncProgress", () => {
  beforeEach(() => {
    stubBrowserStorage();
  });
  afterEach(() => vi.unstubAllGlobals());

  const answering = (body: BodyInit | null, status = 200) =>
    vi.fn<typeof fetch>(async () => new Response(body, { status }));

  it("never sends the shared account's history", async () => {
    writeProgress(null, "a", entry(5));
    const send = answering("{}");
    await syncProgress(null, send);
    expect(send).not.toHaveBeenCalled();
  });

  it("sends everything, and stores what comes back", async () => {
    writeProgress("u1", "a", entry(5));
    const saved = { ...entry(9, 7), titleName: "Other Device" };
    const send = answering(
      JSON.stringify({
        entries: [
          { slug: "b", ...saved },
          { slug: "a", ...entry(5) },
        ],
      }),
    );
    await syncProgress("u1", send);

    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0]!;
    expect(url).toBe("/api/progress");
    expect(init).toMatchObject({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      redirect: "manual",
    });
    expect(JSON.parse(init!.body as string)).toEqual({
      accountId: "u1",
      entries: [wire("a", 5)],
    });
    expect(readProgress("u1")).toEqual({ a: entry(5), b: saved });
  });

  it("asks even when this browser has nothing yet: another device may", async () => {
    const send = answering(
      JSON.stringify({ entries: [{ slug: "b", ...entry(9) }] }),
    );
    await syncProgress("u1", send);
    expect(readProgress("u1")).toEqual({ b: entry(9) });
  });

  it("takes the browser's old history along", async () => {
    localStorage.setItem(
      PROGRESS_STORAGE_KEY,
      JSON.stringify({ old: entry(1) }),
    );
    const send = answering(JSON.stringify({ entries: [] }));
    await syncProgress("u1", send);
    expect(JSON.parse(send.mock.calls[0]![1]!.body as string).entries).toEqual([
      wire("old", 1),
    ]);
  });

  it("does not undo what was read while the request was on its way", async () => {
    writeProgress("u1", "a", entry(5, 3));
    const send = vi.fn<typeof fetch>(async () => {
      writeProgress("u1", "a", entry(6, 4));
      return Response.json({ entries: [{ slug: "a", ...entry(5, 3) }] });
    });
    await syncProgress("u1", send);
    expect(readProgress("u1")).toEqual({ a: entry(6, 4) });
  });

  it.each<[string, typeof fetch]>([
    ["no connection", async () => Promise.reject(new TypeError("offline"))],
    ["401", async () => new Response(null, { status: 401 })],
    ["409", async () => new Response(null, { status: 409 })],
    ["an answer that is not JSON", async () => new Response("<html>")],
    ["an answer of another shape", async () => Response.json({ items: [] })],
    ["null", async () => Response.json(null)],
  ])("changes nothing after %s", async (_, send) => {
    writeProgress("u1", "a", entry(5));
    await expect(syncProgress("u1", send)).resolves.toBeUndefined();
    expect(readProgress("u1")).toEqual({ a: entry(5) });
  });
});

describe("createSyncTimer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("sends once per interval, however often something is saved", () => {
    const send = vi.fn();
    const timer = createSyncTimer(send, 15_000);
    timer.saved();
    vi.advanceTimersByTime(5_000);
    timer.saved();
    vi.advanceTimersByTime(5_000);
    timer.saved();
    vi.advanceTimersByTime(4_999);
    expect(send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(send).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("flush sends at once, and only when something was saved", () => {
    const send = vi.fn();
    const timer = createSyncTimer(send, 15_000);
    timer.flush();
    expect(send).not.toHaveBeenCalled();
    timer.saved();
    timer.flush();
    expect(send).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    timer.flush();
    expect(send).toHaveBeenCalledTimes(1);
  });
});
