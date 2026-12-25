import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "@/lib/zod";
import { log } from "@/server/log";
import { REQUEST_LIMITS } from "@/server/rate-limit/config";

const findDevice = vi.fn();
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/server/db/client", () => ({ db: {} }));
vi.mock("@/server/admin/devices", () => ({
  findDevice: (token: string) => findDevice(token),
}));

import { importRoute } from "./route";

const device = { id: "d1", name: "Mac" };
const handler = vi.fn();
const route = importRoute(z.object({ name: z.string() }), handler);

function call(
  body: string | undefined = '{"name":"x"}',
  headers: Record<string, string> = {},
) {
  return route(
    new Request("http://localhost/api/import/titles/t1", {
      method: "POST",
      body,
      headers: { authorization: "Bearer good", ...headers },
    }),
    { params: Promise.resolve({ id: "t1" }) },
  );
}

beforeEach(() => {
  findDevice
    .mockReset()
    .mockImplementation(async (token) => (token === "good" ? device : null));
  handler.mockReset().mockResolvedValue({ ok: true, data: { id: "t1" } });
});

describe("importRoute", () => {
  it("passes a checked body and the device on, and answers in JSON", async () => {
    const response = await call('{"name":"x","more":1}');
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ id: "t1" });
    expect(handler).toHaveBeenCalledExactlyOnceWith({
      id: "t1",
      input: { name: "x" },
      device,
    });
  });

  it("works for an address without an id", async () => {
    // Next resolves `params` to undefined there, whatever its types say.
    const response = await route(
      new Request("http://localhost/api/import/titles", {
        method: "POST",
        body: '{"name":"x"}',
        headers: { authorization: "Bearer good" },
      }),
      { params: Promise.resolve(undefined) },
    );
    expect(response.status).toBe(200);
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({ id: "" }));
  });

  it.each(["", "Bearer", "Bearer wrong", "Basic good", "good"])(
    "refuses the authorization %j before anything else",
    async (authorization) => {
      const response = await call("not json", { authorization });
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "unauthorized" });
      expect(handler).not.toHaveBeenCalled();
    },
  );

  it("refuses a bad body and names the field", async () => {
    for (const body of ["not json", "[]", '{"name":1}']) {
      expect((await call(body)).status).toBe(422);
    }
    expect(await (await call('{"name":1}')).json()).toMatchObject({
      error: "invalid",
      fieldErrors: { name: expect.any(String) },
    });
    expect((await call(`{"name":"${"x".repeat(70_000)}"}`)).status).toBe(413);
    expect(handler).not.toHaveBeenCalled();
  });

  it.each([
    ["invalid", 422],
    ["not_found", 404],
    ["conflict", 409],
    ["wrong_status", 409],
    ["too_many", 429],
    ["storage", 503],
  ] as const)("answers %s with %i", async (error, status) => {
    handler.mockResolvedValue({ ok: false, error });
    const response = await call();
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
  });

  it("hides what went wrong inside, and logs it without the token", async () => {
    handler.mockRejectedValue(new Error("password=hunter2"));
    const logged = vi.spyOn(log, "error").mockImplementation(() => {});
    const response = await call();
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "unexpected" });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("good");
  });

  it("limits each sender, before looking at the token", async () => {
    const from = (ip: string) => call(undefined, { "x-forwarded-for": ip });
    for (let i = 0; i < REQUEST_LIMITS.import.max; i++) {
      expect((await from("203.0.113.7")).status).toBe(200);
    }
    findDevice.mockClear();
    vi.spyOn(log, "warn").mockImplementation(() => {});
    const refused = await from("203.0.113.7");
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).not.toBeNull();
    expect(findDevice).not.toHaveBeenCalled();
    expect((await from("203.0.113.8")).status).toBe(200);
  });
});
