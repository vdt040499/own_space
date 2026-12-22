import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_UPLOAD_BYTES } from "@/lib/image-limits";
import { signDevUpload } from "@/server/storage/dev-signature";

const SECRET = "s".repeat(32);
const put = vi.fn();

vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/server/env", () => ({
  env: {
    SESSION_SECRET: "s".repeat(32),
    APP_ORIGIN: "http://localhost:3000",
    STORAGE_DRIVER: "local",
  },
}));
vi.mock("@/server/storage", () => ({ getStorage: () => ({ put }) }));

import { OPTIONS, PUT } from "./route";

const nowSeconds = () => Math.floor(Date.now() / 1000);

function request(
  key: string,
  exp: number,
  sig: string,
  init: RequestInit = {},
) {
  const url = new URL("http://localhost:3000/dev-storage/upload");
  url.searchParams.set("key", key);
  url.searchParams.set("exp", String(exp));
  url.searchParams.set("sig", sig);
  return new Request(url, { method: "PUT", body: "data", ...init });
}

function signed(key: string, exp = nowSeconds() + 600) {
  return request(key, exp, signDevUpload(key, exp, SECRET));
}

beforeEach(() => {
  put.mockReset();
  vi.stubEnv("NODE_ENV", "development");
});
afterEach(() => vi.unstubAllEnvs());

describe("dev-storage upload route", () => {
  it("stores the file for a valid signed request", async () => {
    const response = await PUT(signed("uploads/c1/a.png"));
    expect(response.status).toBe(200);
    expect(put).toHaveBeenCalledWith(
      "private",
      "uploads/c1/a.png",
      expect.any(Buffer),
      expect.any(String),
    );
  });

  it("is 404 in production, whatever the signature", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await PUT(signed("uploads/c1/a.png"))).status).toBe(404);
    expect((await OPTIONS()).status).toBe(404);
    expect(put).not.toHaveBeenCalled();
  });

  it("rejects a wrong signature", async () => {
    const exp = nowSeconds() + 600;
    const response = await PUT(
      request("uploads/c1/a.png", exp, "0".repeat(64)),
    );
    expect(response.status).toBe(403);
    expect(put).not.toHaveBeenCalled();
  });

  it("rejects a signature for a different key", async () => {
    const exp = nowSeconds() + 600;
    const sig = signDevUpload("uploads/c1/a.png", exp, SECRET);
    expect((await PUT(request("uploads/c1/b.png", exp, sig))).status).toBe(403);
  });

  it("rejects an expired signature", async () => {
    expect(
      (await PUT(signed("uploads/c1/a.png", nowSeconds() - 1))).status,
    ).toBe(403);
    expect(put).not.toHaveBeenCalled();
  });

  it.each(["../x.png", "/etc/passwd", "a\\b.png", "uploads/../../x"])(
    "rejects the key %j even with a valid signature",
    async (key) => {
      expect((await PUT(signed(key))).status).toBe(403);
      expect(put).not.toHaveBeenCalled();
    },
  );

  it("rejects a missing query with 400", async () => {
    const response = await PUT(
      new Request("http://localhost:3000/dev-storage/upload", {
        method: "PUT",
        body: "x",
      }),
    );
    expect(response.status).toBe(400);
  });

  it("refuses a body over the limit with 413", async () => {
    const key = "uploads/c1/a.png";
    const exp = nowSeconds() + 600;
    const response = await PUT(
      request(key, exp, signDevUpload(key, exp, SECRET), {
        headers: { "content-length": String(MAX_UPLOAD_BYTES + 1) },
      }),
    );
    expect(response.status).toBe(413);
    expect(put).not.toHaveBeenCalled();
  });
});
