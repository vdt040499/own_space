import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const FORBIDDEN = new Error("FORBIDDEN");
const REDIRECT = (url: string) => new Error(`REDIRECT:${url}`);

const findSessionUser = vi.fn();

vi.mock("next/navigation", () => ({
  forbidden: () => {
    throw FORBIDDEN;
  },
  redirect: (url: string) => {
    throw REDIRECT(url);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "token" }) }),
}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/server/auth/session", () => ({
  findSessionUser: (...args: unknown[]) => findSessionUser(...args),
}));

import { adminAction } from "./action";

const admin = { id: "u1", email: "a@x.test", name: "A", role: "ADMIN" };
const reader = { ...admin, id: "u2", role: "READER" };
const schema = z.object({
  name: z.string().min(2),
  tags: z.array(z.string()).optional(),
});

beforeEach(() => findSessionUser.mockReset());

describe("adminAction", () => {
  it("forbids a READER and never calls the handler", async () => {
    findSessionUser.mockResolvedValue(reader);
    const handler = vi.fn();
    const action = adminAction(schema, handler);
    await expect(action({ name: "ok" })).rejects.toBe(FORBIDDEN);
    expect(handler).not.toHaveBeenCalled();
  });

  it("sends a logged-out caller to login", async () => {
    findSessionUser.mockResolvedValue(null);
    const handler = vi.fn();
    await expect(adminAction(schema, handler)({ name: "ok" })).rejects.toThrow(
      /REDIRECT:\/login/,
    );
    expect(handler).not.toHaveBeenCalled();
  });

  it("checks the role before it looks at the input", async () => {
    findSessionUser.mockResolvedValue(reader);
    await expect(adminAction(schema, vi.fn())({ name: 1 })).rejects.toBe(
      FORBIDDEN,
    );
  });

  it("returns field errors for bad input from an ADMIN", async () => {
    findSessionUser.mockResolvedValue(admin);
    const handler = vi.fn();
    const result = await adminAction(schema, handler)({ name: "x" });
    expect(result).toMatchObject({ ok: false, error: "invalid" });
    expect(result.ok === false && result.fieldErrors).toHaveProperty("name");
    expect(handler).not.toHaveBeenCalled();
  });

  it("passes parsed input and the user to the handler", async () => {
    findSessionUser.mockResolvedValue(admin);
    const handler = vi.fn(async () => ({ ok: true as const, data: 42 }));
    const result = await adminAction(
      schema,
      handler,
    )({ name: "Harbor", extra: "dropped" });
    expect(result).toEqual({ ok: true, data: 42 });
    expect(handler).toHaveBeenCalledWith({ name: "Harbor" }, admin);
  });

  it("reads FormData when called as (previousState, formData)", async () => {
    findSessionUser.mockResolvedValue(admin);
    const handler = vi.fn(async () => ({ ok: true as const, data: null }));
    const form = new FormData();
    form.append("name", "Harbor");
    form.append("tags", "a");
    form.append("tags", "b");
    await adminAction(schema, handler)({ ok: true }, form);
    expect(handler).toHaveBeenCalledWith(
      { name: "Harbor", tags: ["a", "b"] },
      admin,
    );
  });

  it("treats a single form value as a plain string", async () => {
    findSessionUser.mockResolvedValue(admin);
    const handler = vi.fn(async () => ({ ok: true as const, data: null }));
    const form = new FormData();
    form.append("name", "Harbor");
    await adminAction(schema, handler)(undefined, form);
    expect(handler).toHaveBeenCalledWith({ name: "Harbor" }, admin);
  });

  it("reads FormData passed as the only argument (plain form action)", async () => {
    findSessionUser.mockResolvedValue(admin);
    const handler = vi.fn(async () => ({ ok: true as const, data: null }));
    const form = new FormData();
    form.append("name", "Harbor");
    await adminAction(schema, handler)(form);
    expect(handler).toHaveBeenCalledWith({ name: "Harbor" }, admin);
  });
});
