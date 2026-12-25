import "server-only";
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/action-result";
import type { DeviceInput } from "@/lib/admin-schemas";
import { SESSION_TOKEN_BYTES } from "@/server/auth/config";
import { hashToken } from "@/server/auth/session";
import { env } from "@/server/env";
import { isNotFound } from "./genres";

/** `lastUsedAt` is for the owner's eyes; it need not be exact. */
const USED_EVERY_MS = 60_000;

/** What the app needs to know about a device. Never the hash. */
const PUBLIC_FIELDS = {
  id: true,
  name: true,
  createdAt: true,
  lastUsedAt: true,
} as const;

export type DeviceRow = {
  id: string;
  name: string;
  createdAt: Date;
  lastUsedAt: Date | null;
};

export function listDevices(db: PrismaClient): Promise<DeviceRow[]> {
  return db.device.findMany({
    orderBy: { createdAt: "desc" },
    select: PUBLIC_FIELDS,
  });
}

/**
 * Lets one app of the owner send drafts (see `src/server/import`).
 *
 * @returns `code` is the site's address and the token in one line, to paste
 *   into the app. It cannot be shown again: only a hash is stored.
 */
export async function createDevice(
  input: DeviceInput,
  db: PrismaClient,
): Promise<ActionResult<{ code: string }>> {
  const token = randomBytes(SESSION_TOKEN_BYTES).toString("base64url");
  await db.device.create({
    data: { name: input.name, tokenHash: hashToken(token) },
  });
  return {
    ok: true,
    data: { code: `${new URL(env.APP_ORIGIN).origin}#${token}` },
  };
}

/** Its code stops working at once. Drafts it sent stay. */
export async function deleteDevice(
  input: { id: string },
  db: PrismaClient,
): Promise<ActionResult<null>> {
  try {
    await db.device.delete({ where: { id: input.id } });
    return { ok: true, data: null };
  } catch (error) {
    if (isNotFound(error)) return { ok: false, error: "not_found" };
    throw error;
  }
}

/** The device a token belongs to, or null. */
export async function findDevice(
  token: string,
  db: PrismaClient,
  now: Date = new Date(),
): Promise<DeviceRow | null> {
  if (!token) return null;
  const device = await db.device.findUnique({
    where: { tokenHash: hashToken(token) },
    select: PUBLIC_FIELDS,
  });
  if (!device) return null;
  const last = device.lastUsedAt?.getTime() ?? 0;
  if (now.getTime() - last > USED_EVERY_MS) {
    // Revoked this very moment: nothing to update, and the next call fails.
    await db.device.updateMany({
      where: { id: device.id },
      data: { lastUsedAt: now },
    });
  }
  return device;
}
