import { beforeEach, describe, expect, it } from "vitest";
import { changePassword } from "@/server/auth/change-password";
import { LOGIN_LIMIT } from "@/server/auth/config";
import { attemptLogin } from "@/server/auth/login";
import { verifyPassword } from "@/server/auth/password";
import { createSession, findSessionUser } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { cleanDatabase } from "../../../test/clean-database";
import {
  addPerson,
  blockPerson,
  deletePerson,
  listPeople,
  resetPassword,
  setCanDownload,
  unblockPerson,
} from "./people";

const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => cleanDatabase(db));

const minh = { name: "Minh", email: "minh@example.com" };

async function addMinh() {
  const result = await addPerson(minh, db);
  if (!result.ok) throw new Error("setup failed");
  const { id } = await db.user.findUniqueOrThrow({
    where: { email: minh.email },
  });
  return { id, password: result.data.password };
}

function addOwner() {
  return db.user.create({
    data: {
      email: "owner@example.com",
      displayName: "Owner",
      role: "ADMIN",
      passwordHash: "owner-hash",
    },
  });
}

/** Saves a place in a new comic for this friend. */
async function addProgress(userId: string, viewedAt = new Date()) {
  const title = await db.title.create({
    data: {
      type: "COMIC",
      slug: `comic-${userId}-${viewedAt.getTime()}`,
      name: "Comic",
      description: "",
    },
  });
  await db.progress.create({
    data: {
      userId,
      titleId: title.id,
      chapterNumber: 1,
      page: 3,
      pageCount: 8,
      viewedAt,
    },
  });
}

describe("addPerson", () => {
  it("makes a reader who has the account to themself", async () => {
    const result = await addPerson(minh, db);
    if (!result.ok) throw new Error(result.error);
    expect(result.data).toMatchObject(minh);

    const row = await db.user.findUniqueOrThrow({
      where: { email: minh.email },
    });
    expect(row).toMatchObject({
      role: "READER",
      shared: false,
      displayName: "Minh",
    });
    expect(await verifyPassword(result.data.password, row.passwordHash)).toBe(
      true,
    );
  });

  it.each(["a friend's", "the owner's"])(
    "refuses %s email and changes nothing",
    async (whose) => {
      const email =
        whose === "the owner's"
          ? (await addOwner()).email
          : (await addMinh().then(() => minh)).email;
      const before = await db.user.findUniqueOrThrow({ where: { email } });

      expect(await addPerson({ name: "Someone else", email }, db)).toEqual({
        ok: false,
        error: "email_taken",
      });
      expect(await db.user.findUniqueOrThrow({ where: { email } })).toEqual(
        before,
      );
    },
  );
});

describe("resetPassword", () => {
  it("makes a new password and logs the friend out everywhere", async () => {
    const { id, password: old } = await addMinh();
    const { token } = await createSession(id);

    const result = await resetPassword({ id }, db);
    if (!result.ok) throw new Error(result.error);
    expect(result.data).toMatchObject(minh);

    const row = await db.user.findUniqueOrThrow({ where: { id } });
    expect(await verifyPassword(result.data.password, row.passwordHash)).toBe(
      true,
    );
    expect(await verifyPassword(old, row.passwordHash)).toBe(false);
    expect(await findSessionUser(token)).toBeNull();
  });

  it("ends the wait after wrong passwords, at login and on the Account page", async () => {
    const { id } = await addMinh();
    const logIn = (password: string) =>
      attemptLogin({ email: minh.email, password }, "192.0.2.1");
    const change = (currentPassword: string) =>
      changePassword(id, "no-such-token", {
        currentPassword,
        newPassword: "a password of my own",
      });
    for (let i = 0; i < LOGIN_LIMIT.maxFailures; i++) {
      await logIn("forgotten");
      await change("forgotten");
    }
    const waiting = { ok: false, error: "rate_limited" };
    expect(await logIn("forgotten")).toEqual(waiting);
    expect(await change("forgotten")).toEqual(waiting);

    const result = await resetPassword({ id }, db);
    if (!result.ok) throw new Error(result.error);
    expect(await logIn(result.data.password)).toMatchObject({ ok: true });
    expect(await change(result.data.password)).toEqual({ ok: true });
  });

  it("leaves a blocked friend blocked", async () => {
    const { id } = await addMinh();
    await blockPerson({ id }, db);
    await resetPassword({ id }, db);
    expect(
      (await db.user.findUniqueOrThrow({ where: { id } })).blockedAt,
    ).not.toBeNull();
  });
});

