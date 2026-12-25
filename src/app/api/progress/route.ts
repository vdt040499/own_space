import {
  progressSyncInput,
  type ProgressSyncResponse,
} from "@/lib/progress-schemas";
import { requireApiUser } from "@/server/auth/require";
import { db } from "@/server/db/client";
import { readLimited } from "@/server/http/read-limited";
import { isSameOrigin } from "@/server/http/same-origin";
import { mergeUserProgress } from "@/server/progress/merge";

const MAX_BODY_BYTES = 64 * 1024;
const JSON_TYPE = "application/json";
const NO_STORE = { "Cache-Control": "private, no-store" } as const;

const refuse = (status: number) =>
  new Response(null, { status, headers: NO_STORE });

function isJson(request: Request): boolean {
  const type = request.headers.get("content-type") ?? "";
  return type.split(";")[0]!.trim().toLowerCase() === JSON_TYPE;
}

/** The parsed body, or undefined when it is not JSON. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Copies reading progress between a friend's devices: the browser sends what
 * it has, the newer view of each title is kept, and the answer is the user's
 * newest history. A shared account is refused, because its history mixes
 * several people.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return refuse(403);
  if (!isJson(request)) return refuse(415);
  const user = await requireApiUser();

  const body = await readLimited(request, MAX_BODY_BYTES);
  if (body === null) return refuse(413);
  const input = progressSyncInput.safeParse(parseJson(body));
  if (!input.success) return refuse(400);

  if (user.shared) return refuse(403);
  // A tab left open after someone else logged in must not mix two histories.
  if (input.data.accountId !== user.id) return refuse(409);

  const entries = await mergeUserProgress(user.id, input.data.entries, db);
  return Response.json({ entries } satisfies ProgressSyncResponse, {
    headers: NO_STORE,
  });
}
