import "server-only";
import { env } from "@/server/env";

/**
 * True only when the browser says the request comes from this site. Next.js
 * checks this for server actions but not for route handlers. A request with
 * no Origin header is refused: browsers always send one with a POST.
 */
export function isSameOrigin(request: Request): boolean {
  return request.headers.get("origin") === new URL(env.APP_ORIGIN).origin;
}
