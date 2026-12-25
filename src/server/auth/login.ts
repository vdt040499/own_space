import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { loginInput } from "@/lib/auth-schemas";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { db as defaultDb } from "@/server/db/client";
import { getDummyPasswordHash, verifyPassword } from "./password";
import {
  emailLoginLimiter,
  loginKey,
  loginLimiter,
  type LoginLimiter,
} from "./rate-limit";
import { createSession } from "./session";

export type LoginResult =
  | { ok: true; token: string; expiresAt: Date; redirectTo: string }
  | { ok: false; error: "invalid" | "rate_limited" };

export type LoginDeps = {
  db: PrismaClient;
  /** Per email + client IP. */
  limiter: LoginLimiter;
  /** Per email only: the IP is a client-supplied header and can be forged. */
  emailLimiter: LoginLimiter;
  verify: typeof verifyPassword;
};

const defaultDeps: LoginDeps = {
  db: defaultDb,
  limiter: loginLimiter,
  emailLimiter: emailLoginLimiter,
  verify: verifyPassword,
};

/**
 * Core of the login action, kept free of Next APIs so it can be tested.
 * Every failure looks the same to the caller, a blocked user included, and an
 * unknown email still pays for one scrypt verification so timing does not
 * reveal which emails exist.
 */
export async function attemptLogin(
  rawInput: unknown,
  ip: string,
  deps: LoginDeps = defaultDeps,
): Promise<LoginResult> {
  const parsed = loginInput.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { email, password, next } = parsed.data;

  const key = loginKey(email, ip);
  if (deps.limiter.isBlocked(key) || deps.emailLimiter.isBlocked(email)) {
    return { ok: false, error: "rate_limited" };
  }

  const user = await deps.db.user.findUnique({ where: { email } });
  const stored = user?.passwordHash ?? (await getDummyPasswordHash());
  const matches = await deps.verify(password, stored);

  if (!user || !matches || user.blockedAt) {
    deps.limiter.recordFailure(key);
    deps.emailLimiter.recordFailure(email);
    return { ok: false, error: "invalid" };
  }

  deps.limiter.reset(key);
  deps.emailLimiter.reset(email);
  const { token, expiresAt } = await createSession(user.id, deps.db);
  return { ok: true, token, expiresAt, redirectTo: safeRedirectPath(next) };
}
