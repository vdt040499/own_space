import { describe, expect, it } from "vitest";
import { generatePassword } from "./generate-password";

describe("generatePassword", () => {
  it("is four groups of four easy-to-type characters", () => {
    // No l, o, 0 or 1: they look alike on a phone.
    expect(generatePassword()).toMatch(
      /^[a-kmnp-z2-9]{4}(-[a-kmnp-z2-9]{4}){3}$/,
    );
  });

  it("does not repeat", () => {
    const made = Array.from({ length: 1000 }, () => generatePassword());
    expect(new Set(made).size).toBe(1000);
  });
});
