import "server-only";
import { db } from "@/server/db/client";
import { getStorage } from "@/server/storage";
import { createChapterQueue, processChapter } from "./chapter-processor";

const queue = createChapterQueue((chapterId) =>
  processChapter(chapterId, { db, storage: getStorage() }),
);

/** Puts a PROCESSING chapter on the in-process queue. */
export const enqueueChapter = queue.enqueue;
