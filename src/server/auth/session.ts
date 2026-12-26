import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { db as defaultDb } from "@/server/db/client";
import { env } from "@/server/env";
import { SESSION_TOKEN_BYTES, SESSION_TTL_MS } from "./config";

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: "ADMIN" | "READER";
  /** Several people use this login (see `User.shared`). */
  shared: boolean;
  /** May download. Decided only here; nothing else reads the column. */
  canDownload: boolean;
};

/** The database stores this, never the raw cookie token. */
export function hashToken(token: string): string {
  return createHmac("sha256", env.SESSION_SECRET).update(token).digest("hex");
}

/** Creates a session row and returns the raw token for the cookie. */
export async function createSession(
  userId: string,
  db: PrismaClient = defaultDb,
  now: Date = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(SESSION_TOKEN_BYTES).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  await db.session.create({
    data: { tokenHash: hashToken(token), userId, expiresAt },
  });
  return { token, expiresAt };
}

/**
 * Resolves a cookie token to its user. Unknown, forged and expired tokens
 * all give null, and so does a blocked user; an expired row is removed on
 * the way.
 */
export async function findSessionUser(
  token: string | undefined,
  db: PrismaClient = defaultDb,
  now: Date = new Date(),
): Promise<SessionUser | null> {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const session = await db.session.findUnique({
    where: { tokenHash },
    include: { user: true },
  });
  if (!session) return null;
  if (session.expiresAt <= now) {
    await db.session.deleteMany({ where: { tokenHash } });
    return null;
  }
  const { user } = session;
  if (user.blockedAt) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.displayName,
    role: user.role,
    shared: user.shared,
    canDownload: user.role === "ADMIN" || user.canDownload,
  };
}

export async function deleteSession(
  token: string,
  db: PrismaClient = defaultDb,
): Promise<void> {
  await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}

export async function deleteUserSessions(
  userId: string,
  db: PrismaClient = defaultDb,
): Promise<void> {
  await db.session.deleteMany({ where: { userId } });
}
