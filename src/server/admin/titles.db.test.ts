import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { createLocalDriver } from "@/server/storage/local-driver";
import { newCoverUploadKey } from "@/server/storage/keys";
import type { StorageService } from "@/server/storage/types";
import { makeImage } from "../../../test/fixtures/images";
import { fakeVideo } from "../../../test/fixtures/fake-video";
import { cleanDatabase } from "../../../test/clean-database";
import {
  createTitle,
  deleteTitle,
  setCover,
  setTitlePublished,
  updateTitle,
} from "./titles";

let root: string;
let storage: StorageService;

beforeEach(async () => {
  await cleanDatabase(db);
  root = await mkdtemp(join(tmpdir(), "os-titles-"));
  storage = createLocalDriver({
    rootDir: root,
    baseUrl: "http://localhost:3000",
    secret: "s".repeat(32),
  });
});
afterEach(() => rm(root, { recursive: true, force: true }));

const base = {
  type: "COMIC" as const,
  name: "Harbor Lights",
  description: "",
  genreSlugs: [],
};

async function makeTitle(
  extra: Partial<Parameters<typeof createTitle>[0]> = {},
) {
  const result = await createTitle({ ...base, ...extra }, db);
  if (!result.ok) throw new Error(`setup failed: ${result.error}`);
  return result.data;
}

describe("createTitle", () => {
  it("makes a DRAFT with a slug from the name", async () => {
    const { id } = await makeTitle();
    expect(await db.title.findUniqueOrThrow({ where: { id } })).toMatchObject({
      slug: "harbor-lights",
      status: "DRAFT",
    });
  });

  it("refuses a duplicate slug", async () => {
    await makeTitle();
    expect(await createTitle(base, db)).toMatchObject({
      ok: false,
      error: "conflict",
    });
  });

  it("refuses a name that makes an empty slug", async () => {
    expect(await createTitle({ ...base, name: "!!!" }, db)).toMatchObject({
      ok: false,
      error: "invalid",
    });
  });

  it("refuses an unknown genre", async () => {
    expect(
      await createTitle({ ...base, genreSlugs: ["nope"] }, db),
    ).toMatchObject({
      ok: false,
      error: "invalid",
    });
  });
});

describe("updateTitle", () => {
  it("replaces the genre links", async () => {
    await db.genre.createMany({
      data: [
        { name: "Fantasy", slug: "fantasy" },
        { name: "Drama", slug: "drama" },
      ],
    });
    const { id } = await makeTitle({ genreSlugs: ["fantasy"] });
    const result = await updateTitle(
      id,
      { ...base, genreSlugs: ["drama"] },
      db,
    );
    expect(result).toMatchObject({ ok: true });
    const links = await db.titleGenre.findMany({
      where: { titleId: id },
      include: { genre: true },
    });
    expect(links.map((l) => l.genre.slug)).toEqual(["drama"]);
  });

  it("reports not_found and conflict", async () => {
    expect(await updateTitle("missing", base, db)).toMatchObject({
      ok: false,
      error: "not_found",
    });
    await makeTitle();
    const other = await makeTitle({ name: "Other", slug: "other" });
    expect(
      await updateTitle(other.id, { ...base, slug: "harbor-lights" }, db),
    ).toMatchObject({
      ok: false,
      error: "conflict",
    });
  });
});

