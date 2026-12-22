"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import { messages } from "@/messages/vi";
import { ActionError, fieldErrorText } from "./action-message";
import { ERROR_CLASS, INPUT_CLASS, LABEL_CLASS } from "./form-styles";

type Action = (
  first: unknown,
  second?: unknown,
) => Promise<ActionResult<unknown>>;

/**
 * Number and name of a chapter. Pass `titleId` to create one, or `id` to edit
 * one; `action` is the matching server action.
 */
export function ChapterForm({
  action,
  titleId,
  id,
  number,
  name = "",
}: {
  action: Action;
  titleId?: string;
  id?: string;
  number: number;
  name?: string;
}) {
  const [state, formAction, pending] = useActionState<
    ActionResult<unknown> | null,
    FormData
  >(action, null);
  const numberError =
    state && !state.ok ? state.fieldErrors?.number : undefined;

  return (
    <form action={formAction} className="flex max-w-xl flex-col gap-4">
      {titleId ? <input type="hidden" name="titleId" value={titleId} /> : null}
      {id ? <input type="hidden" name="id" value={id} /> : null}
      <label className={LABEL_CLASS}>
        {messages.admin.chapters.number}
        <input
          name="number"
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0.01"
          required
          defaultValue={number}
          aria-invalid={Boolean(numberError)}
          className={INPUT_CLASS}
        />
        {numberError ? (
          <span role="alert" className={ERROR_CLASS}>
            {numberError === "taken"
              ? messages.admin.chapters.numberTaken
              : fieldErrorText(numberError)}
          </span>
        ) : null}
      </label>
      <label className={LABEL_CLASS}>
        {messages.admin.chapters.name}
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
            ? messages.admin.chapters.create
            : messages.admin.save}
      </Button>
    </form>
  );
}
