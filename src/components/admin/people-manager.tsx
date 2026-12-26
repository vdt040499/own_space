"use client";

import { useActionState, useEffect, useRef } from "react";
import { EmptyState } from "@/components/empty-state";
import { INPUT_CLASS, LABEL_CLASS } from "@/components/form-styles";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import {
  EMAIL_MAX_LENGTH,
  NAME_MAX_LENGTH,
  type LoginDetails as Details,
} from "@/lib/auth-schemas";
import { countLabel } from "@/lib/count-label";
import { messages } from "@/messages/en";
import { ActionError } from "./action-message";
import { LoginDetails } from "./login-details";
import { Panel } from "./panel";
import { useKeptForm } from "./use-kept-form";

const { peoplePage } = messages.admin;
const EMAIL_HINT_ID = "person-email-hint";
const ACCOUNTS_HEADING_ID = "accounts-heading";
const ROW_BUTTON_CLASS = "h-11 px-4";

type Action<T> = (first: unknown, second?: unknown) => Promise<ActionResult<T>>;

export type PersonRow = {
  id: string;
  name: string;
  email: string;
  shared: boolean;
  canDownload: boolean;
  blocked: boolean;
  /** "today", "3 weeks ago"; null when there is no sign of life. */
  lastActive: string | null;
  devices: number;
};

function AddForm({
  siteUrl,
  addAction,
}: {
  siteUrl: string;
  addAction: Action<Details>;
}) {
  const { state, pending, formProps } = useKeptForm(addAction);
  const form = useRef<HTMLFormElement>(null);
  // Ready for the next friend; after a refusal, what was typed stays.
  useEffect(() => {
    if (state?.ok) form.current?.reset();
  }, [state]);

  return (
    <>
      <form ref={form} {...formProps} className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={LABEL_CLASS}>
            {peoplePage.name}
            <input
              name="name"
              required
              maxLength={NAME_MAX_LENGTH}
              autoComplete="off"
              className={INPUT_CLASS}
            />
          </label>
          <label className={LABEL_CLASS}>
            {peoplePage.email}
            <input
              name="email"
              type="email"
              required
              maxLength={EMAIL_MAX_LENGTH}
              autoComplete="off"
              aria-describedby={EMAIL_HINT_ID}
              className={INPUT_CLASS}
            />
          </label>
        </div>
        <p id={EMAIL_HINT_ID} className="text-xs text-muted-foreground">
          {peoplePage.emailHint}
        </p>
        <Button
          type="submit"
          size="lg"
          disabled={pending}
          className="h-11 px-4 sm:self-start"
        >
          {pending ? messages.admin.saving : peoplePage.add}
        </Button>
      </form>
      <ActionError state={state} />
      {state?.ok ? (
        <LoginDetails
          key={state.data.password}
          details={state.data}
          siteUrl={siteUrl}
        />
      ) : null}
    </>
  );
}

/** What the owner may know about an account: signs of life, not what was read. */
function activityText({ shared, lastActive, devices }: PersonRow): string {
  const deviceCount = countLabel(devices, peoplePage.devices);
  // For a shared login only the devices say whether it is still in use.
  if (shared) return deviceCount;
  if (!lastActive) return peoplePage.neverActive;
  const active = `${peoplePage.lastActive} ${lastActive}`;
  return devices > 0 ? `${active} · ${deviceCount}` : active;
}

/** One button that acts on one account, after a question if there is one. */
function RowAction({
  id,
  action,
  question,
  children,
}: {
  id: string;
  action: (form: FormData) => void;
  question?: string;
  children: React.ReactNode;
}) {
  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (question && !window.confirm(question)) event.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      {children}
    </form>
  );
}

