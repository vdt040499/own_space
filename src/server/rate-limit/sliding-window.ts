export type SlidingWindowOptions = {
  /** Hits allowed per key inside one window. */
  max: number;
  windowMs: number;
  /** Most distinct keys to remember, so random keys cannot grow memory without bound. */
  maxKeys: number;
};

export type SlidingWindow = {
  readonly max: number;
  readonly windowMs: number;
  /** Hits for this key inside the current window. */
  count(key: string): number;
  add(key: string): void;
  reset(key: string): void;
  /** Forgets every key that starts with this text. */
  resetPrefix(prefix: string): void;
  /** Number of keys currently remembered. */
  size(): number;
};

/**
 * In-memory sliding-window counter. State is per process, which is enough
 * because the app runs as a single Node process.
 *
 * @param now - Injectable clock for tests.
 */
export function createSlidingWindow(
  options: SlidingWindowOptions,
  now: () => number = Date.now,
): SlidingWindow {
  const hits = new Map<string, number[]>();

  const recent = (key: string): number[] => {
    const cutoff = now() - options.windowMs;
    const list = (hits.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length === 0) hits.delete(key);
    else hits.set(key, list);
    return list;
  };

  /** Drops expired keys, then the oldest ones, until there is room for one more. */
  const makeRoom = (): void => {
    if (hits.size < options.maxKeys) return;
    for (const key of [...hits.keys()]) recent(key);
    // A Map iterates in insertion order, so the first keys are the oldest.
    for (const key of [...hits.keys()]) {
      if (hits.size < options.maxKeys) break;
      hits.delete(key);
    }
  };

  return {
    max: options.max,
    windowMs: options.windowMs,
    count: (key) => recent(key).length,
    add: (key) => {
      const list = recent(key);
      if (list.length === 0) makeRoom();
      list.push(now());
      hits.set(key, list);
    },
    reset: (key) => {
      hits.delete(key);
    },
    resetPrefix: (prefix) => {
      for (const key of [...hits.keys()]) {
        if (key.startsWith(prefix)) hits.delete(key);
      }
    },
    size: () => hits.size,
  };
}
