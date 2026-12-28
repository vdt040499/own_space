import "server-only";
import { connection } from "next/server";
import type { z } from "zod";
import type { ActionResult, AdminErrorCode } from "@/lib/action-result";
import { findDevice, type DeviceRow } from "@/server/admin/devices";
import { db } from "@/server/db/client";
import { clientIp } from "@/server/http/client-ip";
import { readLimited } from "@/server/http/read-limited";
import { log } from "@/server/log";
import {
  REQUEST_LIMIT_MAX_KEYS,
  REQUEST_LIMITS,
  UNKNOWN_CLIENT,
} from "@/server/rate-limit/config";
import { tooManyRequests } from "@/server/rate-limit/request-limit";
import { createSlidingWindow } from "@/server/rate-limit/sliding-window";

const MAX_BODY_BYTES = 64 * 1024;

const STATUS: Record<AdminErrorCode, number> = {
  invalid: 422,
  not_found: 404,
  conflict: 409,
  wrong_status: 409,
  publish_requirements: 409,
  video_publish_requirements: 409,
  album_publish_requirements: 409,
  owner_only: 409,
  album_kind: 409,
  last_photo: 409,
  photo_changed: 409,
  email_taken: 409,
  too_many_photos: 409,
  too_many: 429,
  storage: 503,
};

/** The import API is outside the proxy, so it keeps its own budget per sender. */
const limiter = createSlidingWindow({
  ...REQUEST_LIMITS.import,
  maxKeys: REQUEST_LIMIT_MAX_KEYS,
});

const answer = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** The token from `Authorization: Bearer …`, or "". */
const bearer = (headers: Headers) =>
  /^Bearer (\S+)$/.exec(headers.get("authorization") ?? "")?.[1] ?? "";

/** The body as JSON, `null` when it is too large, `undefined` when it is not JSON. */
async function readJson(request: Request): Promise<unknown> {
  const text = await readLimited(request, MAX_BODY_BYTES);
  if (text === null) return null;
  try {
    return JSON.parse(text) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Next passes undefined for an address without a dynamic part. */
type Context = { params: Promise<{ id?: string } | undefined> };

/**
 * Builds a route of the import API. Every one goes through this, so the token
 * and the input check cannot be forgotten. The token is checked before the
 * body is read. There is no session here: a device is not a user.
 */
export function importRoute<S extends z.ZodType, T>(
  schema: S,
  handler: (call: {
    /** From the address; empty where it has none. */
    id: string;
    input: z.output<S>;
    device: DeviceRow;
  }) => Promise<ActionResult<T>>,
): (request: Request, context: Context) => Promise<Response> {
  return async (request, { params }) => {
    await connection();
    const sender = clientIp(request.headers) ?? UNKNOWN_CLIENT;
    if (limiter.count(sender) >= limiter.max) {
      log.warn("rate_limited", { ip: sender, path: "/api/import" });
      return tooManyRequests(limiter);
    }
    limiter.add(sender);

    try {
      const device = await findDevice(bearer(request.headers), db);
      if (!device) return answer(401, { error: "unauthorized" });

      const body = request.method === "GET" ? {} : await readJson(request);
      if (body === null) return answer(413, { error: "too_large" });
      const parsed = schema.safeParse(body);
      if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          fieldErrors[issue.path.join(".")] ??= issue.message;
        }
        return answer(422, { error: "invalid", fieldErrors });
      }

      const { id = "" } = (await params) ?? {};
      const result = await handler({ id, input: parsed.data, device });
      if (result.ok) return answer(200, result.data);
      const { error, fieldErrors } = result;
      return answer(
        STATUS[error],
        fieldErrors ? { error, fieldErrors } : { error },
      );
    } catch (error) {
      log.error("import.failed", { error });
      return answer(500, { error: "unexpected" });
    }
  };
}
