import { describe, expect, it } from "vitest";
import { messages } from "@/messages/en";
import { REQUEST_LIMITS } from "./config";
import { checkRequestLimit, createRequestLimiters } from "./request-limit";
import { createSlidingWindow } from "./sliding-window";

const ORIGIN = "http://localhost:3000";
const WINDOW_MS = 60_000;

function request(ip: string | null, method = "GET", path = "/") {
  const headers = new Headers();
  if (ip) headers.set("x-forwarded-for", ip);
  return new Request(`${ORIGIN}${path}`, { method, headers });
}

/** Small limits so a test needs only a few requests. */
function smallLimiters(max = 2) {
  const window = () =>
    createSlidingWindow({ max, windowMs: WINDOW_MS, maxKeys: 100 });
  return { page: window(), action: window() };
}

describe("checkRequestLimit", () => {
  it("allows up to max, then answers 429 with Retry-After in seconds", () => {
    const limiters = smallLimiters();
    expect(checkRequestLimit(request("1.1.1.1"), limiters, true)).toBeNull();
    expect(checkRequestLimit(request("1.1.1.1"), limiters, true)).toBeNull();
    const refused = checkRequestLimit(request("1.1.1.1"), limiters, true);
    expect(refused?.status).toBe(429);
    expect(refused?.headers.get("retry-after")).toBe(String(WINDOW_MS / 1000));
  });

  it("the 429 body is the site message as plain text", async () => {
    const limiters = smallLimiters(0);
    const refused = checkRequestLimit(request("1.1.1.1"), limiters, true);
    expect(refused?.headers.get("content-type")).toBe(
      "text/plain; charset=utf-8",
    );
    expect(await refused?.text()).toBe(messages.rateLimited);
  });

  it("POST counts against the action limit, GET against the page limit", () => {
    const limiters = smallLimiters(1);
    expect(
      checkRequestLimit(request("1.1.1.1", "POST"), limiters, true),
    ).toBeNull();
    expect(
      checkRequestLimit(request("1.1.1.1", "GET"), limiters, true),
    ).toBeNull();
    expect(
      checkRequestLimit(request("1.1.1.1", "POST"), limiters, true)?.status,
    ).toBe(429);
    expect(
      checkRequestLimit(request("1.1.1.1", "GET"), limiters, true)?.status,
    ).toBe(429);
  });

  it("HEAD counts as a page request", () => {
    const limiters = smallLimiters(1);
    expect(
      checkRequestLimit(request("1.1.1.1", "HEAD"), limiters, true),
    ).toBeNull();
    expect(
      checkRequestLimit(request("1.1.1.1", "POST"), limiters, true),
    ).toBeNull();
  });

  it("different IPs do not share a budget", () => {
    const limiters = smallLimiters(1);
    expect(checkRequestLimit(request("1.1.1.1"), limiters, true)).toBeNull();
    expect(checkRequestLimit(request("2.2.2.2"), limiters, true)).toBeNull();
  });

  it("a forged X-Forwarded-For prefix does not give a fresh budget", () => {
    const limiters = smallLimiters(1);
    expect(
      checkRequestLimit(request("5.5.5.5, 1.1.1.1"), limiters, true),
    ).toBeNull();
    expect(
      checkRequestLimit(request("6.6.6.6, 1.1.1.1"), limiters, true)?.status,
    ).toBe(429);
  });

  it("300 GETs from one IP in a minute pass with the real config", () => {
    const limiters = createRequestLimiters();
    for (let i = 0; i < 300; i++) {
      expect(checkRequestLimit(request("1.1.1.1"), limiters, true)).toBeNull();
    }
  });

  it("outside production, no X-Forwarded-For is never limited", () => {
    const limiters = smallLimiters(0);
    expect(checkRequestLimit(request(null), limiters, false)).toBeNull();
  });

  it.each(["::1", "127.0.0.1", "::ffff:127.0.0.1"])(
    "this computer (%s) is never limited outside production, and is in it",
    (ip) => {
      const limiters = smallLimiters(0);
      expect(checkRequestLimit(request(ip), limiters, false)).toBeNull();
      expect(checkRequestLimit(request(ip), limiters, true)?.status).toBe(429);
    },
  );

  it("outside production, another device is still limited", () => {
    const limiters = smallLimiters(0);
    expect(
      checkRequestLimit(request("192.168.1.5"), limiters, false)?.status,
    ).toBe(429);
  });

  it("in production, no X-Forwarded-For is limited under one shared key", () => {
    const limiters = smallLimiters(1);
    expect(checkRequestLimit(request(null), limiters, true)).toBeNull();
    expect(checkRequestLimit(request(null), limiters, true)?.status).toBe(429);
  });
});

describe("REQUEST_LIMITS", () => {
  it("matches the plan", () => {
    expect(REQUEST_LIMITS.page).toMatchObject({
      max: 600,
      windowMs: WINDOW_MS,
    });
    expect(REQUEST_LIMITS.action).toMatchObject({
      max: 120,
      windowMs: WINDOW_MS,
    });
    expect(REQUEST_LIMITS.webhook).toMatchObject({
      max: 120,
      windowMs: WINDOW_MS,
    });
  });
});
