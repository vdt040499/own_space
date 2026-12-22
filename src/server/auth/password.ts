import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  type ScryptOptions,
} from "node:crypto";
import { SCRYPT, SCRYPT_ALGORITHM_ID } from "./config";

function scrypt(
  password: string,
  salt: Buffer,
  keyBytes: number,
  options: ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyBytes, options, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

/** scrypt needs 128 * N * r bytes; allow 2x headroom. */
function maxMem(N: number, r: number): number {
  return 128 * N * r * 2;
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Hashes a password.
 *
 * @returns `scrypt$N$r$p$saltB64$hashB64`, which carries its own parameters
 *   so they can be raised later without breaking old hashes.
 */
export async function hashPassword(plain: string): Promise<string> {
  const salt = randomBytes(SCRYPT.saltBytes);
  const key = await scrypt(plain, salt, SCRYPT.keyBytes, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
    maxmem: maxMem(SCRYPT.N, SCRYPT.r),
  });
  return [
    SCRYPT_ALGORITHM_ID,
    SCRYPT.N,
    SCRYPT.r,
    SCRYPT.p,
    salt.toString("base64"),
    key.toString("base64"),
  ].join("$");
}

/**
 * Checks a password against a stored hash in constant time.
 *
 * @returns false (never throws) when the stored value is malformed.
 */
export async function verifyPassword(
  plain: string,
  stored: string,
): Promise<boolean> {
  const [algorithm, nRaw, rRaw, pRaw, saltB64, hashB64, ...extra] =
    stored.split("$");
  if (algorithm !== SCRYPT_ALGORITHM_ID || extra.length > 0) return false;
  if (!nRaw || !rRaw || !pRaw || !saltB64 || !hashB64) return false;
  const N = Number(nRaw);
  const r = Number(rRaw);
  const p = Number(pRaw);
  if (![N, r, p].every((n) => Number.isInteger(n) && n > 0)) return false;
  if (!BASE64.test(saltB64) || !BASE64.test(hashB64)) return false;

  const salt = Buffer.from(saltB64, "base64");
  const expected = Buffer.from(hashB64, "base64");
  try {
    const actual = await scrypt(plain, salt, expected.length, {
      N,
      r,
      p,
      maxmem: maxMem(N, r),
    });
    return (
      actual.length === expected.length && timingSafeEqual(actual, expected)
    );
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/**
 * A valid hash of a random password. Verifying against it when the email is
 * unknown keeps the response time the same as for a wrong password.
 */
export function getDummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(16).toString("hex"));
  return dummyHash;
}
