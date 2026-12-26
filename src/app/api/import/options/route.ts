import { nothing } from "@/lib/import-schemas";
import { listCategories } from "@/server/admin/categories";
import { listGenres } from "@/server/admin/genres";
import { db } from "@/server/db/client";
import { importRoute } from "@/server/import/route";

const pick = ({ name, slug }: { name: string; slug: string }) => ({
  name,
  slug,
});

/** What a draft can be filed under. The app also uses it to test its code. */
export const GET = importRoute(nothing, async () => {
  const [categories, genres] = await Promise.all([
    listCategories(db),
    listGenres(db),
  ]);
  return {
    ok: true,
    data: { categories: categories.map(pick), genres: genres.map(pick) },
  };
});
