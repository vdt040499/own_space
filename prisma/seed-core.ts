import type { PrismaClient } from "../src/generated/prisma/client";
import { pickPalette } from "../src/lib/cover-palette";
import {
  SEED_CATEGORIES,
  SEED_GENRES,
  SEED_PAGE_WIDTH,
  SEED_RIGHTS_NOTE,
  SEED_TITLES,
  seedPageCount,
  seedPageHeight,
  slugify,
} from "./seed-data";

export type SeedSummary = {
  titles: number;
  chapters: number;
  pages: number;
  videos: number;
  photos: number;
};

const MS_PER_HOUR = 60 * 60 * 1000;

/**
 * Writes the original sample content. Safe to run repeatedly: rows are
 * matched by natural keys (genre slug, title slug, title + chapter number), so a
 * second run updates in place and never duplicates. Titles whose slugs are
 * not in the seed data are never read or changed.
 *
 * @param db - A connected Prisma client (the dev database, or a test one).
 * @returns How many titles, chapters, pages, videos and photos it covers.
 */
export async function seed(db: PrismaClient): Promise<SeedSummary> {
  const summary: SeedSummary = {
    titles: 0,
    chapters: 0,
    pages: 0,
    videos: 0,
    photos: 0,
  };

  const genreIds = new Map<string, string>();
  for (const genre of SEED_GENRES) {
    const row = await db.genre.upsert({
      where: { slug: genre.slug },
      update: { name: genre.name },
      create: genre,
    });
    genreIds.set(genre.slug, row.id);
  }

  const categoryIds = new Map<string, string>();
  for (const category of SEED_CATEGORIES) {
    const row = await db.category.upsert({
      where: { slug: category.slug },
      update: { name: category.name },
      create: category,
    });
    categoryIds.set(category.name, row.id);
  }

  for (const [titleIndex, t] of SEED_TITLES.entries()) {
    const isPublished = t.status === "PUBLISHED";
    const fields = {
      type: t.type,
      name: t.name,
      description: t.description,
      status: t.status,
      // Drafts keep no rating or rights note, like a real unfinished title.
      ageRating: isPublished ? ("ALL" as const) : null,
      rightsNote: isPublished ? SEED_RIGHTS_NOTE : null,
      publishedAt: isPublished ? t.publishedAt : null,
      categoryId: t.category ? (categoryIds.get(t.category) ?? null) : null,
    };
    const title = await db.title.upsert({
      where: { slug: t.slug },
      update: fields,
      create: { slug: t.slug, ...fields },
    });
    summary.titles++;

    await db.titleGenre.deleteMany({ where: { titleId: title.id } });
    await db.titleGenre.createMany({
      data: t.genres.map((name) => {
        const genreId = genreIds.get(slugify(name));
        if (!genreId)
          throw new Error(`Seed genre "${name}" is not in SEED_GENRES`);
        return { titleId: title.id, genreId };
      }),
    });

    for (const c of t.chapters) {
      const chapterIsPublished = c.status === "PUBLISHED";
      const chapterFields = {
        name: `Chapter ${c.number}`,
        status: c.status,
        error: null,
        publishedAt: chapterIsPublished
          ? new Date(t.publishedAt.getTime() + c.number * MS_PER_HOUR)
          : null,
      };
      const chapter = await db.chapter.upsert({
        where: { titleId_number: { titleId: title.id, number: c.number } },
        update: chapterFields,
        create: { titleId: title.id, number: c.number, ...chapterFields },
      });
      summary.chapters++;

      // Only finished chapters have page images.
      await db.page.deleteMany({ where: { chapterId: chapter.id } });
      if (chapterIsPublished) {
        const count = c.pageCount ?? seedPageCount(titleIndex, c.number);
        await db.page.createMany({
          data: Array.from({ length: count }, (_, i) => ({
            chapterId: chapter.id,
            position: i + 1,
            // Keys only; the files are not in storage until Phase 4 uploads.
            imageKey: `seed/${t.slug}/${c.number}/${i + 1}.webp`,
            width: SEED_PAGE_WIDTH,
            height: seedPageHeight(c.number, i + 1),
          })),
        });
        summary.pages += count;
      }
    }

    if (t.type === "VIDEO") {
      const videoFields = {
        // Not a real video: only the local provider can "play" it.
        bunnyVideoId: `seed-${t.slug}`,
        durationSec: 60,
        status: "READY" as const,
        error: null,
      };
      await db.video.upsert({
        where: { titleId: title.id },
        update: videoFields,
        create: { titleId: title.id, ...videoFields },
      });
      summary.videos++;
    }

    if (t.photos) {
      await db.photo.deleteMany({ where: { titleId: title.id } });
      await db.photo.createMany({
        data: t.photos.map((size, i) => ({
          titleId: title.id,
          position: i + 1,
          status: "READY" as const,
          // Keys only; the dev image route draws these.
          imageKey: `seed/${t.slug}/photos/${i + 1}/large.webp`,
          thumbKey: `seed/${t.slug}/photos/${i + 1}/thumb.webp`,
          ...size,
        })),
      });
      // These drawings are no files the server could read colours from.
      const first = `seed/${t.slug}/photos/1`;
      const { from, to } = pickPalette(first);
      await db.title.update({
        where: { id: title.id },
        data: {
          coverColors: [from, from, to],
          coverColorsKey: `${first}/thumb.webp`,
        },
      });
      summary.photos += t.photos.length;
    }
  }

  return summary;
}
