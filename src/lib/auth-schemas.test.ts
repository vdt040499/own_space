import { describe, expect, it } from "vitest";
import { loginInput, userUpsertInput } from "./auth-schemas";

describe("loginInput", () => {
  it("trims and lower-cases the email", () => {
    const parsed = loginInput.parse({
      email: " Owner@Example.COM ",
      password: "x",
    });
    expect(parsed.email).toBe("owner@example.com");
  });

  it.each([
    { email: "not-an-email", password: "x" },
    { email: "a@b.co", password: "" },
    { email: "a@b.co" },
    { email: "a@b.co", password: "x".repeat(1025) },
  ])("rejects %j", (input) => {
    expect(loginInput.safeParse(input).success).toBe(false);
  });
});

describe("userUpsertInput", () => {
  const valid = {
    role: "READER",
    email: "a@b.co",
    name: "Friends",
    password: "twelve chars!",
  };

  it("accepts a valid input", () => {
    expect(userUpsertInput.safeParse(valid).success).toBe(true);
  });

  it("rejects a password shorter than 12 characters", () => {
    expect(
      userUpsertInput.safeParse({ ...valid, password: "x".repeat(11) }).success,
    ).toBe(false);
  });

  it("rejects an unknown role", () => {
    expect(userUpsertInput.safeParse({ ...valid, role: "OWNER" }).success).toBe(
      false,
    );
  });
});
