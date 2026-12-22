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

export type GenreRow = {
  id: string;
  name: string;
  slug: string;
  titleCount: number;
};

function CreateForm({ createAction }: { createAction: Action }) {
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
        {messages.admin.genresPage.name}
        <input
          key={state?.ok ? "added" : "typing"}
          name="name"
          required
          maxLength={50}
          className={INPUT_CLASS}
        />
      </label>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? messages.admin.saving : messages.admin.genresPage.add}
      </Button>
      <ActionError state={state} />
    </form>
  );
}

function GenreItem({
  genre,
  renameAction,
  deleteAction,
}: {
  genre: GenreRow;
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
          <input type="hidden" name="id" value={genre.id} />
          <input
            name="name"
            defaultValue={genre.name}
            required
            maxLength={50}
            aria-label={messages.admin.genresPage.name}
            className={INPUT_CLASS}
          />
          <Button type="submit" variant="outline" size="lg" disabled={renaming}>
            {messages.admin.genresPage.rename}
          </Button>
        </form>
        <form
          action={deleteForm}
          onSubmit={(event) => {
            if (!window.confirm(messages.admin.confirmDelete))
              event.preventDefault();
          }}
        >
          <input type="hidden" name="id" value={genre.id} />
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
        {genre.slug} · {genre.titleCount} {messages.admin.genresPage.inUse}
      </p>
      <ActionError state={renameState} />
      <ActionError state={deleteState} />
    </li>
  );
}

/** Genre list with add, rename and delete. The actions come from the server page. */
export function GenreManager({
  genres,
  createAction,
  renameAction,
  deleteAction,
}: {
  genres: GenreRow[];
  createAction: Action;
  renameAction: Action;
  deleteAction: Action;
}) {
  return (
    <div className="flex flex-col gap-6">
      <CreateForm createAction={createAction} />
      {genres.length === 0 ? (
        <p className="text-muted-foreground">
          {messages.admin.genresPage.empty}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {genres.map((genre) => (
            <GenreItem
              key={genre.id}
              genre={genre}
              renameAction={renameAction}
              deleteAction={deleteAction}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
