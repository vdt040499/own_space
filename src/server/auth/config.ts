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

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 1024;

export const LOGIN_LIMIT = {
  maxFailures: 5,
  windowMs: 15 * 60 * 1000,
} as const;
