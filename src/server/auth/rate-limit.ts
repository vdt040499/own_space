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
 * In-memory sliding-window limiter for failed logins. State is per process,
 * which is enough because the app runs as a single Node process.
 *
 * @param now - Injectable clock for tests.
 */
export function createLoginLimiter(
  options: LoginLimiterOptions = LOGIN_LIMIT,
  now: () => number = Date.now,
): LoginLimiter {
  const maxKeys = options.maxKeys ?? LOGIN_LIMIT_MAX_KEYS;
  const failures = new Map<string, number[]>();

  const recent = (key: string): number[] => {
    const cutoff = now() - options.windowMs;
    const list = (failures.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length === 0) failures.delete(key);
    else failures.set(key, list);
    return list;
  };

  /** Drops expired keys, then the oldest ones, until there is room for one more. */
  const makeRoom = (): void => {
    if (failures.size < maxKeys) return;
    for (const key of [...failures.keys()]) recent(key);
    // A Map iterates in insertion order, so the first keys are the oldest.
    for (const key of [...failures.keys()]) {
      if (failures.size < maxKeys) break;
      failures.delete(key);
    }
  };

  return {
    isBlocked: (key) => recent(key).length >= options.maxFailures,
    recordFailure: (key) => {
      const list = recent(key);
      if (list.length === 0) makeRoom();
      list.push(now());
      failures.set(key, list);
    },
    reset: (key) => {
      failures.delete(key);
    },
    size: () => failures.size,
  };
}

export const loginLimiter = createLoginLimiter();
export const emailLoginLimiter = createLoginLimiter(LOGIN_EMAIL_LIMIT);
