import "server-only";
import { randomBytes } from "node:crypto";

/**
 * Easy to read out and to type on a phone: lower case only, and without l, o,
 * 0 and 1, which look alike. Exactly 32 characters, so the low five bits of a
 * random byte pick one without favouring any.
 */
const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
const INDEX_MASK = ALPHABET.length - 1;
const GROUPS = 4;
const GROUP_LENGTH = 4;

/**
 * Makes a random password such as `k7mp-2xqa-9rtd-hw4c`.
 *
 * @returns Four groups of four characters: 80 bits of randomness.
 */
export function generatePassword(): string {
  const characters = Array.from(
    randomBytes(GROUPS * GROUP_LENGTH),
    (byte) => ALPHABET[byte & INDEX_MASK],
  ).join("");
  return Array.from({ length: GROUPS }, (_, group) =>
    characters.slice(group * GROUP_LENGTH, (group + 1) * GROUP_LENGTH),
  ).join("-");
}
