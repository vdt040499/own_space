import { createHmac, timingSafeEqual } from "node:crypto";

const SIGNATURE_ENCODING = "hex";

function compute(key: string, exp: number, secret: string): string {
  return createHmac("sha256", secret)
    .update(`${exp}\n${key}`)
    .digest(SIGNATURE_ENCODING);
}

/** Signs a development upload: HMAC of the key and expiry (unix seconds). */
export function signDevUpload(
  key: string,
  exp: number,
  secret: string,
): string {
  return compute(key, exp, secret);
}

/**
 * Checks a development upload signature in constant time.
 *
 * @param nowSeconds - Current unix time in seconds.
 */
export function verifyDevUpload(
  key: string,
  exp: number,
  sig: string,
  nowSeconds: number,
  secret: string,
): boolean {
  if (!Number.isFinite(exp) || exp < nowSeconds) return false;
  const expected = Buffer.from(compute(key, exp, secret));
  const given = Buffer.from(sig);
  if (expected.length !== given.length) return false;
  return timingSafeEqual(expected, given);
}
