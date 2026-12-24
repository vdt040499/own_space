import { beforeEach, describe, expect, it, vi } from "vitest";
import { log } from "@/server/log";
import { REQUEST_LIMITS } from "@/server/rate-limit/config";
import { VideoError } from "@/server/video/types";

const readWebhook = vi.fn();
vi.mock("next/server", () => ({ connection: async () => undefined }));
const sync = vi.fn();

vi.mock("@/server/db/client", () => ({ db: {} }));
vi.mock("@/server/storage", () => ({ getStorage: () => ({}) }));
vi.mock("@/server/video", () => ({
  getVideoService: () => ({ readWebhook }),
}));
vi.mock("@/server/jobs/video-sync", () => ({
  syncVideoByProviderId: (...args: unknown[]) => sync(...args),
}));

import { POST } from "./route";

const post = (body = "{}", headers: Record<string, string> = {}) =>
  POST(
    new Request("http://localhost/api/bunny-webhook", {
      method: "POST",
      body,
      headers,
    }),
  );

beforeEach(() => {
  readWebhook.mockReset().mockReturnValue({ videoId: "vid" });
  sync.mockReset().mockResolvedValue("READY");
});

describe("bunny webhook", () => {
  it("answers 429 past the webhook limit, before reading the body", async () => {
    const fromOneIp = { "x-forwarded-for": "203.0.113.7" };
    for (let i = 0; i < REQUEST_LIMITS.webhook.max; i++) {
      expect((await post("{}", fromOneIp)).status).toBe(200);
    }
    readWebhook.mockClear();
    const refused = await post("{}", fromOneIp);
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).not.toBeNull();
    expect(readWebhook).not.toHaveBeenCalled();
    // Another sender is not affected.
    expect(
      (await post("{}", { "x-forwarded-for": "203.0.113.8" })).status,
    ).toBe(200);
  });

  it("refuses an unsigned event without touching anything", async () => {
    readWebhook.mockReturnValue(null);
    expect((await post()).status).toBe(401);
    expect(sync).not.toHaveBeenCalled();
  });

  it("refuses a large body before reading it", async () => {
    const declared = await post("{}", { "content-length": "70000" });
    expect(declared.status).toBe(413);
    expect((await post("x".repeat(70_000))).status).toBe(413);
    expect(readWebhook).not.toHaveBeenCalled();
  });

  it("stops reading an oversized body that declares no length", async () => {
    let chunks = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunks += 1;
        if (chunks > 1000) controller.close();
        else controller.enqueue(new Uint8Array(16 * 1024));
      },
    });
    const response = await POST(
      new Request("http://localhost/api/bunny-webhook", {
        method: "POST",
        body,
        duplex: "half",
      } as RequestInit),
    );
    expect(response.status).toBe(413);
    expect(chunks).toBeLessThan(20);
    expect(readWebhook).not.toHaveBeenCalled();
  });

  it("syncs the video named by an authentic event", async () => {
    expect((await post()).status).toBe(200);
    expect(sync).toHaveBeenCalledExactlyOnceWith("vid", expect.anything());
  });

  it("answers 200 for an unknown video, so Bunny stops retrying", async () => {
    sync.mockResolvedValue(null);
    expect((await post()).status).toBe(200);
  });

  it("answers 503 when the provider fails, so Bunny retries", async () => {
    sync.mockRejectedValue(new VideoError("down"));
    const logged = vi.spyOn(log, "error").mockImplementation(() => {});
    expect((await post()).status).toBe(503);
    expect(logged).toHaveBeenCalledWith("webhook.sync_failed", {
      videoId: expect.any(String),
      error: expect.any(VideoError),
    });
  });
});
