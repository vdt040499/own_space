import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { cleanDatabase } from "../../../test/clean-database";
import {
  createCategory,
  deleteCategory,
  listCategories,
  renameCategory,
} from "./categories";
import { createTitle, updateTitle } from "./titles";

beforeEach(() => cleanDatabase(db));

async function makeCategory(name: string) {
  const result = await createCategory({ name }, db);
  if (!result.ok) throw new Error(`setup failed: ${result.error}`);
  return result.data;
}

const video = {
  type: "VIDEO" as const,
  name: "Ink Timelapse",
  description: "",
  genreSlugs: [],
};

describe("categories", () => {
  it("creates with a slug, renames and lists with a title count", async () => {
    const { id } = await makeCategory("Hậu trường");
    expect((await listCategories(db))[0]).toMatchObject({
      slug: "hau-truong",
      _count: { titles: 0 },
    });
    expect(await renameCategory({ id, name: "Vlog" }, db)).toMatchObject({
      ok: true,
      data: { slug: "vlog" },
    });
  });

  it("refuses a duplicate name", async () => {
    await makeCategory("Vlog");
    expect(await createCategory({ name: "Vlog" }, db)).toEqual({
      ok: false,
      error: "conflict",
    });
  });

  it("deletes an unused category but not one in use", async () => {
    const used = await makeCategory("Vlog");
    const unused = await makeCategory("Tutorial");
    await createTitle({ ...video, categorySlug: "vlog" }, db);
    expect(await deleteCategory({ id: unused.id }, db)).toMatchObject({
      ok: true,
    });
    expect(await deleteCategory({ id: used.id }, db)).toEqual({
      ok: false,
      error: "conflict",
    });
    expect(await db.category.count()).toBe(1);
  });
});

describe("deleting while a video is being filed", () => {
  it("reports a conflict, not a crash", async () => {
    const used = await makeCategory("Vlog");
    await createTitle({ ...video, categorySlug: "vlog" }, db);
    // As if the title was assigned between the check and the delete.
    const late = db.$extends({
      query: { title: { count: async () => 0 } },
    }) as unknown as typeof db;
    expect(await deleteCategory({ id: used.id }, late)).toEqual({
      ok: false,
      error: "conflict",
    });
  });
});

describe("a title's category", () => {
  it("is saved for a video and can be cleared", async () => {
    await makeCategory("Vlog");
    const created = await createTitle({ ...video, categorySlug: "vlog" }, db);
    if (!created.ok) throw new Error("setup failed");
    const category = () =>
      db.title
        .findUniqueOrThrow({
          where: { id: created.data.id },
          include: { category: true },
        })
        .then((t) => t.category?.slug ?? null);
    expect(await category()).toBe("vlog");
    await updateTitle(created.data.id, video, db);
    expect(await category()).toBeNull();
  });

  it("is refused when unknown, or on a comic", async () => {
    await makeCategory("Vlog");
    expect(
      await createTitle({ ...video, categorySlug: "nope" }, db),
    ).toMatchObject({ fieldErrors: { categorySlug: "unknown_category" } });
    expect(
      await createTitle({ ...video, type: "COMIC", categorySlug: "vlog" }, db),
    ).toMatchObject({ fieldErrors: { categorySlug: "invalid" } });
  });
});
