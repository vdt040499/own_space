import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withIdleLimit } from "./idle-limit";

const LIMIT_MS = 1000;
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function source() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const cancelled = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    start: (given) => void (controller = given),
    cancel: cancelled,
  });
  return { body, controller, cancelled };
}

describe("withIdleLimit", () => {
  it("passes the bytes on, however slowly they are read", async () => {
    const { body, controller } = source();
    const reader = withIdleLimit(body, LIMIT_MS).getReader();
    controller.enqueue(new Uint8Array([1]));
    expect((await reader.read()).value).toEqual(new Uint8Array([1]));
    // The person downloading pauses for an hour.
    await vi.advanceTimersByTimeAsync(3_600_000);
    controller.enqueue(new Uint8Array([2]));
    expect((await reader.read()).value).toEqual(new Uint8Array([2]));
    controller.close();
    expect((await reader.read()).done).toBe(true);
  });

  it("fails and lets go when the sender is silent for too long", async () => {
    const { body, cancelled } = source();
    const read = withIdleLimit(body, LIMIT_MS).getReader().read();
    const failed = expect(read).rejects.toThrow("no data");
    await vi.advanceTimersByTimeAsync(LIMIT_MS);
    await failed;
    expect(cancelled).toHaveBeenCalledOnce();
  });

  it("tells the sender when the reader leaves", async () => {
    const { body, cancelled } = source();
    await withIdleLimit(body, LIMIT_MS).cancel();
    expect(cancelled).toHaveBeenCalledOnce();
  });
});
