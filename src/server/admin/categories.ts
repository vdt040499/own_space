import "server-only";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/action-result";
import type { GenreInput } from "@/lib/admin-schemas";
import { slugify } from "@/lib/slug";
import { isNotFound, isUniqueViolation } from "./genres";

type CategoryRow = { id: string; name: string; slug: string };

const BAD_NAME = {
  ok: false,
  error: "invalid",
  fieldErrors: { name: "invalid" },
} as const;

export function listCategories(db: PrismaClient) {
  return db.category.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      slug: true,
      _count: { select: { titles: true } },
    },
  });
}

export async function createCategory(
  input: GenreInput,
  db: PrismaClient,
): Promise<ActionResult<CategoryRow>> {
  const slug = slugify(input.name);
  if (!slug) return BAD_NAME;
  try {
    const data = await db.category.create({
      data: { name: input.name, slug },
    });
    return { ok: true, data };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: "conflict" };
    throw error;
  }
}

export async function renameCategory(
  input: GenreInput & { id: string },
  db: PrismaClient,
): Promise<ActionResult<CategoryRow>> {
  const slug = slugify(input.name);
  if (!slug) return BAD_NAME;
  try {
    const data = await db.category.update({
      where: { id: input.id },
      data: { name: input.name, slug },
    });
    return { ok: true, data };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: "conflict" };
    if (isNotFound(error)) return { ok: false, error: "not_found" };
    throw error;
  }
}

const FOREIGN_KEY_VIOLATION = "P2003";

/**
 * Deletes a category no video uses. The foreign key refuses the rest, so a
 * video never loses its place.
 */
export async function deleteCategory(
  input: { id: string },
  db: PrismaClient,
): Promise<ActionResult<null>> {
  if (await db.title.count({ where: { categoryId: input.id } })) {
    return { ok: false, error: "conflict" };
  }
  try {
    await db.category.delete({ where: { id: input.id } });
    return { ok: true, data: null };
  } catch (error) {
    if (isNotFound(error)) return { ok: false, error: "not_found" };
    // A video was filed under it after the count above.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === FOREIGN_KEY_VIOLATION
    ) {
      return { ok: false, error: "conflict" };
    }
    throw error;
  }
}
