"use client";

import { useActionState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import { messages } from "@/messages/en";
import { ActionError } from "./action-message";

const text = messages.admin.ownerOnly;

/** Marks a title that only the ADMIN can see. */
export function OwnerOnlyBadge() {
  return <Badge variant="secondary">{text.badge}</Badge>;
}

/** Says why the title cannot be published yet, and takes the mark off. */
export function ReleaseTitle({
  id,
  releaseAction,
}: {
  id: string;
  releaseAction: (
    first: unknown,
    second?: unknown,
  ) => Promise<ActionResult<unknown>>;
}) {
  const [state, formAction, pending] = useActionState<
    ActionResult<unknown> | null,
    FormData
  >(releaseAction, null);
  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!window.confirm(text.confirm)) event.preventDefault();
      }}
      className="flex max-w-xl flex-col items-start gap-3"
    >
      <input type="hidden" name="id" value={id} />
      <p className="text-sm text-muted-foreground">{text.hint}</p>
      <Button type="submit" variant="outline" size="lg" disabled={pending}>
        {pending ? text.releasing : text.release}
      </Button>
      <ActionError state={state} />
    </form>
  );
}
