import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signDevUpload } from "@/server/storage/dev-signature";

const SECRET = "s".repeat(32);
const store = {
  start: vi.fn(),
  offset: vi.fn(),
  append: vi.fn(),
};

vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/server/env", () => ({
  env: {
    SESSION_SECRET: "s".repeat(32),
    APP_ORIGIN: "http://localhost:3000",
    VIDEO_DRIVER: "local",
  },
}));
vi.mock("@/server/video/dev-store", () => ({ devVideoStore: () => store }));

import { POST } from "./route";
import { HEAD, PATCH } from "./[id]/route";

const nowSeconds = () => Math.floor(Date.now() / 1000);
const ID = "11111111-1111-4111-8111-111111111111";
const b64 = (text: string) => Buffer.from(text).toString("base64");

function auth(exp = nowSeconds() + 600, id = ID) {
  return {
    AuthorizationSignature: signDevUpload(id, exp, SECRET),
    AuthorizationExpire: String(exp),
    VideoId: id,
  };
}
const params = { params: Promise.resolve({ id: ID }) };

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  store.start.mockReset().mockResolvedValue(true);
  store.offset.mockReset().mockResolvedValue({ offset: 0, size: 4 });
  store.append.mockReset().mockResolvedValue(4);
});
afterEach(() => vi.unstubAllEnvs());

const create = (headers: Record<string, string>) =>
  POST(
    new Request("http://localhost:3000/dev-video/upload", {
      method: "POST",
      headers: {
        "Upload-Length": "4",
        "Upload-Metadata": `title ${b64("clip.mp4")}`,
        ...headers,
      },
    }),
  );

const patch = (headers: Record<string, string>) =>
  PATCH(
    new Request(`http://localhost:3000/dev-video/upload/${ID}`, {
      method: "PATCH",
      headers: { "Upload-Offset": "0", ...headers },
      body: "data",
    }),
    params,
  );

describe("dev video upload routes", () => {
  it("starts an upload and answers with its location", async () => {
    const response = await create(auth());
    expect(response.status).toBe(201);
    expect(response.headers.get("Location")).toBe(`/dev-video/upload/${ID}`);
    expect(store.start).toHaveBeenCalledWith(ID, 4, "clip.mp4");
  });

  it("appends a chunk and reports the new offset", async () => {
    const response = await patch(auth());
    expect(response.status).toBe(204);
    expect(response.headers.get("Upload-Offset")).toBe("4");
    expect(store.append).toHaveBeenCalledWith(ID, 0, 4);
  });

  it("reports how far an upload got", async () => {
    const response = await HEAD(
      new Request(`http://localhost:3000/dev-video/upload/${ID}`, {
        method: "HEAD",
        headers: auth(),
      }),
      params,
    );
    expect(response.headers.get("Upload-Offset")).toBe("0");
    expect(response.headers.get("Upload-Length")).toBe("4");
  });

  it("refuses a bad, expired or borrowed signature", async () => {
    const bad = { ...auth(), AuthorizationSignature: "0".repeat(64) };
    const borrowed = auth(nowSeconds() + 600, "other");
    for (const headers of [
      bad,
      auth(nowSeconds() - 1),
      { ...borrowed, VideoId: ID },
      {},
    ]) {
      expect((await create(headers)).status).toBe(401);
    }
    expect((await patch(auth(nowSeconds() - 1))).status).toBe(401);
    expect(store.start).not.toHaveBeenCalled();
    expect(store.append).not.toHaveBeenCalled();
  });

  it("answers 409 for a wrong offset", async () => {
    store.append.mockResolvedValue(null);
    expect((await patch(auth())).status).toBe(409);
  });

  it("is 404 in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await create(auth())).status).toBe(404);
    expect((await patch(auth())).status).toBe(404);
  });
});
