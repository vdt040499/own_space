import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

// connection() needs a Next.js request scope, which unit tests do not have.
// It only marks the route as request-time; the real behaviour is checked with
// curl against the running server.
vi.mock("next/server", () => ({ connection: async () => {} }));

const checkDatabase = vi.hoisted(() => vi.fn<() => Promise<boolean>>());
vi.mock("@/server/db/health", () => ({ checkDatabase }));

describe("GET /health", () => {
  beforeEach(() => {
    checkDatabase.mockReset();
  });

  it("returns 200 with status ok when the database answers", async () => {
    checkDatabase.mockResolvedValue(true);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("returns 503 with status unavailable when the database does not answer", async () => {
    checkDatabase.mockResolvedValue(false);
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "unavailable" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