describe("setTitlePublished", () => {
  it("refuses to publish without a rights note or age rating", async () => {
    const { id } = await makeTitle();
    expect(await setTitlePublished(id, true, db)).toMatchObject({
      ok: false,
      error: "publish_requirements",
    });
    await updateTitle(
      id,
      { ...base, rightsNote: "Original work by the owner" },
      db,
    );
    expect(await setTitlePublished(id, true, db)).toMatchObject({
      ok: false,
      error: "publish_requirements",
    });
    expect((await db.title.findUniqueOrThrow({ where: { id } })).status).toBe(
      "DRAFT",
    );
  });

  it("publishes with both fields, and unpublishing keeps publishedAt", async () => {
    const { id } = await makeTitle({
      ageRating: "ALL",
      rightsNote: "Original work by the owner",
    });
    expect(await setTitlePublished(id, true, db)).toMatchObject({ ok: true });
    const published = await db.title.findUniqueOrThrow({ where: { id } });
    expect(published.status).toBe("PUBLISHED");
    expect(published.publishedAt).toBeInstanceOf(Date);

    expect(await setTitlePublished(id, false, db)).toMatchObject({ ok: true });
    const draft = await db.title.findUniqueOrThrow({ where: { id } });
    expect(draft.status).toBe("DRAFT");
    expect(draft.publishedAt?.getTime()).toBe(published.publishedAt?.getTime());
  });

  it("treats a blank rights note as missing", async () => {
    const { id } = await makeTitle({ ageRating: "ALL" });
    await db.title.update({ where: { id }, data: { rightsNote: "   " } });
    expect(await setTitlePublished(id, true, db)).toMatchObject({
      ok: false,
      error: "publish_requirements",
    });
  });
});

describe("an owner-only title", () => {
  const ready = { ageRating: "ALL" as const, rightsNote: "Original work" };

  it("cannot be published while it has the mark", async () => {
    const { id } = await makeTitle(ready);
    await db.title.update({ where: { id }, data: { ownerOnly: true } });
    expect(await setTitlePublished(id, true, db)).toEqual({
      ok: false,
      error: "owner_only",
    });
    expect(await db.title.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: "DRAFT",
      publishedAt: null,
    });
  });

  it("is refused by the database too, in both directions", async () => {
    const { id } = await makeTitle(ready);
    await db.title.update({ where: { id }, data: { ownerOnly: true } });
    await expect(
      db.title.update({ where: { id }, data: { status: "PUBLISHED" } }),
    ).rejects.toThrow(/Title_owner_only_not_published/);

    const other = await makeTitle({ ...ready, name: "Other" });
    await setTitlePublished(other.id, true, db);
    await expect(
      db.title.update({ where: { id: other.id }, data: { ownerOnly: true } }),
    ).rejects.toThrow(/Title_owner_only_not_published/);
  });

  it("is not what the admin form creates", async () => {
    const { id } = await makeTitle();
    expect(await db.title.findUniqueOrThrow({ where: { id } })).toMatchObject({
      ownerOnly: false,
    });
  });
});

describe("deleteTitle", () => {
  it("refuses a title that has chapters, and deletes an empty one", async () => {
    const { id } = await makeTitle();
    await db.chapter.create({ data: { titleId: id, number: 1 } });
    expect(
      await deleteTitle(id, db, storage, fakeVideo().service),
    ).toMatchObject({
      ok: false,
      error: "conflict",
    });
    await db.chapter.deleteMany();
    expect(
      await deleteTitle(id, db, storage, fakeVideo().service),
    ).toMatchObject({ ok: true });
    expect(await db.title.count()).toBe(0);
  });
});

