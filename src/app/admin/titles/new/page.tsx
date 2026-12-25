import { PageHeading } from "@/components/admin/page-heading";
import { Panel } from "@/components/admin/panel";
import { TitleForm } from "@/components/admin/title-form";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";
import { listCategories } from "@/server/admin/categories";
import { listGenres } from "@/server/admin/genres";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";
import { createTitleAction } from "../actions";

export default async function NewTitlePage() {
  await requireAdmin();
  const [genres, categories] = await Promise.all([
    listGenres(db),
    listCategories(db),
  ]);

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <PageHeading
        title={messages.admin.newTitle}
        back={{ href: routes.admin.home, label: messages.admin.titles }}
      />
      <Panel id="new" heading={messages.admin.editTitle}>
        <TitleForm
          action={createTitleAction}
          genres={genres}
          categories={categories}
        />
      </Panel>
    </div>
  );
}
