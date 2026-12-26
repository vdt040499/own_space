"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import { messages } from "@/messages/en";
import { ActionError } from "./action-message";
import { useHydrated } from "./use-hydrated";

type Action = (
  first: unknown,
  second?: unknown,
) => Promise<ActionResult<unknown>>;
type State = ActionResult<unknown> | null;

/** Publish or unpublish, and delete, for one title. An owner-only one has no publish button. */
export function TitleActions({
  id,
  published,
  ownerOnly,
  publishAction,
  deleteAction,
  confirmDelete = messages.admin.confirmDelete,
}: {
  id: string;
  published: boolean;
  ownerOnly: boolean;
  publishAction: Action;
  deleteAction: Action;
  /** The question before deleting; says what goes with the title. */
  confirmDelete?: string;
}) {
  const canAsk = useHydrated();
  const [publishState, publishForm, publishing] = useActionState<
    State,
    FormData
  >(publishAction, null);
  const [deleteState, deleteForm, deleting] = useActionState<State, FormData>(
    deleteAction,
    null,
  );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        {ownerOnly ? null : (
          <form action={publishForm}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="published" value={String(!published)} />
            <Button
              type="submit"
              variant={published ? "outline" : "default"}
              size="lg"
              disabled={publishing}
            >
              {publishing
                ? messages.admin.publishing
                : published
                  ? messages.admin.unpublish
                  : messages.admin.publish}
            </Button>
          </form>
        )}
        <form
          action={deleteForm}
          onSubmit={(event) => {
            if (!window.confirm(confirmDelete)) event.preventDefault();
          }}
        >
          <input type="hidden" name="id" value={id} />
          <Button
            type="submit"
            variant="destructive"
            size="lg"
            disabled={deleting || !canAsk}
          >
            {deleting ? messages.admin.deleting : messages.admin.delete}
          </Button>
        </form>
      </div>
      <ActionError state={publishState} />
      <ActionError state={deleteState} />
    </div>
  );
}
