import { messages } from "@/messages/en";
import { clientIp } from "@/server/http/client-ip";
import {
  REQUEST_LIMIT_MAX_KEYS,
  REQUEST_LIMITS,
  UNKNOWN_CLIENT,
} from "./config";
import { createSlidingWindow, type SlidingWindow } from "./sliding-window";

const TOO_MANY_REQUESTS = 429;
const READ_METHODS = new Set(["GET", "HEAD"]);
/** This computer, as Next writes it into X-Forwarded-For with no proxy. */
const LOOPBACK = new Set(["::1", "127.0.0.1", "::ffff:127.0.0.1"]);

export type RequestLimiters = { page: SlidingWindow; action: SlidingWindow };

/** Limiters with the real limits from `config.ts`. */
export function createRequestLimiters(): RequestLimiters {
  const make = (limit: { max: number; windowMs: number }) =>
    createSlidingWindow({ ...limit, maxKeys: REQUEST_LIMIT_MAX_KEYS });
  return {
    page: make(REQUEST_LIMITS.page),
    action: make(REQUEST_LIMITS.action),
  };
}

/** The plain-text 429 answer, telling the client when to try again. */
export function tooManyRequests(limiter: SlidingWindow): Response {
  return new Response(messages.rateLimited, {
    status: TOO_MANY_REQUESTS,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Retry-After": String(Math.ceil(limiter.windowMs / 1000)),
    },
  });
}

/**
 * Counts one request against its client's budget.
 *
 * @param production - Outside production a request from this computer (as in
 *   `next dev` and e2e, where every test would share one budget) is never
 *   limited. Next fills in X-Forwarded-For itself when no proxy did, so that
 *   is a loopback address and not only a missing header. In production every
 *   request comes through the proxy, so both share a budget instead of
 *   escaping the limit.
 * @returns null when the request may go on, otherwise a 429 response.
 */
export function checkRequestLimit(
  request: Request,
  limiters: RequestLimiters,
  production: boolean,
): Response | null {
  const ip = clientIp(request.headers);
  if (!production && (!ip || LOOPBACK.has(ip))) return null;
  const key = ip ?? UNKNOWN_CLIENT;
  const limiter = READ_METHODS.has(request.method)
    ? limiters.page
    : limiters.action;
  if (limiter.count(key) >= limiter.max) return tooManyRequests(limiter);
  limiter.add(key);
  return null;
}
