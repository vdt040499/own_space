import { PageHeading } from "@/components/admin/page-heading";
import { TaxonomyManager } from "@/components/admin/taxonomy-manager";
import { messages } from "@/messages/en";
import { listCategories } from "@/server/admin/categories";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";
import {
  createCategoryAction,
  deleteCategoryAction,
  renameCategoryAction,
} from "./actions";

export default async function AdminCategoriesPage() {
  await requireAdmin();
  const categories = await listCategories(db);

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <PageHeading title={messages.admin.categoriesPage.title} />
      <TaxonomyManager
        labels={messages.admin.categoriesPage}
        rows={categories.map((c) => ({
          id: c.id,
          name: c.name,
          slug: c.slug,
          titleCount: c._count.titles,
        }))}
        createAction={createCategoryAction}
        renameAction={renameCategoryAction}
        deleteAction={deleteCategoryAction}
      />
    </div>
  );
}
