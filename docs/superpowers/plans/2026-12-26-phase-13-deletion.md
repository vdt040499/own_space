# Phase 13: Deletion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner deletes a comic with all its chapters in one step, and every file that has to go from Backblaze B2 or Bunny is remembered until it is gone.

**Architecture:** A new table, `PendingDeletion`, lists files to delete. The transaction that removes the last reference to a file also lists it; right after the commit the app deletes the files and crosses them off; a job that runs every minute retries what is left. One module, `src/server/jobs/deletions.ts`, does all of this, and every place that deletes files today uses it.

**Tech Stack:** Next.js 16.5.3, React 19.3, Prisma 7.10.1 with PostgreSQL, Tailwind 4, Vitest 5, Playwright 1.66.

**Spec:** `docs/superpowers/specs/2026-12-26-deletion-design.md`

## Global Constraints

- One migration that only adds a table and its enum. No new dependency, no new environment variable.
- Times: the job may try a file 10 minutes after it was listed; after a failure it waits 5, 10, 20 … minutes, at most 6 hours, and never gives up. The job runs every minute and takes at most 100 files. 8 files at a time.
- The first pass after a deletion stops at its first failure. The job does not: one bad file must not hold up the others.
- The admin home mentions files that have been listed for more than one hour, and nothing otherwise.
- Store object keys and video ids, never URLs.
- All UI text is English and lives in `src/messages/en.ts`. Tailwind only, no inline styles. No `any`.
- Run `pnpm exec prettier --write` on the changed files before the checks of each task.
- Commit after each task on the branch `phase-13-deletion`, with the line `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>` at the end of the message. Do not push, do not deploy.

## Things that are easy to get wrong

1. **List files last in a transaction, after the rows have changed.** Two transactions that list the same file wait for each other. If one listed first and changed rows later, they could block each other for good, and PostgreSQL would stop one with an error.
2. **`runDeletions` and `discardFiles` never throw.** In the processors a throw after the commit would reach the `catch`, which deletes the new pages, although the chapter already uses them. The code below also keeps the first pass outside the `try`.
3. **Never list a file that a row still points to.** Listing means deleting.
4. **The first pass runs after the answer** (`startDeletions`). A test that looks at files must call `await waitForDeletions()` first.
5. **The delete button works before React has loaded.** The form then posts without asking. Today that loses one chapter or an album; after this phase it could lose a whole comic. So the button stays disabled until the page can ask (`useHydrated`). The spec does not name this; it follows from its goal that the question comes first.
6. **`pnpm test:db` and e2e share one database.** Never run them at the same time.
7. **Prisma's `skipDuplicates`** matters: an album's cover is also a photo's thumbnail, and a file may already be listed.

## Files

| File | Change |
|---|---|
| `prisma/schema.prisma`, `prisma/migrations/20261226210000_pending_deletions/` | `PendingDeletion`, `DeletionStore` |
| `src/server/jobs/deletions.ts` | New: list, delete, retry, count |
| `src/server/jobs/repeat.ts` | New: the timer that was `startVideoRecheck` |
| `src/server/jobs/video-sync.ts` | Loses the timer and `deleteVideoQuietly`; lists an unused video |
| `src/instrumentation.ts` | Starts the retry job |
| `src/server/admin/titles.ts` | `deleteTitle` takes chapters; `setCover` uses the list |
| `src/server/admin/chapters.ts` | `deleteChapter` locks the title; `createChapter` answers `not_found` when the comic goes meanwhile |
| `src/server/admin/genres.ts` | `isMissingParent` beside the other error checks |
| `src/server/admin/{photos,videos,release}.ts` | Use the list |
| `src/server/jobs/{chapter-processor,photo-processor,video-cover}.ts` | Use the list |
| `src/server/storage/delete-quietly.ts` | Deleted |
| `src/components/admin/use-hydrated.ts` | New: whether the page can ask |
| `src/components/admin/{title,chapter}-actions.tsx` | Delete only when the page can ask |
| `src/app/admin/titles/[id]/page.tsx`, `src/app/admin/page.tsx`, `src/messages/en.ts` | The question, and the line about leftover files |
| `test/clean-database.ts` and the `*.db.test.ts` files next to the code above | Tests |
| `e2e/deletion.spec.ts` (new), `e2e/admin-comics.spec.ts`, `e2e/prepare-database.ts` | End to end |
| `docs/deploy.md`, `CLAUDE.md`, `PLAN.md` | Documentation |

Every command below needs the right Node first:

```bash
export PATH="$HOME/.nvm/versions/node/v26.15.1/bin:$PATH"
```

---

### Task 1: The list, and the job that works it off

**Files:**
- Create: `prisma/migrations/20261226210000_pending_deletions/migration.sql`, `src/server/jobs/deletions.ts`, `src/server/jobs/repeat.ts`
- Modify: `prisma/schema.prisma`, `src/server/jobs/video-sync.ts`, `src/instrumentation.ts`, `test/clean-database.ts`
- Test: `src/server/jobs/deletions.db.test.ts`, `src/server/jobs/repeat.test.ts`, `src/server/jobs/video-sync.db.test.ts`

**Interfaces:**
- Consumes: `mapLimit(items, limit, fn)`, `log`, `StorageService.delete(bucket, key)`, `VideoService.delete(videoId)`.
- Produces, all from `@/server/jobs/deletions`:
  - `type StoredFile = { store: "private" | "public" | "video"; key: string | null | undefined }`
  - `type ListedFile = { store: DeletionStore; key: string; attempts: number }`
  - `interface DeletionDeps { db: PrismaClient; storage: StorageService; video?: VideoService; now?: () => Date }`
  - `listDeletions(tx: Prisma.TransactionClient, files: readonly StoredFile[], now?: Date): Promise<ListedFile[]>`
  - `runDeletions(listed: readonly ListedFile[], deps: DeletionDeps): Promise<void>`
  - `startDeletions(listed: readonly ListedFile[], deps: DeletionDeps): void`
  - `waitForDeletions(): Promise<void>`
  - `discardFiles(files: readonly StoredFile[], deps: DeletionDeps): Promise<void>`
  - `retryDeletions(deps: DeletionDeps): Promise<void>`
  - `countLeftoverFiles(db: PrismaClient, now?: Date): Promise<number>`
- Produces from `@/server/jobs/repeat`: `startRepeating(job: string, run: () => Promise<void>, seconds: number): () => void`

- [ ] **Step 1: Add the table**

At the end of `prisma/schema.prisma`:

```prisma
/// Where a file waiting for deletion is: a B2 bucket, or Bunny.
enum DeletionStore {
  PRIVATE
  PUBLIC
  VIDEO
}

/// A stored file that nothing refers to any more. Written by the transaction
/// that dropped it and removed once the file is gone, so a restart or a
/// provider that is down never leaves it behind (src/server/jobs/deletions.ts).
model PendingDeletion {
  id        String        @id @default(cuid())
  store     DeletionStore
  /// Object key or the provider's video id, never a URL.
  key       String
  /// Failed tries so far.
  attempts  Int           @default(0)
  nextTryAt DateTime
  createdAt DateTime      @default(now())

  @@unique([store, key])
  @@index([nextTryAt])
}
```

`prisma/migrations/20261226210000_pending_deletions/migration.sql`:

```sql
-- Files that have to be deleted from storage or from the video provider. Only adds a table.

-- CreateEnum
CREATE TYPE "DeletionStore" AS ENUM ('PRIVATE', 'PUBLIC', 'VIDEO');

-- CreateTable
CREATE TABLE "PendingDeletion" (
    "id" TEXT NOT NULL,
    "store" "DeletionStore" NOT NULL,
    "key" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextTryAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingDeletion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PendingDeletion_nextTryAt_idx" ON "PendingDeletion"("nextTryAt");

-- CreateIndex
CREATE UNIQUE INDEX "PendingDeletion_store_key_key" ON "PendingDeletion"("store", "key");
```

In `test/clean-database.ts`, before `await db.progress.deleteMany();`:

```ts
  await db.pendingDeletion.deleteMany();
```

Run: `pnpm exec prisma generate`
Expected: `Generated Prisma Client`.

- [ ] **Step 2: Write the failing tests**

