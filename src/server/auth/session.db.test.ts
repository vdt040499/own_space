import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { cleanDatabase } from "../../../test/clean-database";
import {
  createSession,
  deleteSession,
  deleteUserSessions,
  findSessionUser,
  hashToken,
} from "./session";

beforeEach(async () => {
  await cleanDatabase(db);
});

async function makeUser(email = "reader@example.com") {
  return db.user.create({
    data: {
      email,
      passwordHash: "not-a-real-hash",
      displayName: "Reader",
      role: "READER",
    },
  });
}

describe("sessions", () => {
  it("creates a 43-char token and stores only its hash", async () => {
    const user = await makeUser();
    const { token } = await createSession(user.id);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const row = await db.session.findFirstOrThrow();
    expect(row.tokenHash).not.toBe(token);
    expect(row.tokenHash).toBe(hashToken(token));
  });

  it("finds the user without exposing the password hash", async () => {
    const user = await makeUser();
    const { token } = await createSession(user.id);
    const found = await findSessionUser(token);
    expect(found).toEqual({
      id: user.id,
      email: "reader@example.com",
      name: "Reader",
      role: "READER",
      shared: false,
      canDownload: false,
    });
    expect(found).not.toHaveProperty("passwordHash");
  });

  it("lets the ADMIN download always, a friend only when allowed", async () => {
    const friend = await makeUser();
    const { token } = await createSession(friend.id);
    expect((await findSessionUser(token))?.canDownload).toBe(false);

    await db.user.update({
      where: { id: friend.id },
      data: { canDownload: true },
    });
    expect((await findSessionUser(token))?.canDownload).toBe(true);

    // The owner's column stays false; the role is enough.
    await db.user.update({
      where: { id: friend.id },
      data: { role: "ADMIN", canDownload: false },
    });
    expect((await findSessionUser(token))?.canDownload).toBe(true);
  });

  it("treats forged and missing tokens as logged out", async () => {
    await makeUser();
    expect(await findSessionUser("forged")).toBeNull();
    expect(await findSessionUser("")).toBeNull();
    expect(await findSessionUser(undefined)).toBeNull();
  });

  it("rejects and deletes an expired session", async () => {
    const user = await makeUser();
    const { token } = await createSession(user.id);
    await db.session.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(await findSessionUser(token)).toBeNull();
    expect(await db.session.count()).toBe(0);
  });

  it("refuses a blocked user on the next request", async () => {
    const user = await makeUser();
    const { token } = await createSession(user.id);
    await db.user.update({
      where: { id: user.id },
      data: { blockedAt: new Date() },
    });
    expect(await findSessionUser(token)).toBeNull();
  });

  it("deleteSession logs that token out", async () => {
    const user = await makeUser();
    const { token } = await createSession(user.id);
    await deleteSession(token);
    expect(await findSessionUser(token)).toBeNull();
  });

  it("deleteUserSessions removes only that user's sessions", async () => {
    const a = await makeUser("a@example.com");
    const b = await makeUser("b@example.com");
    await createSession(a.id);
    await createSession(a.id);
    const { token } = await createSession(b.id);
    await deleteUserSessions(a.id);
    expect(await db.session.count()).toBe(1);
    expect(await findSessionUser(token)).not.toBeNull();
  });

  it("cascades when the user is deleted", async () => {
    const user = await makeUser();
    await createSession(user.id);
    await db.user.delete({ where: { id: user.id } });
    expect(await db.session.count()).toBe(0);
  });
});
