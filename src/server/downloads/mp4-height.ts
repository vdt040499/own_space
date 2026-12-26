import "server-only";
import { log } from "@/server/log";
import { getVideoService, VideoError } from "@/server/video";

const REMEMBER_MS = 5 * 60_000;
/** Far more videos than the site has; only stops endless growth. */
const MAX_REMEMBERED = 1000;

type Ask = (videoId: string) => Promise<number | null>;

/** Asks through `ask` and remembers each answer for 5 minutes. */
export function createMp4Check(ask: Ask, now: () => number = Date.now): Ask {
  const known = new Map<string, { height: number | null; until: number }>();
  return async (videoId) => {
    const remembered = known.get(videoId);
    if (remembered && remembered.until > now()) return remembered.height;
    try {
      const height = await ask(videoId);
      if (known.size >= MAX_REMEMBERED) known.clear();
      known.set(videoId, { height, until: now() + REMEMBER_MS });
      return height;
    } catch (error) {
      if (!(error instanceof VideoError)) throw error;
      log.warn("download.mp4_check_failed", { videoId, error });
      return null;
    }
  };
}

/**
 * Height of a video's MP4 file, for the button's label. `null` when there is
 * none or the provider cannot be asked; the page works either way.
 */
export const mp4Height = createMp4Check((videoId) =>
  getVideoService().mp4Height(videoId),
);
