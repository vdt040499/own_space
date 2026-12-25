import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { cleanDatabase } from "../../../test/clean-database";
import { verifyPassword } from "./password";
import { createSession, findSessionUser } from "./session";
import { upsertUser } from "./users";

beforeEach(async () => {
  await cleanDatabase(db);
});

const base = { role: "READER", email: "r@example.com", name: "R" } as const;

describe("upsertUser", () => {
  it("creates a user with a hashed password", async () => {
    const result = await upsertUser(
      { ...base, password: "first password 1" },
      db,
    );
    expect(result.created).toBe(true);
    const row = await db.user.findUniqueOrThrow({ where: { id: result.id } });
    expect(row.passwordHash).not.toContain("first password 1");
    expect(await verifyPassword("first password 1", row.passwordHash)).toBe(
      true,
    );
  });

  it("updates an existing email, changes the password and ends sessions", async () => {
    const first = await upsertUser(
      { ...base, password: "first password 1" },
      db,
    );
    const { token } = await createSession(first.id);

    const second = await upsertUser(
      { ...base, password: "second password 2" },
      db,
    );
    expect(second).toEqual({ id: first.id, created: false });

    const row = await db.user.findUniqueOrThrow({ where: { id: first.id } });
    expect(await verifyPassword("first password 1", row.passwordHash)).toBe(
      false,
    );
    expect(await verifyPassword("second password 2", row.passwordHash)).toBe(
      true,
    );
    expect(await findSessionUser(token)).toBeNull();
  });

  it("unblocks an account but leaves it shared", async () => {
    const { id } = await upsertUser(
      { ...base, password: "first password 1" },
      db,
    );
    await db.user.update({
      where: { id },
      data: { blockedAt: new Date(), shared: true },
    });
    await upsertUser({ ...base, password: "second password 2" }, db);
    const row = await db.user.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ blockedAt: null, shared: true });
  });

  it("throws for a password shorter than 12 characters", async () => {
    await expect(
      upsertUser({ ...base, password: "x".repeat(11) }, db),
    ).rejects.toThrow();
    expect(await db.user.count()).toBe(0);
  });
});
