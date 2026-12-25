import "server-only";
import { db } from "@/server/db/client";
import { enqueuePhoto } from "@/server/jobs/enqueue";
import { getStorage } from "@/server/storage";
import { getVideoService } from "@/server/video";
import type { ImportDeps } from "./drafts";

/** The real services, for the routes. */
export const importDeps = (): ImportDeps => ({
  db,
  storage: getStorage(),
  video: getVideoService(),
  enqueue: enqueuePhoto,
});
