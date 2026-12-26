import "server-only";

/**
 * Passes a body on, and fails when its sender is silent for `limitMs`. Only
 * waiting for the sender counts: a slow or paused reader is no problem, so a
 * large file may take as long as it needs.
 */
export function withIdleLimit(
  body: ReadableStream<Uint8Array>,
  limitMs: number,
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        let timer: NodeJS.Timeout | undefined;
        const silent = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("no data")), limitMs);
        });
        try {
          const { done, value } = await Promise.race([reader.read(), silent]);
          if (done) controller.close();
          else controller.enqueue(value);
        } catch (error) {
          // Fails too when the connection broke, which is the same outcome.
          reader.cancel().catch(() => undefined);
          throw error;
        } finally {
          clearTimeout(timer);
        }
      },
      cancel: () => reader.cancel(),
    },
    // Read nothing before it is asked for.
    { highWaterMark: 0 },
  );
}
