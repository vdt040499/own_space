import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { cleanDatabase } from "../../../test/clean-database";
import { changePassword } from "./change-password";
import { LOGIN_LIMIT } from "./config";
import { verifyPassword } from "./password";
import { createLoginLimiter } from "./rate-limit";
import { createSession, findSessionUser } from "./session";
import { upsertUser } from "./users";

const OLD = "the first password";
const NEW = "a second password";

let userId: string;
let token: string;
let deps: Parameters<typeof changePassword>[3];

beforeEach(async () => {
  await cleanDatabase(db);
  ({ id: userId } = await upsertUser(
    { role: "READER", email: "minh@example.com", name: "Minh", password: OLD },
    db,
  ));
  ({ token } = await createSession(userId));
  deps = { db, limiter: createLoginLimiter() };
});

async function passwordIs(password: string): Promise<boolean> {
  const row = await db.user.findUniqueOrThrow({ where: { id: userId } });
  return verifyPassword(password, row.passwordHash);
}

const change = (currentPassword: string, newPassword: string) =>
  changePassword(userId, token, { currentPassword, newPassword }, deps);

describe("changePassword", () => {
  it("changes the password and logs out every other device", async () => {
    const other = await createSession(userId);

    expect(await change(OLD, NEW)).toEqual({ ok: true });
    expect(await passwordIs(NEW)).toBe(true);
    expect(await findSessionUser(token)).toMatchObject({ id: userId });
    expect(await findSessionUser(other.token)).toBeNull();
  });

  it("refuses a wrong current password", async () => {
    expect(await change("not the password", NEW)).toEqual({
      ok: false,
      error: "wrong_password",
    });
    expect(await passwordIs(OLD)).toBe(true);
  });

  it("stops guessing, even when the next guess is right", async () => {
    for (let i = 0; i < LOGIN_LIMIT.maxFailures; i++) {
      expect(await change(`guess ${i}`, NEW)).toMatchObject({
        error: "wrong_password",
      });
    }
    expect(await change(OLD, NEW)).toEqual({
      ok: false,
      error: "rate_limited",
    });
    expect(await passwordIs(OLD)).toBe(true);
  });

  it("refuses a new password of 11 characters", async () => {
    expect(await change(OLD, "x".repeat(11))).toEqual({
      ok: false,
      error: "invalid",
    });
    expect(await passwordIs(OLD)).toBe(true);
  });

  it("refuses a shared account, whatever the page says", async () => {
    await db.user.update({ where: { id: userId }, data: { shared: true } });
    expect(await change(OLD, NEW)).toEqual({ ok: false, error: "shared" });
    expect(await passwordIs(OLD)).toBe(true);
  });
});