function PersonItem({
  person,
  siteUrl,
  resetAction,
  blockAction,
  unblockAction,
  allowDownloadsAction,
  stopDownloadsAction,
  deleteAction,
}: {
  person: PersonRow;
  siteUrl: string;
  resetAction: Action<Details>;
  blockAction: Action<null>;
  unblockAction: Action<null>;
  allowDownloadsAction: Action<null>;
  stopDownloadsAction: Action<null>;
  deleteAction: Action<null>;
}) {
  const [resetState, resetForm, resetting] = useActionState<
    ActionResult<Details> | null,
    FormData
  >(resetAction, null);
  const [blockState, blockForm, blocking] = useActionState<
    ActionResult<null> | null,
    FormData
  >(person.blocked ? unblockAction : blockAction, null);
  const [deleteState, deleteForm, deleting] = useActionState<
    ActionResult<null> | null,
    FormData
  >(deleteAction, null);
  const [downloadState, downloadForm, changingDownloads] = useActionState<
    ActionResult<null> | null,
    FormData
  >(person.canDownload ? stopDownloadsAction : allowDownloadsAction, null);
  const pending = resetting || blocking || deleting || changingDownloads;

  return (
    <li className="flex flex-col gap-3 p-4 md:px-5">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="min-w-0 font-medium break-words">{person.name}</h3>
          {person.shared ? (
            <Badge variant="secondary">{peoplePage.shared}</Badge>
          ) : null}
          {person.canDownload ? (
            <Badge variant="outline">{peoplePage.canDownload}</Badge>
          ) : null}
          {person.blocked ? (
            <Badge variant="destructive">{peoplePage.blocked}</Badge>
          ) : null}
        </div>
        <p className="text-sm break-all text-muted-foreground">
          {person.email}
        </p>
        <p className="text-sm text-muted-foreground">{activityText(person)}</p>
        {person.shared ? (
          <p className="text-sm text-muted-foreground">
            {peoplePage.sharedHint}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <RowAction
          id={person.id}
          action={resetForm}
          question={peoplePage.confirmNewPassword}
        >
          <Button
            type="submit"
            variant="outline"
            size="lg"
            disabled={pending}
            className={ROW_BUTTON_CLASS}
          >
            {peoplePage.newPassword}
          </Button>
        </RowAction>
        <RowAction id={person.id} action={downloadForm}>
          <Button
            type="submit"
            variant="outline"
            size="lg"
            disabled={pending}
            className={ROW_BUTTON_CLASS}
          >
            {person.canDownload
              ? peoplePage.stopDownloads
              : peoplePage.allowDownloads}
          </Button>
        </RowAction>
        <RowAction id={person.id} action={blockForm}>
          <Button
            type="submit"
            variant="outline"
            size="lg"
            disabled={pending}
            className={ROW_BUTTON_CLASS}
          >
            {person.blocked ? peoplePage.unblock : peoplePage.block}
          </Button>
        </RowAction>
        <RowAction
          id={person.id}
          action={deleteForm}
          question={peoplePage.confirmDelete}
        >
          <Button
            type="submit"
            variant="destructive"
            size="lg"
            disabled={pending}
            className={ROW_BUTTON_CLASS}
          >
            {deleting ? messages.admin.deleting : messages.admin.delete}
          </Button>
        </RowAction>
      </div>
      <ActionError state={resetState} />
      <ActionError state={downloadState} />
      <ActionError state={blockState} />
      <ActionError state={deleteState} />
      {resetState?.ok ? (
        <LoginDetails
          key={resetState.data.password}
          details={resetState.data}
          siteUrl={siteUrl}
        />
      ) : null}
    </li>
  );
}

/** Friends' accounts: add one, make a new password, allow downloads, block, delete. */
export function PeopleManager({
  people,
  siteUrl,
  addAction,
  ...rowActions
}: {
  people: PersonRow[];
  /** The address friends open, for the message with their login details. */
  siteUrl: string;
  addAction: Action<Details>;
  resetAction: Action<Details>;
  blockAction: Action<null>;
  unblockAction: Action<null>;
  allowDownloadsAction: Action<null>;
  stopDownloadsAction: Action<null>;
  deleteAction: Action<null>;
}) {
  return (
    <div className="flex flex-col gap-6">
      <Panel id="add" heading={peoplePage.addHeading}>
        <AddForm siteUrl={siteUrl} addAction={addAction} />
      </Panel>
      <section
        aria-labelledby={ACCOUNTS_HEADING_ID}
        className="flex flex-col gap-3"
      >
        <h2 id={ACCOUNTS_HEADING_ID} className="font-heading text-lg font-bold">
          {peoplePage.listHeading}
        </h2>
        {people.length === 0 ? (
          <EmptyState message={peoplePage.empty} />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {people.map((person) => (
              <PersonItem
                key={person.id}
                person={person}
                siteUrl={siteUrl}
                {...rowActions}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
