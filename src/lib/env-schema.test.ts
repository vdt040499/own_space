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
    expect(parseServerEnv(validEnv)).toEqual({
      ...validEnv,
      STORAGE_DRIVER: "local",
      VIDEO_DRIVER: "local",
      VIDEO_RECHECK_SECONDS: 60,
    });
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
    expect(parseServerEnv({ ...validEnv, PATH: "/usr/bin" })).toEqual({
      ...validEnv,
      STORAGE_DRIVER: "local",
      VIDEO_DRIVER: "local",
      VIDEO_RECHECK_SECONDS: 60,
    });
  });
});

describe("storage settings", () => {
  const b2 = {
    ...validEnv,
    STORAGE_DRIVER: "b2",
    B2_ENDPOINT: "https://s3.us-west-004.backblazeb2.com",
    B2_REGION: "us-west-004",
    B2_KEY_ID: "id",
    B2_APPLICATION_KEY: "key",
    B2_PRIVATE_BUCKET: "priv",
    B2_PUBLIC_BUCKET: "pub",
  };

  it("defaults to the local driver outside production", () => {
    expect(parseServerEnv(validEnv).STORAGE_DRIVER).toBe("local");
  });

  it("accepts a full B2 configuration", () => {
    // Production needs the real video provider too.
    const parsed = parseServerEnv({
      ...b2,
      NODE_ENV: "production",
      VIDEO_DRIVER: "bunny",
      BUNNY_LIBRARY_ID: "1",
      BUNNY_API_KEY: "a",
      BUNNY_WEBHOOK_SECRET: "b",
      BUNNY_TOKEN_KEY: "c",
      CONTACT_EMAIL: "owner@example.com",
    });
    expect(parsed.STORAGE_DRIVER).toBe("b2");
  });

  it("names the missing B2 variable when the driver is b2", () => {
    const { B2_KEY_ID: _omit, ...rest } = b2;
    void _omit;
    try {
      parseServerEnv(rest);
      expect.fail("expected parseServerEnv to throw");
    } catch (e) {
      expect(e).toBeInstanceOf(EnvValidationError);
      expect((e as EnvValidationError).variables).toEqual(["B2_KEY_ID"]);
    }
  });

  it("does not require B2 variables for the local driver", () => {
    expect(() =>
      parseServerEnv({ ...validEnv, STORAGE_DRIVER: "local" }),
    ).not.toThrow();
  });

  it("refuses the local driver in production", () => {
    expect(() =>
      parseServerEnv({
        ...validEnv,
        STORAGE_DRIVER: "local",
        NODE_ENV: "production",
      }),
    ).toThrow(/STORAGE_DRIVER/);
    expect(() =>
      parseServerEnv({ ...validEnv, NODE_ENV: "production" }),
    ).toThrow(/STORAGE_DRIVER/);
  });

  it("rejects an unknown driver", () => {
    expect(() => parseServerEnv({ ...validEnv, STORAGE_DRIVER: "s3" })).toThrow(
      /STORAGE_DRIVER/,
    );
  });
});

describe("video settings", () => {
  const bunny = {
    ...validEnv,
    VIDEO_DRIVER: "bunny",
    BUNNY_LIBRARY_ID: "1",
    BUNNY_API_KEY: "a",
    BUNNY_WEBHOOK_SECRET: "b",
    BUNNY_TOKEN_KEY: "c",
  };

  it("needs every Bunny value for the bunny driver, naming the missing one", () => {
    expect(parseServerEnv(bunny).VIDEO_DRIVER).toBe("bunny");
    expect(() => parseServerEnv({ ...bunny, BUNNY_TOKEN_KEY: "" })).toThrow(
      /BUNNY_TOKEN_KEY/,
    );
  });

  it("refuses the local driver in production", () => {
    expect(() =>
      parseServerEnv({
        ...validEnv,
        NODE_ENV: "production",
        VIDEO_DRIVER: "local",
      }),
    ).toThrow(/VIDEO_DRIVER/);
  });

  it("refuses a recheck interval of zero", () => {
    expect(() =>
      parseServerEnv({ ...validEnv, VIDEO_RECHECK_SECONDS: "0" }),
    ).toThrow(/VIDEO_RECHECK_SECONDS/);
  });
});

describe("contact settings", () => {
  const production = {
    ...validEnv,
    NODE_ENV: "production",
    STORAGE_DRIVER: "b2",
    B2_ENDPOINT: "https://s3.example.com",
    B2_REGION: "r",
    B2_KEY_ID: "k",
    B2_APPLICATION_KEY: "s",
    B2_PRIVATE_BUCKET: "priv",
    B2_PUBLIC_BUCKET: "pub",
    VIDEO_DRIVER: "bunny",
    BUNNY_LIBRARY_ID: "1",
    BUNNY_API_KEY: "a",
    BUNNY_WEBHOOK_SECRET: "b",
    BUNNY_TOKEN_KEY: "c",
  };

  it("CONTACT_EMAIL is optional outside production", () => {
    expect(parseServerEnv(validEnv).CONTACT_EMAIL).toBeUndefined();
  });

  it("CONTACT_EMAIL must be an email", () => {
    expect(() =>
      parseServerEnv({ ...validEnv, CONTACT_EMAIL: "not-an-email" }),
    ).toThrow(/CONTACT_EMAIL/);
    expect(
      parseServerEnv({ ...validEnv, CONTACT_EMAIL: "owner@example.com" })
        .CONTACT_EMAIL,
    ).toBe("owner@example.com");
  });

  it("CONTACT_EMAIL is required in production", () => {
    expect(() => parseServerEnv(production)).toThrow(/CONTACT_EMAIL/);
    expect(() =>
      parseServerEnv({ ...production, CONTACT_EMAIL: "owner@example.com" }),
    ).not.toThrow();
  });
});
