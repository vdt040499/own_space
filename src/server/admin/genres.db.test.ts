import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { cleanDatabase } from "../../../test/clean-database";
import { createGenre, deleteGenre, renameGenre } from "./genres";

beforeEach(() => cleanDatabase(db));

describe("genres", () => {
  it("creates a genre with a slug made from its name", async () => {
    const result = await createGenre({ name: "Sci-Fi" }, db);
    expect(result).toMatchObject({ ok: true, data: { slug: "sci-fi" } });
  });

  it("refuses a duplicate name, and a name that makes the same slug", async () => {
    await createGenre({ name: "Sci-Fi" }, db);
    expect(await createGenre({ name: "Sci-Fi" }, db)).toMatchObject({
      ok: false,
      error: "conflict",
    });
    expect(await createGenre({ name: "Sci Fi" }, db)).toMatchObject({
      ok: false,
      error: "conflict",
    });
  });

  it("refuses a name that has no letters or digits", async () => {
    expect(await createGenre({ name: "!!!" }, db)).toMatchObject({
      ok: false,
      error: "invalid",
    });
  });

  it("renames a genre and its slug, and refuses a taken name", async () => {
    const a = await createGenre({ name: "Action" }, db);
    await createGenre({ name: "Drama" }, db);
    if (!a.ok) throw new Error("setup failed");
    expect(
      await renameGenre({ id: a.data.id, name: "Adventure" }, db),
    ).toMatchObject({
      ok: true,
      data: { slug: "adventure" },
    });
    expect(
      await renameGenre({ id: a.data.id, name: "Drama" }, db),
    ).toMatchObject({
      ok: false,
      error: "conflict",
    });
    expect(await renameGenre({ id: "missing", name: "X" }, db)).toMatchObject({
      ok: false,
      error: "not_found",
    });
  });

  it("deletes a genre in use, removing its links and keeping the titles", async () => {
    const genre = await createGenre({ name: "Mystery" }, db);
    if (!genre.ok) throw new Error("setup failed");
    const title = await db.title.create({
      data: {
        type: "COMIC",
        name: "T",
        slug: "t",
        genres: { create: { genreId: genre.data.id } },
      },
    });
    expect(await deleteGenre({ id: genre.data.id }, db)).toMatchObject({
      ok: true,
    });
    expect(await db.titleGenre.count()).toBe(0);
    expect(
      await db.title.findUnique({ where: { id: title.id } }),
    ).not.toBeNull();
    expect(await deleteGenre({ id: genre.data.id }, db)).toMatchObject({
      ok: false,
      error: "not_found",
    });
  });
});
