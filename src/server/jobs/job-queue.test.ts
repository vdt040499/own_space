import { describe, expect, it, vi } from "vitest";
import { log } from "@/server/log";
import { createJobQueue } from "./job-queue";

describe("createJobQueue", () => {
  it("runs a job queued twice only once, and one job at a time", async () => {
    let running = 0;
    let maxRunning = 0;
    const ran: string[] = [];
    const job = (name: string) => async () => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((resolve) => setTimeout(resolve, 20));
      ran.push(name);
      running -= 1;
    };
    const queue = createJobQueue();
    queue.enqueue("a", job("a"));
    queue.enqueue("a", job("a"));
    queue.enqueue("b", job("b"));
    await queue.waitForIdle();
    expect(ran).toEqual(["a", "b"]);
    expect(maxRunning).toBe(1);
  });

  it("runs again a job queued while it is still finishing", async () => {
    const ran: string[] = [];
    let release = () => {};
    const queue = createJobQueue();
    const job = async () => {
      ran.push("a");
      if (ran.length === 1) await new Promise<void>((done) => (release = done));
    };
    queue.enqueue("a", job);
    await vi.waitFor(() => expect(ran).toHaveLength(1));
    // The job has set its status and is deleting files; the admin retries.
    queue.enqueue("a", job);
    release();
    await queue.waitForIdle();
    expect(ran).toEqual(["a", "a"]);
  });

  it("keeps going after a job throws, and starts again when idle", async () => {
    const ran: string[] = [];
    const queue = createJobQueue();
    const logged = vi.spyOn(log, "error").mockImplementation(() => {});
    queue.enqueue("bad", async () => {
      throw new Error("boom");
    });
    queue.enqueue("good", async () => void ran.push("good"));
    await queue.waitForIdle();
    expect(ran).toEqual(["good"]);
    expect(logged).toHaveBeenCalledWith(
      "job.threw",
      expect.objectContaining({ job: "bad" }),
    );

    queue.enqueue("later", async () => void ran.push("later"));
    await queue.waitForIdle();
    expect(ran).toEqual(["good", "later"]);
    logged.mockRestore();
  });
});
