import { describe, expect, it } from "vitest";
import { EnvValidationError, parseServerEnv } from "./env-schema";

const validEnv = {
  DATABASE_URL: "postgresql://app:app@localhost:5432/app",
  SESSION_SECRET: "x".repeat(32),
  APP_ORIGIN: "http://localhost:3000",
  NEXT_PUBLIC_CDN_URL: "http://localhost:3000/dev-images",
};

describe("parseServerEnv", () => {
  it("returns typed values for a valid env", () => {
    expect(parseServerEnv(validEnv)).toEqual(validEnv);
  });

  it("treats empty strings as missing", () => {
    expect(() => parseServerEnv({ ...validEnv, SESSION_SECRET: "" })).toThrow(
      /SESSION_SECRET/,
    );
  });

  it("lists every missing variable in one error", () => {
    try {
      parseServerEnv({});
      expect.fail("expected parseServerEnv to throw");
    } catch (e) {
      expect(e).toBeInstanceOf(EnvValidationError);
      expect([...(e as EnvValidationError).variables].sort()).toEqual([
        "APP_ORIGIN",
        "DATABASE_URL",
        "NEXT_PUBLIC_CDN_URL",
        "SESSION_SECRET",
      ]);
    }
  });

  it("rejects a non-URL DATABASE_URL and APP_ORIGIN", () => {
    expect(() => parseServerEnv({ ...validEnv, DATABASE_URL: "nope" })).toThrow(
      /DATABASE_URL/,
    );
    expect(() =>
      parseServerEnv({ ...validEnv, APP_ORIGIN: "localhost" }),
    ).toThrow(/APP_ORIGIN/);
  });

  it("requires NEXT_PUBLIC_CDN_URL to be a URL without leaking it", () => {
    expect(() =>
      parseServerEnv({ ...validEnv, NEXT_PUBLIC_CDN_URL: "not a url" }),
    ).toThrow(/NEXT_PUBLIC_CDN_URL/);
    expect(() =>
      parseServerEnv({ ...validEnv, NEXT_PUBLIC_CDN_URL: "" }),
    ).toThrow(/NEXT_PUBLIC_CDN_URL/);
  });

  it("rejects a SESSION_SECRET shorter than 32 characters", () => {
    expect(() =>
      parseServerEnv({ ...validEnv, SESSION_SECRET: "x".repeat(31) }),
    ).toThrow(/SESSION_SECRET/);
  });

  it("never prints variable values", () => {
    const secret = "s3cr3t-value-that-is-too-short";
    try {
      parseServerEnv({ ...validEnv, SESSION_SECRET: secret });
      expect.fail("expected parseServerEnv to throw");
    } catch (e) {
      expect(e).toBeInstanceOf(EnvValidationError);
      expect((e as Error).message).not.toContain(secret);
    }
  });

  it("ignores unrelated variables", () => {
    expect(parseServerEnv({ ...validEnv, PATH: "/usr/bin" })).toEqual(validEnv);
  });
});
