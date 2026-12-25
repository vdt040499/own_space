"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import { messages } from "@/messages/en";
import { ActionError } from "./action-message";
import { INPUT_CLASS, LABEL_CLASS } from "@/components/form-styles";

type Action<T> = (first: unknown, second?: unknown) => Promise<ActionResult<T>>;
type DeviceItemRow = {
  id: string;
  name: string;
  created: string;
  lastUsed: string | null;
};

const text = messages.admin.devicesPage;

/** Makes a code and shows it until the page is left; it cannot be read again. */
function CreateDevice({
  createAction,
}: {
  createAction: Action<{ code: string }>;
}) {
  const [state, formAction, pending] = useActionState<
    ActionResult<{ code: string }> | null,
    FormData
  >(createAction, null);
  return (
    <div className="flex flex-col gap-3">
      <form
        action={formAction}
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <label className={`${LABEL_CLASS} flex-1`}>
          {text.name}
          <input name="name" required maxLength={50} className={INPUT_CLASS} />
        </label>
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? messages.admin.saving : text.add}
        </Button>
      </form>
      <ActionError state={state} />
      {state?.ok ? (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-md border border-border p-3"
        >
          <label className={LABEL_CLASS}>
            {text.code}
            <input
              readOnly
              value={state.data.code}
              onFocus={(event) => event.target.select()}
              data-testid="device-code"
              className={`${INPUT_CLASS} font-mono text-sm`}
            />
          </label>
          <p className="text-sm text-muted-foreground">{text.codeHint}</p>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="self-start"
            onClick={() => void navigator.clipboard.writeText(state.data.code)}
          >
            {text.copy}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function DeviceItem({
  row,
  deleteAction,
}: {
  row: DeviceItemRow;
  deleteAction: Action<null>;
}) {
  const [state, formAction, pending] = useActionState<
    ActionResult<null> | null,
    FormData
  >(deleteAction, null);
  return (
    <li className="flex flex-col gap-2 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{row.name}</p>
          <p className="text-xs text-muted-foreground">
            {text.created} {row.created} ·{" "}
            {row.lastUsed ? `${text.lastUsed} ${row.lastUsed}` : text.neverUsed}
          </p>
        </div>
        <form
          action={formAction}
          onSubmit={(event) => {
            if (!window.confirm(text.confirmRevoke)) event.preventDefault();
          }}
        >
          <input type="hidden" name="id" value={row.id} />
          <Button
            type="submit"
            variant="destructive"
            size="lg"
            disabled={pending}
          >
            {text.revoke}
          </Button>
        </form>
      </div>
      <ActionError state={state} />
    </li>
  );
}

/** The owner's apps that may send drafts: connect one, or revoke it. */
export function DeviceManager({
  rows,
  createAction,
  deleteAction,
}: {
  rows: DeviceItemRow[];
  createAction: Action<{ code: string }>;
  deleteAction: Action<null>;
}) {
  return (
    <div className="flex flex-col gap-6">
      <CreateDevice createAction={createAction} />
      {rows.length === 0 ? (
        <p className="text-muted-foreground">{text.empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => (
            <DeviceItem key={row.id} row={row} deleteAction={deleteAction} />
          ))}
        </ul>
      )}
    </div>
  );
}
