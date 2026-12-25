import { NextResponse, type NextRequest } from "next/server";
import { isAdminPath, isApiPath, routes } from "@/lib/routes";
import { messages } from "@/messages/en";
import { SESSION_COOKIE } from "@/server/auth/config";
import { findSessionUser } from "@/server/auth/session";
import { clientIp } from "@/server/http/client-ip";
import { log } from "@/server/log";
import {
  checkRequestLimit,
  createRequestLimiters,
} from "@/server/rate-limit/request-limit";

const UNAUTHORIZED_STATUS = 401;
const FORBIDDEN_STATUS = 403;

/** One set per process: the app runs as a single Node process. */
const limiters = createRequestLimiters();

function toLogin(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const login = new URL(routes.login, request.url);
  login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

/**
 * First gate. Anywhere: no session cookie means go to login, or a 401 for a
 * JSON endpoint, whose caller cannot use a login page (it cannot tell a
 * real session from a forged cookie; the real check is `requireUser()` in
 * every page, server action and route handler). Under /admin it also looks
 * the session up, so a READER gets a real 403 even when the page streams.
 * Before all that, each client IP has a request budget (`rate-limit/config`).
 */
export async function proxy(request: NextRequest) {
  const limited = checkRequestLimit(
    request,
    limiters,
    process.env.NODE_ENV === "production",
  );
  if (limited) {
    log.warn("rate_limited", {
      ip: clientIp(request.headers),
      path: request.nextUrl.pathname,
      method: request.method,
    });
    return limited;
  }

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) {
    return isApiPath(request.nextUrl.pathname)
      ? new NextResponse(null, { status: UNAUTHORIZED_STATUS })
      : toLogin(request);
  }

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
  // Skip login, health, the signed webhook, the import API (device tokens), dev
  // routes, robots, Next internals and files with an extension.
  matcher: [
    "/((?!login|health|dev-images|dev-storage|dev-video|api/bunny-webhook|api/import/|robots\\.txt|_next/static|_next/image|favicon\\.ico|.*\\..*).*)",
  ],
};
