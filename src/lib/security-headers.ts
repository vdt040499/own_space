import { BUNNY_API_ORIGIN, BUNNY_PLAYER_ORIGIN } from "./video-hosts";

export type SecurityHeaderInput = {
  /** The site's own origin; HSTS is sent only when it is https. */
  appOrigin: string;
  /** Base URL of public images (CDN, B2, or the dev route). */
  cdnUrl: string;
  /** B2's S3 endpoint, which receives presigned PUTs from the browser. */
  b2Endpoint?: string;
  /**
   * Development: `next dev` needs eval and a websocket for hot reload, and
   * the local video driver's fake player is framed from this site.
   */
  dev: boolean;
};

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

/**
 * Every security header the site sends, including a static CSP.
 *
 * The CSP has no nonce: the app uses Partial Prerendering, which Next.js
 * documents as incompatible with nonces, so inline scripts are allowed.
 * Pure (reads no environment) so `next.config.ts` and tests can call it.
 *
 * @returns Headers in the shape `next.config.ts` `headers()` expects.
 */
export function buildSecurityHeaders(
  input: SecurityHeaderInput,
): { key: string; value: string }[] {
  const origin = (url: string) => new URL(url).origin;
  const script = ["'self'", "'unsafe-inline'"];
  const connect = ["'self'"];
  const frames = [BUNNY_PLAYER_ORIGIN];
  // The local video driver's fake player is a page on this site.
  let frameAncestors = "'none'";
  let frameOptions = "DENY";
  if (input.b2Endpoint) connect.push(origin(input.b2Endpoint));
  connect.push(BUNNY_API_ORIGIN);
  if (input.dev) {
    script.push("'unsafe-eval'");
    connect.push("ws:");
    frames.unshift("'self'");
    frameAncestors = "'self'";
    frameOptions = "SAMEORIGIN";
  }

  const csp = [
    "default-src 'self'",
    `script-src ${script.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${origin(input.cdnUrl)}`,
    "font-src 'self'",
    `connect-src ${connect.join(" ")}`,
    `frame-src ${frames.join(" ")}`,
    `frame-ancestors ${frameAncestors}`,
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");

  const headers = [
    { key: "Content-Security-Policy", value: csp },
    { key: "X-Content-Type-Options", value: "nosniff" },
    // Bunny's player checks the Referer hostname, so keep the origin in it.
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: frameOptions },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=()",
    },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "X-Robots-Tag", value: "noindex, nofollow" },
  ];
  if (new URL(input.appOrigin).protocol === "https:") {
    headers.push({
      key: "Strict-Transport-Security",
      value: `max-age=${ONE_YEAR_SECONDS}`,
    });
  }
  return headers;
}
