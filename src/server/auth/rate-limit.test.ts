import { describe, expect, it } from "vitest";
import { createLoginLimiter } from "./rate-limit";

const OPTS = { maxFailures: 5, windowMs: 900_000 };

function setup() {
  let now = 1_000_000;
  const limiter = createLoginLimiter(OPTS, () => now);
  return {
    limiter,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe("login rate limiter", () => {
  it("blocks on the fifth failure, not before", () => {
    const { limiter } = setup();
    for (let i = 0; i < 4; i++) limiter.recordFailure("a|1");
    expect(limiter.isBlocked("a|1")).toBe(false);
    limiter.recordFailure("a|1");
    expect(limiter.isBlocked("a|1")).toBe(true);
  });

  it("does not block other keys", () => {
    const { limiter } = setup();
    for (let i = 0; i < 5; i++) limiter.recordFailure("a|1");
    expect(limiter.isBlocked("b|1")).toBe(false);
    expect(limiter.isBlocked("a|2")).toBe(false);
  });

  it("unblocks after the window passes", () => {
    const { limiter, advance } = setup();
    for (let i = 0; i < 5; i++) limiter.recordFailure("a|1");
    advance(OPTS.windowMs + 1);
    expect(limiter.isBlocked("a|1")).toBe(false);
  });

  it("reset unblocks at once", () => {
    const { limiter } = setup();
    for (let i = 0; i < 5; i++) limiter.recordFailure("a|1");
    limiter.reset("a|1");
    expect(limiter.isBlocked("a|1")).toBe(false);
  });

  it("forgets expired keys and caps how many keys it holds", () => {
    let now = 1_000_000;
    const limiter = createLoginLimiter(
      { maxFailures: 5, windowMs: 900_000, maxKeys: 3 },
      () => now,
    );
    for (let i = 0; i < 10; i++) limiter.recordFailure(`k${i}`);
    expect(limiter.size()).toBeLessThanOrEqual(3);

    now += 900_001;
    limiter.recordFailure("fresh");
    expect(limiter.size()).toBe(1);
  });
});