`src/server/jobs/deletions.db.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { log } from "@/server/log";
import { StorageError, type StorageService } from "@/server/storage/types";
import { VideoError } from "@/server/video/types";
import { cleanDatabase } from "../../../test/clean-database";
import { fakeVideo } from "../../../test/fixtures/fake-video";
import {
  countLeftoverFiles,
  discardFiles,
  listDeletions,
  retryDeletions,
  runDeletions,
  startDeletions,
  waitForDeletions,
  type StoredFile,
} from "./deletions";

const MINUTE_MS = 60_000;
const NOW = new Date("2026-12-26T10:00:00Z");
const after = (minutes: number, from = NOW) =>
  new Date(from.getTime() + minutes * MINUTE_MS);

/** Asked to delete, in order, as "bucket/key". */
let asked: string[];
/** Names whose deletion fails. */
let broken: Set<string>;
let storage: StorageService;

beforeEach(async () => {
  await cleanDatabase(db);
  vi.spyOn(log, "error").mockImplementation(() => {});
  asked = [];
  broken = new Set();
  storage = {
    delete: async (bucket: string, key: string) => {
      asked.push(`${bucket}/${key}`);
      if (broken.has(`${bucket}/${key}`)) {
        throw new StorageError("request_failed");
      }
    },
  } as Partial<StorageService> as StorageService;
});
afterEach(() => vi.restoreAllMocks());

const deps = (now = NOW) => ({ db, storage, now: () => now });
const pages = (count: number): StoredFile[] =>
  Array.from({ length: count }, (_, n) => ({
    store: "public",
    key: `p${String(n).padStart(4, "0")}`,
  }));
const waiting = () =>
  db.pendingDeletion.findMany({ orderBy: [{ key: "asc" }, { store: "asc" }] });

describe("listDeletions", () => {
  it("lists each file once and leaves out empty keys", async () => {
    const files: StoredFile[] = [
      { store: "public", key: "cover" },
      { store: "public", key: "cover" },
      { store: "private", key: "cover" },
      { store: "video", key: null },
      { store: "private", key: undefined },
    ];
    expect(await listDeletions(db, files, NOW)).toHaveLength(2);
    // Listed again by someone else: still one row each.
    await listDeletions(db, files, NOW);
    expect(await waiting()).toMatchObject([
      { store: "PRIVATE", key: "cover", attempts: 0, nextTryAt: after(10) },
      { store: "PUBLIC", key: "cover", attempts: 0, nextTryAt: after(10) },
    ]);
  });

  it("takes the files of a very long comic", async () => {
    await listDeletions(db, pages(2500), NOW);
    expect(await db.pendingDeletion.count()).toBe(2500);
  });

  it("lists nothing when the transaction fails", async () => {
    await expect(
      db.$transaction(async (tx) => {
        await listDeletions(tx, pages(3), NOW);
        throw new Error("rolled back");
      }),
    ).rejects.toThrow("rolled back");
    expect(await waiting()).toEqual([]);
  });
});

describe("the first pass", () => {
  it("deletes the files where they are and empties the list", async () => {
    const video = fakeVideo();
    const listed = await listDeletions(
      db,
      [
        { store: "public", key: "a" },
        { store: "private", key: "b" },
        { store: "video", key: "v" },
      ],
      NOW,
    );
    startDeletions(listed, { ...deps(), video: video.service });
    await waitForDeletions();
    expect(asked.sort()).toEqual(["private/b", "public/a"]);
    expect(video.calls.deleted).toEqual(["v"]);
    expect(await waiting()).toEqual([]);
  });

  it("stops at a failure and leaves the rest to the job", async () => {
    const files = pages(30);
    for (const { key } of files) broken.add(`public/${key}`);
    await runDeletions(await listDeletions(db, files, NOW), deps());
    // Only those that were already running.
    expect(asked.length).toBeLessThanOrEqual(8);
    const rows = await waiting();
    expect(rows).toHaveLength(30);
    expect(rows[0]).toMatchObject({ attempts: 1, nextTryAt: after(5) });
    expect(rows[29]).toMatchObject({ attempts: 0, nextTryAt: after(10) });
  });
});

describe("discardFiles", () => {
  it("deletes files that never got a row", async () => {
    await discardFiles([{ store: "private", key: "new" }], deps());
    expect(asked).toEqual(["private/new"]);
    expect(await waiting()).toEqual([]);
  });

  it("remembers them when that fails", async () => {
    broken.add("private/new");
    await discardFiles([{ store: "private", key: "new" }], deps());
    expect(await waiting()).toMatchObject([{ key: "new", attempts: 1 }]);
  });

  it("still tries when the list cannot be written, and does not throw", async () => {
    const failing = db.$extends({
      query: {
        pendingDeletion: {
          createMany: () => Promise.reject(new Error("no space left")),
        },
      },
    }) as unknown as typeof db;
    await discardFiles([{ store: "public", key: "new" }], {
      ...deps(),
      db: failing,
    });
    expect(asked).toEqual(["public/new"]);
  });
});

describe("retryDeletions", () => {
  it("picks up what a restart left, but not before 10 minutes", async () => {
    await listDeletions(db, pages(2), NOW);
    await retryDeletions(deps(after(9)));
    expect(asked).toEqual([]);
    await retryDeletions(deps(after(10)));
    expect(asked.sort()).toEqual(["public/p0000", "public/p0001"]);
    expect(await waiting()).toEqual([]);
  });

  it("waits longer after every failure, up to 6 hours", async () => {
    broken.add("public/p0000");
    await listDeletions(db, pages(1), NOW);
    const waits: number[] = [];
    for (let turn = 0; turn < 9; turn++) {
      const [row] = await waiting();
      await retryDeletions(deps(row!.nextTryAt));
      const [next] = await waiting();
      waits.push(
        (next!.nextTryAt.getTime() - row!.nextTryAt.getTime()) / MINUTE_MS,
      );
    }
    expect(waits).toEqual([5, 10, 20, 40, 80, 160, 320, 360, 360]);
    expect(await waiting()).toMatchObject([{ attempts: 9 }]);
  });

  it("goes on after a file that fails", async () => {
    broken.add("public/p0000");
    await listDeletions(db, pages(20), NOW);
    await retryDeletions(deps(after(10)));
    expect(asked).toHaveLength(20);
    expect(await waiting()).toMatchObject([{ key: "p0000", attempts: 1 }]);
  });

  it("takes at most 100 files a turn, the longest waiting first", async () => {
    await listDeletions(db, pages(100), after(1));
    await listDeletions(db, [{ store: "public", key: "oldest" }], NOW);
    await retryDeletions(deps(after(30)));
    expect(asked).toHaveLength(100);
    expect(asked).toContain("public/oldest");
    expect(await waiting()).toHaveLength(1);
  });

  it("retries a video too", async () => {
    const video = fakeVideo();
    const remove = video.service.delete;
    video.service.delete = async () => {
      throw new VideoError("down");
    };
    const withVideo = (now: Date) => ({ ...deps(now), video: video.service });
    await discardFiles([{ store: "video", key: "v" }], withVideo(NOW));
    expect(await waiting()).toMatchObject([{ store: "VIDEO", attempts: 1 }]);
    video.service.delete = remove;
    await retryDeletions(withVideo(after(5)));
    expect(video.calls.deleted).toEqual(["v"]);
    expect(await waiting()).toEqual([]);
  });
});

describe("countLeftoverFiles", () => {
  it("counts files listed more than an hour ago", async () => {
    await listDeletions(db, pages(3), NOW);
    await db.pendingDeletion.updateMany({ data: { createdAt: NOW } });
    expect(await countLeftoverFiles(db, after(59))).toBe(0);
    expect(await countLeftoverFiles(db, after(61))).toBe(3);
  });
});
```

`src/server/jobs/repeat.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { log } from "@/server/log";
import { startRepeating } from "./repeat";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("startRepeating", () => {
  it("never runs two turns at once, and stops", async () => {
    let release = () => {};
    let runs = 0;
    const run = () => {
      runs += 1;
      return new Promise<void>((done) => (release = done));
    };
    const stop = startRepeating("test", run, 10);

    await vi.advanceTimersByTimeAsync(35_000);
    expect(runs).toBe(1);
    release();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(runs).toBe(2);

    release();
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(runs).toBe(2);
  });

  it("logs a turn that throws and runs again", async () => {
    const logged = vi.spyOn(log, "error").mockImplementation(() => {});
    let runs = 0;
    const stop = startRepeating(
      "test",
      async () => {
        runs += 1;
        throw new Error("boom");
      },
      10,
    );
    await vi.advanceTimersByTimeAsync(20_000);
    stop();
    expect(runs).toBe(2);
    expect(logged).toHaveBeenCalledWith(
      "job.turn_failed",
      expect.objectContaining({ job: "test" }),
    );
  });
});
```

In `src/server/jobs/video-sync.db.test.ts` remove the whole `describe("startVideoRecheck", …)` block, `startVideoRecheck` from the import, and `vi.useRealTimers();` from `afterEach` (nothing else there uses fake timers).

