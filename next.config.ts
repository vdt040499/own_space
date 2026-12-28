import type { NextConfig } from "next";
import { buildSecurityHeaders } from "./src/lib/security-headers";

/** E2E uses its own build folder so it can run beside a `pnpm dev` server. */
const DEFAULT_DIST_DIR = ".next";
const DIST_DIR = process.env.NEXT_DIST_DIR || DEFAULT_DIST_DIR;

/** Used only if the environment check has not stopped startup already. */
const DEV_ORIGIN = "http://localhost:3000";

const nextConfig: NextConfig = {
  distDir: DIST_DIR,
  // A self-contained server for the Docker image (docs: output.md).
  output: "standalone",
  // Project rules live in CLAUDE.md; do not let `next dev` write AGENTS.md.
  agentRules: false,
  // The dev badge covers buttons at the bottom of a phone screen in E2E runs.
  ...(DIST_DIR === DEFAULT_DIST_DIR ? {} : { devIndicators: false }),
  experimental: {
    agentUpgrade: false,
    // Lets requireAdmin() call forbidden() for a 403 page.
    authInterrupts: true,
    // E2E runs are throwaway: skip the on-disk cache so they do not fill the disk.
    turbopackFileSystemCacheForDev: DIST_DIR === DEFAULT_DIST_DIR,
  },
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      {
        source: "/:path*",
        // Read at build time: next.config is serialized into the server.
        headers: buildSecurityHeaders({
          appOrigin: process.env.APP_ORIGIN || DEV_ORIGIN,
          cdnUrl: process.env.NEXT_PUBLIC_CDN_URL || DEV_ORIGIN,
          b2Endpoint: process.env.B2_ENDPOINT || undefined,
          dev: process.env.NODE_ENV !== "production",
        }),
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