describe("blockPerson and unblockPerson", () => {
  it("block ends every session, unblock gives access back, both keep the history", async () => {
    const { id } = await addMinh();
    await createSession(id);
    await addProgress(id);

    expect(await blockPerson({ id }, db)).toEqual({ ok: true, data: null });
    expect(
      (await db.user.findUniqueOrThrow({ where: { id } })).blockedAt,
    ).toBeInstanceOf(Date);
    expect(await db.session.count({ where: { userId: id } })).toBe(0);
    expect(await db.progress.count({ where: { userId: id } })).toBe(1);

    expect(await unblockPerson({ id }, db)).toEqual({ ok: true, data: null });
    expect(
      (await db.user.findUniqueOrThrow({ where: { id } })).blockedAt,
    ).toBeNull();
    expect(await db.progress.count({ where: { userId: id } })).toBe(1);
  });
});

describe("deletePerson", () => {
  it("removes the account, its sessions and its history", async () => {
    const { id } = await addMinh();
    await createSession(id);
    await addProgress(id);

    expect(await deletePerson({ id }, db)).toEqual({ ok: true, data: null });
    expect(await db.user.count({ where: { id } })).toBe(0);
    expect(await db.session.count({ where: { userId: id } })).toBe(0);
    expect(await db.progress.count({ where: { userId: id } })).toBe(0);
  });
});

describe("the owner's account", () => {
  it.each([
    ["resetPassword", resetPassword],
    ["blockPerson", blockPerson],
    ["unblockPerson", unblockPerson],
    ["deletePerson", deletePerson],
  ])("cannot be reached by %s", async (_name, change) => {
    const owner = await addOwner();
    const { token } = await createSession(owner.id);
    const before = await db.user.findUniqueOrThrow({ where: { id: owner.id } });

    expect(await change({ id: owner.id }, db)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(
      await db.user.findUniqueOrThrow({ where: { id: owner.id } }),
    ).toEqual(before);
    expect(await findSessionUser(token)).not.toBeNull();
  });
});

describe("setCanDownload", () => {
  const column = async (id: string) =>
    (await db.user.findUniqueOrThrow({ where: { id } })).canDownload;

  it("is off for a new account, and goes on and off without a logout", async () => {
    const { id } = await addMinh();
    const { token } = await createSession(id);
    expect(await column(id)).toBe(false);

    expect(await setCanDownload({ id }, true, db)).toEqual({
      ok: true,
      data: null,
    });
    expect((await listPeople(db))[0]).toMatchObject({ canDownload: true });
    expect((await findSessionUser(token))?.canDownload).toBe(true);

    await setCanDownload({ id }, false, db);
    expect((await findSessionUser(token))?.canDownload).toBe(false);
  });

  it("cannot change the owner's account or a missing one", async () => {
    const owner = await addOwner();
    for (const id of [owner.id, "missing"]) {
      expect(await setCanDownload({ id }, true, db)).toEqual({
        ok: false,
        error: "not_found",
      });
    }
    expect(await column(owner.id)).toBe(false);
  });
});

describe("listPeople", () => {
  it("lists the friends by name, without the owner", async () => {
    await addOwner();
    await addPerson({ name: "Tú", email: "tu@example.com" }, db);
    const { id } = await addMinh();
    await blockPerson({ id }, db);

    const people = await listPeople(db);
    expect(people.map((person) => person.name)).toEqual(["Minh", "Tú"]);
    expect(people[0]).toEqual({
      id,
      ...minh,
      shared: false,
      canDownload: false,
      blocked: true,
      lastActiveAt: null,
      devices: 0,
    });
  });

  it("counts only live sessions as devices, and shows the newest sign of life", async () => {
    const { id } = await addMinh();
    const now = new Date();
    const ago = (days: number) => new Date(now.getTime() - days * DAY);
    const session = (tokenHash: string, createdAt: Date, expiresAt: Date) =>
      db.session.create({
        data: { tokenHash, userId: id, createdAt, expiresAt },
      });
    await session("live-old", ago(5), ago(-25));
    await session("live-new", ago(3), ago(-27));
    await session("expired", ago(1), now);

    expect((await listPeople(db, now))[0]).toMatchObject({
      devices: 2,
      lastActiveAt: ago(3),
    });

    await addProgress(id, ago(4));
    expect((await listPeople(db, now))[0]!.lastActiveAt).toEqual(ago(3));

    await addProgress(id, ago(2));
    expect((await listPeople(db, now))[0]!.lastActiveAt).toEqual(ago(2));
  });
});
