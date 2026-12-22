import { describe, expect, it, vi } from "vitest";
import { GET } from "./route";

// connection() needs a Next.js request scope, which unit tests do not have.
// It only marks the route as request-time; the real behaviour is checked with
// curl against the running server.
vi.mock("next/server", () => ({ connection: async () => {} }));

describe("GET /health", () => {
  it("returns 200 with status ok", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("is not cacheable", async () => {
    expect((await GET()).headers.get("cache-control")).toBe("no-store");
  });
});
