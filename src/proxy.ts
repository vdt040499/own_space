import { NextResponse, type NextRequest } from "next/server";
import { routes } from "@/lib/routes";
import { SESSION_COOKIE } from "@/server/auth/config";

/**
 * Optimistic gate: no session cookie means go to login. It cannot tell a real
 * session from a forged cookie. The real check is `requireUser()` on the
 * server in every page, server action and route handler.
 */
export function proxy(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  const login = new URL(routes.login, request.url);
  login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

export const config = {
  // Skip login, health, dev images, robots, Next internals and files with an extension.
  matcher: [
    "/((?!login|health|dev-images|robots\\.txt|_next/static|_next/image|favicon\\.ico|.*\\..*).*)",
  ],
};
