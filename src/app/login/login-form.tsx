"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { messages } from "@/messages/vi";
import { loginAction, type LoginState } from "./actions";

const INITIAL_STATE: LoginState = { error: null };
const INPUT_CLASS =
  "h-11 w-full rounded-md border border-border bg-card px-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-ring";

export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(
    loginAction,
    INITIAL_STATE,
  );

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <label className="flex flex-col gap-1.5 text-sm">
        {messages.auth.email}
        <input
          name="email"
          type="email"
          autoComplete="username"
          required
          className={INPUT_CLASS}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        {messages.auth.password}
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={INPUT_CLASS}
        />
      </label>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? messages.auth.submitting : messages.auth.submit}
      </Button>
    </form>
  );
}
