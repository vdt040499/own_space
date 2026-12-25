import type { PrismaClient } from "@/generated/prisma/client";
import { encodeProcessingError } from "@/lib/processing-error";

const INTERRUPTED = {
  where: { status: "PROCESSING" },
  data: {
    status: "FAILED",
    error: encodeProcessingError({ code: "interrupted" }),
  },
} as const;

/**
 * Runs at startup. A chapter still PROCESSING then belongs to a job that died
 * with the previous server process, so it is marked FAILED (`interrupted`).
 * Its originals are kept, so the admin can press "Retry".
 *
 * @returns How many chapters were marked.
 */
export async function failInterruptedChapters(
  db: PrismaClient,
): Promise<number> {
  return (await db.chapter.updateMany(INTERRUPTED)).count;
}

/** The same for album photos. */
export async function failInterruptedPhotos(db: PrismaClient): Promise<number> {
  return (await db.photo.updateMany(INTERRUPTED)).count;
}