- [ ] **Step 3: Run the tests to see them fail**

Run side by side: `pnpm exec vitest run --project unit src/server/jobs/repeat.test.ts` and `pnpm test:db src/server/jobs/deletions.db.test.ts`
Expected: both FAIL, `Cannot find module './repeat'` and `'./deletions'`.

- [ ] **Step 4: Write the two modules**

`src/server/jobs/deletions.ts`:

```ts
import "server-only";
import type {
  DeletionStore,
  Prisma,
  PrismaClient,
} from "@/generated/prisma/client";
import { log } from "@/server/log";
import type { Bucket, StorageService } from "@/server/storage/types";
import type { VideoService } from "@/server/video/types";
import { mapLimit } from "./map-limit";

const MINUTE_MS = 60_000;
/** Files deleted at the same time. */
const CONCURRENCY = 8;
/** PostgreSQL limits the values of one statement; a comic has many pages. */
const ROWS_PER_INSERT = 1000;
/** Files the periodic job takes in one turn. */
const FILES_PER_TURN = 100;
/** The first pass gets this long before the periodic job steps in. */
const FIRST_PASS_MS = 10 * MINUTE_MS;
const FIRST_WAIT_MS = 5 * MINUTE_MS;
const LONGEST_WAIT_MS = 360 * MINUTE_MS;
/** A file listed for longer than this is worth telling the owner about. */
const LEFTOVER_MS = 60 * MINUTE_MS;

const STORES = {
  private: "PRIVATE",
  public: "PUBLIC",
  video: "VIDEO",
} as const satisfies Record<Bucket | "video", DeletionStore>;

/** A file in a bucket or a video at the provider. Without a key: nothing. */
export type StoredFile = {
  store: keyof typeof STORES;
  key: string | null | undefined;
};

/** A file on the list. `attempts` is how often deleting it has failed. */
export type ListedFile = {
  store: DeletionStore;
  key: string;
  attempts: number;
};

export interface DeletionDeps {
  db: PrismaClient;
  storage: StorageService;
  /** Needed only where videos are deleted. */
  video?: VideoService;
  now?: () => Date;
}

/** Without empty keys, and each file once: an album's cover is also a photo. */
function toListed(files: readonly StoredFile[]): ListedFile[] {
  const listed = new Map<string, ListedFile>();
  for (const { store, key } of files) {
    if (!key) continue;
    listed.set(`${store}:${key}`, { store: STORES[store], key, attempts: 0 });
  }
  return [...listed.values()];
}

/**
 * Writes files on the list of files to delete. Call it in the transaction that
 * drops the last reference to them, **after** the rows have changed: then two
 * transactions always take their locks in the same order. Pass the result to
 * `startDeletions` or `runDeletions` once the transaction has committed.
 *
 * Never list a file that a row still points to.
 */
export async function listDeletions(
  tx: Prisma.TransactionClient,
  files: readonly StoredFile[],
  now: Date = new Date(),
): Promise<ListedFile[]> {
  const listed = toListed(files);
  const nextTryAt = new Date(now.getTime() + FIRST_PASS_MS);
  for (let start = 0; start < listed.length; start += ROWS_PER_INSERT) {
    await tx.pendingDeletion.createMany({
      data: listed
        .slice(start, start + ROWS_PER_INSERT)
        .map(({ store, key }) => ({ store, key, nextTryAt })),
      skipDuplicates: true,
    });
  }
  return listed;
}

/** A missing file or video is not an error, so deleting twice is safe. */
async function deleteStored(
  { store, key }: ListedFile,
  { storage, video }: DeletionDeps,
): Promise<void> {
  if (store === "PRIVATE") return storage.delete("private", key);
  if (store === "PUBLIC") return storage.delete("public", key);
  if (!video) throw new Error("no video service to delete a video with");
  return video.delete(key);
}

/**
 * Deletes one file and crosses it off, or notes the failure and when to try
 * again. Never throws.
 *
 * @returns Whether the file is gone.
 */
async function tryDelete(
  file: ListedFile,
  deps: DeletionDeps,
): Promise<boolean> {
  const { store, key, attempts } = file;
  const where = { store, key };
  try {
    await deleteStored(file, deps);
    await deps.db.pendingDeletion.deleteMany({ where });
    return true;
  } catch (error) {
    log.error("deletion.failed", { ...where, attempts: attempts + 1, error });
  }
  const wait = Math.min(FIRST_WAIT_MS * 2 ** attempts, LONGEST_WAIT_MS);
  const now = deps.now?.() ?? new Date();
  try {
    await deps.db.pendingDeletion.updateMany({
      where,
      data: {
        attempts: { increment: 1 },
        nextTryAt: new Date(now.getTime() + wait),
      },
    });
  } catch (error) {
    // The row keeps its earlier time, so the job tries again anyway.
    log.error("deletion.not_noted", { ...where, error });
  }
  return false;
}

/**
 * Deletes files that have just been listed. After a failure no new file is
 * started: storage is probably down, and the periodic job does the rest.
 * Never throws.
 */
export async function runDeletions(
  listed: readonly ListedFile[],
  deps: DeletionDeps,
): Promise<void> {
  let failed = false;
  await mapLimit(listed, CONCURRENCY, async (file) => {
    if (!failed && !(await tryDelete(file, deps))) failed = true;
  });
}

const running = new Set<Promise<void>>();

/** Like `runDeletions`, but nobody waits: a big comic takes minutes. */
export function startDeletions(
  listed: readonly ListedFile[],
  deps: DeletionDeps,
): void {
  const run: Promise<void> = runDeletions(listed, deps).finally(() =>
    running.delete(run),
  );
  running.add(run);
}

/** Resolves when every started deletion has finished. For tests. */
export async function waitForDeletions(): Promise<void> {
  while (running.size > 0) await Promise.all(running);
}

/**
 * Deletes files that were stored but never got a row, such as the pages of a
 * job that failed. Never throws, so it is safe in `catch` and `finally`.
 */
export async function discardFiles(
  files: readonly StoredFile[],
  deps: DeletionDeps,
): Promise<void> {
  let listed = toListed(files);
  try {
    listed = await listDeletions(deps.db, files, deps.now?.());
  } catch (error) {
    log.error("deletion.not_listed", { count: listed.length, error });
  }
  await runDeletions(listed, deps);
}

/**
 * One turn of the periodic job: tries the files whose time has come, the
 * longest waiting first. A file that fails does not stop the others.
 */
export async function retryDeletions(deps: DeletionDeps): Promise<void> {
  const due = await deps.db.pendingDeletion.findMany({
    where: { nextTryAt: { lte: deps.now?.() ?? new Date() } },
    orderBy: { nextTryAt: "asc" },
    take: FILES_PER_TURN,
    select: { store: true, key: true, attempts: true },
  });
  await mapLimit(due, CONCURRENCY, (file) => tryDelete(file, deps));
}

/** Files that should have been gone for a while. */
export function countLeftoverFiles(
  db: PrismaClient,
  now: Date = new Date(),
): Promise<number> {
  return db.pendingDeletion.count({
    where: { createdAt: { lt: new Date(now.getTime() - LEFTOVER_MS) } },
  });
}
```

`src/server/jobs/repeat.ts`:

```ts
import "server-only";
import { log } from "@/server/log";

/**
 * Calls `run` every `seconds`, skipping a turn while the last one is going. A
 * turn that throws is logged under the name `job`, and the next one runs.
 *
 * @returns Stops the timer.
 */
export function startRepeating(
  job: string,
  run: () => Promise<void>,
  seconds: number,
): () => void {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await run();
    } catch (error) {
      log.error("job.turn_failed", { job, error });
    } finally {
      running = false;
    }
  }, seconds * 1000);
  // Do not keep the process alive just for this.
  timer.unref?.();
  return () => clearInterval(timer);
}
```

In `src/server/jobs/video-sync.ts` delete `startVideoRecheck` with its comment (everything after `recheckVideos`).

- [ ] **Step 5: Start the job with the server**

In `src/instrumentation.ts`, add to the comment at the top, after the line that ends in "missing video covers.":

```ts
 * - Files that could not be deleted are tried again on a second timer.
```

and replace everything from `const [{ env }, { getVideoService }` to the end of `sync.startVideoRecheck(…);` with:

```ts
    const [
      { env },
      { getVideoService },
      { getStorage },
      sync,
      deletions,
      { startRepeating },
    ] = await Promise.all([
      import("@/server/env"),
      import("@/server/video"),
      import("@/server/storage"),
      import("@/server/jobs/video-sync"),
      import("@/server/jobs/deletions"),
      import("@/server/jobs/repeat"),
    ]);
    const services = () => ({
      db,
      video: getVideoService(),
      storage: getStorage(),
    });
    startRepeating(
      "video.recheck",
      () => sync.recheckVideos(services()),
      env.VIDEO_RECHECK_SECONDS,
    );
    startRepeating(
      "deletion.retry",
      () => deletions.retryDeletions(services()),
      DELETION_RETRY_SECONDS,
    );
```

