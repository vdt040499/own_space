import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { cleanDatabase } from "../../../test/clean-database";
import { LOGIN_EMAIL_LIMIT } from "./config";
import { attemptLogin } from "./login";
import { createLoginLimiter } from "./rate-limit";
import { verifyPassword } from "./password";
import { findSessionUser } from "./session";
import { upsertUser } from "./users";

const EMAIL = "reader@example.com";
const PASSWORD = "a long enough password";

function deps() {
  const verify = vi.fn(verifyPassword);
  return {
    deps: {
      db,
      limiter: createLoginLimiter(),
      emailLimiter: createLoginLimiter(LOGIN_EMAIL_LIMIT),
      verify,
    },
    verify,
  };
}

beforeEach(async () => {
  await cleanDatabase(db);
  await upsertUser(
    { role: "READER", email: EMAIL, name: "Reader", password: PASSWORD },
    db,
  );
});

describe("attemptLogin", () => {
  it("logs in with the right password and returns a working token", async () => {
    const { deps: d } = deps();
    const result = await attemptLogin(
      { email: EMAIL, password: PASSWORD },
      "1.1.1.1",
      d,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect((await findSessionUser(result.token))?.email).toBe(EMAIL);
    }
  });

  it("gives the same error for a wrong password and an unknown email", async () => {
    const { deps: d } = deps();
    const wrong = await attemptLogin(
      { email: EMAIL, password: "nope" },
      "1.1.1.1",
      d,
    );
    const unknown = await attemptLogin(
      { email: "nobody@example.com", password: "nope" },
      "1.1.1.1",
      d,
    );
    expect(wrong).toEqual({ ok: false, error: "invalid" });
    expect(unknown).toEqual({ ok: false, error: "invalid" });
  });

  it("still verifies a hash when the email is unknown", async () => {
    const { deps: d, verify } = deps();
    await attemptLogin(
      { email: "nobody@example.com", password: "nope" },
      "1.1.1.1",
      d,
    );
    expect(verify).toHaveBeenCalledTimes(1);
  });

  it("answers a blocked user like a wrong password and creates no session", async () => {
    await db.user.update({
      where: { email: EMAIL },
      data: { blockedAt: new Date() },
    });
    const { deps: d, verify } = deps();
    const result = await attemptLogin(
      { email: EMAIL, password: PASSWORD },
      "1.1.1.1",
      d,
    );
    expect(result).toEqual({ ok: false, error: "invalid" });
    // The same work as for any other login, so the time does not tell.
    expect(verify).toHaveBeenCalledTimes(1);
    expect(await db.session.count()).toBe(0);
  });

  it("rate limits after 5 failures, even with the right password", async () => {
    const { deps: d } = deps();
    for (let i = 0; i < 5; i++) {
      await attemptLogin({ email: EMAIL, password: "nope" }, "1.1.1.1", d);
    }
    const result = await attemptLogin(
      { email: EMAIL, password: PASSWORD },
      "1.1.1.1",
      d,
    );
    expect(result).toEqual({ ok: false, error: "rate_limited" });
  });

  it("treats malformed input as invalid", async () => {
    const { deps: d } = deps();
    expect(await attemptLogin({ email: "x" }, "1.1.1.1", d)).toEqual({
      ok: false,
      error: "invalid",
    });
  });

  it("sends an off-site next back to /", async () => {
    const { deps: d } = deps();
    const result = await attemptLogin(
      { email: EMAIL, password: PASSWORD, next: "//evil.example" },
      "1.1.1.1",
      d,
    );
    expect(result.ok && result.redirectTo).toBe("/");
  });

  it("keeps a local next", async () => {
    const { deps: d } = deps();
    const result = await attemptLogin(
      { email: EMAIL, password: PASSWORD, next: "/browse" },
      "1.1.1.1",
      d,
    );
    expect(result.ok && result.redirectTo).toBe("/browse");
  });

  it("limits one email even when every attempt claims a different IP", async () => {
    const { deps: d } = deps();
    for (let i = 0; i < LOGIN_EMAIL_LIMIT.maxFailures; i++) {
      await attemptLogin({ email: EMAIL, password: "nope" }, `10.0.0.${i}`, d);
    }
    const result = await attemptLogin(
      { email: EMAIL, password: PASSWORD },
      "10.9.9.9",
      d,
    );
    expect(result).toEqual({ ok: false, error: "rate_limited" });
  });
});
