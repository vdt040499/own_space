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

/** Publish or unpublish (only once there are pages), and delete. */
export function ChapterActions({
  id,
  status,
  publishAction,
  deleteAction,
}: {
  id: string;
  status: "DRAFT" | "PROCESSING" | "READY" | "PUBLISHED" | "FAILED";
  publishAction: Action;
  deleteAction: Action;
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
  const published = status === "PUBLISHED";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        {published || status === "READY" ? (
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
        ) : null}
        <form
          action={deleteForm}
          onSubmit={(event) => {
            if (!window.confirm(messages.admin.confirmDelete))
              event.preventDefault();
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
