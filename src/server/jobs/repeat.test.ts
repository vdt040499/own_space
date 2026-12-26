import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { log } from "@/server/log";
import { startRepeating } from "./repeat";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("startRepeating", () => {
  it("never runs two turns at once, and stops", async () => {
    let release = () => {};
    let runs = 0;
    const run = () => {
      runs += 1;
      return new Promise<void>((done) => (release = done));
    };
    const stop = startRepeating("test", run, 10);

    await vi.advanceTimersByTimeAsync(35_000);
    expect(runs).toBe(1);
    release();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(runs).toBe(2);

    release();
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(runs).toBe(2);
  });

  it("logs a turn that throws and runs again", async () => {
    const logged = vi.spyOn(log, "error").mockImplementation(() => {});
    let runs = 0;
    const stop = startRepeating(
      "test",
      async () => {
        runs += 1;
        throw new Error("boom");
      },
      10,
    );
    await vi.advanceTimersByTimeAsync(20_000);
    stop();
    expect(runs).toBe(2);
    expect(logged).toHaveBeenCalledWith(
      "job.turn_failed",
      expect.objectContaining({ job: "test" }),
    );
  });
});
