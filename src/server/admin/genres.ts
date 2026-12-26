import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { Prisma } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/action-result";
import type { GenreInput } from "@/lib/admin-schemas";
import { slugify } from "@/lib/slug";

type GenreRow = { id: string; name: string; slug: string };

const UNIQUE_VIOLATION = "P2002";

/** True when Prisma rejected a write because a unique value already exists. */
export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === UNIQUE_VIOLATION
  );
}

export function listGenres(db: PrismaClient) {
  return db.genre.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      slug: true,
      _count: { select: { titles: true } },
    },
  });
}

export async function createGenre(
  input: GenreInput,
  db: PrismaClient,
): Promise<ActionResult<GenreRow>> {
  const slug = slugify(input.name);
  if (!slug)
    return { ok: false, error: "invalid", fieldErrors: { name: "invalid" } };
  try {
    const genre = await db.genre.create({ data: { name: input.name, slug } });
    return { ok: true, data: genre };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: "conflict" };
    throw error;
  }
}

export async function renameGenre(
  input: GenreInput & { id: string },
  db: PrismaClient,
): Promise<ActionResult<GenreRow>> {
  const slug = slugify(input.name);
  if (!slug)
    return { ok: false, error: "invalid", fieldErrors: { name: "invalid" } };
  try {
    const genre = await db.genre.update({
      where: { id: input.id },
      data: { name: input.name, slug },
    });
    return { ok: true, data: genre };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: "conflict" };
    if (isNotFound(error)) return { ok: false, error: "not_found" };
    throw error;
  }
}

/** Deletes a genre even when titles use it; their links go with it (cascade). */
export async function deleteGenre(
  input: { id: string },
  db: PrismaClient,
): Promise<ActionResult<null>> {
  try {
    await db.genre.delete({ where: { id: input.id } });
    return { ok: true, data: null };
  } catch (error) {
    if (isNotFound(error)) return { ok: false, error: "not_found" };
    throw error;
  }
}

const RECORD_NOT_FOUND = "P2025";

/** True when an update or delete matched no row. */
export function isNotFound(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === RECORD_NOT_FOUND
  );
}

const FOREIGN_KEY_VIOLATION = "P2003";

/** True when a new row points to a row that is gone. */
export function isMissingParent(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === FOREIGN_KEY_VIOLATION
  );
}
