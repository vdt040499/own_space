/** Auth constants. Nothing about cookies, sessions or hashing is hardcoded elsewhere. */

export const SESSION_COOKIE = "os_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_TOKEN_BYTES = 32;

export const SCRYPT = {
  N: 65536,
  r: 8,
  p: 1,
  saltBytes: 16,
  keyBytes: 64,
} as const;
export const SCRYPT_ALGORITHM_ID = "scrypt";

/** Failures per (email + client IP). The IP comes from a header, so it is not trusted alone. */
export const LOGIN_LIMIT = {
  maxFailures: 5,
  windowMs: 15 * 60 * 1000,
} as const;
/** Failures per email across all IPs: caps guessing even when the IP header is forged. */
export const LOGIN_EMAIL_LIMIT = {
  maxFailures: 20,
  windowMs: 15 * 60 * 1000,
} as const;
/** Most distinct keys a limiter remembers, so random emails cannot grow memory without bound. */
export const LOGIN_LIMIT_MAX_KEYS = 10_000;
