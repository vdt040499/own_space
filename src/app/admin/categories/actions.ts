"use server";

import { revalidatePath } from "next/cache";
import { genreInput, idInput, renameGenreInput } from "@/lib/admin-schemas";
import { routes } from "@/lib/routes";
import { adminAction } from "@/server/admin/action";
import {
  createCategory,
  deleteCategory,
  renameCategory,
} from "@/server/admin/categories";
import { db } from "@/server/db/client";

export const createCategoryAction = adminAction(genreInput, async (input) => {
  const result = await createCategory(input, db);
  if (result.ok) revalidatePath(routes.admin.categories);
  return result;
});

export const renameCategoryAction = adminAction(
  renameGenreInput,
  async (input) => {
    const result = await renameCategory(input, db);
    if (result.ok) revalidatePath(routes.admin.categories);
    return result;
  },
);

export const deleteCategoryAction = adminAction(idInput, async (input) => {
  const result = await deleteCategory(input, db);
  if (result.ok) revalidatePath(routes.admin.categories);
  return result;
});
