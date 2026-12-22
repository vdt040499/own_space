import type { ActionResult } from "@/lib/action-result";
import { messages } from "@/messages/vi";
import { ERROR_CLASS } from "./form-styles";

/** Vietnamese text for a field error code, with a safe fallback. */
export function fieldErrorText(code: string | undefined): string | null {
  if (!code) return null;
  const table: Record<string, string> = messages.admin.fieldErrors;
  return table[code] ?? messages.admin.fieldErrors.invalid;
}

/** Shows the error of a failed action result, if there is one. */
export function ActionError({
  state,
}: {
  state: ActionResult<unknown> | null;
}) {
  if (!state || state.ok) return null;
  return (
    <p role="alert" className={ERROR_CLASS}>
      {messages.admin.errors[state.error]}
    </p>
  );
}
