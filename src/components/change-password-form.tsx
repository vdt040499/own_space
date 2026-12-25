"use client";

import { useActionState } from "react";
import type { ChangePasswordState } from "@/app/(site)/account/actions";
import {
  ERROR_CLASS,
  INPUT_CLASS,
  LABEL_CLASS,
} from "@/components/form-styles";
import { Button } from "@/components/ui/button";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/auth-schemas";
import { messages } from "@/messages/en";

const { account } = messages;
const HEADING_ID = "change-password-heading";
const HINT_ID = "new-password-hint";
const INITIAL_STATE: ChangePasswordState = { saved: false, error: null };

/** Lets a friend replace the password the site made for them. */
export function ChangePasswordForm({
  email,
  changeAction,
}: {
  /** Tells a password manager which saved login to update. */
  email: string;
  changeAction: (
    previous: ChangePasswordState,
    form: FormData,
  ) => Promise<ChangePasswordState>;
}) {
  const [state, formAction, pending] = useActionState(
    changeAction,
    INITIAL_STATE,
  );
  return (
    <form
      action={formAction}
      aria-labelledby={HEADING_ID}
      className="flex flex-col gap-4"
    >
      <h2 id={HEADING_ID} className="font-heading text-lg font-bold">
        {account.changePassword}
      </h2>
      <input
        type="email"
        autoComplete="username"
        value={email}
        readOnly
        hidden
      />
      <label className={LABEL_CLASS}>
        {account.currentPassword}
        <input
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
          maxLength={PASSWORD_MAX_LENGTH}
          className={INPUT_CLASS}
        />
      </label>
      <label className={LABEL_CLASS}>
        {account.newPassword}
        <input
          name="newPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={PASSWORD_MIN_LENGTH}
          maxLength={PASSWORD_MAX_LENGTH}
          aria-describedby={HINT_ID}
          className={INPUT_CLASS}
        />
      </label>
      <p id={HINT_ID} className="text-xs text-muted-foreground">
        {account.hint}
      </p>
      {state.error ? (
        <p role="alert" className={ERROR_CLASS}>
          {state.error}
        </p>
      ) : null}
      {state.saved ? (
        <p role="status" className="text-sm text-success">
          {account.saved}
        </p>
      ) : null}
      <Button
        type="submit"
        size="lg"
        disabled={pending}
        className="h-11 text-base"
      >
        {pending ? account.saving : account.save}
      </Button>
    </form>
  );
}
