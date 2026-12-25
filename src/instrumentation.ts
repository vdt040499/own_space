/**
 * Runs once when the Next.js server starts.
 * - Loading the env module makes a missing or invalid variable stop startup
 *   instead of failing on first use.
 * - Chapters and photos left PROCESSING belong to jobs that died with the last
 *   process; they are marked FAILED so the admin can retry them.
 * - Videos still waiting for the provider are checked on a timer, in case a
 *   webhook is missed. The same check makes missing video covers.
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

    const [{ env }, { getVideoService }, { getStorage }, sync] =
      await Promise.all([
        import("@/server/env"),
        import("@/server/video"),
        import("@/server/storage"),
        import("@/server/jobs/video-sync"),
      ]);
    sync.startVideoRecheck(
      () =>
        sync.recheckVideos({
          db,
          video: getVideoService(),
          storage: getStorage(),
        }),
      env.VIDEO_RECHECK_SECONDS,
    );
  }
}
