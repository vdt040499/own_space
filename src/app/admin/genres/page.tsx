import { PageHeading } from "@/components/admin/page-heading";
import { TaxonomyManager } from "@/components/admin/taxonomy-manager";
import { messages } from "@/messages/en";
import { listGenres } from "@/server/admin/genres";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";
import {
  createGenreAction,
  deleteGenreAction,
  renameGenreAction,
} from "./actions";

export default async function AdminGenresPage() {
  await requireAdmin();
  const genres = await listGenres(db);

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <PageHeading title={messages.admin.genresPage.title} />
      <TaxonomyManager
        labels={messages.admin.genresPage}
        rows={genres.map((g) => ({
          id: g.id,
          name: g.name,
          slug: g.slug,
          titleCount: g._count.titles,
        }))}
        createAction={createGenreAction}
        renameAction={renameGenreAction}
        deleteAction={deleteGenreAction}
      />
    </div>
  );
}
