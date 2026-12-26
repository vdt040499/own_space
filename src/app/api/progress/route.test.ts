import { beforeEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "http://localhost:3000";
const UNAUTHORIZED = new Error("UNAUTHORIZED");
const KILOBYTE = 1024;

const findSessionUser = vi.fn();
const merge = vi.fn();

vi.mock("@/server/env", () => ({
  env: { APP_ORIGIN: "http://localhost:3000" },
}));
vi.mock("next/navigation", () => ({
  unauthorized: () => {
    throw UNAUTHORIZED;
  },
  forbidden: vi.fn(),
  redirect: vi.fn(),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "token" }) }),
}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/server/auth/session", () => ({
  findSessionUser: (...args: unknown[]) => findSessionUser(...args),
}));
vi.mock("@/server/db/client", () => ({ db: "the database" }));
vi.mock("@/server/progress/merge", () => ({
  mergeUserProgress: (...args: unknown[]) => merge(...args),
}));

import { POST } from "./route";

const friend = {
  id: "u1",
  email: "a@x.test",
  name: "A",
  role: "READER",
  shared: false,
  canDownload: false,
};
const entry = {
  slug: "wind-knight",
  chapterNumber: 2,
  page: 3,
  pageCount: 8,
  updatedAt: 1_790_000_000_000,
};
const valid = { accountId: friend.id, entries: [entry] };

const post = (
  body: BodyInit,
  headers: Record<string, string | undefined> = {},
) => {
  const all = { origin: ORIGIN, "content-type": "application/json" };
  const sent = Object.entries({ ...all, ...headers }).filter(
    (header): header is [string, string] => header[1] !== undefined,
  );
  return POST(
    new Request(`${ORIGIN}/api/progress`, {
      method: "POST",
      body,
      headers: sent,
      // Node needs this for a body without a declared length.
      ...(body instanceof ReadableStream ? { duplex: "half" } : {}),
    }),
  );
};

beforeEach(() => {
  findSessionUser.mockReset().mockResolvedValue(friend);
  merge.mockReset().mockResolvedValue([]);
});

describe("POST /api/progress", () => {
  it("merges the entries of the logged-in user", async () => {
    const answer = [{ ...entry, titleName: "Wind Knight", type: "COMIC" }];
    merge.mockResolvedValue(answer);
    const response = await post(JSON.stringify(valid));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ entries: answer });
    expect(merge).toHaveBeenCalledExactlyOnceWith(
      friend.id,
      [entry],
      "the database",
    );
  });

  it.each([
    ["no Origin", { origin: undefined }, 403],
    ["another origin", { origin: "https://evil.example" }, 403],
    ["a form", { "content-type": "text/plain" }, 415],
    ["no content type", { "content-type": undefined }, 415],
  ])(
    "refuses %s before it looks at the session",
    async (_, headers, status) => {
      expect((await post(JSON.stringify(valid), headers)).status).toBe(status);
      expect(findSessionUser).not.toHaveBeenCalled();
      expect(merge).not.toHaveBeenCalled();
    },
  );

  it("answers 401 without a session, and does not redirect", async () => {
    findSessionUser.mockResolvedValue(null);
    await expect(post(JSON.stringify(valid))).rejects.toBe(UNAUTHORIZED);
    expect(merge).not.toHaveBeenCalled();
  });

  it("refuses a large body, with or without a declared length", async () => {
    const large = `"${"x".repeat(64 * KILOBYTE)}"`;
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(large));
        controller.close();
      },
    });
    const declared = { "content-length": String(large.length) };
    expect((await post(large, declared)).status).toBe(413);
    expect((await post(stream)).status).toBe(413);
    expect(merge).not.toHaveBeenCalled();
  });

  it.each([
    ["not JSON", "{"],
    ["an empty body", ""],
    ["no account", JSON.stringify({ entries: [] })],
    [
      "a bad entry",
      JSON.stringify({ ...valid, entries: [{ ...entry, page: 0 }] }),
    ],
  ])("answers 400 to %s", async (_, body) => {
    expect((await post(body)).status).toBe(400);
    expect(merge).not.toHaveBeenCalled();
  });

  it("refuses a shared account", async () => {
    findSessionUser.mockResolvedValue({ ...friend, shared: true });
    expect((await post(JSON.stringify(valid))).status).toBe(403);
    expect(merge).not.toHaveBeenCalled();
  });

  it("answers 409 when a page of another account is still open", async () => {
    const body = JSON.stringify({ ...valid, accountId: "u2" });
    expect((await post(body)).status).toBe(409);
    expect(merge).not.toHaveBeenCalled();
  });
});
