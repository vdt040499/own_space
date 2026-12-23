import { describe, expect, it } from "vitest";
import { createSlidingWindow } from "./sliding-window";

const WINDOW_MS = 1000;

function clock() {
  let now = 0;
  return { now: () => now, advance: (ms: number) => (now += ms) };
}

describe("createSlidingWindow", () => {
  it("counts hits per key", () => {
    const window = createSlidingWindow({
      max: 3,
      windowMs: WINDOW_MS,
      maxKeys: 10,
    });
    window.add("a");
    window.add("a");
    window.add("b");
    expect(window.count("a")).toBe(2);
    expect(window.count("b")).toBe(1);
    expect(window.count("c")).toBe(0);
  });

  it("forgets hits older than the window", () => {
    const time = clock();
    const window = createSlidingWindow(
      { max: 3, windowMs: WINDOW_MS, maxKeys: 10 },
      time.now,
    );
    window.add("a");
    time.advance(WINDOW_MS / 2);
    window.add("a");
    time.advance(WINDOW_MS / 2 + 1);
    expect(window.count("a")).toBe(1);
    time.advance(WINDOW_MS);
    expect(window.count("a")).toBe(0);
    expect(window.size()).toBe(0);
  });

  it("never holds more than maxKeys", () => {
    const window = createSlidingWindow({
      max: 3,
      windowMs: WINDOW_MS,
      maxKeys: 2,
    });
    window.add("a");
    window.add("b");
    window.add("c");
    expect(window.size()).toBe(2);
    // The oldest key was dropped to make room.
    expect(window.count("a")).toBe(0);
    expect(window.count("c")).toBe(1);
  });

  it("reset forgets one key", () => {
    const window = createSlidingWindow({
      max: 3,
      windowMs: WINDOW_MS,
      maxKeys: 10,
    });
    window.add("a");
    window.reset("a");
    expect(window.count("a")).toBe(0);
  });

  it("exposes its max", () => {
    expect(
      createSlidingWindow({ max: 7, windowMs: WINDOW_MS, maxKeys: 10 }).max,
    ).toBe(7);
  });
});
