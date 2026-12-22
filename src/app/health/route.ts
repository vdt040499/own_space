import { connection } from "next/server";
import { checkDatabase } from "@/server/db/health";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/**
 * Liveness and database check. Answers at request time (never prerendered)
 * and exposes no environment, version or error details.
 */
export async function GET(): Promise<Response> {
  await connection();
  const databaseUp = await checkDatabase();
  return Response.json(
    { status: databaseUp ? "ok" : "unavailable" },
    { status: databaseUp ? 200 : 503, headers: NO_STORE },
  );
}
