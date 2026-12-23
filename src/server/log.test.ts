import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { log } from "./log";

const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

let lines: string[];

beforeEach(() => {
  lines = [];
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    lines.push(String(chunk));
    return true;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** The only line written, parsed. */
function written(): Record<string, unknown> {
  expect(lines).toHaveLength(1);
  expect(lines[0]?.endsWith("\n")).toBe(true);
  return JSON.parse(lines[0] ?? "") as Record<string, unknown>;
}

describe("log", () => {
  it("writes one JSON line with time, level and event", () => {
    log.info("video.recheck", { checked: 3 });
    const line = written();
    expect(line).toMatchObject({
      level: "info",
      event: "video.recheck",
      checked: 3,
    });
    expect(line.time).toMatch(ISO_8601);
  });

  it("uses the level of the method called", () => {
    log.warn("rate_limited");
    expect(written().level).toBe("warn");
    lines = [];
    log.error("webhook.sync_failed");
    expect(written().level).toBe("error");
  });

  it("serializes an Error", () => {
    log.error("chapter.process_threw", { error: new Error("boom") });
    expect(written().error).toEqual({
      name: "Error",
      message: "boom",
      stack: expect.any(String),
    });
  });

  it("redacts secret-looking keys at any depth", () => {
    log.info("config", {
      password: "p",
      nested: { apiKey: "k", sessionToken: "t", Authorization: "a" },
      cookie: "c",
      webhookSecret: "s",
      title: "kept",
    });
    expect(written()).toMatchObject({
      password: "[redacted]",
      nested: {
        apiKey: "[redacted]",
        sessionToken: "[redacted]",
        Authorization: "[redacted]",
      },
      cookie: "[redacted]",
      webhookSecret: "[redacted]",
      title: "kept",
    });
  });

  it("keeps storage object keys, which are not secrets", () => {
    log.error("storage.delete_failed", { bucket: "public", key: "a/b.webp" });
    expect(written()).toMatchObject({ key: "a/b.webp" });
  });

  it("redacts access and private keys", () => {
    log.info("config", { accessKey: "a", private_key: "p", AccessKey: "b" });
    expect(written()).toMatchObject({
      accessKey: "[redacted]",
      private_key: "[redacted]",
      AccessKey: "[redacted]",
    });
  });

  it("never throws on a circular value", () => {
    const circular: Record<string, unknown> = { name: "loop" };
    circular.self = circular;
    expect(() => log.info("odd", { circular })).not.toThrow();
    expect(written().circular).toEqual({
      name: "loop",
      self: "[unserializable]",
    });
  });

  it("fields cannot overwrite time, level or event", () => {
    log.info("real", { level: "fake", event: "fake", time: "fake" });
    expect(written()).toMatchObject({ level: "info", event: "real" });
    expect(written().time).toMatch(ISO_8601);
  });
});
