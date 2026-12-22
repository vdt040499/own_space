import "server-only";
import type { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { requireAdmin } from "@/server/auth/require";
import type { SessionUser } from "@/server/auth/session";

export type { ActionResult, AdminErrorCode } from "@/lib/action-result";

/** Turns FormData into an object. A name used more than once becomes an array. */
function formDataToObject(form: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, value] of form.entries()) {
    const previous = out[name];
    if (previous === undefined) out[name] = value;
    else if (Array.isArray(previous)) previous.push(value);
    else out[name] = [previous, value];
  }
  return out;
}

/**
 * Builds an admin server action. Every admin action goes through this, so
 * the ADMIN check and the input check cannot be forgotten.
 *
 * The result can be called directly (`action(input)`) or used as a form
 * action with `useActionState` (`action(previousState, formData)`); when
 * either argument is FormData, that is the input.
 *
 * The role check runs first: a READER never reaches the input check or the
 * handler (`forbidden()` throws, giving a 403).
 */
export function adminAction<S extends z.ZodType, T>(
  schema: S,
  handler: (input: z.output<S>, user: SessionUser) => Promise<ActionResult<T>>,
): (first: unknown, second?: unknown) => Promise<ActionResult<T>> {
  return async (first, second) => {
    const user = await requireAdmin();
    const form =
      second instanceof FormData
        ? second
        : first instanceof FormData
          ? first
          : null;
    const raw = form ? formDataToObject(form) : first;

    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path.join(".");
        fieldErrors[field] ??= issue.message;
      }
      return { ok: false, error: "invalid", fieldErrors };
    }
    return handler(parsed.data, user);
  };
}
