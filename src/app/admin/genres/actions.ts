"use server";

import { revalidatePath } from "next/cache";
import { genreInput, idInput, renameGenreInput } from "@/lib/admin-schemas";
import { routes } from "@/lib/routes";
import { adminAction } from "@/server/admin/action";
import { createGenre, deleteGenre, renameGenre } from "@/server/admin/genres";
import { db } from "@/server/db/client";

export const createGenreAction = adminAction(genreInput, async (input) => {
  const result = await createGenre(input, db);
  if (result.ok) revalidatePath(routes.admin.genres);
  return result;
});

export const renameGenreAction = adminAction(
  renameGenreInput,
  async (input) => {
    const result = await renameGenre(input, db);
    if (result.ok) revalidatePath(routes.admin.genres);
    return result;
  },
);

export const deleteGenreAction = adminAction(idInput, async (input) => {
  const result = await deleteGenre(input, db);
  if (result.ok) revalidatePath(routes.admin.genres);
  return result;
});
