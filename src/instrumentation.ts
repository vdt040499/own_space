/** How often files that are still to be deleted are looked for. */
const DELETION_RETRY_SECONDS = 60;
/** How often covers whose colours are missing or old are looked for. */
const COVER_COLORS_SECONDS = 60;

/**
 * Runs once when the Next.js server starts.
 * - Loading the env module makes a missing or invalid variable stop startup
 *   instead of failing on first use.
 * - Chapters and photos left PROCESSING belong to jobs that died with the last
 *   process; they are marked FAILED so the admin can retry them.
 * - Videos still waiting for the provider are checked on a timer, in case a
 *   webhook is missed. The same check makes missing video covers.
 * - Files that could not be deleted are tried again on a second timer.
 * - Covers without colours get them on a third timer.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("@/server/env");
    const [{ db }, recover, { log }] = await Promise.all([
      import("@/server/db/client"),
      import("@/server/jobs/recover"),
      import("@/server/log"),
    ]);
    const chapters = await recover.failInterruptedChapters(db);
    if (chapters > 0) log.warn("chapter.interrupted", { count: chapters });
    const photos = await recover.failInterruptedPhotos(db);
    if (photos > 0) log.warn("photo.interrupted", { count: photos });

    const [
      { env },
      { getVideoService },
      { getStorage },
      sync,
      deletions,
      colors,
      { startRepeating },
    ] = await Promise.all([
      import("@/server/env"),
      import("@/server/video"),
      import("@/server/storage"),
      import("@/server/jobs/video-sync"),
      import("@/server/jobs/deletions"),
      import("@/server/jobs/cover-colors"),
      import("@/server/jobs/repeat"),
    ]);
    const services = () => ({
      db,
      video: getVideoService(),
      storage: getStorage(),
    });
    startRepeating(
      "video.recheck",
      () => sync.recheckVideos(services()),
      env.VIDEO_RECHECK_SECONDS,
    );
    startRepeating(
      "deletion.retry",
      () => deletions.retryDeletions(services()),
      DELETION_RETRY_SECONDS,
    );
    startRepeating(
      "cover.colors",
      () => colors.addMissingCoverColors(services()),
      COVER_COLORS_SECONDS,
    );
  }
}
