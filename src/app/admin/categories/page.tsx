import { TaxonomyManager } from "@/components/admin/taxonomy-manager";
import { messages } from "@/messages/vi";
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
    <div className="flex max-w-xl flex-col gap-6">
      <h1 className="font-heading text-3xl font-bold">
        {messages.admin.categoriesPage.title}
      </h1>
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
