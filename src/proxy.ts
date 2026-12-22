import { NextResponse, type NextRequest } from "next/server";
import { isAdminPath, routes } from "@/lib/routes";
import { messages } from "@/messages/vi";
import { SESSION_COOKIE } from "@/server/auth/config";
import { findSessionUser } from "@/server/auth/session";

const FORBIDDEN_STATUS = 403;

function toLogin(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const login = new URL(routes.login, request.url);
  login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

/**
 * First gate. Anywhere: no session cookie means go to login (it cannot tell a
 * real session from a forged cookie; the real check is `requireUser()` in
 * every page, server action and route handler). Under /admin it also looks
 * the session up, so a READER gets a real 403 even when the page streams.
 */
export async function proxy(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return toLogin(request);

  if (isAdminPath(request.nextUrl.pathname)) {
    const user = await findSessionUser(token);
    if (!user) return toLogin(request);
    if (user.role !== "ADMIN") {
      return new NextResponse(messages.forbidden.title, {
        status: FORBIDDEN_STATUS,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }
  }
  return NextResponse.next();
}

export const config = {
  // Skip login, health, the signed webhook, dev routes, robots, Next internals
  // and files with an extension.
  matcher: [
    "/((?!login|health|dev-images|dev-storage|dev-video|api/bunny-webhook|robots\\.txt|_next/static|_next/image|favicon\\.ico|.*\\..*).*)",
  ],
};
