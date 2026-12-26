import { PageHeading } from "@/components/admin/page-heading";
import { PeopleManager } from "@/components/admin/people-manager";
import { lastActiveLabel } from "@/lib/last-active";
import { messages } from "@/messages/en";
import { listPeople } from "@/server/admin/people";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";
import { env } from "@/server/env";
import {
  addPersonAction,
  allowDownloadsAction,
  blockPersonAction,
  deletePersonAction,
  resetPasswordAction,
  stopDownloadsAction,
  unblockPersonAction,
} from "./actions";

export default async function AdminPeoplePage() {
  await requireAdmin();
  const people = await listPeople(db);

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <PageHeading title={messages.admin.peoplePage.title} />
      <PeopleManager
        siteUrl={env.APP_ORIGIN}
        people={people.map(({ lastActiveAt, ...person }) => ({
          ...person,
          lastActive: lastActiveAt && lastActiveLabel(lastActiveAt),
        }))}
        addAction={addPersonAction}
        resetAction={resetPasswordAction}
        blockAction={blockPersonAction}
        unblockAction={unblockPersonAction}
        allowDownloadsAction={allowDownloadsAction}
        stopDownloadsAction={stopDownloadsAction}
        deleteAction={deletePersonAction}
      />
    </div>
  );
}
