// Deliberately no `server-only` import and no default database: this file is
// also run by the `pnpm user:upsert` command, outside Next.js.
import type { PrismaClient } from "../../generated/prisma/client";
import { userUpsertInput, type UserUpsertInput } from "../../lib/auth-schemas";
import { hashPassword } from "./password";

/**
 * Creates a user, or updates the one with the same email. Updating changes the
 * password, unblocks the user and logs them out everywhere. It never changes
 * `shared`: a new password for a shared login must not start copying its
 * progress to the server.
 *
 * @throws {ZodError} when the input is invalid (e.g. password under 12 chars).
 */
export async function upsertUser(
  input: UserUpsertInput,
  db: PrismaClient,
): Promise<{ id: string; created: boolean }> {
  const { role, email, name, password } = userUpsertInput.parse(input);
  const passwordHash = await hashPassword(password);

  const existing = await db.user.findUnique({ where: { email } });
  if (!existing) {
    const user = await db.user.create({
      data: { email, passwordHash, displayName: name, role },
    });
    return { id: user.id, created: true };
  }

  await db.user.update({
    where: { id: existing.id },
    data: { passwordHash, displayName: name, role, blockedAt: null },
  });
  await db.session.deleteMany({ where: { userId: existing.id } });
  return { id: existing.id, created: false };
}