with this above `register`'s comment:

```ts
/** How often files that are still to be deleted are looked for. */
const DELETION_RETRY_SECONDS = 60;

```

- [ ] **Step 6: Run the checks**

Run side by side: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test`, `pnpm test:db`
Expected: all pass.

Then compare the migrated test database with the schema:

```bash
DATABASE_URL="$(node -e 'require("dotenv").config({quiet:true});process.stdout.write(process.env.TEST_DATABASE_URL)')" \
  pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script | grep -i "deletion" || echo "no difference for the new table"
```

Expected: `no difference for the new table`.

- [ ] **Step 7: Commit**

```bash
git add prisma src/server/jobs src/instrumentation.ts test/clean-database.ts && git commit -m "feat: keep a list of files to delete and retry it every minute"
```

---

### Task 2: Admin actions use the list, and a comic goes with its chapters

**Files:**
- Modify: `src/server/admin/titles.ts`, `chapters.ts`, `photos.ts`, `videos.ts`, `release.ts`, `genres.ts`
- Test: `src/server/admin/{titles,chapters,photos,videos,release}.db.test.ts`, `src/server/import/drafts.db.test.ts`, `src/server/jobs/photo-processor.db.test.ts`

**Interfaces:**
- Consumes: everything from Task 1.
- Produces: `chapterFiles(title: { ownerOnly: boolean }, chapter: { sourceKeys: string[]; pages: { imageKey: string }[] }): StoredFile[]` from `./chapters`; `photoFiles(title, photo): StoredFile[]` from `./photos` (same name, new shape); `isMissingParent(error: unknown): boolean` from `./genres`. The signatures of `deleteTitle`, `deleteChapter`, `deletePhoto`, `setCover`, `prepareVideoUpload`, `fillAlbum` and `releaseTitle` stay as they are.

- [ ] **Step 1: Write the failing tests**

**All five admin test files.** Import `waitForDeletions` from `@/server/jobs/deletions` and replace `afterEach(() => rm(root, { recursive: true, force: true }));` with:

```ts
afterEach(async () => {
  // Nothing stays on the list when storage works.
  await waitForDeletions();
  expect(await db.pendingDeletion.count()).toBe(0);
  await rm(root, { recursive: true, force: true });
});
```

**`titles.db.test.ts`.** Import `log` from `@/server/log`, `retryDeletions` beside `waitForDeletions`, and `StorageError` beside `type StorageService`. Replace the whole `describe("deleteTitle", …)` with:

```ts
describe("deleteTitle", () => {
  type File = { bucket: "private" | "public"; key: string };

  /** A comic with a cover and a ready, a failed and a processing chapter. */
  async function makeComic(slug: string, ownerOnly = false) {
    const { id } = await makeTitle({ name: slug, slug });
    const bucket = ownerOnly ? "private" : "public";
    const cover = `covers/${id}/c.webp`;
    const pages = [1, 2].map((n) => `comics/${id}/ready/${n}.webp`);
    const failed = `uploads/${id}/failed.png`;
    const processing = `uploads/${id}/processing.png`;
    await db.title.update({
      where: { id },
      data: {
        ownerOnly,
        status: ownerOnly ? "DRAFT" : "PUBLISHED",
        coverKey: cover,
        chapters: {
          create: [
            {
              number: 1,
              status: "READY",
              pages: {
                create: pages.map((imageKey, index) => ({
                  position: index + 1,
                  imageKey,
                  width: 1,
                  height: 1,
                })),
              },
            },
            { number: 2, status: "FAILED", sourceKeys: [failed] },
            { number: 3, status: "PROCESSING", sourceKeys: [processing] },
          ],
        },
      },
    });
    const files: File[] = [
      ...[cover, ...pages].map((key) => ({ bucket, key }) as const),
      ...[failed, processing].map(
        (key) => ({ bucket: "private", key }) as const,
      ),
    ];
    for (const file of files) {
      await storage.put(
        file.bucket,
        file.key,
        Buffer.from("x"),
        "application/octet-stream",
      );
    }
    return { id, files };
  }
  async function stored(files: File[]): Promise<string[]> {
    const found: string[] = [];
    for (const { bucket, key } of files) {
      if (await storage.head(bucket, key)) found.push(key);
    }
    return found;
  }
  const remove = (id: string) =>
    deleteTitle(id, db, storage, fakeVideo().service);

  it.each([
    ["a published comic", false],
    ["an owner-only comic", true],
  ])("deletes %s with all its chapters and files", async (_name, mark) => {
    const comic = await makeComic("one", mark);
    const other = await makeComic("two", mark);
    expect(await stored(comic.files)).toHaveLength(5);

    expect(await remove(comic.id)).toEqual({ ok: true, data: null });
    expect(await db.title.findMany({ select: { id: true } })).toEqual([
      { id: other.id },
    ]);
    expect(await db.chapter.count()).toBe(3);
    expect(await db.page.count()).toBe(2);

    await waitForDeletions();
    expect(await stored(comic.files)).toEqual([]);
    expect(await stored(other.files)).toHaveLength(5);
  });

  it("reports a missing title", async () => {
    expect(await remove("missing")).toEqual({ ok: false, error: "not_found" });
  });

  it("remembers files that storage could not delete", async () => {
    vi.spyOn(log, "error").mockImplementation(() => {});
    const { id, files } = await makeComic("one");
    const broken = vi
      .spyOn(storage, "delete")
      .mockRejectedValue(new StorageError("request_failed"));
    expect(await remove(id)).toMatchObject({ ok: true });
    await waitForDeletions();
    expect(await db.title.count()).toBe(0);
    expect(await db.pendingDeletion.count()).toBe(5);

    broken.mockRestore();
    const later = new Date(Date.now() + 11 * 60_000);
    await retryDeletions({ db, storage, now: () => later });
    expect(await stored(files)).toEqual([]);
  });

  it("deletes nothing when the rows cannot be deleted", async () => {
    const { id, files } = await makeComic("one");
    const failing = db.$extends({
      query: {
        pendingDeletion: {
          createMany: () => Promise.reject(new Error("no space left")),
        },
      },
    }) as unknown as typeof db;
    await expect(
      deleteTitle(id, failing, storage, fakeVideo().service),
    ).rejects.toThrow("no space left");
    expect(await db.title.count()).toBe(1);
    expect(await db.chapter.count()).toBe(3);
    expect(await stored(files)).toHaveLength(5);
  });
});
```

In `describe("setCover", …)`, add `await waitForDeletions();` at three places, each before the first `storage.head` that expects `null`:
- "converts a real PNG …": after `expect(result).toMatchObject({ ok: true });`
- "keeps the covers of an owner-only title private": after `const second = await set();`, and after `await deleteTitle(…);`
- "replaces an older cover …": after `expect(second).not.toBe(first);`

In "is deleted with its photos and their files", replace the comment and the `vi.waitFor` with:

```ts
    await waitForDeletions();
    for (const key of files) {
      expect(await storage.head("public", key)).toBeNull();
    }
    expect(await storage.head("private", "uploads/o")).toBeNull();
```

**`chapters.db.test.ts`.** Import `lockTitle` from `./lock-title`. In `describe("createChapter", …)` add:

```ts
  it("reports a comic that is deleted at the same moment", async () => {
    const title = await makeTitle();
    let waiting: ReturnType<typeof createChapter> | undefined;
    await db.$transaction(async (tx) => {
      await lockTitle(tx, title.id);
      waiting = createChapter({ titleId: title.id, number: 1 }, db);
      // Long enough for the request to find the title and wait for the lock.
      await new Promise((resolve) => setTimeout(resolve, 300));
      await tx.title.delete({ where: { id: title.id } });
    });
    expect(await waiting).toEqual({ ok: false, error: "not_found" });
  });
```

In `describe("deleteChapter", …)` replace the comment and the `expect.poll` with:

```ts
    await waitForDeletions();
    expect(await storage.head(bucket, imageKey)).toBeNull();
