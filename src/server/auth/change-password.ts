import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { changePasswordInput } from "@/lib/auth-schemas";
import { db as defaultDb } from "@/server/db/client";
import { hashPassword, verifyPassword } from "./password";
import { passwordLimiter, type LoginLimiter } from "./rate-limit";
import { hashToken } from "./session";

export type ChangePasswordResult =
  | { ok: true }
  | {
      ok: false;
      error: "invalid" | "shared" | "wrong_password" | "rate_limited";
    };

export type ChangePasswordDeps = {
  db: PrismaClient;
  /** Per user, so a phone left unlocked cannot be used to guess. */
  limiter: LoginLimiter;
};

const defaultDeps: ChangePasswordDeps = {
  db: defaultDb,
  limiter: passwordLimiter,
};

/**
 * Lets someone choose their own password, and logs out their other devices.
 * A shared account is refused: one friend must not lock out the rest.
 *
 * @param currentToken - The cookie token of this device, which stays logged in.
 */
export async function changePassword(
  userId: string,
  currentToken: string,
  rawInput: unknown,
  deps: ChangePasswordDeps = defaultDeps,
): Promise<ChangePasswordResult> {
  const parsed = changePasswordInput.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { currentPassword, newPassword } = parsed.data;

  const user = await deps.db.user.findUnique({ where: { id: userId } });
  if (!user) return { ok: false, error: "invalid" };
  if (user.shared) return { ok: false, error: "shared" };

  if (deps.limiter.isBlocked(userId))
    return { ok: false, error: "rate_limited" };
  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    deps.limiter.recordFailure(userId);
    return { ok: false, error: "wrong_password" };
  }
  deps.limiter.reset(userId);

  const passwordHash = await hashPassword(newPassword);
  await deps.db.$transaction([
    deps.db.user.update({ where: { id: userId }, data: { passwordHash } }),
    deps.db.session.deleteMany({
      where: { userId, tokenHash: { not: hashToken(currentToken) } },
    }),
  ]);
  return { ok: true };
}
