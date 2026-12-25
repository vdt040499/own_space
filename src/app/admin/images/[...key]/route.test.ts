import { beforeEach, describe, expect, it, vi } from "vitest";
import { StorageError } from "@/server/storage/types";

const requireAdmin = vi.fn();
const get = vi.fn();
vi.mock("@/server/auth/require", () => ({
  requireAdmin: () => requireAdmin(),
}));
vi.mock("@/server/storage", async () => ({
  ...(await vi.importActual<object>("@/server/storage/types")),
  getStorage: () => ({ get }),
}));

import { GET } from "./route";

const ask = (key: string) =>
  GET(new Request(`http://localhost/admin/images/${key}`), {
    params: Promise.resolve({ key: key.split("/") }),
  });

beforeEach(() => {
  requireAdmin.mockReset().mockResolvedValue({ role: "ADMIN" });
  get.mockReset().mockResolvedValue(Buffer.from("picture"));
});

describe("GET /admin/images", () => {
  it.each([
    "covers/t/run.webp",
    "comics/t/c/run/1.webp",
    "albums/t/p/run/large.webp",
  ])(
    "serves %s from the private bucket and keeps it out of caches",
    async (key) => {
      const response = await ask(key);
      expect(response.status).toBe(200);
      expect(await response.text()).toBe("picture");
      expect(get).toHaveBeenCalledWith("private", key, expect.any(Number));
      expect(response.headers.get("content-type")).toBe("image/webp");
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    },
  );

  it("reads nothing for anyone but the ADMIN", async () => {
    requireAdmin.mockRejectedValue(new Error("NEXT_HTTP_ERROR_FALLBACK;403"));
    await expect(ask("covers/t/run.webp")).rejects.toThrow("403");
    expect(get).not.toHaveBeenCalled();
  });

  it.each([
    "uploads/c/11111111-1111-1111-1111-111111111111.png",
    "uploads/covers/t/11111111-1111-1111-1111-111111111111.png",
    "uploads/albums/t/11111111-1111-1111-1111-111111111111.webp",
    "covers/../uploads/x.png",
    "covers",
    "other/x.webp",
  ])("does not serve %s", async (key) => {
    expect((await ask(key)).status).toBe(404);
    expect(get).not.toHaveBeenCalled();
  });

  it("answers 404 for a missing file and lets other errors through", async () => {
    get.mockRejectedValueOnce(new StorageError("not_found"));
    expect((await ask("covers/t/run.webp")).status).toBe(404);
    get.mockRejectedValueOnce(new StorageError("request_failed"));
    await expect(ask("covers/t/run.webp")).rejects.toThrow("request_failed");
  });
});
