import { createSlidingWindow } from "@/server/rate-limit/sliding-window";
import { LOGIN_EMAIL_LIMIT, LOGIN_LIMIT, LOGIN_LIMIT_MAX_KEYS } from "./config";

export type LoginLimiterOptions = {
  maxFailures: number;
  windowMs: number;
  /** Most distinct keys to remember (default `LOGIN_LIMIT_MAX_KEYS`). */
  maxKeys?: number;
};

export type LoginLimiter = {
  isBlocked(key: string): boolean;
  recordFailure(key: string): void;
  reset(key: string): void;
  /** Number of keys currently remembered. */
  size(): number;
};

/**
 * Limiter for failed logins, built on the shared sliding window.
 *
 * @param now - Injectable clock for tests.
 */
export function createLoginLimiter(
  options: LoginLimiterOptions = LOGIN_LIMIT,
  now: () => number = Date.now,
): LoginLimiter {
  const window = createSlidingWindow(
    {
      max: options.maxFailures,
      windowMs: options.windowMs,
      maxKeys: options.maxKeys ?? LOGIN_LIMIT_MAX_KEYS,
    },
    now,
  );
  return {
    isBlocked: (key) => window.count(key) >= window.max,
    recordFailure: (key) => window.add(key),
    reset: (key) => window.reset(key),
    size: () => window.size(),
  };
}

export const loginLimiter = createLoginLimiter();
export const emailLoginLimiter = createLoginLimiter(LOGIN_EMAIL_LIMIT);
/** Wrong current passwords on the Account page, per user. */
export const passwordLimiter = createLoginLimiter();
