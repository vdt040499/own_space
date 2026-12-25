import { vi } from "vitest";

/** An in-memory `localStorage`, enough for the code that keeps history. */
export class MemoryStorage {
  readonly items = new Map<string, string>();
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
}

/** Gives the test a fresh `localStorage` and `window`. Undo with `vi.unstubAllGlobals()`. */
export function stubBrowserStorage(): MemoryStorage {
  const storage = new MemoryStorage();
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", new EventTarget());
  return storage;
}
