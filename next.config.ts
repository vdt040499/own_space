import type { NextConfig } from "next";

/** E2E uses its own build folder so it can run beside a `pnpm dev` server. */
const DEFAULT_DIST_DIR = ".next";
const DIST_DIR = process.env.NEXT_DIST_DIR || DEFAULT_DIST_DIR;

const nextConfig: NextConfig = {
  distDir: DIST_DIR,
  // Project rules live in CLAUDE.md; do not let `next dev` write AGENTS.md.
  agentRules: false,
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
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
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
