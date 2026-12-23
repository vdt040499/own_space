"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import { messages } from "@/messages/vi";
import { ActionError } from "./action-message";
import { INPUT_CLASS, LABEL_CLASS } from "./form-styles";

type Action = (
  first: unknown,
  second?: unknown,
) => Promise<ActionResult<unknown>>;
type State = ActionResult<unknown> | null;

export type TaxonomyRow = {
  id: string;
  name: string;
  slug: string;
  titleCount: number;
};

export type TaxonomyLabels = {
  name: string;
  add: string;
  rename: string;
  inUse: string;
  empty: string;
};

function CreateForm({
  createAction,
  labels,
}: {
  createAction: Action;
  labels: TaxonomyLabels;
}) {
  const [state, formAction, pending] = useActionState<State, FormData>(
    createAction,
    null,
  );
  return (
    <form
      action={formAction}
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
    >
      <label className={`${LABEL_CLASS} flex-1`}>
        {labels.name}
        <input
          key={state?.ok ? "added" : "typing"}
          name="name"
          required
          maxLength={50}
          className={INPUT_CLASS}
        />
      </label>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? messages.admin.saving : labels.add}
      </Button>
      <ActionError state={state} />
    </form>
  );
}

function TaxonomyItem({
  labels,
  row,
  renameAction,
  deleteAction,
}: {
  labels: TaxonomyLabels;
  row: TaxonomyRow;
  renameAction: Action;
  deleteAction: Action;
}) {
  const [renameState, renameForm, renaming] = useActionState<State, FormData>(
    renameAction,
    null,
  );
  const [deleteState, deleteForm, deleting] = useActionState<State, FormData>(
    deleteAction,
    null,
  );
  return (
    <li className="flex flex-col gap-2 rounded-md border border-border p-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <form action={renameForm} className="flex flex-1 gap-2">
          <input type="hidden" name="id" value={row.id} />
          <input
            name="name"
            defaultValue={row.name}
            required
            maxLength={50}
            aria-label={labels.name}
            className={INPUT_CLASS}
          />
          <Button type="submit" variant="outline" size="lg" disabled={renaming}>
            {labels.rename}
          </Button>
        </form>
        <form
          action={deleteForm}
          onSubmit={(event) => {
            if (!window.confirm(messages.admin.confirmDelete))
              event.preventDefault();
          }}
        >
          <input type="hidden" name="id" value={row.id} />
          <Button
            type="submit"
            variant="destructive"
            size="lg"
            disabled={deleting}
          >
            {deleting ? messages.admin.deleting : messages.admin.delete}
          </Button>
        </form>
      </div>
      <p className="text-xs text-muted-foreground">
        {row.slug} · {row.titleCount} {labels.inUse}
      </p>
      <ActionError state={renameState} />
      <ActionError state={deleteState} />
    </li>
  );
}

/** Genres or categories: add, rename and delete. The actions come from the page. */
export function TaxonomyManager({
  rows,
  labels,
  createAction,
  renameAction,
  deleteAction,
}: {
  rows: TaxonomyRow[];
  labels: TaxonomyLabels;
  createAction: Action;
  renameAction: Action;
  deleteAction: Action;
}) {
  return (
    <div className="flex flex-col gap-6">
      <CreateForm createAction={createAction} labels={labels} />
      {rows.length === 0 ? (
        <p className="text-muted-foreground">{labels.empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => (
            <TaxonomyItem
              key={row.id}
              labels={labels}
              row={row}
              renameAction={renameAction}
              deleteAction={deleteAction}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