```

and add:

```ts
  it("deletes a chapter once when asked twice", async () => {
    const { id } = await makeChapter("FAILED");
    const results = await Promise.all([
      deleteChapter(id, db, storage),
      deleteChapter(id, db, storage),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results).toContainEqual({ ok: false, error: "not_found" });
  });
```

**`photos.db.test.ts`.** In "deletes the photo with its files", add `await waitForDeletions();` after `expect(await order(album.id)).toEqual(["p2"]);`.

**`videos.db.test.ts`.** Replace `prepare` with:

```ts
const prepare = async (id: string) => {
  const result = await prepareVideoUpload(
    id,
    db,
    video.service,
    localStorage(),
  );
  await waitForDeletions();
  return result;
};
```

In both tests of `describe("deleting a video title", …)` add `await waitForDeletions();` right before the first look at `video.videos` or `video.calls`.

**`release.db.test.ts`.** In the helper `files(bucket)`, add `await waitForDeletions();` as its first line.

**`drafts.db.test.ts`.** Import `waitForDeletions`; in "names the photo that failed, and takes all of them again" add `await waitForDeletions();` after `expect(row.coverKey).toBeNull();`.

**`photo-processor.db.test.ts`.** Import `waitForDeletions` from `./deletions`; add `await waitForDeletions();` after `await deletePhoto({ id }, db, storage);`.

- [ ] **Step 2: Run the tests to see them fail**

Run: `pnpm test:db src/server/admin`
Expected: FAIL. "deletes a published comic with all its chapters and files" gets `{ ok: false, error: "conflict" }`; "reports a comic that is deleted at the same moment" throws a foreign key error; "deletes a chapter once when asked twice" throws "record not found".

- [ ] **Step 3: Chapters**

In `src/server/admin/genres.ts`, at the end:

```ts
const FOREIGN_KEY_VIOLATION = "P2003";

/** True when a new row points to a row that is gone. */
export function isMissingParent(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === FOREIGN_KEY_VIOLATION
  );
}
```

In `src/server/admin/chapters.ts`:
- replace the import of `deleteQuietly` with

```ts
import {
  listDeletions,
  startDeletions,
  type StoredFile,
} from "@/server/jobs/deletions";
```

- import `isMissingParent` from `./genres` and `lockTitle` from `./lock-title`
- in `createChapter`, before `throw error;`:

```ts
    // The comic was deleted after it was found above.
    if (isMissingParent(error)) return { ok: false, error: "not_found" };
```

- replace `deleteChapter` and its comment with:

```ts
/** Everything stored for one chapter, whatever its status. */
export function chapterFiles(
  title: { ownerOnly: boolean },
  chapter: { sourceKeys: string[]; pages: { imageKey: string }[] },
): StoredFile[] {
  const store = imageBucket(title);
  return [
    ...chapter.sourceKeys.map((key) => ({ store: "private", key }) as const),
    ...chapter.pages.map((page) => ({ store, key: page.imageKey })),
  ];
}

/**
 * Deletes a chapter in any status. The rows go at once; the stored files go
 * after the answer. Under the title's lock nothing can take off "Only me" and
 * move the pages meanwhile.
 */
export async function deleteChapter(
  id: string,
  db: PrismaClient,
  storage: StorageService,
): Promise<ActionResult<{ titleId: string }>> {
  const deleted = await db.$transaction(async (tx) => {
    const found = await tx.chapter.findUnique({
      where: { id },
      select: { titleId: true },
    });
    if (!found) return null;
    await lockTitle(tx, found.titleId);
    const chapter = await tx.chapter.findUnique({
      where: { id },
      select: {
        sourceKeys: true,
        title: { select: { ownerOnly: true } },
        pages: { select: { imageKey: true } },
      },
    });
    // Deleted while this waited for the lock.
    if (!chapter) return null;
    await tx.chapter.delete({ where: { id } });
    const files = chapterFiles(chapter.title, chapter);
    return { ...found, listed: await listDeletions(tx, files) };
  });
  if (!deleted) return { ok: false, error: "not_found" };
  startDeletions(deleted.listed, { db, storage });
  return { ok: true, data: { titleId: deleted.titleId } };
}
```

- [ ] **Step 4: Photos**

In `src/server/admin/photos.ts`:
- delete `DELETE_CONCURRENCY` with its comment, the type `StoredFile`, `deletePhotoFiles` with its comment, and the imports of `mapLimit`, `deleteQuietly` and the type `Bucket`
- add

```ts
import {
  listDeletions,
  startDeletions,
  type StoredFile,
} from "@/server/jobs/deletions";
```

- the body of `photoFiles` becomes

```ts
  const store = imageBucket(title);
  return [
    { store: "private", key: photo.sourceKey },
    { store, key: photo.imageKey },
    { store, key: photo.thumbKey },
  ];
```

- in `fillAlbum`, the transaction ends with

```ts
    const files = old.flatMap((photo) => photoFiles(album, photo));
    return { added, listed: await listDeletions(tx, files) };
```

  and `await deletePhotoFiles(storage, result.files);` becomes `startDeletions(result.listed, { db, storage });`
- `deletePhoto` becomes

```ts
  const result = await withLockedPhoto(id, db, async (photo, tx) => {
    if (await isLastForReaders(photo, tx)) {
      return { ok: false, error: "last_photo" };
    }
    await tx.photo.delete({ where: { id } });
    await forgetCover(photo, tx);
    const listed = await listDeletions(tx, photoFiles(photo.title, photo));
    return { ok: true, data: { titleId: photo.titleId, listed } };
  });
  if (!result.ok) return result;
  const { titleId, listed } = result.data;
  startDeletions(listed, { db, storage });
  return { ok: true, data: { titleId } };
```

- [ ] **Step 5: Titles**

In `src/server/admin/titles.ts`:
- remove the imports of `deleteQuietly` and `deleteVideoQuietly`; import `chapterFiles` from `./chapters`, only `photoFiles` from `./photos`, and `discardFiles`, `listDeletions`, `startDeletions` from `@/server/jobs/deletions`
- below `COVER_CONTENT_TYPE`:

```ts
/** A long comic has thousands of pages to list and to delete. */
const DELETE_TIMEOUT_MS = 60_000;
```

- replace `deleteTitle` and its comment with:

```ts
/**
 * Deletes a title in any status with all that belongs to it: chapters and
 * pages, photos, or the video. The rows go at once; the stored files and the
 * provider's video go after the answer.
 */
export async function deleteTitle(
  id: string,
  db: PrismaClient,
  storage: StorageService,
  video: VideoService,
): Promise<ActionResult<null>> {
  // Under the lock nothing can attach a chapter, a photo or a new video between
  // reading what belongs to the title and deleting its row.
  const listed = await db.$transaction(
    async (tx) => {
      await lockTitle(tx, id);
      const title = await tx.title.findUnique({
        where: { id },
        select: {
          coverKey: true,
          ownerOnly: true,
          video: { select: { bunnyVideoId: true } },
          photos: {
            select: { sourceKey: true, imageKey: true, thumbKey: true },
          },
          chapters: {
            select: {
              sourceKeys: true,
              pages: { select: { imageKey: true } },
            },
          },
        },
      });
      if (!title) return null;
      await tx.title.delete({ where: { id } });
      return listDeletions(tx, [
        { store: imageBucket(title), key: title.coverKey },
        { store: "video", key: title.video?.bunnyVideoId },
        ...title.photos.flatMap((photo) => photoFiles(title, photo)),
        ...title.chapters.flatMap((chapter) => chapterFiles(title, chapter)),
      ]);
    },
    { timeout: DELETE_TIMEOUT_MS },
  );
  if (!listed) return { ok: false, error: "not_found" };
  startDeletions(listed, { db, storage, video });
  return { ok: true, data: null };
}
```

- in `setCover`, before the `try`:

```ts
  const deps = { db, storage };
  const original = { store: "private", key: uploadKey } as const;
```

  Rename the local `const original = await storage.get(…)` to `const uploaded` and pass `uploaded` to `convertCover`. Both `await deleteQuietly(storage, "private", uploadKey);` in the "too large or missing" branch and in the `ImageError` branch become `await discardFiles([original], deps);`. Everything from the comment `// If others may see the title by now` to the successful `return` becomes:

```ts
    const listed = await db.$transaction(async (tx) => {
      await lockTitle(tx, titleId);
      // If others may see the title by now, the cover is in the wrong bucket.
      const now = await tx.title.findUnique({
        where: { id: titleId, ownerOnly },
        select: { coverKey: true },
      });
      if (!now) return null;
      await tx.title.update({
        where: { id: titleId },
        data: { coverKey: newKey },
      });
      return listDeletions(tx, [
        { store: bucket, key: now.coverKey },
        original,
      ]);
    });
    if (!listed) {
      await discardFiles([{ store: bucket, key: newKey }], deps);
      return { ok: false, error: "wrong_status" };
    }
    startDeletions(listed, deps);
    return { ok: true, data: { coverKey: newKey } };
```

  and `coverKey: true` leaves the first `select`, which nothing reads any more.

