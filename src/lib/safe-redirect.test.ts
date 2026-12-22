import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "./safe-redirect";

describe("safeRedirectPath", () => {
  it("keeps a local path with a query", () => {
    expect(safeRedirectPath("/titles/a?x=1")).toBe("/titles/a?x=1");
  });

  it.each([
    undefined,
    null,
    42,
    "",
    "//evil.example",
    "/\\evil.example",
    "https://evil.example",
    "javascript:alert(1)",
    "/login",
    "/login?next=/x",
    "titles",
    "/%2F%2Fevil.example",
    "/%5Cevil.example",
    "/" + "a".repeat(2048),
  ])("falls back to / for %j", (value) => {
    expect(safeRedirectPath(value)).toBe("/");
  });
});
