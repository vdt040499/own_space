import { LOGIN_LIMIT } from "./config";

export type LoginLimiterOptions = { maxFailures: number; windowMs: number };

export type LoginLimiter = {
  isBlocked(key: string): boolean;
  recordFailure(key: string): void;
  reset(key: string): void;
};

/**
 * In-memory sliding-window limiter for failed logins. State is per process,
 * which is enough because the app runs as a single Node process.
 *
 * @param now - Injectable clock for tests.
 */
export function createLoginLimiter(
  options: LoginLimiterOptions = LOGIN_LIMIT,
  now: () => number = Date.now,
): LoginLimiter {
  const failures = new Map<string, number[]>();

  const recent = (key: string): number[] => {
    const cutoff = now() - options.windowMs;
    const list = (failures.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length === 0) failures.delete(key);
    else failures.set(key, list);
    return list;
  };

  return {
    isBlocked: (key) => recent(key).length >= options.maxFailures,
    recordFailure: (key) => {
      const list = recent(key);
      list.push(now());
      failures.set(key, list);
    },
    reset: (key) => {
      failures.delete(key);
    },
  };
}

export const loginLimiter = createLoginLimiter();
