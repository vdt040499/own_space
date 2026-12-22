/**
 * Runs once when the Next.js server starts.
 * - Loading the env module makes a missing or invalid variable stop startup
 *   instead of failing on first use.
 * - Chapters left PROCESSING belong to jobs that died with the last process;
 *   they are marked FAILED so the admin can retry them.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("@/server/env");
    const [{ db }, { failInterruptedChapters }] = await Promise.all([
      import("@/server/db/client"),
      import("@/server/jobs/recover"),
    ]);
    const count = await failInterruptedChapters(db);
    if (count > 0)
      console.warn(`Marked ${count} interrupted chapter(s) as FAILED`);
  }
}
