"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import type { ProcessingError } from "@/lib/processing-error";
import { messages } from "@/messages/en";
import { ActionError } from "./action-message";
import { ERROR_CLASS } from "@/components/form-styles";
import { ProcessingRefresher } from "./processing-refresher";

type Action = (
  first: unknown,
  second?: unknown,
) => Promise<ActionResult<unknown>>;
type State = ActionResult<unknown> | null;

/** "File 3: The file is not a JPEG, PNG or WebP image." */
function errorText({ code, page }: ProcessingError): string {
  const text = messages.admin.processingErrors[code];
  return page ? `${messages.admin.fileNumber} ${page}: ${text}` : text;
}

/** What is happening to a chapter's pages, with a retry after a failure. */
export function ChapterStatus({
  id,
  processing,
  error,
  canRetry,
  retryAction,
}: {
  id: string;
  processing: boolean;
  /** Set when the last run failed. */
  error: ProcessingError | null;
  /** True when the originals of the failed run are still there. */
  canRetry: boolean;
  retryAction: Action;
}) {
  const [state, formAction, pending] = useActionState<State, FormData>(
    retryAction,
    null,
  );
  if (processing) {
    return (
      <>
        <p role="status" className="text-sm text-muted-foreground">
          {messages.admin.chapters.processing}
        </p>
        <ProcessingRefresher />
      </>
    );
  }
  if (!error) return null;
  return (
    <div className="flex flex-col items-start gap-3">
      <p role="alert" className={ERROR_CLASS}>
        {errorText(error)}
      </p>
      {canRetry ? (
        <form action={formAction}>
          <input type="hidden" name="id" value={id} />
          <Button type="submit" size="lg" disabled={pending}>
            {messages.admin.chapters.retry}
          </Button>
        </form>
      ) : null}
      <ActionError state={state} />
    </div>
  );
}
