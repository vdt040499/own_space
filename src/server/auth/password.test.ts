import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("password hashing", () => {
  it("verifies the correct password", async () => {
    const stored = await hashPassword("correct horse battery");
    expect(await verifyPassword("correct horse battery", stored)).toBe(true);
  });

  it("rejects a wrong password", async () => {
    const stored = await hashPassword("correct horse battery");
    expect(await verifyPassword("wrong horse battery", stored)).toBe(false);
  });

  it("salts every hash", async () => {
    const a = await hashPassword("same password 123");
    const b = await hashPassword("same password 123");
    expect(a).not.toBe(b);
  });

  it("stores the documented format", async () => {
    const stored = await hashPassword("some password 12345");
    expect(stored).toMatch(
      /^scrypt\$65536\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/,
    );
  });

  it.each([
    "",
    "scrypt$1$2",
    "bcrypt$65536$8$1$aaaa$bbbb",
    "scrypt$65536$8$1$!!$!!",
    "scrypt$abc$8$1$aaaa$bbbb",
  ])("returns false for malformed stored value %j", async (stored) => {
    expect(await verifyPassword("x", stored)).toBe(false);
  });
});
