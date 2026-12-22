import { connection } from "next/server";

/**
 * Liveness check. Answers at request time (never prerendered) and exposes no
 * environment, version or error details. Phase 2 adds a database ping.
 */
export async function GET(): Promise<Response> {
  await connection();
  return Response.json(
    { status: "ok" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