- [ ] **Step 6: Videos**

In `src/server/admin/videos.ts` replace the imports of `deleteVideoQuietly` and `deleteQuietly` with:

```ts
import {
  discardFiles,
  listDeletions,
  startDeletions,
  type ListedFile,
} from "@/server/jobs/deletions";
```

and everything from `// Claim the row only if nothing changed` to the successful `return` with:

```ts
    // Claim the row only if nothing changed while the video was being made.
    const deps = { db, storage, video };
    let listed: ListedFile[] | null = null;
    try {
      listed = await db.$transaction(async (tx) => {
        // Publishing takes the same lock, so it cannot slip in between.
        await lockTitle(tx, titleId);
        const title = await tx.title.findUnique({
          where: { id: titleId, status: "DRAFT" },
          select: { coverKey: true, ownerOnly: true },
        });
        if (!title) return null;
        const changed = await tx.video.updateMany({
          where: { titleId, bunnyVideoId, status },
          data: {
            bunnyVideoId: videoId,
            status: "DRAFT",
            error: null,
            durationSec: null,
          },
        });
        if (changed.count === 0) return null;
        const { coverKey } = title;
        const oldCover = coverKey && isAutoCoverKey(coverKey) ? coverKey : null;
        if (oldCover) {
          await tx.title.update({
            where: { id: titleId },
            data: { coverKey: null },
          });
        }
        return listDeletions(tx, [
          { store: "video", key: bunnyVideoId },
          { store: imageBucket(title), key: oldCover },
        ]);
      });
    } finally {
      if (!listed) await discardFiles([{ store: "video", key: videoId }], deps);
    }
    if (!listed) return { ok: false, error: "wrong_status" };
    startDeletions(listed, deps);
    return { ok: true, data: { videoId, ...video.signUpload(videoId) } };
```

The cover's bucket now comes from the locked row, not from the row read before the video was made. `ownerOnly: true` leaves the first `include`, which nothing reads any more.

- [ ] **Step 7: Taking off "Only me"**

In `src/server/admin/release.ts` replace the import of `deleteQuietly` with:

```ts
import {
  discardFiles,
  listDeletions,
  startDeletions,
  type ListedFile,
} from "@/server/jobs/deletions";
```

In `releaseTitle`: delete the helper `remove`; `let released = false;` becomes

```ts
  const deps = { db, storage };
  /** The private files, listed once the title uses the public ones. */
  let listed: ListedFile[] | null = null;
```

`released = await db.$transaction(` becomes `listed = await db.$transaction(`; inside it `return false;` becomes `return null;` and `return true;` becomes

```ts
        return listDeletions(
          tx,
          moves.map(({ from }) => ({ store: PRIVATE, key: from })),
        );
```

The `finally` block and all that follows become:

```ts
  } finally {
    if (!listed) {
      await discardFiles(
        moves.map(({ to }) => ({ store: PUBLIC, key: to })),
        deps,
      );
    }
  }
  if (!listed) return { ok: false, error: "wrong_status" };
  startDeletions(listed, deps);
  return { ok: true, data: null };
}
```

- [ ] **Step 8: Run the checks**

Run side by side: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test`, `pnpm test:db`
Expected: all pass.

- [ ] **Step 9: Commit**

```bash
git add src && git commit -m "feat: delete a comic with its chapters, and never forget a file"
```

---

### Task 3: Background jobs use the list

**Files:**
- Modify: `src/server/jobs/chapter-processor.ts`, `photo-processor.ts`, `video-cover.ts`, `video-sync.ts`
- Delete: `src/server/storage/delete-quietly.ts`
- Test: `src/server/jobs/{chapter-processor,photo-processor,video-cover,video-sync}.db.test.ts`

**Interfaces:**
- Consumes: `discardFiles`, `listDeletions`, `runDeletions`, `ListedFile` from Task 1; `deleteTitle` from Task 2.
- Produces: nothing new. The signatures of the jobs stay as they are.

- [ ] **Step 1: Write the failing tests**

`chapter-processor.db.test.ts`: import `deleteTitle` from `@/server/admin/titles`, `StorageError` beside `type StorageService`, `fakeVideo` from the fixtures and `waitForDeletions` from `./deletions`. In `describe("processChapter", …)` add:

```ts
  it("leaves nothing behind when its comic is deleted meanwhile", async () => {
    const { title, chapter } = await setup();
    const key = await upload(
      chapter.id,
      await makeImage({ width: 100, height: 100 }),
    );
    await start(chapter.id, [key]);
    const put = storage.put.bind(storage);
    vi.spyOn(storage, "put").mockImplementation(async (...args) => {
      await put(...args);
      await deleteTitle(title.id, db, storage, fakeVideo().service);
    });
    await processChapter(chapter.id, processorDeps());
    await waitForDeletions();
    expect(await db.title.count()).toBe(0);
    expect((await publicFiles()).filter((f) => f.endsWith(".webp"))).toEqual(
      [],
    );
    expect(await storage.head("private", key)).toBeNull();
    expect(await db.pendingDeletion.count()).toBe(0);
  });

  it("stays READY and remembers the originals when storage cannot delete", async () => {
    vi.spyOn(log, "error").mockImplementation(() => {});
    const { chapter } = await setup();
    const key = await upload(
      chapter.id,
      await makeImage({ width: 100, height: 100 }),
    );
    await start(chapter.id, [key]);
    vi.spyOn(storage, "delete").mockRejectedValue(
      new StorageError("request_failed"),
    );
    await processChapter(chapter.id, processorDeps());
    const row = await db.chapter.findUniqueOrThrow({
      where: { id: chapter.id },
      include: { pages: true },
    });
    expect(row.status).toBe("READY");
    expect(
      await storage.head("public", row.pages[0]!.imageKey),
    ).not.toBeNull();
    expect(
      await db.pendingDeletion.findMany({ select: { store: true, key: true } }),
    ).toEqual([{ store: "PRIVATE", key }]);
  });

  it("remembers pages it wrote for nothing when storage cannot delete", async () => {
    vi.spyOn(log, "error").mockImplementation(() => {});
    const { chapter } = await setup();
    const bytes = await makeImage({ width: 100, height: 100 });
    await start(chapter.id, [await upload(chapter.id, bytes)]);
    const put = storage.put.bind(storage);
    vi.spyOn(storage, "put").mockImplementation(async (...args) => {
      await put(...args);
      await db.chapter.delete({ where: { id: chapter.id } });
    });
    vi.spyOn(storage, "delete").mockRejectedValue(
      new StorageError("request_failed"),
    );
    await processChapter(chapter.id, processorDeps());
    expect(await db.pendingDeletion.findMany()).toMatchObject([
      { store: "PUBLIC", attempts: 1 },
    ]);
  });
```

`photo-processor.db.test.ts`: import `log` from `@/server/log` and `StorageError`; add:

```ts
  it("stays READY and remembers the original when storage cannot delete", async () => {
    vi.spyOn(log, "error").mockImplementation(() => {});
    const { id, sourceKey } = await upload(
      await makeImage({ width: 300, height: 200, format: "jpeg" }),
    );
    vi.spyOn(storage, "delete").mockRejectedValue(
      new StorageError("request_failed"),
    );
    await processPhoto(id, { db, storage });
    expect(await read(id)).toMatchObject({ status: "READY", sourceKey: null });
    expect(await publicFiles()).toHaveLength(2);
    expect(await db.pendingDeletion.findMany()).toMatchObject([
      { store: "PRIVATE", key: sourceKey, attempts: 1 },
    ]);
  });
```

`video-cover.db.test.ts`: import `StorageError`; add to `describe("addVideoCover", …)`:

```ts
  it("remembers a cover nobody needs when storage cannot delete", async () => {
    const id = await makeVideo();
    const load = video.service.thumbnail;
    video.service.thumbnail = async (videoId) => {
      await db.title.update({
        where: { id },
        data: { coverKey: "covers/x/picked.webp" },
      });
      return load(videoId);
    };
    vi.spyOn(storage, "delete").mockRejectedValue(
      new StorageError("request_failed"),
    );
    expect(await addVideoCover(id, deps())).toBe(true);
    expect(await db.pendingDeletion.findMany()).toMatchObject([
      { store: "PUBLIC", key: expect.stringContaining(`covers/${id}/auto-`) },
    ]);
  });
