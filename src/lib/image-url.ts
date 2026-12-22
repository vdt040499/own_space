/**
 * Public URL of a stored image. The database keeps keys only; the CDN base
 * comes from NEXT_PUBLIC_CDN_URL so the host can change without a migration.
 *
 * @throws when the base is not configured.
 */
export function imageUrl(
  key: string,
  base: string | undefined = process.env.NEXT_PUBLIC_CDN_URL,
): string {
  if (!base) throw new Error("NEXT_PUBLIC_CDN_URL is not set.");
  const path = key.split("/").map(encodeURIComponent).join("/");
  return `${base.replace(/\/+$/, "")}/${path}`;
}
