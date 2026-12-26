import "server-only";
import { log } from "@/server/log";

/**
 * Calls `run` every `seconds`, skipping a turn while the last one is going. A
 * turn that throws is logged under the name `job`, and the next one runs.
 *
 * @returns Stops the timer.
 */
export function startRepeating(
  job: string,
  run: () => Promise<void>,
  seconds: number,
): () => void {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await run();
    } catch (error) {
      log.error("job.turn_failed", { job, error });
    } finally {
      running = false;
    }
  }, seconds * 1000);
  // Do not keep the process alive just for this.
  timer.unref?.();
  return () => clearInterval(timer);
}
