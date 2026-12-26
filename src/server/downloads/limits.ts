import "server-only";
import type { SessionUser } from "@/server/auth/session";
import { log } from "@/server/log";
import {
  REQUEST_LIMIT_MAX_KEYS,
  REQUEST_LIMITS,
} from "@/server/rate-limit/config";
import { createSlidingWindow } from "@/server/rate-limit/sliding-window";
import { refuse } from "./answers";

const limiter = (limit: { max: number; windowMs: number }) =>
  createSlidingWindow({ ...limit, maxKeys: REQUEST_LIMIT_MAX_KEYS });

const limiters = {
  album: limiter(REQUEST_LIMITS.downloadAlbum),
  photo: limiter(REQUEST_LIMITS.downloadPhoto),
  video: limiter(REQUEST_LIMITS.downloadVideo),
};

/**
 * Counts one download of this account. The ADMIN is never limited.
 *
 * @returns null when it may go on, otherwise the 429 answer.
 */
export function countDownload(
  kind: keyof typeof limiters,
  user: Pick<SessionUser, "id" | "role">,
): Response | null {
  if (user.role === "ADMIN") return null;
  const window = limiters[kind];
  if (window.count(user.id) >= window.max) {
    log.warn("rate_limited", { userId: user.id, download: kind });
    return refuse(429, {
      "Retry-After": String(Math.ceil(window.windowMs / 1000)),
    });
  }
  window.add(user.id);
  return null;
}
