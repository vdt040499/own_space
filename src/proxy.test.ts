import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { messages } from "@/messages/en";
import { REQUEST_LIMITS } from "@/server/rate-limit/config";

vi.mock("@/server/auth/session", () => ({
  findSessionUser: async () => null,
}));

import { proxy } from "./proxy";

const ORIGIN = "http://localhost:3000";

const get = (ip: string, path = "/") =>
  proxy(
    new NextRequest(`${ORIGIN}${path}`, { headers: { "x-forwarded-for": ip } }),
  );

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
