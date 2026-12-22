import "server-only";
import { env } from "@/server/env";
import { SESSION_COOKIE } from "./config";

/** Options for the session cookie. `Secure` follows the site's own scheme. */
export function sessionCookieOptions(expires: Date) {
  return {
    name: SESSION_COOKIE,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env.APP_ORIGIN.startsWith("https:"),
    path: "/",
    expires,
  };
}
