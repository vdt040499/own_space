/**
 * Kebab-case slug: lowercase, Vietnamese marks removed, apostrophes dropped,
 * other symbols become "-".
 */
export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      // "đ" is a letter of its own, so decomposing does not turn it into "d".
      .replace(/đ/g, "d")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/['’]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
  );
}