```

`video-sync.db.test.ts`: add to `describe("syncVideo", …)`:

```ts
  it("remembers an unused video the provider could not delete", async () => {
    video.videos.set("v", { state: "waiting" });
    video.service.delete = async () => {
      throw new VideoError("down");
    };
    const { id } = await makeVideo();
    expect(await sync(id, later(49))).toBe("DRAFT");
    expect((await row(id)).bunnyVideoId).toBeNull();
    expect(await db.pendingDeletion.findMany()).toMatchObject([
      { store: "VIDEO", key: "v", attempts: 1 },
    ]);
  });
```

Nothing may stay on the list after a success, so add `expect(await db.pendingDeletion.count()).toBe(0);` as the last line of these existing tests:
- `chapter-processor.db.test.ts`: "converts three uploads into five ordered pages …", "replaces the pages of a second run …" and "fails with the page number when an upload is not an image …"
- `photo-processor.db.test.ts`: "makes both files, saves the size and deletes the original" and "leaves nothing behind when the photo is deleted meanwhile"
- `video-cover.db.test.ts`: "keeps a cover picked while the thumbnail was loading"
- `video-sync.db.test.ts`: "leaves a waiting draft, then clears it after two days"

- [ ] **Step 2: Run the tests to see them fail**

Run: `pnpm test:db src/server/jobs`
Expected: the tests named "remembers …" FAIL with an empty list. "leaves nothing behind when its comic is deleted meanwhile" may already pass; it guards the change.

- [ ] **Step 3: The chapter job**

In `src/server/jobs/chapter-processor.ts` replace the import of `deleteQuietly` with:

```ts
import {
  discardFiles,
  listDeletions,
  runDeletions,
  type ListedFile,
} from "./deletions";
```

In the comment of `processChapter`, "then the originals and the previous run's files are deleted (best effort)" becomes "and the originals and the previous run's files are listed for deletion".

Below `const written: string[] = [];`:

```ts
  let listed: ListedFile[];
```

`const previousKeys = await db.$transaction(` becomes `listed = await db.$transaction(`, and in it `return old.map((page) => page.imageKey);` becomes:

```ts
      return listDeletions(tx, [
        ...chapter.sourceKeys.map(
          (key) => ({ store: "private", key }) as const,
        ),
        ...old.map((page) => ({ store: bucket, key: page.imageKey })),
      ]);
```

The `await Promise.all([…])` at the end of the `try` goes away, and the end of the function becomes:

```ts
  } catch (error) {
    const detail: ProcessingError = toFailure(error).detail;
    await db.chapter.updateMany({
      where: { id: chapterId, status: "PROCESSING" },
      data: { status: "FAILED", error: encodeProcessingError(detail) },
    });
    await discardFiles(
      written.map((key) => ({ store: bucket, key })),
      { db, storage },
    );
    return;
  }
  // Outside the `try`: the new pages are in use now and must stay.
  await runDeletions(listed, { db, storage });
}
```

- [ ] **Step 4: The photo job**

In `src/server/jobs/photo-processor.ts` replace the import of `deleteQuietly` with the same four names from `./deletions`. In the comment, "It becomes READY and the original is deleted" stays true. Below `const put = …`:

```ts
  let listed: ListedFile[];
```

The transaction and the end of the function become:

```ts
    listed = await db.$transaction(async (tx) => {
      // If the mark came off meanwhile, the files are in the wrong bucket.
      await lockTitle(tx, photo.titleId);
      const saved = await tx.photo.updateMany({
        where: { id: photoId, status: "PROCESSING", title: { ownerOnly } },
        data: {
          ...keys,
          width: large.width,
          height: large.height,
          status: "READY",
          error: null,
          sourceKey: null,
        },
      });
      if (saved.count === 0) throw new ProcessingFailure("unknown");
      return listDeletions(tx, [{ store: "private", key: photo.sourceKey }]);
    });
  } catch (error) {
    await db.photo.updateMany({
      where: { id: photoId, status: "PROCESSING" },
      data: {
        status: "FAILED",
        error: encodeProcessingError(toFailure(error).detail),
      },
    });
    await discardFiles(
      [
        { store: bucket, key: keys.imageKey },
        { store: bucket, key: keys.thumbKey },
      ],
      { db, storage },
    );
    return;
  }
  // Outside the `try`: the new files are in use now and must stay.
  await runDeletions(listed, { db, storage });
}
```

- [ ] **Step 5: Covers and unused videos**

In `src/server/jobs/video-cover.ts` import `discardFiles` from `./deletions` instead of `deleteQuietly`; the line with `saved.count === 0` becomes:

```ts
    if (saved.count === 0) {
      await discardFiles([{ store: bucket, key: coverKey }], { db, storage });
    }
```

In `src/server/jobs/video-sync.ts` delete `deleteVideoQuietly` with its comment, import `listDeletions` and `runDeletions` from `./deletions`, and replace the lines from `const cleared = …` to `if (cleared.count > 0) …` with:

```ts
    const listed = await db.$transaction(async (tx) => {
      const cleared = await tx.video.updateMany({
        where: { titleId, bunnyVideoId, status },
        data: { bunnyVideoId: null },
      });
      if (cleared.count === 0) return [];
      return listDeletions(tx, [{ store: "video", key: bunnyVideoId }]);
    });
    await runDeletions(listed, { db, storage, video });
```

Then remove the old helper and check that nothing uses it:

```bash
git rm -q src/server/storage/delete-quietly.ts
grep -rnE "deleteQuietly|deleteVideoQuietly|deletePhotoFiles|startVideoRecheck" src test e2e --include='*.ts*'
grep -rnE "(storage|video)\.delete\(" src --include='*.ts' | grep -vE "test\.ts|src/generated"
```

Expected: the first `grep` prints nothing; the second only the lines in `src/server/jobs/deletions.ts`.

- [ ] **Step 6: Run the checks**

Run side by side: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test`, `pnpm test:db`
Expected: all pass.

- [ ] **Step 7: Commit**

```bash
git add -A src && git commit -m "feat: background jobs remember files they could not delete"
```

---

### Task 4: The question, and the line on the admin home

**Files:**
- Create: `src/components/admin/use-hydrated.ts`, `e2e/deletion.spec.ts`
- Modify: `src/components/admin/title-actions.tsx`, `src/components/admin/chapter-actions.tsx`, `src/app/admin/titles/[id]/page.tsx`, `src/app/admin/page.tsx`, `src/messages/en.ts`, `e2e/prepare-database.ts`, `e2e/admin-comics.spec.ts`

**Interfaces:**
- Consumes: `countLeftoverFiles(db)` from Task 1; `countLabel(count, { one, many })`.
- Produces: `useHydrated(): boolean`; `messages.admin.chapters.deletedWithComic` and `messages.admin.leftoverFiles`, both `{ one: string; many: string }`.

- [ ] **Step 1: Write the failing e2e tests**

In `e2e/prepare-database.ts`, after the "Unpublished Video" title is created:

```ts
    // Two files that storage would not delete. The far date keeps the job
    // away, so the admin home mentions them during the whole run.
    const HOUR_MS = 3_600_000;
    await db.pendingDeletion.createMany({
      data: ["e2e/left-1.webp", "e2e/left-2.webp"].map((key) => ({
        store: "PUBLIC" as const,
        key,
        attempts: 5,
        createdAt: new Date(Date.now() - 2 * HOUR_MS),
        nextTryAt: new Date(Date.now() + 24 * HOUR_MS),
      })),
    });
```

`e2e/deletion.spec.ts`:

```ts
import { expect, test } from "@playwright/test";
import { countLabel } from "../src/lib/count-label";
import { messages } from "../src/messages/en";
import { ADMIN_STATE } from "./support/accounts";

const { admin } = messages;

test.use({ storageState: ADMIN_STATE });

// The comic stays a draft, so the catalog tests never see it.
test("asks before a comic goes with its chapters", async ({ page }, info) => {
  const name = `E2E Delete ${info.project.name} ${info.retry}`;
  await page.goto("/admin/titles/new");
  await page.getByLabel(admin.fields.name, { exact: true }).fill(name);
  await page.getByRole("button", { name: admin.save }).click();
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText(name);
  const titlePage = page.url();
  for (let chapter = 1; chapter <= 2; chapter++) {
    await page.goto(titlePage);
    await page.getByRole("link", { name: admin.chapters.add }).click();
    await page.getByRole("button", { name: admin.chapters.create }).click();
    await expect(page).toHaveURL(/\/admin\/chapters\/[^/]+$/);
  }

  const asked: string[] = [];
  const pressDelete = async (answer: "accept" | "dismiss") => {
    page.once("dialog", async (dialog) => {
      asked.push(dialog.message());
      await dialog[answer]();
    });
    await page.getByRole("button", { name: admin.delete, exact: true }).click();
  };
  const question = countLabel(2, admin.chapters.deletedWithComic);

  await page.goto(titlePage);
  await pressDelete("dismiss");
  expect(asked).toEqual([question]);
  await page.reload();
  await expect(heading).toHaveText(name);

  await pressDelete("accept");
  await expect(page).toHaveURL(/\/admin$/);
  expect(asked).toEqual([question, question]);
  await page.goto(titlePage);
  await expect(page.getByText(messages.notFound.title)).toBeVisible();
});

test("the admin home mentions files that are still in storage", async ({
  page,
}) => {
  await page.goto("/admin");
  await expect(
    page.getByText(countLabel(2, admin.leftoverFiles)),
  ).toBeVisible();
});
```

