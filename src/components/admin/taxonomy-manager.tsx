"use client";

import { useActionState } from "react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import { messages } from "@/messages/en";
import { countLabel, type CountForms } from "@/lib/count-label";
import { ActionError } from "./action-message";
import { Panel } from "./panel";
import { INPUT_CLASS, LABEL_CLASS } from "@/components/form-styles";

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
  inUse: CountForms;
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
      <Button type="submit" size="lg" disabled={pending} className="h-11 px-4">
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
    <li className="flex flex-col gap-2 p-4 md:px-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <form
          action={renameForm}
          className="col-span-2 flex gap-2 sm:col-span-1"
        >
          <input type="hidden" name="id" value={row.id} />
          <input
            name="name"
            defaultValue={row.name}
            required
            maxLength={50}
            aria-label={labels.name}
            className={INPUT_CLASS}
          />
          <Button
            type="submit"
            variant="outline"
            size="lg"
            disabled={renaming}
            className="h-11 px-4"
          >
            {labels.rename}
          </Button>
        </form>
        {/* Beside Delete on a phone, under the name on a wider screen. */}
        <p className="text-xs text-muted-foreground sm:order-last sm:col-span-2">
          {row.slug} · {countLabel(row.titleCount, labels.inUse)}
        </p>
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
            className="h-11 px-4"
          >
            {deleting ? messages.admin.deleting : messages.admin.delete}
          </Button>
        </form>
      </div>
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
      <Panel id="add" heading={labels.add}>
        <CreateForm createAction={createAction} labels={labels} />
      </Panel>
      {rows.length === 0 ? (
        <EmptyState message={labels.empty} />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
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
