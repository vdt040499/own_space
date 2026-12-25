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
  // Bunny sends no session cookie; the HMAC signature is the check.
  "src/app/api/bunny-webhook/route.ts",
  // The fake video provider: development only, uploads are signature-checked.
  "src/app/dev-video/upload/route.ts",
  "src/app/dev-video/upload/[id]/route.ts",
  "src/app/dev-video/player/[id]/route.ts",
];

/** Called by the owner's app, which has a device token and no session. */
const isImportRoute = (path: string) => path.startsWith("src/app/api/import/");
/** `importRoute` checks the token, so a route may export nothing else. */
const IMPORT_EXPORT = /^export const (GET|POST) = importRoute\($/;

const GUARD = /requireUser\(|requireAdmin\(|requireApiUser\(/;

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

  it.each(
    routes.filter((p) => !PUBLIC_ROUTES.includes(p) && !isImportRoute(p)),
  )("%s calls requireUser, requireAdmin or requireApiUser", (file) => {
    expect(readFileSync(file, "utf8")).toMatch(GUARD);
  });

  it.each(routes.filter(isImportRoute))(
    "%s exports only importRoute(…) constants",
    (file) => {
      const exported = readFileSync(file, "utf8").match(/^export\b.*$/gm) ?? [];
      expect(exported.length).toBeGreaterThan(0);
      for (const line of exported) {
        expect(line.replace(/\(.+$/, "(")).toMatch(IMPORT_EXPORT);
      }
    },
  );
});

/** Source files that break the admin action rules, as a list of reasons. */
export function adminActionViolations(source: string): string[] {
  const problems: string[] = [];
  if (/export\s+(async\s+)?function/.test(source)) {
    problems.push("exports a function declaration");
  }
  if (/export\s+default/.test(source)) problems.push("has a default export");
  if (/export\s*\{/.test(source)) problems.push("re-exports names");
  for (const [line] of source.matchAll(/^export\b.*$/gm)) {
    if (/^export\s+type\b/.test(line)) continue;
    if (!/^export\s+const\s+\w+\s*=\s*adminAction\(/.test(line)) {
      problems.push("exports something that is not adminAction(…)");
    }
  }
  return problems;
}

describe("admin pages and actions", () => {
  const adminPages = globSync("src/app/admin/**/page.tsx").map(norm);
  const adminActions = globSync("src/app/admin/**/actions.ts").map(norm);

  it("finds the admin pages", () => {
    expect(adminPages.length).toBeGreaterThan(0);
  });

  it.each(adminPages)("%s calls requireAdmin", (file) => {
    expect(readFileSync(file, "utf8")).toMatch(/requireAdmin\(/);
  });

  it.each(adminActions)("%s exports only adminAction(…) constants", (file) => {
    expect(adminActionViolations(readFileSync(file, "utf8"))).toEqual([]);
  });

  it("flags an action that skips adminAction", () => {
    expect(
      adminActionViolations("export async function save() {}"),
    ).not.toEqual([]);
    expect(
      adminActionViolations("export const save = async () => {};"),
    ).not.toEqual([]);
    expect(adminActionViolations("export let save = run;")).not.toEqual([]);
    expect(
      adminActionViolations("export const save: Action = run;"),
    ).not.toEqual([]);
    expect(
      adminActionViolations("export const save = adminAction(schema, run);"),
    ).toEqual([]);
  });
});