In `e2e/admin-comics.spec.ts` add after "publishes a 30-page chapter that readers can read":

```ts
test("deletes a published comic for readers, with its files", async ({
  page,
  browser,
}, testInfo) => {
  const name = titleName("E2E Deleted Comic", testInfo);
  await createPublishedComic(page, name);
  const titlePage = page.url();
  await addChapter(page);
  await page
    .getByTestId("pages-input")
    .setInputFiles(["1.png", "2.png"].map(fixture));
  await expect(uploadedItems(page)).toHaveCount(2);
  await processButton(page).click();
  await expect(statusBadge(page, admin.status.READY)).toBeVisible({
    timeout: PROCESSING_TIMEOUT_MS,
  });
  await page.getByRole("button", { name: admin.publish, exact: true }).click();
  await expect(statusBadge(page, admin.status.PUBLISHED)).toBeVisible();

  const reader = await browser.newContext({ storageState: READER_STATE });
  const readerPage = await reader.newPage();
  const slug = name.toLowerCase().replaceAll(" ", "-");
  await readerPage.goto(`/titles/${slug}/chapters/1`);
  const image = readerPage.getByTestId("reader-page").first().locator("img");
  await expect(image).toHaveAttribute("src", /\/dev-storage\/public\/comics\//);
  const address = (await image.getAttribute("src"))!;
  const imageStatus = async () =>
    (await reader.request.get(address)).status();
  expect(await imageStatus()).toBe(200);

  await page.goto(titlePage);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: admin.delete, exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);

  for (const path of [`/titles/${slug}`, `/titles/${slug}/chapters/1`]) {
    await readerPage.goto(path);
    await expect(readerPage.getByText(messages.notFound.title)).toBeVisible();
  }
  // The files go after the answer.
  await expect.poll(imageStatus).toBe(404);
  await reader.close();
});
```

Add the two texts to `src/messages/en.ts` now, because the tests are typed against them. In `admin`, after `confirmDelete`:

```ts
    leftoverFiles: {
      one: "deleted file is still in storage. The site keeps trying to remove it.",
      many: "deleted files are still in storage. The site keeps trying to remove them.",
    },
```

and in `admin.chapters`, after `pageCount`:

```ts
      deletedWithComic: {
        one: "chapter and all its pages will be deleted with this comic. This cannot be undone.",
        many: "chapters and all their pages will be deleted with this comic. This cannot be undone.",
      },
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `pnpm exec playwright test e2e/deletion.spec.ts --project=w1280`
Expected: both FAIL. The question is still "Delete this item? This cannot be undone.", and the admin home has no line.

- [ ] **Step 3: The question**

`src/components/admin/use-hydrated.ts`:

```ts
"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

/**
 * False in the server's HTML and until React runs on the page. Before that, a
 * form posts without its `onSubmit`, so a delete button would not ask first.
 */
export const useHydrated = (): boolean =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
```

In both `title-actions.tsx` and `chapter-actions.tsx`: import `useHydrated` from `./use-hydrated`, add `const canAsk = useHydrated();` as the first line of the component, and on the delete button change `disabled={deleting}` to:

```tsx
            disabled={deleting || !canAsk}
```

In `src/app/admin/titles/[id]/page.tsx` add below `const published = …`:

```tsx
  const { photos, chapters } = title;
  const confirmDelete =
    chapters.length > 0
      ? countLabel(chapters.length, messages.admin.chapters.deletedWithComic)
      : photos.length > 0
        ? `${countLabel(photos.length, messages.title.photoCount)} ${messages.admin.photos.deletedWithAlbum}`
        : undefined;
```

and give `TitleActions` `confirmDelete={confirmDelete}` instead of the expression it has now.

- [ ] **Step 4: The line on the admin home**

In `src/app/admin/page.tsx` import `countLeftoverFiles` from `@/server/jobs/deletions`; the `Promise.all` becomes:

```tsx
  const [titles, chapters, videos, albums, leftoverFiles] = await Promise.all([
    listAdminTitles(db),
    listAttentionChapters(db),
    listAttentionVideos(db),
    listAttentionAlbums(db),
    countLeftoverFiles(db),
  ]);
```

and after the "Needs attention" panel:

```tsx
      {leftoverFiles > 0 ? (
        <p className="text-sm text-muted-foreground">
          {countLabel(leftoverFiles, messages.admin.leftoverFiles)}
        </p>
      ) : null}
```

- [ ] **Step 5: Run the checks**

Run side by side: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test`.
Then: `pnpm exec playwright test e2e/deletion.spec.ts --project=w360 --project=w768 --project=w1280`
Expected: all pass, no retries.

Look at the admin home and the edit page of a comic at 360, 768 and 1280 px: the new line fits, and the delete button looks as before once the page has loaded.

- [ ] **Step 6: Commit**

```bash
git add src e2e && git commit -m "feat: say how many chapters go with a comic, and mention leftover files"
```

---

### Task 5: Documentation and the full check

**Files:**
- Modify: `docs/deploy.md`, `CLAUDE.md`, `PLAN.md`

- [ ] **Step 1: Documentation**

`docs/deploy.md`, section 10, after the sentence about Docker's log files:

```markdown
When you delete something, its files on B2 and Bunny go too. A file that could not be deleted is tried again until it is gone, and the log has a line `deletion.failed` for each try. If the admin home keeps saying that deleted files are still in storage, check the B2 and Bunny keys in `.env`:

    dc logs app | grep deletion.failed | tail -5
```

`CLAUDE.md`, in "Code rules" after the line about object keys:

```markdown
- Delete stored files and videos only through `src/server/jobs/deletions.ts`. List them in the transaction that drops the last reference, after its rows have changed, and start the deletion after the commit. Files that never got a row go through `discardFiles`.
```

`PLAN.md`: a "Phase 13: Deletion" section after Phase 12 in the same form, with links to the spec and this plan, the tasks, the measured test numbers and these notes: the next deployment needs `prisma migrate deploy`, which `deploy/update.sh` runs; the migration only adds a table; the code was checked with the `local` drivers, so after deploying the owner deletes a small test comic, a test album and a test video, and looks in the B2 and Bunny consoles that the files are gone (B2 shows a hidden version for about a day). In the risks table add:

```markdown
| A file cannot be deleted | It stays on a list in the database and is tried again until it is gone; the admin home mentions it after an hour |
```

- [ ] **Step 2: Run everything**

1. Side by side: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm test`, `pnpm test:db`.
2. The unit tests without `.env`, as on GitHub:

```bash
env $(grep -oE '^[A-Z_0-9]+=' .env .env.example | sed 's/^[^:]*://' | sort -u | tr '\n' ' ') pnpm test
```

3. After `test:db` has finished, the whole e2e suite: the three widths, then `admin-content`.
4. A production build with the example values from the `Dockerfile` and `NEXT_DIST_DIR=.next-e2e`, so the owner's `pnpm dev` is not disturbed.

Expected: all pass. Write the real numbers into `PLAN.md`, and only then tick the tasks.

- [ ] **Step 3: Commit**

```bash
git add docs CLAUDE.md PLAN.md && git commit -m "docs: document phase 13"
```

- [ ] **Step 4: Stop**

Report to the owner and ask before merging, pushing or deploying. The local development database needs `pnpm exec prisma migrate deploy` before `pnpm dev` works with the new code; tell the owner before running it.

---

## Spec coverage

| Spec section | Task |
|---|---|
| 3 Deleting a comic with its chapters | 2; the question in 4 |
| 4 The list of files to delete | 1 |
| 5 Where it is used | 2 (admin), 3 (jobs) |
| 6 What the owner sees | 4; log lines in 1 |
| 7 Limits | nothing to build; the B2 note goes into `PLAN.md` in 5 |
| 8 Parts | 1 to 4 |
| 9 Tests | in every task |

Two small differences from the spec:
- The delete button stays disabled until the page can ask (point 5 of "easy to get wrong").
- "The admin home shows nothing otherwise" is checked by the database test of `countLeftoverFiles`. In the browser tests the two old entries are there during the whole run.
