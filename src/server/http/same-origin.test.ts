import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/env", () => ({
  env: { APP_ORIGIN: "https://comics.example.test/" },
}));

import { isSameOrigin } from "./same-origin";

const from = (origin?: string) =>
  new Request("https://comics.example.test/api/progress", {
    method: "POST",
    headers: origin === undefined ? {} : { origin },
  });

describe("isSameOrigin", () => {
  it("accepts this site", () => {
    expect(isSameOrigin(from("https://comics.example.test"))).toBe(true);
  });

  it.each([
    undefined,
    "",
    "null",
    "http://comics.example.test",
    "https://comics.example.test:8443",
    "https://comics.example.test.evil.example",
    "https://evil.example",
  ])("refuses %j", (origin) => {
    expect(isSameOrigin(from(origin))).toBe(false);
  });
});
