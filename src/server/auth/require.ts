import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { forbidden, redirect, unauthorized } from "next/navigation";
import { routes } from "@/lib/routes";
import { refuse } from "@/server/downloads/answers";
import { SESSION_COOKIE } from "./config";
import { findSessionUser, type SessionUser } from "./session";

/** The logged-in user for this request, or null. Cached per request. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  // Session expiry compares with the current time, which Next only allows at request time.
  await connection();
  return findSessionUser(jar.get(SESSION_COOKIE)?.value);
});

/**
 * Every page, server action and route handler calls this first. The proxy only
 * checks that a cookie exists; this checks that the session is real.
 *
 * @param nextPath - Where to return to after login.
 */
export async function requireUser(nextPath?: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (user) return user;
  const query = nextPath ? `?next=${encodeURIComponent(nextPath)}` : "";
  redirect(`${routes.login}${query}`);
}

/** Like requireUser for a JSON endpoint: answers 401 instead of a redirect. */
export async function requireApiUser(): Promise<SessionUser> {
  return (await getSessionUser()) ?? unauthorized();
}

/**
 * For the download routes. Unlike the others it returns the refusal, because
 * the browser shows it to a person and `forbidden()` in a route is empty.
 */
export async function requireDownloader(): Promise<SessionUser | Response> {
  const user = await getSessionUser();
  if (!user) return refuse(401);
  return user.canDownload ? user : refuse(403);
}

/** Like requireUser, and anyone who is not an ADMIN gets a 403. */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "ADMIN") forbidden();
  return user;
}
