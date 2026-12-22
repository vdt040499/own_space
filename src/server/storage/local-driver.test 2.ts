import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { verifyDevUpload } from "./dev-signature";
import { createLocalDriver } from "./local-driver";
import { StorageError } from "./types";

const SECRET = "s".repeat(32);
let root: string;
let now: number;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "os-local-"));
  now = 1_700_000_000_000;
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const make = () =>
  createLocalDriver({
    rootDir: root,
    baseUrl: "http://localhost:3000",
    secret: SECRET,
    now: () => now,
  });

describe("local storage driver", () => {
  it("round-trips put, head, get and delete", async () => {
    const s = make();
    const body = Buffer.from("hello");
    await s.put("public", "comics/t/c/r/1.webp", body, "image/webp");
    expect(await s.head("public", "comics/t/c/r/1.webp")).toEqual({ size: 5 });
    expect((await s.get("public", "comics/t/c/r/1.webp", 100)).toString()).toBe(
      "hello",
    );
    await s.delete("public", "comics/t/c/r/1.webp");
    expect(await s.head("public", "comics/t/c/r/1.webp")).toBeNull();
  });

  it("keeps the two buckets apart", async () => {
    const s = make();
    await s.put("private", "uploads/c/a.png", Buffer.from("x"), "image/png");
    expect(await s.head("public", "uploads/c/a.png")).toBeNull();
  });

  it("treats deleting a missing object as success", async () => {
    await expect(
      make().delete("public", "nope/x.webp"),
    ).resolves.toBeUndefined();
  });

  it("throws too_large when the object is bigger than maxBytes", async () => {
    const s = make();
    await s.put("private", "uploads/c/a.png", Buffer.alloc(50), "image/png");
    await expect(s.get("private", "uploads/c/a.png", 10)).rejects.toMatchObject(
      {
        name: "StorageError",
        code: "too_large",
      },
    );
  });

  it("throws not_found when getting a missing object", async () => {
    await expect(
      make().get("private", "uploads/c/zz.png", 10),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it.each(["../x", "a/../../x", "a\\b", "/etc/passwd", "a\0b", "", "C:/x"])(
    "rejects the unsafe key %j before touching disk",
    async (key) => {
      const s = make();
      await expect(
        s.put("public", key, Buffer.from("x"), "image/png"),
      ).rejects.toBeInstanceOf(StorageError);
      await expect(s.head("public", key)).rejects.toBeInstanceOf(StorageError);
      await expect(s.get("public", key, 10)).rejects.toBeInstanceOf(
        StorageError,
      );
      await expect(s.delete("public", key)).rejects.toBeInstanceOf(
        StorageError,
      );
    },
  );

  it("creates an upload URL whose signature verifies", async () => {
    const out = await make().createUploadUrl("uploads/c1/a.png", "image/png");
    const url = new URL(out.url);
    expect(url.origin + url.pathname).toBe(
      "http://localhost:3000/dev-storage/upload",
    );
    const key = url.searchParams.get("key")!;
    const exp = Number(url.searchParams.get("exp"));
    const sig = url.searchParams.get("sig")!;
    expect(key).toBe("uploads/c1/a.png");
    expect(verifyDevUpload(key, exp, sig, Math.floor(now / 1000), SECRET)).toBe(
      true,
    );
    expect(out.expiresAt.getTime()).toBe(exp * 1000);
    expect(out.headers["Content-Type"]).toBe("image/png");
  });
});
