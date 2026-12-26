const ONE_MINUTE_MS = 60_000;

/** Most distinct client keys each request limiter remembers. */
export const REQUEST_LIMIT_MAX_KEYS = 10_000;

/**
 * Requests per client IP. Pages are generous because one chapter plus
 * prefetches is many requests; images come from the CDN and do not count.
 */
export const REQUEST_LIMITS = {
  /** GET and HEAD: pages and RSC prefetches. */
  page: { max: 600, windowMs: ONE_MINUTE_MS },
  /** Any other method: server actions. */
  action: { max: 120, windowMs: ONE_MINUTE_MS },
  /** The Bunny webhook. */
  webhook: { max: 120, windowMs: ONE_MINUTE_MS },
  /** The import API, per sender. */
  import: { max: 120, windowMs: ONE_MINUTE_MS },
  /** New drafts through the import API, per device. */
  importDraft: { max: 60, windowMs: 60 * ONE_MINUTE_MS },
  /** Downloads, per account. The ADMIN has no limit. */
  downloadAlbum: { max: 10, windowMs: 60 * ONE_MINUTE_MS },
  downloadPhoto: { max: 300, windowMs: 60 * ONE_MINUTE_MS },
  /** Continuing a video after a break is a request of its own. */
  downloadVideo: { max: 30, windowMs: 60 * ONE_MINUTE_MS },
} as const;

/** Key for requests with no X-Forwarded-For in production. */
export const UNKNOWN_CLIENT = "unknown";
