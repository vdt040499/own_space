import { readFileSync } from "node:fs";
import { globSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Pages that must stay reachable without a session. */
const PUBLIC_PAGES = ["src/app/login/page.tsx"];
/** Route handlers that must stay reachable without a session. */
const PUBLIC_ROUTES = [
  "src/app/health/route.ts",
  "src/app/dev-images/[...key]/route.ts",
  // Development only and signature-checked; see the route comments.
  "src/app/dev-storage/upload/route.ts",
  "src/app/dev-storage/[bucket]/[...key]/route.ts",
];

const GUARD = /requireUser\(|requireAdmin\(/;

const norm = (p: string) => p.replaceAll("\\", "/");

describe("server-side auth guard", () => {
  const pages = globSync("src/app/**/page.tsx").map(norm);
  const routes = globSync("src/app/**/route.ts").map(norm);

  it("finds the app's pages", () => {
    expect(pages.length).toBeGreaterThan(0);
  });

  it.each(pages.filter((p) => !PUBLIC_PAGES.includes(p)))(
    "%s calls requireUser or requireAdmin",
    (file) => {
      expect(readFileSync(file, "utf8")).toMatch(GUARD);
    },
  );

  it.each(routes.filter((p) => !PUBLIC_ROUTES.includes(p)))(
    "%s calls requireUser or requireAdmin",
    (file) => {
      expect(readFileSync(file, "utf8")).toMatch(GUARD);
    },
  );
});
