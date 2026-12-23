import { describe, expect, it } from "vitest";
import { buildSecurityHeaders } from "./security-headers";

const PRODUCTION = {
  appOrigin: "https://site.example",
  cdnUrl: "https://img.example.com/file/public-bucket",
  b2Endpoint: "https://s3.us-west-004.backblazeb2.com",
  dev: false,
};

/** Headers as a plain object, for readable assertions. */
function headers(input: Parameters<typeof buildSecurityHeaders>[0]) {
  return Object.fromEntries(
    buildSecurityHeaders(input).map(({ key, value }) => [key, value]),
  );
}

/** The CSP split into directives. */
function csp(input: Parameters<typeof buildSecurityHeaders>[0]): string[] {
  return (headers(input)["Content-Security-Policy"] ?? "").split("; ");
}

describe("buildSecurityHeaders", () => {
  it("sends the fixed headers", () => {
    expect(headers(PRODUCTION)).toMatchObject({
      "X-Content-Type-Options": "nosniff",
      // Bunny's player checks the Referer hostname: never stricter than this.
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "DENY",
      "Permissions-Policy":
        "camera=(), microphone=(), geolocation=(), payment=()",
      "Cross-Origin-Opener-Policy": "same-origin",
      "X-Robots-Tag": "noindex, nofollow",
    });
  });

  it("CSP allows exactly what the site uses", () => {
    expect(csp(PRODUCTION)).toEqual([
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://img.example.com",
      "font-src 'self'",
      "connect-src 'self' https://s3.us-west-004.backblazeb2.com https://video.bunnycdn.com",
      "frame-src https://player.mediadelivery.net",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ]);
  });

  it("uses origins, not full URLs", () => {
    const directives = csp(PRODUCTION).join("; ");
    expect(directives).not.toContain("/file/public-bucket");
  });

  it("dev adds what Next dev needs", () => {
    const dev = csp({ ...PRODUCTION, dev: true });
    expect(dev).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
    expect(dev.find((d) => d.startsWith("connect-src"))).toMatch(/ ws:$/);
    const prod = csp(PRODUCTION).join("; ");
    expect(prod).not.toContain("unsafe-eval");
    expect(prod).not.toContain("ws:");
  });

  it("dev lets the site frame its own fake player, production does not", () => {
    const devHeaders = headers({ ...PRODUCTION, dev: true });
    const dev = csp({ ...PRODUCTION, dev: true });
    expect(dev).toContain("frame-src 'self' https://player.mediadelivery.net");
    expect(dev).toContain("frame-ancestors 'self'");
    expect(devHeaders["X-Frame-Options"]).toBe("SAMEORIGIN");
    expect(headers(PRODUCTION)["X-Frame-Options"]).toBe("DENY");
  });

  it("sends HSTS only on https", () => {
    expect(headers(PRODUCTION)["Strict-Transport-Security"]).toBe(
      "max-age=31536000",
    );
    expect(
      headers({ ...PRODUCTION, appOrigin: "http://localhost:3000" })[
        "Strict-Transport-Security"
      ],
    ).toBeUndefined();
  });

  it("no b2 endpoint means no extra connect-src origin", () => {
    const local = csp({ ...PRODUCTION, b2Endpoint: undefined });
    expect(local).toContain("connect-src 'self' https://video.bunnycdn.com");
  });

  it("the dev image route is allowed by its origin", () => {
    const local = csp({
      ...PRODUCTION,
      appOrigin: "http://localhost:3000",
      cdnUrl: "http://localhost:3000/dev-storage/public",
    });
    expect(local).toContain("img-src 'self' data: blob: http://localhost:3000");
  });
});
