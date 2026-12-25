import "server-only";
import { log } from "@/server/log";

export interface JobQueue {
  /**
   * Adds a job. Ignored if one with the same key is already waiting. A running
   * job can be added again: it may be past its status change and only deleting
   * files.
   */
  enqueue(key: string, run: () => Promise<void>): void;
  /** Resolves when nothing is waiting or running. For tests. */
  waitForIdle(): Promise<void>;
}

/**
 * A FIFO that runs one job at a time inside this Node process (no job queue
 * service: the site has one admin). A job that throws is logged and the queue
 * goes on; the job itself has already saved its failure.
 */
export function createJobQueue(): JobQueue {
  const waiting = new Map<string, () => Promise<void>>();
  let draining: Promise<void> | null = null;

  async function drain(): Promise<void> {
    await Promise.resolve();
    // Jobs added meanwhile land at the end of the map, so the loop sees them.
    for (const [key, run] of waiting) {
      waiting.delete(key);
      try {
        await run();
      } catch (error) {
        log.error("job.threw", { job: key, error });
      }
    }
    draining = null;
  }

  return {
    enqueue(key, run) {
      if (waiting.has(key)) return;
      waiting.set(key, run);
      draining ??= drain();
    },
    async waitForIdle() {
      while (draining) await draining;
    },
  };
}