describe("setCover", () => {
  async function upload(
    titleId: string,
    bytes: Buffer,
    ext: "png" | "jpg" = "png",
  ) {
    const key = newCoverUploadKey(titleId, ext);
    await storage.put("private", key, bytes, "image/png");
    return key;
  }

  it("converts a real PNG, sets coverKey and removes the original", async () => {
    const { id } = await makeTitle();
    const key = await upload(id, await makeImage({ width: 900, height: 1200 }));
    const result = await setCover(id, key, db, storage);
    expect(result).toMatchObject({ ok: true });
    const { coverKey } = await db.title.findUniqueOrThrow({ where: { id } });
    expect(coverKey).toMatch(new RegExp(`^covers/${id}/[0-9a-f-]{36}\\.webp$`));
    expect(await storage.head("public", coverKey!)).not.toBeNull();
    expect(await storage.head("private", key)).toBeNull();
  });

  it("keeps the covers of an owner-only title private", async () => {
    const { id } = await makeTitle();
    await db.title.update({ where: { id }, data: { ownerOnly: true } });
    const set = async () => {
      const bytes = await makeImage({ width: 300, height: 400 });
      await setCover(id, await upload(id, bytes), db, storage);
      return (await db.title.findUniqueOrThrow({ where: { id } })).coverKey!;
    };
    const first = await set();
    const second = await set();
    expect(await storage.head("private", first)).toBeNull();
    expect(await storage.head("private", second)).not.toBeNull();
    expect(await storage.head("public", second)).toBeNull();

    await deleteTitle(id, db, storage, fakeVideo().service);
    expect(await storage.head("private", second)).toBeNull();
  });

  it("saves no cover when the mark goes away meanwhile", async () => {
    const { id } = await makeTitle();
    await db.title.update({ where: { id }, data: { ownerOnly: true } });
    const key = await upload(id, await makeImage({ width: 300, height: 400 }));
    const put = vi.spyOn(storage, "put").mockImplementationOnce(async () => {
      await db.title.update({ where: { id }, data: { ownerOnly: false } });
    });
    expect(await setCover(id, key, db, storage)).toEqual({
      ok: false,
      error: "wrong_status",
    });
    expect(put.mock.calls[0]![0]).toBe("private");
    expect(await db.title.findUniqueOrThrow({ where: { id } })).toMatchObject({
      coverKey: null,
    });
  });

  it("replaces an older cover and deletes its file", async () => {
    const { id } = await makeTitle();
    await setCover(
      id,
      await upload(id, await makeImage({ width: 300, height: 400 })),
      db,
      storage,
    );
    const first = (await db.title.findUniqueOrThrow({ where: { id } }))
      .coverKey!;
    await setCover(
      id,
      await upload(id, await makeImage({ width: 300, height: 400 })),
      db,
      storage,
    );
    const second = (await db.title.findUniqueOrThrow({ where: { id } }))
      .coverKey!;
    expect(second).not.toBe(first);
    expect(await storage.head("public", first)).toBeNull();
    expect(await storage.head("public", second)).not.toBeNull();
  });

  it("rejects a text file named .png and keeps the old cover", async () => {
    const { id } = await makeTitle();
    await db.title.update({
      where: { id },
      data: { coverKey: "covers/x/old.webp" },
    });
    const key = await upload(id, Buffer.from("this is not an image at all"));
    expect(await setCover(id, key, db, storage)).toMatchObject({
      ok: false,
      error: "invalid",
    });
    expect((await db.title.findUniqueOrThrow({ where: { id } })).coverKey).toBe(
      "covers/x/old.webp",
    );
  });

  it("rejects a key issued for another title", async () => {
    const a = await makeTitle();
    const b = await makeTitle({ name: "Other", slug: "other" });
    const key = await upload(
      b.id,
      await makeImage({ width: 100, height: 100 }),
    );
    expect(await setCover(a.id, key, db, storage)).toMatchObject({
      ok: false,
      error: "invalid",
    });
  });

  it("rejects a key that was never uploaded", async () => {
    const { id } = await makeTitle();
    expect(
      await setCover(id, newCoverUploadKey(id, "png"), db, storage),
    ).toMatchObject({
      ok: false,
      error: "invalid",
    });
  });
});

describe("updateTitle keeps published content valid", () => {
  const complete = { ageRating: "ALL" as const, rightsNote: "Mine" };

  it("refuses to clear the rights note or age rating of a published title", async () => {
    const { id } = await makeTitle(complete);
    await setTitlePublished(id, true, db);

    for (const partial of [
      { ageRating: "ALL" as const },
      { rightsNote: "M" },
    ]) {
      expect(await updateTitle(id, { ...base, ...partial }, db)).toMatchObject({
        ok: false,
        error: "publish_requirements",
      });
    }
    expect(await db.title.findUniqueOrThrow({ where: { id } })).toMatchObject(
      complete,
    );
  });

  it("refuses to change the type of a title that has chapters", async () => {
    const { id } = await makeTitle();
    await db.chapter.create({ data: { titleId: id, number: 1 } });

    expect(await updateTitle(id, { ...base, type: "VIDEO" }, db)).toMatchObject(
      { ok: false, error: "conflict" },
    );
  });
});
