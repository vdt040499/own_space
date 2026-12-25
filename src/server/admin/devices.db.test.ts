import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { env } from "@/server/env";
import { cleanDatabase } from "../../../test/clean-database";
import { createDevice, deleteDevice, findDevice, listDevices } from "./devices";

beforeEach(() => cleanDatabase(db));

async function connect(name = "Mac") {
  const result = await createDevice({ name }, db);
  if (!result.ok) throw new Error(`setup failed: ${result.error}`);
  const [address, token] = result.data.code.split("#");
  return { address, token: token! };
}

describe("devices", () => {
  it("gives a code with the site's address and a token, and stores neither", async () => {
    const { address, token } = await connect();
    expect(address).toBe(new URL(env.APP_ORIGIN).origin);
    expect(token).toMatch(/^[\w-]{43}$/);
    const row = await db.device.findFirstOrThrow();
    expect(row).toMatchObject({ name: "Mac", lastUsedAt: null });
    expect(JSON.stringify(row)).not.toContain(token);
  });

  it("finds a device by its token only", async () => {
    const { token } = await connect();
    expect(await findDevice(token, db)).toMatchObject({ name: "Mac" });
    const { tokenHash } = await db.device.findFirstOrThrow();
    for (const wrong of ["", "x", tokenHash, `${token}x`]) {
      expect(await findDevice(wrong, db)).toBeNull();
    }
  });

  it("notes when a device was used, at most once a minute", async () => {
    const { token } = await connect();
    const used = () =>
      db.device.findFirstOrThrow().then((device) => device.lastUsedAt);
    const at = (seconds: number) =>
      new Date(1_800_000_000_000 + seconds * 1000);
    await findDevice(token, db, at(0));
    await findDevice(token, db, at(30));
    expect(await used()).toEqual(at(0));
    await findDevice(token, db, at(61));
    expect(await used()).toEqual(at(61));
  });

  it("forgets a revoked device", async () => {
    const { token } = await connect();
    const [device] = await listDevices(db);
    expect(await deleteDevice({ id: device!.id }, db)).toMatchObject({
      ok: true,
    });
    expect(await findDevice(token, db)).toBeNull();
    expect(await deleteDevice({ id: device!.id }, db)).toMatchObject({
      error: "not_found",
    });
  });

  it("never hands out token hashes for the list", async () => {
    await connect();
    const [device] = await listDevices(db);
    expect(Object.keys(device!).sort()).toEqual([
      "createdAt",
      "id",
      "lastUsedAt",
      "name",
    ]);
  });
});
