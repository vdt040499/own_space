import "server-only";
import { db } from "@/server/db/client";
import { getStorage } from "@/server/storage";
import { processChapter } from "./chapter-processor";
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
