"use client";

import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import { messages } from "@/messages/vi";
import { ActionError, fieldErrorText } from "./action-message";
import { ERROR_CLASS, INPUT_CLASS, LABEL_CLASS } from "./form-styles";
import { useKeptForm } from "./use-kept-form";

type Action = (
  first: unknown,
  second?: unknown,
) => Promise<ActionResult<unknown>>;

/**
 * Number and name of a chapter or an episode. Pass `titleId` to create one, or
 * `id` to edit one; `action` is the matching server action.
 */
export function NumberedForm({
  labels,
  step,
  action,
  titleId,
  id,
  number,
  name = "",
}: {
  labels: { number: string; name: string; taken: string; create: string };
  /** "1" for whole numbers, "0.01" when 10.5 is allowed. */
  step: "1" | "0.01";
  action: Action;
  titleId?: string;
  id?: string;
  number: number;
  name?: string;
}) {
  const { state, pending, formProps } = useKeptForm(action);
  const numberError =
    state && !state.ok ? state.fieldErrors?.number : undefined;

  return (
    <form {...formProps} className="flex max-w-xl flex-col gap-4">
      {titleId ? <input type="hidden" name="titleId" value={titleId} /> : null}
      {id ? <input type="hidden" name="id" value={id} /> : null}
      <label className={LABEL_CLASS}>
        {labels.number}
        <input
          name="number"
          type="number"
          inputMode="decimal"
          step={step}
          min={step}
          required
          defaultValue={number}
          aria-invalid={Boolean(numberError)}
          className={INPUT_CLASS}
        />
        {numberError ? (
          <span role="alert" className={ERROR_CLASS}>
            {numberError === "taken"
              ? labels.taken
              : fieldErrorText(numberError)}
          </span>
        ) : null}
      </label>
      <label className={LABEL_CLASS}>
        {labels.name}
        <input
          name="name"
          maxLength={200}
          defaultValue={name}
          className={INPUT_CLASS}
        />
      </label>
      <ActionError state={state} />
      {state?.ok ? (
        <p role="status" className="text-sm text-muted-foreground">
          {messages.admin.saved}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending} className="self-start">
        {pending
          ? messages.admin.saving
          : titleId
            ? labels.create
            : messages.admin.save}
      </Button>
    </form>
  );
}
