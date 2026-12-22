import "server-only";
import type { Prisma } from "@/generated/prisma/client";

/** Holds the title's row until the transaction ends. */
export async function lockTitle(
  tx: Prisma.TransactionClient,
  titleId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "Title" WHERE "id" = ${titleId} FOR UPDATE`;
}
