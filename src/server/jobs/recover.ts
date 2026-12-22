import type { PrismaClient } from "@/generated/prisma/client";
import { encodeProcessingError } from "@/lib/processing-error";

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
  const result = await db.chapter.updateMany({
    where: { status: "PROCESSING" },
    data: {
      status: "FAILED",
      error: encodeProcessingError({ code: "interrupted" }),
    },
  });
  return result.count;
}
