import "server-only";
import { db } from "@/server/db/client";
import { getStorage } from "@/server/storage";
import { processChapter } from "./chapter-processor";
import { addCoverColors } from "./cover-colors";
import { createJobQueue } from "./job-queue";
import { processPhoto } from "./photo-processor";

/** One queue for all image work, so a small server converts one job at a time. */
const queue = createJobQueue();

/** Puts a PROCESSING chapter on the in-process queue. */
export function enqueueChapter(chapterId: string): void {
  queue.enqueue(`chapter:${chapterId}`, () =>
    processChapter(chapterId, { db, storage: getStorage() }),
  );
}

/** Puts a PROCESSING album photo on the in-process queue. */
export function enqueuePhoto(photoId: string): void {
  queue.enqueue(`photo:${photoId}`, () =>
    processPhoto(photoId, { db, storage: getStorage() }),
  );
}

/** Reads the colours of a title's cover after a change that may concern it. */
export function enqueueCoverColors(titleId: string): void {
  queue.enqueue(`colors:${titleId}`, () =>
    addCoverColors(titleId, { db, storage: getStorage() }),
  );
}
