"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { routes } from "@/lib/routes";
import { SESSION_COOKIE } from "@/server/auth/config";
import { deleteSession } from "@/server/auth/session";

/** Ends this device's session and returns to the login page. */
export async function logoutAction(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await deleteSession(token);
  jar.delete(SESSION_COOKIE);
  redirect(routes.login);
}
