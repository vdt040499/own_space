import { describe, expect, it } from "vitest";
import { runQueue } from "./upload-client";

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

describe("runQueue", () => {
  it("never runs more than the limit at once", async () => {
    let running = 0;
    let peak = 0;
    const task = async () => {
      peak = Math.max(peak, ++running);
      await tick();
      running--;
    };
    await runQueue([task, task, task, task, task], 2);
    expect(peak).toBe(2);
  });

  it("reports failed tasks and still finishes the others", async () => {
    const done: number[] = [];
    const ok = (n: number) => async () => {
      await tick();
      done.push(n);
    };
    const bad = () => Promise.reject(new Error("no"));

    const result = await runQueue([ok(0), bad, ok(2), bad, ok(4)], 2);

    expect(result.failed).toEqual([1, 3]);
    expect(done.sort()).toEqual([0, 2, 4]);
  });

  it("does nothing for an empty list", async () => {
    expect(await runQueue([], 3)).toEqual({ failed: [] });
  });
});
