import {
  progressEntryInput,
  type ProgressEntryInput,
  type ProgressSyncResponse,
} from "./progress-schemas";
import {
  applyServerProgress,
  claimOldProgress,
  parseProgress,
  readProgress,
  recentProgress,
  replaceProgress,
  type ProgressMap,
} from "./reading-progress";
import { routes } from "./routes";

/**
 * What to send. The server refuses a request with one bad entry, so a damaged
 * one is left out here and cannot hold back the rest.
 */
export function toSyncEntries(all: ProgressMap): ProgressEntryInput[] {
  return recentProgress(all).flatMap(({ slug, entry }) => {
    const parsed = progressEntryInput.safeParse({ slug, ...entry });
    return parsed.success ? [parsed.data] : [];
  });
}

/** The answer as a map; anything malformed in it is dropped. */
function toProgressMap({ entries }: ProgressSyncResponse): ProgressMap {
  return parseProgress(
    JSON.stringify(
      Object.fromEntries(entries.map(({ slug, ...entry }) => [slug, entry])),
    ),
  );
}

/**
 * Copies this account's history to the server and takes over what other
 * devices saved. Failures are silent: the browser's copy keeps working, and
 * all of it goes along with the next request.
 *
 * @param account - From `progressAccount()`; null (the shared account) sends
 *   nothing.
 * @param send - Replaces `fetch` in tests.
 */
export async function syncProgress(
  account: string | null,
  send: typeof fetch = fetch,
): Promise<void> {
  if (account === null) return;
  claimOldProgress(account);
  const sent = readProgress(account);
  try {
    const response = await send(routes.progress, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accountId: account,
        entries: toSyncEntries(sent),
      }),
      // The request must survive the page being closed.
      keepalive: true,
      redirect: "manual",
    });
    if (!response.ok) return;
    const server = toProgressMap(
      (await response.json()) as ProgressSyncResponse,
    );
    // Read again: something may have been saved while we waited.
    replaceProgress(
      account,
      applyServerProgress(readProgress(account), sent, server),
    );
  } catch {
    // Offline, or not an answer from this site: try again next time.
  }
}

/**
 * Limits how often progress is sent while someone reads.
 *
 * @returns `saved()` to call after each save: it sends once, `intervalMs`
 *   after the first save. `flush()` sends now if something is waiting.
 */
export function createSyncTimer(
  send: () => void,
  intervalMs: number,
): { saved(): void; flush(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    timer = undefined;
    send();
  };
  return {
    saved() {
      timer ??= setTimeout(run, intervalMs);
    },
    flush() {
      if (timer === undefined) return;
      clearTimeout(timer);
      run();
    },
  };
}
