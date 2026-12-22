import "server-only";
import { db } from "@/server/db/client";

/**
 * Checks that the database answers a trivial query.
 * Never throws and never logs the connection string.
 */
export async function checkDatabase(): Promise<boolean> {
  try {
    await db.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}
