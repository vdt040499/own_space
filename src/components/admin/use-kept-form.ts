"use client";

import { startTransition, useActionState, type FormEvent } from "react";
import type { ActionResult } from "@/lib/action-result";

type Action = (
  first: unknown,
  second?: unknown,
) => Promise<ActionResult<unknown>>;

/**
 * `useActionState` for forms that keep what was typed. React resets a form
 * after its `action` runs, which wipes it on a refused save and puts a
 * `<select>` back to the old value. Submitting by hand avoids that; `action`
 * stays on the form so it still posts without JavaScript.
 */
export function useKeptForm(action: Action) {
  const [state, formAction, pending] = useActionState<
    ActionResult<unknown> | null,
    FormData
  >(action, null);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  };
  return { state, pending, formProps: { action: formAction, onSubmit } };
}
