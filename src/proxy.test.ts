import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { messages } from "@/messages/en";
import { REQUEST_LIMITS } from "@/server/rate-limit/config";

vi.mock("@/server/auth/session", () => ({
  findSessionUser: async () => null,
}));

import { config, proxy } from "./proxy";

const ORIGIN = "http://localhost:3000";

const send = (ip: string, path: string, method: string) =>
  proxy(
    new NextRequest(`${ORIGIN}${path}`, {
      method,
      headers: { "x-forwarded-for": ip },
    }),
  );
const get = (ip: string, path = "/") => send(ip, path, "GET");

describe("proxy rate limit", () => {
  it("answers 429 past the page limit, before the login redirect", async () => {
    for (let i = 0; i < REQUEST_LIMITS.page.max; i++) {
      expect((await get("198.51.100.1")).status).toBe(307);
    }
    const refused = await get("198.51.100.1");
    expect(refused.status).toBe(429);
    expect(await refused.text()).toBe(messages.rateLimited);
  });

  it("keeps a separate budget per client IP", async () => {
    expect((await get("198.51.100.2")).status).toBe(307);
  });
});

describe("proxy matcher", () => {
  const covers = (path: string) =>
    config.matcher.some((pattern) => new RegExp(`^${pattern}$`).test(path));

  it("leaves the import API to its own check, and nothing beside it", () => {
    expect(covers("/api/import/titles")).toBe(false);
    expect(covers("/api/importer")).toBe(true);
    expect(covers("/admin/devices")).toBe(true);
  });
});

describe("proxy without a session cookie", () => {
  it("sends a page to login", async () => {
    const response = await get("198.51.100.3", "/browse");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/login?next=%2Fbrowse");
  });

  it.each([
    ["POST", "/api/progress"],
    ["GET", "/api/recent-titles?slug=wind-knight"],
  ])("answers 401 to %s %s", async (method, path) => {
    const response = await send("198.51.100.4", path, method);
    expect(response.status).toBe(401);
    expect(response.headers.get("location")).toBeNull();
    expect(await response.text()).toBe("");
  });
});
