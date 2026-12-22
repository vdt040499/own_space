import { afterEach, describe, expect, it, vi } from "vitest";
import { imageUrl } from "./image-url";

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
