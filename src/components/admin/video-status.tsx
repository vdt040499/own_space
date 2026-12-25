"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import type { VideoErrorCode } from "@/lib/video-error";
import { messages } from "@/messages/en";
import { ActionError } from "./action-message";
import { ERROR_CLASS } from "@/components/form-styles";
import { ProcessingRefresher } from "./processing-refresher";

type Action = (
  first: unknown,
  second?: unknown,
) => Promise<ActionResult<unknown>>;
type State = ActionResult<unknown> | null;

/** What is happening to a title's video, with a manual status refresh. */
export function VideoStatus({
  id,
  processing,
  error,
  canRefresh,
  refreshAction,
}: {
  id: string;
  processing: boolean;
  error: VideoErrorCode | null;
  /** True when the provider has something to ask about. */
  canRefresh: boolean;
  refreshAction: Action;
}) {
  const [state, formAction, pending] = useActionState<State, FormData>(
    refreshAction,
    null,
  );
  if (!processing && !error && !canRefresh && !state) return null;
  return (
    <div className="flex flex-col items-start gap-3">
      {processing ? (
        <>
          <p role="status" className="text-sm text-muted-foreground">
            {messages.admin.video.processing}
          </p>
          <ProcessingRefresher />
        </>
      ) : null}
      {error ? (
        <p role="alert" className={ERROR_CLASS}>
          {messages.admin.videoErrors[error]}
        </p>
      ) : null}
      {canRefresh ? (
        <form action={formAction}>
          <input type="hidden" name="id" value={id} />
          <Button type="submit" variant="outline" size="lg" disabled={pending}>
            {messages.admin.video.refresh}
          </Button>
        </form>
      ) : null}
      <ActionError state={state} />
    </div>
  );
}
