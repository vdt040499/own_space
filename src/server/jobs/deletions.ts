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
