/**
 * The client's IP address as seen by the reverse proxy.
 *
 * In production Caddy is the only hop in front of the app. Its docs say it
 * ignores incoming X-Forwarded-* values from untrusted clients "to prevent
 * spoofing", and it sets or augments X-Forwarded-For with the address it
 * saw. Either way the last entry is that address; earlier entries come from
 * the client and can be forged.
 *
 * @returns The last X-Forwarded-For entry, or null when there is none (for
 *   example `next dev` with no proxy in front).
 */
export function clientIp(headers: Headers): string | null {
  const entries = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return entries.at(-1) ?? null;
}
