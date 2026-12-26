import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/action-result";
import type { LoginDetails, PersonInput } from "@/lib/auth-schemas";
import { generatePassword } from "@/server/auth/generate-password";
import { hashPassword } from "@/server/auth/password";
import { forgetWrongPasswords } from "@/server/auth/rate-limit";
import { isNotFound, isUniqueViolation } from "./genres";

export type Person = {
  id: string;
  name: string;
  email: string;
  /** Several people use this login. */
  shared: boolean;
  /** May download photos, albums and videos. */
  canDownload: boolean;
  blocked: boolean;
  lastActiveAt: Date | null;
  /** Logins that still work. */
  devices: number;
};

/**
 * Every query here is limited to friends, so the owner's own account cannot be
 * listed, blocked or deleted from the People page, whatever id is sent.
 */
const FRIENDS = { role: "READER" } as const;

function newest(...dates: (Date | undefined)[]): Date | null {
  return dates.reduce<Date | null>(
    (latest, date) => (date && (!latest || date > latest) ? date : latest),
    null,
  );
}

/**
 * Lists the friends' accounts by name.
 *
 * @param now - Sessions that ended before this do not count as devices.
 */
export async function listPeople(
  db: PrismaClient,
  now: Date = new Date(),
): Promise<Person[]> {
  const users = await db.user.findMany({
    where: FRIENDS,
    orderBy: [{ displayName: "asc" }, { email: "asc" }],
    select: {
      id: true,
      displayName: true,
      email: true,
      shared: true,
      canDownload: true,
      blockedAt: true,
      sessions: {
        where: { expiresAt: { gt: now } },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      },
      progress: {
        orderBy: { viewedAt: "desc" },
        take: 1,
        select: { viewedAt: true },
      },
    },
  });
  return users.map((user) => ({
    id: user.id,
    name: user.displayName,
    email: user.email,
    shared: user.shared,
    canDownload: user.canDownload,
    blocked: user.blockedAt !== null,
    lastActiveAt: newest(
      user.sessions[0]?.createdAt,
      user.progress[0]?.viewedAt,
    ),
    devices: user.sessions.length,
  }));
}

/** Creates a friend's account with a password made here. */
export async function addPerson(
  input: PersonInput,
  db: PrismaClient,
): Promise<ActionResult<LoginDetails>> {
  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  try {
    await db.user.create({
      data: {
        ...FRIENDS,
        email: input.email,
        displayName: input.name,
        passwordHash,
      },
    });
    return { ok: true, data: { ...input, password } };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: "email_taken" };
    throw error;
  }
}

/** Gives a friend a new password and logs them out on every device. */
export async function resetPassword(
  { id }: { id: string },
  db: PrismaClient,
): Promise<ActionResult<LoginDetails>> {
  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  try {
    const [user] = await db.$transaction([
      db.user.update({ where: { id, ...FRIENDS }, data: { passwordHash } }),
      db.session.deleteMany({ where: { userId: id } }),
    ]);
    forgetWrongPasswords(user);
    return {
      ok: true,
      data: { name: user.displayName, email: user.email, password },
    };
  } catch (error) {
    if (isNotFound(error)) return { ok: false, error: "not_found" };
    throw error;
  }
}

/** Logs a friend out everywhere and refuses new logins. Keeps their history. */
export async function blockPerson(
  { id }: { id: string },
  db: PrismaClient,
): Promise<ActionResult<null>> {
  try {
    await db.$transaction([
      db.user.update({
        where: { id, ...FRIENDS },
        data: { blockedAt: new Date() },
      }),
      db.session.deleteMany({ where: { userId: id } }),
    ]);
    return { ok: true, data: null };
  } catch (error) {
    if (isNotFound(error)) return { ok: false, error: "not_found" };
    throw error;
  }
}

/** Lets a blocked friend log in again, with the same password. */
export async function unblockPerson(
  { id }: { id: string },
  db: PrismaClient,
): Promise<ActionResult<null>> {
  try {
    await db.user.update({
      where: { id, ...FRIENDS },
      data: { blockedAt: null },
    });
    return { ok: true, data: null };
  } catch (error) {
    if (isNotFound(error)) return { ok: false, error: "not_found" };
    throw error;
  }
}

/** Lets a friend download, or stops it. Works from their next request. */
export async function setCanDownload(
  { id }: { id: string },
  canDownload: boolean,
  db: PrismaClient,
): Promise<ActionResult<null>> {
  try {
    await db.user.update({ where: { id, ...FRIENDS }, data: { canDownload } });
    return { ok: true, data: null };
  } catch (error) {
    if (isNotFound(error)) return { ok: false, error: "not_found" };
    throw error;
  }
}

/** Deletes an account; its sessions and history go with it (cascade). */
export async function deletePerson(
  { id }: { id: string },
  db: PrismaClient,
): Promise<ActionResult<null>> {
  try {
    await db.user.delete({ where: { id, ...FRIENDS } });
    return { ok: true, data: null };
  } catch (error) {
    if (isNotFound(error)) return { ok: false, error: "not_found" };
    throw error;
  }
}
