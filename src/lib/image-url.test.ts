import { afterEach, describe, expect, it, vi } from "vitest";
import { imageUrl, titleImageUrl } from "./image-url";

describe("titleImageUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("never points an owner-only image at the public address", () => {
    vi.stubEnv("NEXT_PUBLIC_CDN_URL", "https://cdn.test");
    expect(titleImageUrl({ ownerOnly: false }, "covers/t/a.webp")).toBe(
      "https://cdn.test/covers/t/a.webp",
    );
    expect(titleImageUrl({ ownerOnly: true }, "covers/t/a.webp")).toBe(
      "/admin/images/covers/t/a.webp",
    );
  });
});

describe("imageUrl", () => {
  it("joins the CDN base and the key, ignoring a trailing slash", () => {
    expect(imageUrl("seed/a/1/2.webp", "https://cdn.example/")).toBe(
      "https://cdn.example/seed/a/1/2.webp",
    );
  });

  it("encodes each segment but keeps the slashes", () => {
    expect(imageUrl("a b/c#d.webp", "https://cdn.example")).toBe(
      "https://cdn.example/a%20b/c%23d.webp",
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("throws when the base is missing", () => {
    expect(() => imageUrl("a.webp", "")).toThrow();
  });

  it("reads NEXT_PUBLIC_CDN_URL by default", () => {
    vi.stubEnv("NEXT_PUBLIC_CDN_URL", "https://cdn.test");
    expect(imageUrl("a.webp")).toBe("https://cdn.test/a.webp");
    vi.stubEnv("NEXT_PUBLIC_CDN_URL", "");
    expect(() => imageUrl("a.webp")).toThrow();
  });
});
