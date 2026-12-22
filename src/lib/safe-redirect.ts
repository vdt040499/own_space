import { routes } from "./routes";

export const REDIRECT_MAX_LENGTH = 2048;

/**
 * Accepts only a path on this site. Anything else (absolute URLs, `//host`,
 * backslashes, the login page itself, or encoded tricks) becomes `/`.
 */
export function safeRedirectPath(next: unknown): string {
  if (typeof next !== "string" || next.length === 0) return routes.home;
  if (next.length > REDIRECT_MAX_LENGTH) return routes.home;

  let decoded: string;
  try {
    decoded = decodeURIComponent(next);
  } catch {
    return routes.home;
  }

  for (const candidate of [next, decoded]) {
    if (!candidate.startsWith("/")) return routes.home;
    if (candidate.startsWith("//") || candidate.includes("\\")) {
      return routes.home;
    }
  }

  const path = next.split(/[?#]/)[0];
  if (path === routes.login) return routes.home;
  return next;
}
