import { describe, expect, it } from "vitest";
import { assertTestDatabaseUrl } from "./test-database";

describe("assertTestDatabaseUrl", () => {
  it("returns a URL whose database name ends in _test", () => {
    const url = "postgresql://a:b@localhost:5432/comic_video_test";
    expect(assertTestDatabaseUrl(url)).toBe(url);
  });

  it("rejects a database that does not end in _test", () => {
    expect(() =>
      assertTestDatabaseUrl("postgresql://a:b@localhost:5432/comic_video"),
    ).toThrow(/_test/);
  });

  it("rejects a missing URL", () => {
    expect(() => assertTestDatabaseUrl(undefined)).toThrow(/TEST_DATABASE_URL/);
  });

  it("ignores query strings when reading the database name", () => {
    expect(() =>
      assertTestDatabaseUrl("postgresql://a:b@localhost/app?x=_test"),
    ).toThrow(/_test/);
  });

  it("never prints the password", () => {
    try {
      assertTestDatabaseUrl("postgresql://a:secretpw@localhost/x");
      expect.fail("expected a throw");
    } catch (e) {
      expect((e as Error).message).not.toContain("secretpw");
    }
  });
});
